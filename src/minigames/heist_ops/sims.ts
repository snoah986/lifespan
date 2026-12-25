/** What the shell needs from a job, whichever way it plays. */
import type { RandomStream } from '../../engine/rng';
import type { JobConfig, Report } from './logic';
import { Pilot, type Seen } from './pilot';
import { createSneak, step, type Sneak, type SneakInput } from './sneak';

export interface Buttons extends SneakInput { /** Let go of confirm this step. */ readonly done?: boolean }
export interface Playing {
  readonly ms: number; readonly durationMs: number; readonly over: boolean; readonly act: 1 | 2 | 3;
  step(b: Buttons, ms: number): void;
  observe(now: number): Seen;
  report(): Report;
}
export class SneakPlay implements Playing {
  readonly s: Sneak; readonly pilot = new Pilot();
  constructor(private readonly job: JobConfig, rng: RandomStream) {
    const plan = job.venue.plan!; const mode = job.mode === 'crew' || job.mode === 'lift' || job.mode === 'wall' ? job.mode : 'house';
    this.s = createSneak({ plan, mode, seconds: job.seconds, difficulty: job.difficulty, feet: job.feet, hands: job.hands, nerve: job.nerve, target: job.target, alarmBells: job.venue.bells === true }, rng);
  }
  get ms(): number { return this.s.ms; } get durationMs(): number { return this.s.durationMs; } get over(): boolean { return this.s.over; } get act(): 1 | 2 | 3 { return this.s.act; }
  step(b: Buttons, ms: number): void { step(this.s, b, ms); }
  observe(now: number): Seen { return this.pilot.observe(this.s, now); }
  report(): Report {
    const t = this.s.tally; const haul = t.banked / this.job.target;
    return {
      haul, unseen: 1 - 0.27 * t.sure - 0.05 * t.huh - 0.2 * (t.alarm ? 1 : 0) - 0.12 * t.grabs, clean: this.s.over && t.away, caught: t.caught, tried: t.items > 0,
      loot: haul, noise: t.noise, spotted: t.sure > 0, alarm: t.alarm, hurt: t.hurt, extra: { items: t.items, trophy: t.trophy ? 1 : 0, grabbed: t.grabs, curious: t.huh, seen: t.sure },
    };
  }
}
