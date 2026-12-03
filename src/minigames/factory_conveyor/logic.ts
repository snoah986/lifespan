/**
 * Factory conveyor — pure game logic (archetype `conveyor_rhythm`). No DOM, no canvas: the view in `view.ts` draws
 * this state, and tests drive it headlessly.
 *
 * The line: items ride a belt from left to right through an inspection gate. Pull the faulty ones (confirm) and let
 * the good ones go. Every so often the belt jams; clear it (alt) before the foreman has to. The belt speeds up as the
 * shift wears on. Scoring is precision × recall on the faults (so pulling everything scores as badly as pulling
 * nothing), plus jam handling.
 */
import type { RandomStream } from '../../engine/rng';
import {
  autoResolveScore,
  capAutoResolve,
  gradeForScore,
  type MinigameInput,
  type MinigameResult,
} from '../types';

export const MODULE_ID = 'factory_conveyor';

// ---------------------------------------------------------------------------------------------------------------------
// Era skins

export type ProductKind = 'biscuit' | 'tin' | 'board' | 'parcel';

export interface ConveyorSkin {
  product: ProductKind;
  /** e.g. "the biscuit line". */
  lineName: string;
  /** What a good item is called, singular. */
  itemName: string;
  /** Fault kinds, as shown in feedback ("cracked"). */
  faults: readonly string[];
  /** Workplace description for the intro screen (parody names only). */
  place: string;
}

export function skinForYear(year: number): ConveyorSkin {
  if (year < 1965) {
    return { product: 'biscuit', lineName: 'the biscuit line', itemName: 'biscuit', faults: ['cracked', 'burnt', 'misshapen'], place: 'Dunmore & Pryce Biscuit Works, Bermondsey' };
  }
  if (year < 1985) {
    return { product: 'tin', lineName: 'the canning line', itemName: 'tin', faults: ['dented', 'unlabelled', 'leaking'], place: 'Thameside Canning Co., Silvertown' };
  }
  if (year < 2005) {
    return { product: 'board', lineName: 'the assembly line', itemName: 'circuit board', faults: ['missing chip', 'solder bridge', 'cracked'], place: 'Leaview Electronics, Park Royal' };
  }
  return { product: 'parcel', lineName: 'the packing line', itemName: 'parcel', faults: ['torn', 'unsealed', 'crushed'], place: 'Swiftbox Fulfilment Centre, Dagenham' };
}

// ---------------------------------------------------------------------------------------------------------------------
// Tuning

/** Gate position along the belt (0 = left end, 1 = right end). */
export const GATE_START = 0.6;
export const GATE_END = 0.74;
const JAM_WINDOW_MS = 3000;
const JAM_STALL_MS = 2500; // how long the foreman takes if you leave it
const FEEDBACK_MS = 900;

export interface ConveyorTuning {
  durationMs: number;
  /** Time for an item to cross the whole belt at the start of the shift. */
  traverseMs: number;
  /** Speed multiplier reached by the end of the shift. */
  rampTo: number;
  /** Average gap between items (ms) at the start. */
  spawnMs: number;
  faultRate: number;
  /** 0 = faults are obvious, 1 = faults are subtle (the view draws them smaller / fainter). */
  subtlety: number;
  /** Average time between jams. */
  jamEveryMs: number;
}

export function tuningFor(input: MinigameInput): ConveyorTuning {
  const d = input.difficulty;
  const p = input.params;
  const num = (k: string, fallback: number) => (typeof p[k] === 'number' ? (p[k] as number) : fallback);
  return {
    durationMs: input.targetDurationSec * 1000,
    traverseMs: num('traverseMs', 6200 - 2600 * d),
    rampTo: num('rampTo', 1.25 + 0.25 * d),
    spawnMs: num('spawnMs', 1250 - 450 * d),
    faultRate: num('faultRate', 0.18 + 0.1 * d),
    subtlety: num('subtlety', Math.min(1, 0.15 + 0.7 * d)),
    jamEveryMs: num('jamEveryMs', 22000 - 8000 * d),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// State

export interface ConveyorItem {
  id: number;
  /** 0 … 1 along the belt (can go past 1 as it drops off the end). */
  x: number;
  /** Fault index into the skin's fault list, or -1 for a good item. */
  fault: number;
  /** Per-item cosmetic variation 0–1 (shape, label colour). */
  look: number;
  state: 'riding' | 'passed';
}

export type FeedbackKind = 'caught' | 'wrong_pull' | 'missed' | 'jam_cleared' | 'jam_foreman' | 'empty_pull';

export interface Feedback {
  kind: FeedbackKind;
  at: number; // elapsed ms
  text: string;
}

export interface ConveyorMetrics {
  itemsProcessed: number;
  faults: number;
  caught: number;
  missed: number;
  wrongPulls: number;
  jams: number;
  jamsCleared: number;
  bestStreak: number;
}

export class ConveyorGame {
  readonly tuning: ConveyorTuning;
  readonly skin: ConveyorSkin;
  items: ConveyorItem[] = [];
  elapsed = 0;
  /** Belt distance travelled so far, in belt-lengths (for drawing the moving slats). */
  beltOffset = 0;
  jam: { since: number } | undefined;
  feedback: Feedback[] = [];
  streak = 0;
  finished = false;
  readonly metrics: ConveyorMetrics = { itemsProcessed: 0, faults: 0, caught: 0, missed: 0, wrongPulls: 0, jams: 0, jamsCleared: 0, bestStreak: 0 };

  private nextId = 1;
  private nextSpawnIn: number;
  private nextJamIn: number;

  constructor(
    readonly input: MinigameInput,
    private readonly rng: RandomStream,
  ) {
    this.tuning = tuningFor(input);
    this.skin = skinForYear(input.year);
    this.nextSpawnIn = 400;
    this.nextJamIn = this.jamGap();
  }

  /** Belt speed multiplier right now (ramps up over the shift). */
  get speed(): number {
    const t = Math.min(1, this.elapsed / this.tuning.durationMs);
    return 1 + (this.tuning.rampTo - 1) * t;
  }

  get progress(): number {
    return Math.min(1, this.elapsed / this.tuning.durationMs);
  }

  /** The item currently in the gate (nearest the gate's centre), if any. */
  itemInGate(): ConveyorItem | undefined {
    const mid = (GATE_START + GATE_END) / 2;
    let best: ConveyorItem | undefined;
    for (const it of this.items) {
      if (it.state !== 'riding' || it.x < GATE_START || it.x > GATE_END) continue;
      if (!best || Math.abs(it.x - mid) < Math.abs(best.x - mid)) best = it;
    }
    return best;
  }

  private jamGap(): number {
    return this.tuning.jamEveryMs * (0.6 + this.rng.next() * 0.8);
  }

  private say(kind: FeedbackKind, text: string): void {
    this.feedback.push({ kind, at: this.elapsed, text });
  }

  /** Advance the simulation by `dtMs` (call from the render loop; large steps are split internally). */
  tick(dtMs: number): void {
    if (this.finished) return;
    let remaining = Math.max(0, dtMs);
    while (remaining > 0 && !this.finished) {
      const dt = Math.min(remaining, 50);
      remaining -= dt;
      this.step(dt);
    }
    this.feedback = this.feedback.filter((f) => this.elapsed - f.at < FEEDBACK_MS);
  }

  private step(dt: number): void {
    this.elapsed += dt;
    if (this.elapsed >= this.tuning.durationMs) {
      this.finished = true;
      return;
    }

    // Jams stop the belt.
    if (this.jam) {
      if (this.elapsed - this.jam.since >= JAM_WINDOW_MS + JAM_STALL_MS) {
        this.jam = undefined;
        this.streak = 0;
        this.say('jam_foreman', 'The foreman clears it, with commentary.');
      }
      return;
    }
    this.nextJamIn -= dt;
    if (this.nextJamIn <= 0) {
      this.jam = { since: this.elapsed };
      this.metrics.jams++;
      this.nextJamIn = this.jamGap();
      return;
    }

    const dx = (dt / this.tuning.traverseMs) * this.speed;
    this.beltOffset = (this.beltOffset + dx) % 1;
    for (const it of this.items) {
      it.x += dx;
      if (it.state === 'riding' && it.x > GATE_END) {
        it.state = 'passed';
        this.metrics.itemsProcessed++;
        if (it.fault >= 0) {
          this.metrics.missed++;
          this.streak = 0;
          this.say('missed', `A ${this.skin.faults[it.fault]} one got through.`);
        } else {
          this.streak++;
          this.metrics.bestStreak = Math.max(this.metrics.bestStreak, this.streak);
        }
      }
    }
    this.items = this.items.filter((it) => it.x < 1.1);

    this.nextSpawnIn -= dt * this.speed;
    if (this.nextSpawnIn <= 0) {
      const fault = this.rng.chance(this.tuning.faultRate) ? this.rng.int(0, this.skin.faults.length - 1) : -1;
      if (fault >= 0) this.metrics.faults++;
      this.items.push({ id: this.nextId++, x: -0.06, fault, look: this.rng.next(), state: 'riding' });
      this.nextSpawnIn = this.tuning.spawnMs * (0.55 + this.rng.next() * 0.9);
    }
  }

  /** Pull the item in the gate. */
  pull(): void {
    if (this.finished || this.jam) return;
    const it = this.itemInGate();
    if (!it) {
      this.say('empty_pull', 'Nothing there.');
      return;
    }
    this.metrics.itemsProcessed++;
    if (it.fault >= 0) {
      this.metrics.caught++;
      this.streak++;
      this.metrics.bestStreak = Math.max(this.metrics.bestStreak, this.streak);
      this.say('caught', `Good catch — ${this.skin.faults[it.fault]}.`);
    } else {
      this.metrics.wrongPulls++;
      this.streak = 0;
      this.say('wrong_pull', `Nothing wrong with that ${this.skin.itemName}.`);
    }
    // Pulled items leave the belt at once.
    this.items = this.items.filter((x) => x !== it);
  }

  /** Clear a jam. */
  clearJam(): void {
    if (this.finished || !this.jam) return;
    const late = this.elapsed - this.jam.since > JAM_WINDOW_MS;
    this.jam = undefined;
    if (late) {
      this.say('jam_foreman', 'Cleared, eventually.');
    } else {
      this.metrics.jamsCleared++;
      this.say('jam_cleared', 'Line running again.');
    }
  }

  /** Seconds left in the shift. */
  get timeLeftSec(): number {
    return Math.max(0, Math.ceil((this.tuning.durationMs - this.elapsed) / 1000));
  }

  /** 0 … 1 for how long the current jam has been waiting (1 = foreman on his way). */
  get jamUrgency(): number {
    return this.jam ? Math.min(1, (this.elapsed - this.jam.since) / JAM_WINDOW_MS) : 0;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Scoring

/** Precision × recall on faults (F1), plus jam handling. 0–1. */
export function scoreMetrics(m: ConveyorMetrics): number {
  let faultScore: number;
  if (m.faults === 0) faultScore = m.wrongPulls === 0 ? 1 : Math.max(0, 1 - m.wrongPulls * 0.2);
  else {
    const recall = m.caught / m.faults;
    const precision = m.caught + m.wrongPulls === 0 ? 0 : m.caught / (m.caught + m.wrongPulls);
    faultScore = recall + precision === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  }
  const jamScore = m.jams === 0 ? 1 : m.jamsCleared / m.jams;
  return Math.max(0, Math.min(1, 0.85 * faultScore + 0.15 * jamScore));
}

export function incidentsFor(m: ConveyorMetrics): string[] {
  const out: string[] = [];
  if (m.bestStreak >= 15) out.push('caught_defect_streak');
  if (m.faults >= 5 && m.missed === 0 && m.wrongPulls === 0) out.push('spotless_shift');
  if (m.jams - m.jamsCleared >= 2) out.push('jams_left_to_foreman');
  if (m.faults > 0 && m.missed / m.faults > 0.6) out.push('faults_waved_through');
  return out;
}

/** Build the result for a played session. */
export function resultFromGame(game: ConveyorGame, completed: boolean): MinigameResult {
  const m = game.metrics;
  // Walking off the line mid-shift is scored on what was done, scaled by how much of the shift was worked.
  const score = completed ? scoreMetrics(m) : scoreMetrics(m) * game.progress * 0.5;
  return {
    sessionId: game.input.sessionId,
    archetype: 'conveyor_rhythm',
    score,
    grade: gradeForScore(score),
    completed,
    autoResolved: false,
    durationMs: Math.round(game.elapsed),
    attributeGains: { coordination: 0.4 * score, stamina: 0.25, stressTolerance: 0.15 * score },
    masteryGain: completed ? 0.15 + 0.35 * score : 0,
    metrics: { ...m },
    incidents: completed ? incidentsFor(m) : ['walked_off_the_line'],
  };
}

/** Stat-based session (DECISIONS.md #25): capped below a good player's score. */
export function autoResolveConveyor(input: MinigameInput, rng: RandomStream): MinigameResult {
  const score = autoResolveScore(input, ['coordination', 'stamina', 'stressTolerance'], rng);
  const t = tuningFor(input);
  const items = Math.round(t.durationMs / t.spawnMs);
  const faults = Math.round(items * t.faultRate);
  const caught = Math.round(faults * Math.min(1, score + 0.15));
  return capAutoResolve(input, score, {
    masteryGain: 0.15,
    metrics: { itemsProcessed: items, faults, caught, missed: faults - caught, wrongPulls: Math.round((1 - score) * 3), jams: 0, jamsCleared: 0, bestStreak: 0 },
  });
}
