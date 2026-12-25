/**
 * The hold-up: a room with nine frightened people in it. Nothing you do here is brave. You walk slowly, you speak
 * quietly, and you try to get everybody, your own mate included, to the end of it without anything happening.
 * No weapon is ever pointed at anybody; if it goes wrong there is a bang at the ceiling, and that is a failure.
 */
import type { RandomStream } from '../../engine/rng';
import type { JobConfig, Report } from './logic';
import { Notes, steer, type Seen } from './pilot';
import { mid, solid, type Pt } from './plan';
import { BRANCH } from './places/branch';
import type { Buttons, Playing } from './sims';
import { BODY, Nav, settle, turnTo } from './space';
import { CREEP, WALK, type SneakEvent } from './sneak';

export type SoulKind = 'cashier' | 'manager' | 'old' | 'mum' | 'child' | 'hero' | 'clerk' | 'mate' | 'late';
/** What somebody is working up to: the button, a rush at you, tears, the door, or falling ill. */
export type Trouble = 'none' | 'button' | 'rush' | 'cry' | 'bolt' | 'ill' | 'snap';
export interface Soul { readonly kind: SoulKind; readonly seed: number; x: number; y: number; home: Pt; dir: number; fear: number; trouble: Trouble; /** 0 to 1: how far along it is. */ dare: number; calmMs: number; stride: number; here: boolean; down: boolean; helped: boolean }
export interface HoldupSim {
  readonly job: JobConfig; readonly rng: RandomStream; ms: number; readonly durationMs: number; act: 1 | 2 | 3; over: boolean; readonly nav: Nav; readonly boxes: readonly (typeof BRANCH.props)[number][];
  you: { x: number; y: number; vx: number; vy: number; dir: number; stride: number; brisk: boolean; sayMs: number; pushMs: number };
  souls: Soul[]; next: number; bag: number; alarm: boolean; alarmAt: number; shot: boolean; car: boolean; rings: { x: number; y: number; r: number; t: number; loud: boolean }[];
  tally: { sure: number; huh: number; calmed: number; fled: number; caught: boolean; safe: boolean; noise: number; ill: 'none' | 'helped' | 'left' };
  events: SneakEvent[];
}
const soul = (kind: SoulKind, seed: number, x: number, y: number, dir = 90): Soul => ({ kind, seed, x, y, home: { x, y }, dir: (dir * Math.PI) / 180, fear: 0.3, trouble: 'none', dare: 0, calmMs: 0, stride: 0, here: true, down: false, helped: false });
export function createHoldup(job: JobConfig, rng: RandomStream): HoldupSim {
  const boxes = BRANCH.props.filter(solid); const all = [...BRANCH.walls, ...boxes];
  return {
    job, rng, ms: 0, durationMs: job.seconds * 1000, act: 1, over: false, nav: new Nav(1600, 900, all), boxes,
    you: { x: 800, y: 640, vx: 0, vy: 0, dir: -Math.PI / 2, stride: 0, brisk: false, sayMs: 0, pushMs: 0 },
    souls: [soul('cashier', 201, 330, 264), soul('cashier', 202, 590, 264), soul('cashier', 203, 900, 264), soul('manager', 204, 1290, 236), soul('old', 205, 330, 590), soul('mum', 206, 560, 440, 270), soul('child', 207, 600, 450, 270), soul('hero', 208, 1060, 480, 200), soul('clerk', 209, 1290, 590, 180), soul('mate', 5, 700, 372, 270)],
    next: Math.min(2600, job.seconds * 45), bag: 0, alarm: false, alarmAt: -1, shot: false, car: false, rings: [], tally: { sure: 0, huh: 0, calmed: 0, fled: 0, caught: false, safe: false, noise: 0, ill: 'none' }, events: [],
  };
}
const emit = (s: HoldupSim, type: SneakEvent['type'], p: Pt, extra: Partial<SneakEvent> = {}): void => { s.events.push({ type, x: p.x, y: p.y, ...extra }); };
/** Near enough for a quiet word; the counter is in between for some of them. */
export const NEAR = 118;
export const wordFor = (s: HoldupSim): number => { let best = -1; let bestD = NEAR; s.souls.forEach((p, i) => { if (!p.here) return; const d = Math.hypot(p.x - s.you.x, p.y - s.you.y) - (p.trouble !== 'none' ? 45 : 0); if (d < bestD) { bestD = d; best = i; } }); return best; };
const TROUBLE: Readonly<Record<SoulKind, Trouble>> = { cashier: 'button', manager: 'button', clerk: 'button', old: 'cry', mum: 'bolt', child: 'cry', hero: 'rush', mate: 'snap', late: 'bolt' };
export const insideDoor = (p: Pt): boolean => p.y < 770;

export function stepHoldup(s: HoldupSim, b: Buttons, ms: number): void {
  if (s.over) return; s.ms += ms; const dt = ms / 1000; const y = s.you; const T = s.durationMs; const hard = s.job.difficulty;
  for (const r of s.rings) r.t += ms; while (s.rings.length && s.rings[0]!.t > 700) s.rings.shift();
  y.sayMs = Math.max(0, y.sayMs - ms); y.pushMs = Math.max(0, y.pushMs - ms);
  if (s.act === 1 && s.ms >= T * 0.36) { s.act = 2; emit(s, 'twist', { x: 800, y: 760 }); const q = soul('late', 210, 800, 812, 270); q.trouble = 'bolt'; q.fear = 0.6; q.home = { x: 900, y: 660 }; s.souls.push(q); emit(s, 'say', q, { who: s.souls.length - 1, text: 'customer' }); }
  if (s.act === 2 && s.ms >= T * 0.68) { s.act = 3; emit(s, 'awake', y); const o = s.souls.find((p) => p.kind === 'old')!; o.trouble = 'ill'; o.dare = 0; o.down = true; o.fear = 1; emit(s, 'say', o, { who: s.souls.indexOf(o), text: 'poorly' }); }
  if (!s.car && s.ms >= T * 0.87) { s.car = true; emit(s, 'last', { x: 800, y: 840 }); }

  if (b.alt) y.brisk = !y.brisk;
  const top = (y.brisk ? WALK * 1.12 : CREEP * 1.55) * (y.sayMs > 300 ? 0.3 : 1); y.vx += (b.mx * top - y.vx) * Math.min(1, dt * 9); y.vy += (b.my * top - y.vy) * Math.min(1, dt * 9);
  const at = settle(y.x + y.vx * dt, y.y + y.vy * dt, BODY, [...BRANCH.walls, ...s.boxes]); y.x = Math.max(24, Math.min(1576, at.x)); y.y = Math.max(140, Math.min(862, at.y)); const speed = Math.hypot(y.vx, y.vy);
  if (speed > 6) { y.dir += turnTo(y.dir, Math.atan2(y.vy, y.vx)) * Math.min(1, dt * 12); const was = Math.floor(y.stride / Math.PI); y.stride += speed * dt * (y.brisk ? 0.066 : 0.08); if (Math.floor(y.stride / Math.PI) !== was) emit(s, 'step', y, { n: y.brisk ? 1 : 0 }); }
  const mate = s.souls.find((p) => p.kind === 'mate')!;
  if (b.whistle) { y.pushMs = 5000; mate.fear = Math.min(1, mate.fear + 0.16); s.rings.push({ x: y.x, y: y.y, r: 330, t: 0, loud: true }); emit(s, 'whistle', y); for (const p of s.souls) if (p !== mate && p.calmMs <= 0) p.fear = Math.min(1, p.fear + 0.1); s.tally.noise += 6; }
  if (b.use && y.sayMs <= 0) {
    const i = wordFor(s); y.sayMs = 560; const p = s.souls[i];
    if (p) {
      y.dir = Math.atan2(p.y - y.y, p.x - y.x); const useful = p.trouble !== 'none' || p.fear > 0.35; emit(s, 'say', y, { who: -1, text: 'calm' }); p.fear = Math.max(0.08, p.fear - (useful ? 0.5 : -0.06)); p.calmMs = useful ? 5200 : p.calmMs;
      if (p.trouble !== 'none') { s.tally.calmed++; emit(s, 'cut', p); if (p.trouble === 'ill') { p.helped = true; s.tally.ill = 'helped'; emit(s, 'say', p, { who: i, text: 'thanks' }); } p.trouble = 'none'; p.dare = 0; } else if (!useful) emit(s, 'say', p, { who: i, text: 'please' });
    }
  }
  // Somebody's nerve starts to go, and it shows long before it is gone.
  s.next -= ms;
  if (s.next <= 0 && s.ms < T * 0.93) { const pool = s.souls.filter((p) => p.here && p.trouble === 'none' && p.calmMs <= 0 && !p.down); const p = pool[Math.floor(s.rng.next() * pool.length)]; if (p) { p.trouble = TROUBLE[p.kind]; p.dare = 0; emit(s, 'huh', p, { who: s.souls.indexOf(p) }); if (p.kind === 'hero') emit(s, 'say', p, { who: s.souls.indexOf(p), text: 'hero' }); if (p.kind === 'mate') emit(s, 'say', p, { who: s.souls.indexOf(p), text: 'mate' }); } s.next = (s.act === 3 ? 4600 : s.act === 2 ? 5400 : 6200) * (1.15 - 0.3 * hard) * (0.8 + 0.4 * s.rng.next()); }
  for (const p of s.souls) stepSoul(s, p, ms, speed);
  const room = s.souls.filter((p) => p.kind !== 'mate' && p.here); const fear = room.reduce((a, p) => a + p.fear, 0) / Math.max(1, room.length);
  if (mate.trouble === 'none' && !s.car && !s.shot) s.bag = Math.min(1.5, s.bag + (ms / (T * 0.8)) * (y.pushMs > 0 ? 1.7 : 1) * (1.25 - fear * 1.1));
  if (s.car) { const m = mid(BRANCH.exit); if (mate.y < 800) walkTo(s, mate, { x: m.x - 40, y: m.y }, 150, dt); }
  if (s.ms >= T) { s.over = true; const out = !insideDoor(y); s.tally.caught = !out || (s.alarm && s.ms - s.alarmAt > T * 0.42 && y.y < 800); s.tally.safe = !s.tally.caught && !s.alarm; if (s.tally.ill === 'none') s.tally.ill = 'left'; emit(s, 'away', y); }
}
function walkTo(s: HoldupSim, p: Soul, to: Pt, v: number, dt: number): number { const n = s.nav.toward(p.x, p.y, to.x, to.y); const dx = n.x - p.x; const dy = n.y - p.y; const d = Math.hypot(dx, dy); if (d > 1) { p.dir += turnTo(p.dir, Math.atan2(dy, dx)) * Math.min(1, dt * 10); p.x += (dx / d) * Math.min(d, v * dt); p.y += (dy / d) * Math.min(d, v * dt); p.stride += v * dt * 0.07; } return Math.hypot(to.x - p.x, to.y - p.y); }
function stepSoul(s: HoldupSim, p: Soul, ms: number, speed: number): void {
  if (!p.here) return; const dt = ms / 1000; const y = s.you; const d = Math.hypot(p.x - y.x, p.y - y.y); p.calmMs = Math.max(0, p.calmMs - ms); const hard = s.job.difficulty;
  // Hurrying frightens people. Standing over them does too, a little.
  const push = (d < 230 && speed > 165 ? 0.3 : 0) + (p.calmMs > 0 ? -0.05 : 0.016 + 0.012 * hard); p.fear = Math.max(0, Math.min(1, p.fear + push * dt));
  if (p.trouble === 'none') { if (p.kind !== 'mate' && Math.hypot(p.home.x - p.x, p.home.y - p.y) > 5) walkTo(s, p, p.home, 60, dt); else if (p.kind !== 'mate' || !s.car) p.dir += turnTo(p.dir, p.kind === 'mate' ? -Math.PI / 2 : Math.atan2(y.y - p.y, y.x - p.x)) * Math.min(1, dt * 3); return; }
  const slow = p.kind === 'cashier' && d < 150 ? 0.35 : 1; const span = p.trouble === 'ill' ? s.durationMs * 0.16 : (p.trouble === 'rush' ? 7600 : p.trouble === 'bolt' ? 8200 : 8600) * (1.2 - 0.35 * hard); p.dare = Math.min(1, p.dare + (ms / span) * slow * (0.8 + p.fear * 0.5));
  if (p.trouble === 'rush' && d < 420) { walkTo(s, p, y, 24 + 66 * p.dare, dt); if (d < 34) p.dare = 1; } else if (p.trouble === 'bolt') walkTo(s, p, { x: 800, y: 850 }, p.kind === 'late' ? 24 : 58, dt);
  if (p.dare < 1) return;
  const who = s.souls.indexOf(p); const kind = p.trouble; p.trouble = 'none'; p.dare = 0; p.calmMs = 5000; for (const q of s.souls) q.fear = Math.min(1, q.fear + 0.14);
  if (kind === 'button') { s.tally.sure++; if (!s.alarm) { s.alarm = true; s.alarmAt = s.ms; emit(s, 'bell', p); } else emit(s, 'sure', p, { who }); }
  else if (kind === 'cry') { emit(s, 'scream', p); s.rings.push({ x: p.x, y: p.y, r: 300, t: 0, loud: true }); for (const q of s.souls) q.fear = Math.min(1, q.fear + 0.12); s.tally.huh++; }
  else if (kind === 'bolt') { if (p.kind === 'late' || p.y > 780) { p.here = false; s.tally.fled++; } s.tally.sure++; emit(s, 'sure', p, { who }); if (!s.alarm && s.tally.fled > 0) { s.alarm = true; s.alarmAt = s.ms; emit(s, 'bell', p); } }
  else if (kind === 'rush') { s.tally.sure++; emit(s, 'grabbed', y); s.bag = Math.max(0, s.bag - 0.22); p.fear = 1; walkTo(s, p, p.home, 1, dt); } else if (kind === 'ill') { s.tally.ill = 'left'; s.tally.sure++; emit(s, 'sure', p, { who }); }
  else if (kind === 'snap' && !s.shot) { s.shot = true; s.tally.sure += 2; emit(s, 'grabbed', p); emit(s, 'bell', p); if (!s.alarm) { s.alarm = true; s.alarmAt = s.ms; } for (const q of s.souls) q.fear = 1; }
}
export class HoldupPlay implements Playing {
  readonly s: HoldupSim; private readonly notes = new Notes(); private go: Pt | null = null; private word = false;
  constructor(job: JobConfig, rng: RandomStream) { this.s = createHoldup(job, rng); }
  get ms(): number { return this.s.ms; } get durationMs(): number { return this.s.durationMs; } get over(): boolean { return this.s.over; } get act(): 1 | 2 | 3 { return this.s.act; }
  take(): SneakEvent[] { const e = this.s.events; this.s.events = []; return e; }
  step(b: Buttons, ms: number): void {
    const s = this.s; let i = b;
    if (b.click) { const { x, y } = b.click; if (Math.hypot(s.you.x - x, s.you.y - 32 - y) < 28) i = { ...b, whistle: true }; else { const p = s.souls.filter((q) => q.here).find((q) => Math.hypot(q.x - x, q.y - 32 - y) < 38); this.go = p ? { x: p.x, y: p.y } : { x, y }; this.word = !!p; if (s.you.brisk !== b.click.brisk) s.you.brisk = b.click.brisk; } }
    if (b.mx || b.my) this.go = null;
    if (this.go) { const g = this.go; if (this.word && Math.hypot(g.x - s.you.x, g.y - s.you.y) < NEAR - 14) { i = { ...i, use: true }; this.go = null; } else { const to = s.nav.toward(s.you.x, s.you.y, g.x, g.y); const dx = to.x - s.you.x; const dy = to.y - s.you.y; const d = Math.hypot(dx, dy); if (d < 8) this.go = null; else i = { ...i, mx: dx / d, my: dy / d }; } }
    stepHoldup(s, i, ms);
  }
  report(): Report { const t = this.s.tally; const got = this.s.you.y > 770 || !this.s.over ? this.s.bag : 0; return { haul: t.calmed > 0 ? got : got * 0.3, unseen: 1 - 0.18 * t.sure - 0.05 * t.huh - (this.s.alarm ? 0.25 : 0) - (t.ill === 'left' ? 0.2 : 0), clean: this.s.over && t.safe, caught: t.caught, spoiled: this.s.shot, tried: t.calmed > 0, loot: got, noise: t.noise + t.sure * 12, spotted: t.sure > 0, alarm: this.s.alarm, hurt: false, extra: { items: Math.round(got * 10), calmed: t.calmed, seen: t.sure, curious: t.huh, grabbed: 0, trophy: 0 } }; }
  observe(now: number): Seen {
    const s = this.s; const y = s.you; const n = this.notes; const out = (d = {}): Seen => ({ warnings: n.list, desired: d }); if (s.over) return out();
    const m = mid(BRANCH.exit); const home = s.nav.walk(y.x, y.y, m.x, m.y); const left = s.durationMs - s.ms; if (left < (home / 100) * 1000 + 2600) { if (insideDoor(y) || y.y < 815) { const to = s.nav.toward(y.x, y.y, m.x, m.y); return out(steer(y, to)); } return out(); }
    let best: Soul | null = null; let bestV = -1e9; for (const p of s.souls) { if (!p.here || p.trouble === 'none') continue; const v = p.dare * 900 - Math.hypot(p.x - y.x, p.y - y.y) * 1.3 + (p.kind === 'mate' ? 420 : p.trouble === 'button' ? 260 : 100); if (v > bestV) { bestV = v; best = p; } }
    if (!best) { const c = { x: 740, y: 480 }; return out(Math.hypot(c.x - y.x, c.y - y.y) > 60 ? steer(y, s.nav.toward(y.x, y.y, c.x, c.y), 14) : {}); }
    if (Math.hypot(best.x - y.x, best.y - y.y) < NEAR - 12 && s.souls[wordFor(s)] === best) { n.raise(now, `word${best.seed}`, 'confirm', 700); return out(); }
    const spot = best.y < 290 && best.x < 1160 ? { x: best.x, y: 352 } : best; return out(steer(y, s.nav.toward(y.x, y.y, spot.x, spot.y)));
  }
}
