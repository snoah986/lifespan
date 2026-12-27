/** What the shell needs from a job, whichever way it plays. */
import type { RandomStream } from '../../engine/rng';
import type { JobConfig, Report } from './logic';
import { Pilot, type Seen } from './pilot';
import { hides, within } from './plan';
import { createSneak, focusOf, hidden, step, you, type Focus, type Sneak, type SneakEvent, type SneakInput } from './sneak';

export interface Buttons extends SneakInput {
  /** Let go of confirm this step. */ readonly done?: boolean;
  readonly click?: { readonly x: number; readonly y: number; readonly brisk: boolean };
  /** Where the pointer is, while it is the pointer that is being used. */
  readonly hover?: { readonly x: number; readonly y: number };
}
export interface Playing {
  readonly ms: number; readonly durationMs: number; readonly over: boolean; readonly act: 1 | 2 | 3;
  step(b: Buttons, ms: number): void;
  /** What happened since last asked. */
  take(): SneakEvent[];
  observe(now: number): Seen;
  report(): Report;
}
/** Where the close picture of the lock sits: on the other side of the room from you. */
export const lockAt = (s: Sneak): { x: number; y: number } => ({ x: you(s).x < 800 ? 1200 : 400, y: 470 });

export class SneakPlay implements Playing {
  readonly s: Sneak; readonly pilot = new Pilot(); private want: Focus | null = null;
  constructor(private readonly job: JobConfig, rng: RandomStream) {
    const plan = job.venue.plan!; const mode = job.mode === 'crew' || job.mode === 'lift' || job.mode === 'wall' ? job.mode : 'house';
    this.s = createSneak({ plan, mode, seconds: job.seconds, difficulty: job.difficulty, feet: job.feet, hands: job.hands, nerve: job.nerve, target: job.target, alarmBells: job.venue.bells === true }, rng);
  }
  get ms(): number { return this.s.ms; } get durationMs(): number { return this.s.durationMs; } get over(): boolean { return this.s.over; } get act(): 1 | 2 | 3 { return this.s.act; }
  take(): SneakEvent[] { const e = this.s.events; this.s.events = []; return e; }
  step(b: Buttons, ms: number): void { step(this.s, b.click || b.hover || this.s.goto ? this.mouse(b) : b, ms); }
  observe(now: number): Seen { return this.pilot.observe(this.s, now); }
  /** The mouse: click a place to creep there, twice to hurry, a thing to use it, yourself to whistle, your mate to swap. */
  private mouse(b: Buttons): SneakInput {
    const s = this.s; const t = you(s); const out = { mx: b.mx, my: b.my, use: b.use, alt: b.alt, whistle: b.whistle, swap: b.swap };
    if (s.lock) { const p = lockAt(s); if (b.click) { if (Math.abs(b.click.x - p.x) < 210 && Math.abs(b.click.y - p.y) < 200) out.use = true; else out.alt = true; } else if (b.hover && !b.mx && Math.abs(b.hover.y - p.y) < 220) { const dx = b.hover.x - p.x; if (Math.abs(dx) > 30 && Math.abs(dx) < 330) out.mx = Math.sign(dx); } return out; }
    if (b.click) {
      const { x, y, brisk } = b.click; this.want = null;
      const mate = s.thieves.length > 1 ? s.thieves[1 - s.me]! : null;
      if (mate && Math.hypot(mate.x - x, mate.y - 32 - y) < 34) { out.swap = true; return out; }
      if (hidden(t) || t.lever >= 0) { out.use = true; return out; }
      if (Math.hypot(t.x - x, t.y - 32 - y) < 26) { out.whistle = true; return out; }
      const f = this.thingAt(x, y); this.want = f?.f ?? null; s.goto = { x: f?.x ?? x, y: f?.y ?? y, use: f !== null, since: s.ms }; if (t.creep === brisk && t.weight >= 0) t.creep = !brisk;
    }
    if (b.mx || b.my) { s.goto = null; return out; }
    const g = s.goto; if (!g || t.busyMs > 0) return out;
    if (g.use && this.want) { const f = focusOf(s, t); if (f && f.kind === this.want.kind && ('i' in f ? f.i : -1) === ('i' in this.want ? this.want.i : -1)) { out.use = true; s.goto = null; return out; } }
    const to = s.navYou.toward(t.x, t.y, g.x, g.y); const dx = to.x - t.x; const dy = to.y - t.y; const d = Math.hypot(dx, dy);
    if (d < 7 || s.ms - g.since > 14000) { s.goto = null; return out; }
    out.mx = dx / d; out.my = dy / d; return out;
  }
  private thingAt(x: number, y: number): { f: Focus; x: number; y: number } | null {
    const s = this.s; let best: { f: Focus; x: number; y: number } | null = null; let bestD = 34; const offer = (f: Focus, px: number, py: number, z: number): void => { const d = Math.hypot(px - x, py - z - y); if (d < bestD) { bestD = d; best = { f, x: px, y: py }; } };
    s.watchers.forEach((w, i) => { if (w.def.kind === 'dog') offer({ kind: 'dog', i }, w.x, w.y, 18); if (w.def.cart) offer({ kind: 'cart', i }, w.x + Math.cos(w.dir) * 44, w.y + Math.sin(w.dir) * 30, 20); });
    s.piles.forEach((p, i) => { if (p.left > 0) offer({ kind: 'loot', i }, p.x, p.y, p.def.z + 8); }); s.doors.forEach((d, i) => { if (d.locked && d.def.locked) offer({ kind: 'door', i }, d.def.x + d.def.w / 2, d.def.y + d.def.h / 2, 20); });
    s.plan.levers.forEach((l, i) => offer({ kind: 'lever', i }, l.x, l.y, 24)); if (s.plan.alarm && s.fuse > 0) offer({ kind: 'alarm' }, s.plan.alarm.x, s.plan.alarm.y, 40);
    if (!best) s.plan.props.forEach((p, i) => { if ((hides(p) || p.kind === 'cart') && within({ x: p.x, y: p.y - p.tall, w: p.w, h: p.h + p.tall }, x, y)) best = { f: { kind: 'hide', i }, x: p.x + p.w / 2, y: p.y + p.h / 2 }; });
    return best;
  }
  report(): Report {
    const t = this.s.tally; const haul = t.banked / this.job.target; const long = Math.max(0.5, Math.min(1, 75 / this.job.seconds)); // a long night has more looks in it
    return {
      haul, unseen: 1 - long * (0.27 * t.sure + 0.05 * t.huh + 0.12 * t.grabs) - 0.2 * (t.alarm ? 1 : 0), clean: this.s.over && t.away, caught: t.caught, tried: t.items > 0,
      noise: t.noise, spotted: t.sure > 0, alarm: t.alarm, hurt: t.hurt, extra: { items: t.items, trophy: t.trophy ? 1 : 0, grabbed: t.grabs, curious: t.huh, seen: t.sure },
    };
  }
}
