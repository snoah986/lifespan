/**
 * Steady hands: the scene contract. The shell (game.ts) owns the canvas, loop, buttons, pause, sound and result; a scene owns one
 * job. Scenes draw in a 1920 × 1080 design space that the shell scales to the window, and never listen for input themselves.
 */
import type { RandomStream } from '../../engine/rng';
import type { BotWarning, InputState, KitPalette, SoundBoard } from '../kit';
import type { MinigameAction } from '../types';

export const DESIGN = { w: 1920, h: 1080 } as const;
export const STRAY_COST = 0.03;

export type JobKey = 'carpenter' | 'hairdresser' | 'vet';
export type Desired = Partial<Record<MinigameAction, boolean>>;

/** What the rules need. Everything here is fixed for the session. */
export interface RulesSetup {
  readonly rng: RandomStream;
  readonly difficulty: number;
  readonly durationMs: number;
}

export interface SceneSetup extends RulesSetup {
  readonly year: number;
  readonly palette: KitPalette;
  readonly sound: SoundBoard;
}

export interface SceneView {
  readonly elapsedMs: number;
  /** Milliseconds into the ending picture; undefined while playing. */
  readonly endingMs?: number;
  /** 1 while the opening prompt shows, fading to 0 by 6.5 s. */
  readonly helpAlpha: number;
}

export interface Scene {
  readonly warnings: readonly BotWarning[];
  desired(): Desired;
  step(input: InputState, stepMs: number, elapsedMs: number): void;
  /** Keeps dust, hair and tails moving in the ending picture, when the rules have stopped. */
  settle(stepMs: number): void;
  draw(ctx: CanvasRenderingContext2D, view: SceneView): void;
  score(): number;
  metrics(): Record<string, number>;
  incidents(): string[];
  /** Which button a click at this design-space point stands for. */
  pointerAction(x: number, y: number): MinigameAction;
}

export const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));
export const clamp01 = (n: number): number => clamp(n, 0, 1);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (t: number): number => { const c = clamp01(t); return c * c * (3 - 2 * c); };
export const between = (rng: RandomStream, low: number, high: number): number => low + rng.next() * (high - low);

/** Time to answer a warning: 900 ms when easy, 500 ms when hard. */
export const answerWindowMs = (difficulty: number): number => mix(900, 500, clamp01(difficulty));

export type CueEnd = 'right' | 'wrong' | 'missed';
export interface Cue<K extends string> { readonly id: number; readonly kind: K; readonly action: MinigameAction; readonly atMs: number; readonly untilMs: number }

/** One warning on screen at a time, a record of all of them, and a count of presses that answered nothing. */
export class Cues<K extends string> {
  readonly warnings: BotWarning[] = [];
  current: Cue<K> | undefined;
  strays = 0;
  /** Right answers, each worth 1 when quick and falling to 0.4 when it was nearly too late. */
  readonly worth: Partial<Record<K, number>> = {};
  readonly counts: Record<CueEnd, number> = { right: 0, wrong: 0, missed: 0 };

  constructor(private readonly buttons: readonly MinigameAction[]) {}

  raise(kind: K, action: MinigameAction, atMs: number, windowMs: number): Cue<K> {
    const cue = { id: this.warnings.length, kind, action, atMs, untilMs: atMs + windowMs };
    this.current = cue;
    this.warnings.push({ id: `${kind}-${cue.id}`, atMs, action, alternatives: this.buttons.filter((b) => b !== action) });
    return cue;
  }

  /** Reads this step's presses. Returns the cue that just closed, if one did. */
  read(input: Pick<InputState, 'wasPressed'>, nowMs: number): { cue: Cue<K>; end: CueEnd } | undefined {
    const pressed = this.buttons.find((b) => input.wasPressed(b));
    const cue = this.current;
    if (!cue) { if (pressed) this.strays++; return undefined; }
    const end: CueEnd | undefined = pressed ? (pressed === cue.action ? 'right' : 'wrong') : nowMs >= cue.untilMs ? 'missed' : undefined;
    if (!end) return undefined;
    this.current = undefined;
    this.counts[end]++;
    if (end === 'right') this.worth[cue.kind] = (this.worth[cue.kind] ?? 0) + mix(1, 0.4, clamp01(((nowMs - cue.atMs) / (cue.untilMs - cue.atMs) - 0.3) / 0.6));
    return { cue, end };
  }

  get penalty(): number { return this.strays * STRAY_COST; }
}
