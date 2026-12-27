/** The Room — what every kind of conversation shares: thoughts to choose from, the pulse to hold, and the reckoning. */
import type { RandomStream } from '../../engine/rng';
import type { BotWarning } from '../kit/bot';
import type { MinigameAction } from '../types';
import type { InterrogationConfig } from './logic';
import type { IconId } from './icons';

export type Dir = 'left' | 'up' | 'right' | 'down';
export const DIRS: readonly Dir[] = ['left', 'up', 'right', 'down'];

/** The buttons, one step at a time. */
export interface Keys {
  pressed(a: MinigameAction): boolean;
  held(a: MinigameAction): boolean;
}

/** One thing you could say, floating up as a thought. */
export interface Thought {
  readonly dir: Dir | 'alt';
  readonly words: string;
  readonly icon: IconId;
  readonly value: string;
  /** What really happened looks like a snapshot; what you are making up looks like a pencil sketch. */
  readonly look: 'memory' | 'sketch' | 'plain';
  /** The snapshot you would rather nobody saw. */
  readonly shame?: boolean;
}

/** Something that just happened, for the ears, the camera and the particles. */
export interface Cue {
  readonly type:
    | 'ask' | 'think' | 'say' | 'lie' | 'silence' | 'surge' | 'held' | 'leak' | 'write' | 'penstop' | 'caught' | 'mended' | 'called' | 'folder' | 'enter' | 'coat' | 'door'
    | 'fidget' | 'glance' | 'act' | 'point' | 'pick' | 'swallow' | 'word' | 'headline' | 'stumble' | 'clean' | 'flash' | 'pose' | 'ruined' | 'bump' | 'wave' | 'step' | 'promise' | 'double' | 'bell' | 'pass' | 'end';
  readonly x: number;
  readonly y: number;
  readonly n?: number;
}

/** What was won, lost and given away. Only scenes add to it; logic.ts turns it into a result. */
export interface Tally {
  storyGood: number; storyAll: number;
  keptGood: number; keptAll: number;
  nerveGood: number; nerveAll: number;
  asked: number; answered: number;
  truths: number; lies: number; liesHeld: number; silences: number;
  recalls: number; recallsRight: number; caught: number; mended: number;
  bluffs: number; bluffsRead: number; counsel: number;
  headlines: number; promises: number; doublePromises: number; pictures: number; goodPictures: number;
  fidgets: number;
  /** The last question of all went wrong on something you had said yourself. */
  lastCaught: boolean;
}
export const newTally = (): Tally => ({
  storyGood: 0, storyAll: 0, keptGood: 0, keptAll: 0, nerveGood: 0, nerveAll: 0, asked: 0, answered: 0, truths: 0, lies: 0, liesHeld: 0, silences: 0, recalls: 0, recallsRight: 0,
  caught: 0, mended: 0, bluffs: 0, bluffsRead: 0, counsel: 0, headlines: 0, promises: 0, doublePromises: 0, pictures: 0, goodPictures: 0, fidgets: 0, lastCaught: false,
});

export type Ending = 'clear' | 'doubt' | 'caught';

/**
 * A rush of blood. The pulse climbs, and you press it down with your thumb and let go when it has passed. Clamping on
 * long beforehand is only holding your breath, and it runs out.
 */
export class Surge {
  covered = 0;
  done = false;
  constructor(readonly id: string, readonly atMs: number, readonly strength: number, private readonly early: number) {}
  /** The part of the climb that counts: from when a quick thumb could be there until the crest. */
  get from(): number { return this.atMs + 190 + this.early; }
  get to(): number { return this.atMs + 860; }
  get endMs(): number { return this.atMs + 1080; }
  /** How high the pulse stands, 0 to 1, if nobody does anything about it. */
  height(ms: number): number {
    const t = (ms - this.atMs) / (this.endMs - this.atMs);
    return t <= 0 || t >= 1 ? 0 : Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) * Math.min(1, (1 - t) * 3.4);
  }
  /** 0 to 1: how well it was held. */
  get quality(): number { return Math.max(0, Math.min(1, (this.covered / (this.to - this.from) - 0.22) / 0.7)); }
}

export class Pulse {
  surges: Surge[] = [];
  /** What is showing now, smoothed for the eye. */
  level = 0;
  grip = 0;
  /** Milliseconds the breath has been held; past 1.5 s it bursts. */
  breath = 0;
  last = 1;
  private n = 0;
  constructor(private readonly ease: number) {}
  add(atMs: number, strength: number): Surge { const s = new Surge(`surge${this.n++}`, atMs, strength, -90 * this.ease); this.surges.push(s); return s; }
  get live(): boolean { return this.surges.some((s) => !s.done); }
  /** Returns the surges that ended in this step. */
  step(ms: number, dt: number, held: boolean): Surge[] {
    this.breath = held ? this.breath + dt : 0;
    const good = held && this.breath < 1500;
    this.grip += ((good ? 1 : 0) - this.grip) * Math.min(1, dt / 55);
    let want = 0; const over: Surge[] = [];
    for (const s of this.surges) {
      if (s.done) continue;
      if (good && ms >= s.from && ms <= s.to) s.covered += dt;
      want = Math.max(want, s.height(ms) * s.strength);
      if (ms >= s.endMs) { s.done = true; this.last = s.quality; over.push(s); }
    }
    this.level += (want * (1 - this.grip * 0.86) - this.level) * Math.min(1, dt / 70);
    if (over.length) this.surges = this.surges.filter((s) => !s.done);
    return over;
  }
  warnings(ms: number): BotWarning[] {
    return this.surges.filter((s) => !s.done && ms >= s.atMs).map((s) => ({ id: s.id, atMs: s.atMs, action: 'confirm', holdMs: 700 }));
  }
}


/** What the shell and the test players need from any of the four scenes. */
export interface Mode {
  readonly id: 'room' | 'press' | 'doorstep' | 'corridor';
  readonly tally: Tally;
  readonly ms: number;
  readonly act: 1 | 2 | 3;
  readonly over: boolean;
  readonly cues: Cue[];
  step(keys: Keys, dt: number): void;
  /** What a click here means as a button. */
  hit(x: number, y: number): MinigameAction | null;
  warnings(): BotWarning[];
  desired(): Partial<Record<MinigameAction, boolean>>;
}

export interface SceneSetup { readonly config: InterrogationConfig; readonly rng: RandomStream; readonly nameSeed: number }

/** Where the three thoughts and the held tongue float, on the 1600 by 900 stage. */
export const THOUGHT_AT: Readonly<Record<Dir | 'alt', readonly [number, number]>> = { left: [300, 500], up: [800, 575], right: [1300, 500], down: [800, 822], alt: [1300, 500] };
export const near = (x: number, y: number, [cx, cy]: readonly [number, number], w = 150, h = 85): boolean => Math.abs(x - cx) < w && Math.abs(y - cy) < h;

export function shuffled<T>(items: readonly T[], rng: RandomStream): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = rng.int(0, i); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}
export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const clamp01 = (v: number): number => clamp(Number.isFinite(v) ? v : 0, 0, 1);
