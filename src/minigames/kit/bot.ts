/**
 * Kit bots — the four test players every game is checked against.
 *
 *   idle        presses nothing.
 *   one_button  presses confirm on a steady cadence.
 *   masher      grabs random buttons at random moments, very fast.
 *   sensible    a careful human: reacts to each warning 250–400 ms after it appears, is wrong
 *               about one time in five, and holds the movement the game says a person would.
 *
 * Bots never touch the game: a test passes the time and (optionally) the game's warnings and
 * receives the actions to feed into `handleAction`. All bots are deterministic from their seed.
 */
import type { MinigameAction } from '../types';

export type BotKind = 'idle' | 'one_button' | 'masher' | 'sensible';

export const BOT_ACTIONS: readonly MinigameAction[] = [
  'up',
  'down',
  'left',
  'right',
  'confirm',
  'back',
  'alt',
  'tab_prev',
  'tab_next',
];

const MASH_ACTIONS: readonly MinigameAction[] = ['up', 'down', 'left', 'right', 'confirm', 'alt', 'tab_prev', 'tab_next'];

export interface BotMove {
  readonly action: MinigameAction;
  readonly pressed: boolean;
}

/** One visual warning or opportunity a game offers the player. */
export interface BotWarning {
  /** Stable id; the sensible bot answers each warning once. */
  readonly id: string | number;
  /** When the warning first appeared, in milliseconds on the game clock. */
  readonly atMs: number;
  /** The correct button (default confirm). */
  readonly action?: MinigameAction;
  /** Optional second button pressed at the same moment (e.g. a direction with a punch). */
  readonly withAction?: MinigameAction;
  /** How long the press is held (default 80 ms). */
  readonly holdMs?: number;
  /** Other buttons that are plausible but wrong, used when the bot makes a wrong choice. */
  readonly alternatives?: readonly MinigameAction[];
}

export interface BotObservation {
  /** Every warning the game has raised so far (the bot ignores ones it has already answered). */
  readonly warnings?: readonly BotWarning[];
  /** Movement the bot should hold right now (up/down/left/right only). */
  readonly desired?: Partial<Record<MinigameAction, boolean>>;
}

export interface BotOptions {
  readonly seed?: number | string;
  /** Sensible bot: fastest reaction, ms after the warning (default 250). */
  readonly reactionMinMs?: number;
  /** Sensible bot: slowest reaction, ms after the warning (default 400). */
  readonly reactionMaxMs?: number;
  /** Sensible bot: chance a response is mistimed or wrong (default 0.2). */
  readonly errorRate?: number;
  /** One-button bot: time between presses (default 480 ms). */
  readonly cadenceMs?: number;
  /** One-button and masher bot: press length (default 70 ms for one-button). */
  readonly pressMs?: number;
}

export interface Bot {
  readonly kind: BotKind;
  /** Advance to elapsedMs and return the actions to feed, oldest first. */
  poll(elapsedMs: number, observation?: BotObservation): BotMove[];
  reset(): void;
}

/* ------------------------------------------------------------------ deterministic rng */

function hashSeed(seed: number | string): number {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

class SmallRng {
  private state: number;

  constructor(seed: number | string) {
    this.state = hashSeed(seed);
  }

  next(): number {
    // mulberry32
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length) % items.length] as T;
  }
}

/* ------------------------------------------------------------------ scheduled press queue */

interface ScheduledMove extends BotMove {
  readonly atMs: number;
  /** Presses come before releases at the same timestamp. */
  readonly order: number;
}

class MoveQueue {
  private items: ScheduledMove[] = [];

  push(atMs: number, action: MinigameAction, pressed: boolean, order = pressed ? 0 : 1): void {
    this.items.push({ atMs: Math.round(atMs * 1000) / 1000, action, pressed, order });
  }

  /** Return every move due at or before elapsedMs, oldest first. */
  due(elapsedMs: number): BotMove[] {
    const due = this.items.filter((item) => item.atMs <= elapsedMs + 1e-6);
    if (due.length === 0) return [];
    this.items = this.items.filter((item) => item.atMs > elapsedMs + 1e-6);
    due.sort((a, b) => a.atMs - b.atMs || a.order - b.order);
    return due.map((item) => ({ action: item.action, pressed: item.pressed }));
  }

  get size(): number {
    return this.items.length;
  }

  clear(): void {
    this.items = [];
  }
}

/* ------------------------------------------------------------------ bots */

class IdleBot implements Bot {
  readonly kind = 'idle' as const;

  poll(): BotMove[] {
    return [];
  }

  reset(): void {
    // nothing to reset
  }
}

class OneButtonBot implements Bot {
  readonly kind = 'one_button' as const;
  private readonly action: MinigameAction;
  private readonly cadenceMs: number;
  private readonly pressMs: number;
  private readonly queue = new MoveQueue();
  private nextPressAtMs = 150;

  constructor(options: BotOptions & { action?: MinigameAction } = {}) {
    this.action = options.action ?? 'confirm';
    this.cadenceMs = Math.max(120, options.cadenceMs ?? 480);
    this.pressMs = Math.max(20, Math.min(this.cadenceMs - 40, options.pressMs ?? 70));
  }

  poll(elapsedMs: number): BotMove[] {
    const horizon = Math.max(elapsedMs, 0);
    let guard = 0;
    while (this.nextPressAtMs <= horizon && guard < 200) {
      this.queue.push(this.nextPressAtMs, this.action, true);
      this.queue.push(this.nextPressAtMs + this.pressMs, this.action, false);
      this.nextPressAtMs += this.cadenceMs;
      guard += 1;
    }
    if (guard >= 200) this.nextPressAtMs = horizon + this.cadenceMs;
    return this.queue.due(horizon);
  }

  reset(): void {
    this.queue.clear();
    this.nextPressAtMs = 150;
  }
}

class MasherBot implements Bot {
  readonly kind = 'masher' as const;
  private readonly rng: SmallRng;
  private readonly queue = new MoveQueue();
  private nextAtMs = 80;

  constructor(options: BotOptions = {}) {
    this.rng = new SmallRng(options.seed ?? 'masher');
  }

  poll(elapsedMs: number): BotMove[] {
    const horizon = Math.max(elapsedMs, 0);
    let guard = 0;
    while (this.nextAtMs <= horizon && guard < 300) {
      const action = this.rng.pick(MASH_ACTIONS);
      const hold = Math.round(this.rng.range(20, 65));
      this.queue.push(this.nextAtMs, action, true);
      this.queue.push(this.nextAtMs + hold, action, false);
      this.nextAtMs += this.rng.range(35, 105);
      guard += 1;
    }
    if (guard >= 300) this.nextAtMs = horizon + 50;
    return this.queue.due(horizon);
  }

  reset(): void {
    this.queue.clear();
    this.nextAtMs = 80;
  }
}

interface AnswerPlan {
  readonly minMs: number;
  readonly maxMs: number;
}

class SensibleBot implements Bot {
  readonly kind = 'sensible' as const;
  private readonly options: BotOptions;
  private readonly rng: SmallRng;
  private readonly queue = new MoveQueue();
  private readonly seen = new Set<string | number>();
  private readonly heldDesired = new Set<MinigameAction>();
  private readonly reactionMinMs: number;
  private readonly reactionMaxMs: number;
  private readonly errorRate: number;

  constructor(options: BotOptions & { plan?: AnswerPlan } = {}) {
    this.options = options;
    this.rng = new SmallRng(options.seed ?? 'sensible');
    this.reactionMinMs = Math.max(0, options.reactionMinMs ?? 250);
    this.reactionMaxMs = Math.max(this.reactionMinMs, options.reactionMaxMs ?? 400);
    this.errorRate = Math.max(0, Math.min(1, options.errorRate ?? 0.2));
  }

  poll(elapsedMs: number, observation?: BotObservation): BotMove[] {
    const now = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);

    if (observation?.warnings) {
      for (const warning of observation.warnings) {
        if (this.seen.has(warning.id)) continue;
        this.seen.add(warning.id);
        this.scheduleAnswer(warning, now);
      }
    }

    if (observation?.desired) {
      for (const action of ['up', 'down', 'left', 'right'] as const) {
        const want = observation.desired[action] === true;
        const have = this.heldDesired.has(action);
        if (want && !have) {
          this.heldDesired.add(action);
          this.queue.push(now, action, true);
        } else if (!want && have) {
          this.heldDesired.delete(action);
          this.queue.push(now, action, false);
        }
      }
    }

    return this.queue.due(now);
  }

  private scheduleAnswer(warning: BotWarning, now: number): void {
    const action = warning.action ?? 'confirm';
    const holdMs = Math.max(30, warning.holdMs ?? 80);
    const baseReaction = this.rng.range(this.reactionMinMs, this.reactionMaxMs);
    const wrong = this.rng.next() < this.errorRate;

    if (!wrong) {
      const at = Math.max(now + 1, warning.atMs + baseReaction);
      this.pushPress(at, action, warning.withAction, holdMs);
      return;
    }

    const roll = this.rng.next();
    if (roll < 0.45) {
      // too eager: about a quarter to a half of the reaction time
      const early = warning.atMs + Math.max(25, baseReaction * this.rng.range(0.25, 0.45));
      this.pushPress(Math.max(now + 1, early), action, warning.withAction, holdMs);
    } else if (roll < 0.8) {
      // wrong button when there is a plausible alternative
      const alternatives = warning.alternatives;
      if (alternatives && alternatives.length > 0) {
        const at = Math.max(now + 1, warning.atMs + baseReaction);
        this.pushPress(at, this.rng.pick(alternatives), undefined, holdMs);
      } else {
        // no alternative: answer far too late (a miss or a wasted press)
        const late = warning.atMs + baseReaction + this.rng.range(220, 380);
        this.pushPress(Math.max(now + 1, late), action, warning.withAction, holdMs);
      }
    }
    // remaining 20%: froze and did not answer this warning
  }

  private pushPress(atMs: number, action: MinigameAction, withAction: MinigameAction | undefined, holdMs: number): void {
    this.queue.push(atMs, action, true);
    this.queue.push(atMs + holdMs, action, false);
    if (withAction && withAction !== action) {
      this.queue.push(atMs, withAction, true);
      this.queue.push(atMs + holdMs, withAction, false);
    }
  }

  reset(): void {
    this.queue.clear();
    this.seen.clear();
    this.heldDesired.clear();
  }
}

/* ------------------------------------------------------------------ factory + helpers */

export function idleBot(_options: BotOptions = {}): Bot {
  return new IdleBot();
}

export function oneButtonBot(options: BotOptions & { action?: MinigameAction } = {}): Bot {
  return new OneButtonBot(options);
}

export function masherBot(options: BotOptions = {}): Bot {
  return new MasherBot(options);
}

export function sensibleBot(options: BotOptions = {}): Bot {
  return new SensibleBot(options);
}

export function createBot(kind: BotKind, options: BotOptions = {}): Bot {
  switch (kind) {
    case 'idle':
      return idleBot(options);
    case 'one_button':
      return oneButtonBot(options);
    case 'masher':
      return masherBot(options);
    case 'sensible':
      return sensibleBot(options);
  }
}

/** Poll the bot and pass every returned move straight to `feed`. */
export function feedBot(
  bot: Bot,
  elapsedMs: number,
  observation: BotObservation | undefined,
  feed: (action: MinigameAction, pressed: boolean) => void,
): void {
  for (const move of bot.poll(elapsedMs, observation)) feed(move.action, move.pressed);
}

/** Every press in a list of moves (useful in assertions). */
export function pressedActions(moves: readonly BotMove[]): MinigameAction[] {
  return moves.filter((move) => move.pressed).map((move) => move.action);
}

/** Bot kinds in the order reports use. */
export const BOT_KINDS: readonly BotKind[] = ['idle', 'one_button', 'masher', 'sensible'];
