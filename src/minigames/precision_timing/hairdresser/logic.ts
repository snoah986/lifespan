/** Hairdresser: cut the lock that is lifted, and take the scissors away when the customer turns to talk. No drawing here. */
import { Cues, answerWindowMs, clamp01, mix, type RulesSetup } from '../logic';
import type { InputState } from '../../kit';

export type Side = 'left' | 'up' | 'right';
export const SIDES: readonly Side[] = ['left', 'up', 'right'];
export type CutKind = Side | 'turn';
interface Planned { readonly atMs: number; readonly kind: CutKind }

export class HairdresserRules {
  readonly cues = new Cues<CutKind>(['left', 'right', 'up', 'confirm', 'down', 'alt']);
  readonly plan: readonly Planned[];
  /** What each lock became, in order, for each part of the head. */
  readonly hair: Record<Side, ('neat' | 'tuft')[]> = { left: [], up: [], right: [] };
  lumps = 0;
  private next = 0;

  constructor(private readonly setup: RulesSetup) {
    const { rng, durationMs } = setup;
    const plan: Planned[] = [];
    let last: CutKind | undefined;
    for (let atMs = 1_600; atMs < durationMs - 1_100; atMs += mix(1_400, 1_000, atMs / durationMs)) {
      let kind: CutKind = plan.length > 1 && last !== 'turn' && rng.next() < 0.25 ? 'turn' : SIDES[Math.floor(rng.next() * 3)]!;
      if (kind === last && rng.next() < 0.6) kind = SIDES[(SIDES.indexOf(kind as Side) + 1) % 3]!;
      plan.push({ atMs, kind });
      last = kind;
    }
    this.plan = plan;
  }

  planned(side: Side): number { return this.plan.filter((p) => p.kind === side).length; }

  step(input: InputState, nowMs: number): { kind: CutKind; good: boolean } | 'stray' | undefined {
    const due = this.plan[this.next];
    if (due && !this.cues.current && nowMs >= due.atMs) {
      this.next++;
      this.cues.raise(due.kind, due.kind === 'turn' ? 'confirm' : due.kind, nowMs, answerWindowMs(this.setup.difficulty));
    }
    const strays = this.cues.strays;
    const closed = this.cues.read(input, nowMs);
    if (!closed) return this.cues.strays > strays ? 'stray' : undefined;
    const good = closed.end === 'right';
    if (closed.cue.kind === 'turn') { if (!good) this.lumps++; } else this.hair[closed.cue.kind].push(good ? 'neat' : 'tuft');
    return { kind: closed.cue.kind, good };
  }

  get tufts(): number { return SIDES.reduce((n, s) => n + this.hair[s].filter((h) => h === 'tuft').length, 0); }
  score(): number { return clamp01(Object.values(this.cues.worth).reduce((n, w) => n + w, 0) / Math.max(1, this.plan.length) - this.cues.penalty); }
}
