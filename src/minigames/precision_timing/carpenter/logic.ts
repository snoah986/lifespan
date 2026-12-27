/** Carpenter: keep the saw on a pencil line while the grain pulls it, and ease off at the knots. No drawing here. */
import { Cues, answerWindowMs, between, clamp, clamp01, type Desired, type RulesSetup } from '../logic';
import type { InputState } from '../../kit';

/** Design pixels of wood fed past the blade each second. */
export const FEED = 135;
/** Dead on the line counts in full; this far off it counts for nothing. */
export const ON_LINE = 14;
const STEER = 95;
const STEERED_WITHIN_MS = 2_000;

export interface Knot { readonly at: number; readonly size: number; state: 'ahead' | 'eased' | 'split'; readonly crack: number }
export interface CutPoint { readonly at: number; readonly y: number }

export class CarpenterRules {
  readonly cues = new Cues<'knot'>(['confirm']);
  readonly knots: Knot[] = [];
  readonly cut: CutPoint[] = [];
  /** How far along the board the blade is, and how far off the line (down is positive). */
  at = 0;
  off = 0;
  /** Which way the grain is pulling, and how hard, in design pixels a second. */
  pull = 0;
  steering: -1 | 0 | 1 = 0;
  easedAtMs = -9_999;
  jumpedAtMs = -9_999;
  private goodMs = 0;
  private pullUntilMs = 1_200;
  private steeredAtMs = -9_999;
  private readonly waves: readonly { readonly size: number; readonly length: number; readonly phase: number }[];

  constructor(private readonly setup: RulesSetup) {
    const { rng, durationMs } = setup;
    this.waves = [between(rng, 60, 85), between(rng, 26, 40), between(rng, 10, 18)].map((size, i) => ({ size, length: between(rng, 900, 1_250) / (i + 1), phase: rng.next() * Math.PI * 2 }));
    const end = (durationMs / 1000) * FEED;
    for (let at = FEED * 3.4; at < end - FEED * 1.2; at += FEED * between(rng, 3.4, 4.6)) this.knots.push({ at, size: between(rng, 24, 38), state: 'ahead', crack: rng.next() < 0.5 ? -1 : 1 });
  }

  /** The pencil line's height above or below the middle of the board. */
  line(at: number): number { return this.waves.reduce((y, w) => y + Math.sin((at / w.length) * Math.PI * 2 + w.phase) * w.size, 0); }

  desired(): Desired { return this.off > 6 ? { up: true } : this.off < -6 ? { down: true } : {}; }

  step(input: InputState, stepMs: number, nowMs: number): 'eased' | 'jumped' | 'stray' | undefined {
    const { rng, difficulty } = this.setup;
    const sec = stepMs / 1000;
    if (nowMs >= this.pullUntilMs) {
      this.pullUntilMs = nowMs + between(rng, 2_000, 4_000);
      const was = Math.sign(this.pull) || (rng.next() < 0.5 ? -1 : 1);
      this.pull = (rng.next() < 0.7 ? -was : was) * between(rng, 22, 36) * (0.8 + difficulty * 0.5);
    }
    this.steering = input.held('up') === input.held('down') ? 0 : input.held('up') ? -1 : 1;
    if (this.steering) this.steeredAtMs = nowMs;
    this.off = clamp(this.off + (this.pull + this.steering * STEER) * sec, -150, 150);
    this.at += FEED * sec;
    if (nowMs - this.steeredAtMs <= STEERED_WITHIN_MS) this.goodMs += stepMs * clamp01((ON_LINE - Math.abs(this.off)) / (ON_LINE - 4));

    const next = this.knots.find((k) => k.state === 'ahead');
    const lead = answerWindowMs(difficulty);
    if (next && !this.cues.current && ((next.at - this.at) / FEED) * 1000 <= lead) this.cues.raise('knot', 'confirm', nowMs, lead);
    const strays = this.cues.strays;
    const closed = this.cues.read(input, nowMs);
    if (closed && next) {
      next.state = closed.end === 'right' ? 'eased' : 'split';
      if (closed.end === 'right') this.easedAtMs = nowMs;
      else { this.jumpedAtMs = nowMs; this.off = clamp(this.off + next.crack * 28, -150, 150); }
    }
    const last = this.cut[this.cut.length - 1];
    if (!last || this.at - last.at >= 7) this.cut.push({ at: this.at, y: this.line(this.at) + this.off });
    return closed ? (closed.end === 'right' ? 'eased' : 'jumped') : this.cues.strays > strays ? 'stray' : undefined;
  }

  get onLine(): number { return clamp01(this.goodMs / this.setup.durationMs); }
  get knotsEased(): number { return this.knots.length ? this.cues.counts.right / this.knots.length : 0; }
  score(): number { return clamp01(0.6 * this.onLine + 0.4 * ((this.cues.worth.knot ?? 0) / Math.max(1, this.knots.length)) - this.cues.penalty); }
}
