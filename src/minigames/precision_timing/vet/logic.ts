/** Vet: hold a wriggling animal still, work the splinter out while it is calm, and stop to stroke it when its ears go back. */
import { Cues, answerWindowMs, between, clamp, clamp01, type Desired, type RulesSetup } from '../logic';
import type { InputState } from '../../kit';

export type Animal = 'big_dog' | 'small_dog' | 'cat';
export type VetCue = 'calm' | 'ears';
const LEAN_MS = 420;

export class VetRules {
  readonly cues = new Cues<VetCue>(['confirm', 'alt']);
  readonly animal: Animal;
  readonly plan: readonly { readonly atMs: number; readonly kind: VetCue }[];
  /** Where it stands on the table, -1 to 1; which way it leans, and whether it has started to pull. */
  at = 0;
  leaning: -1 | 0 | 1 = 0;
  pulling = false;
  holding: -1 | 0 | 1 = 0;
  /** 0 offended … 1 adoring. */
  trust = 0.6;
  snappedAtMs = -9_999;
  strokedAtMs = -9_999;
  tuggedAtMs = -9_999;
  private next = 0;
  private turnAtMs = 1_000;
  private leanedAtMs = 0;
  private pullMs = 0;
  private steadyMs = 0;

  constructor(private readonly setup: RulesSetup) {
    const { rng, durationMs } = setup;
    this.animal = (['big_dog', 'small_dog', 'cat'] as const)[Math.min(2, Math.floor(rng.next() * 3))]!;
    const plan: { atMs: number; kind: VetCue }[] = [];
    for (let atMs = 1_800; atMs < durationMs - 1_200; atMs += between(rng, 1_700, 2_300)) plan.push({ atMs, kind: plan.length % 5 === 1 || plan.length % 5 === 4 ? 'ears' : 'calm' });
    this.plan = plan;
  }

  desired(): Desired { return this.leaning === 1 ? { left: true } : this.leaning === -1 ? { right: true } : {}; }

  step(input: InputState, stepMs: number, nowMs: number): VetCue | 'snap' | 'fumble' | 'stray' | undefined {
    const { rng, difficulty } = this.setup;
    if (nowMs >= this.turnAtMs) {
      this.turnAtMs = nowMs + between(rng, 1_500, 3_000);
      this.leaning = this.leaning === 0 ? (rng.next() < 0.5 ? -1 : 1) : rng.next() < 0.75 ? (this.leaning === 1 ? -1 : 1) : this.leaning;
      this.leanedAtMs = nowMs;
    }
    this.pulling = this.leaning !== 0 && nowMs - this.leanedAtMs >= LEAN_MS;
    this.holding = input.held('left') === input.held('right') ? 0 : input.held('left') ? -1 : 1;
    const speed = (this.animal === 'cat' ? 0.95 : 0.7) * (0.8 + difficulty * 0.5);
    const against = this.holding !== 0 && this.holding === -this.leaning;
    // Held the right way it comes gently back to the middle. Let go, or pushed the way it wants to go, and it goes.
    const go = against ? -this.at * 2.4 : (this.pulling ? this.leaning * speed : 0) + this.holding * 0.6;
    this.at = clamp(this.at + go * (stepMs / 1000), -1, 1);
    if (this.pulling) {
      this.pullMs += stepMs;
      if (against && Math.abs(this.at) < 0.5) this.steadyMs += stepMs;
    }

    const due = this.plan[this.next];
    if (due && !this.cues.current && nowMs >= due.atMs) { this.next++; this.cues.raise(due.kind, due.kind === 'calm' ? 'confirm' : 'alt', nowMs, answerWindowMs(difficulty)); }
    const strays = this.cues.strays;
    const closed = this.cues.read(input, nowMs);
    if (!closed) return this.cues.strays > strays ? 'stray' : undefined;
    const { kind } = closed.cue;
    if (closed.end === 'right') {
      this.done[kind]++;
      this.trust = clamp01(this.trust + (kind === 'ears' ? 0.14 : 0.04));
      if (kind === 'ears') this.strokedAtMs = nowMs; else this.tuggedAtMs = nowMs;
      return kind;
    }
    if (kind === 'ears') { this.snappedAtMs = nowMs; this.trust = clamp01(this.trust - 0.24); return 'snap'; }
    this.trust = clamp01(this.trust - 0.08);
    return 'fumble';
  }

  readonly done: Record<VetCue, number> = { calm: 0, ears: 0 };
  private of(kind: VetCue, amount: number): number { return amount / Math.max(1, this.plan.filter((p) => p.kind === kind).length); }
  /** How far out the splinter is, 0 to 1. Four good goes in five are enough. */
  get splinter(): number { return clamp01(this.of('calm', this.done.calm) / 0.8); }
  get steady(): number { return this.pullMs > 0 ? clamp01(this.steadyMs / Math.max(this.pullMs, this.setup.durationMs * 0.5)) : 0; }
  score(): number { return clamp01(0.5 * this.of('calm', this.cues.worth.calm ?? 0) + 0.3 * this.of('ears', this.cues.worth.ears ?? 0) + 0.2 * this.steady - this.cues.penalty); }
}
