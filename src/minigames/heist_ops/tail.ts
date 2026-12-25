/**
 * The tail: one street, somebody walking home, and you behind them. Keep back, look ordinary when they turn round,
 * choose the dark stretch, and then live with it: the street comes after you. Nobody is struck, and there is no weapon.
 */
import type { RandomStream } from '../../engine/rng';
import type { JobConfig, Report } from './logic';
import { Notes, steer, type Seen } from './pilot';
import type { Pt } from './plan';
import type { Buttons, Playing } from './sims';
import { CREEP, WALK, type SneakEvent } from './sneak';

export const KERB = 646; export const FRONT = 432;
export type MarkMood = 'walk' | 'tell' | 'look' | 'robbed' | 'home';
export interface Walker2 { x: number; y: number; vx: number; pace: number; dir: number; stride: number; seed: number; hero: boolean }
export interface Bins extends Pt { readonly i: number }
export interface TailSim {
  readonly job: JobConfig; readonly rng: RandomStream; ms: number; readonly durationMs: number; act: 1 | 2 | 3; over: boolean;
  readonly width: number; /** The middle of the picture. */ cam: number; readonly alleys: readonly number[]; readonly from: number; readonly door: number;
  readonly dark: readonly (readonly [number, number])[]; readonly nooks: readonly number[]; readonly litter: readonly (Pt & { r: number; kind: 'bin' | 'crate' | 'pram' })[];
  you: { x: number; y: number; vx: number; vy: number; dir: number; stride: number; creep: boolean; hide: number; paperMs: number; downMs: number; graceMs: number; trip: number };
  mark: { x: number; y: number; dir: number; stride: number; mood: MarkMood; t: number; next: number; fear: number; seed: number };
  law: { x: number; y: number; dir: number; stride: number; on: boolean; meter: number; mode: 'stroll' | 'chase' | 'search'; t: number; spot: number; lost: number; seen: number };
  walkers: Walker2[]; crowdHot: number;
  /** 0 nothing, up to 1 for a purse taken without a scene. */
  got: number; alley: number; bins: Bins[]; robbedAt: number;
  tally: { sure: number; huh: number; grabs: number; noise: number; lost: number; hurt: boolean; caught: boolean; safe: boolean };
  events: SneakEvent[];
}
export function createTail(job: JobConfig, rng: RandomStream): TailSim {
  const from = 640; const run = Math.max(1300, job.seconds * 0.64 * 80); const width = from + run + 1300; const at = (f: number): number => from + run * f;
  const alleys: number[] = []; for (let x = 480; x < width - 300; x += 1240) alleys.push(x);
  const nooks: number[] = []; for (let x = 155; x < width - 60; x += 310) if (alleys.every((a) => Math.abs(a - x) > 280)) nooks.push(x);
  const litter = Array.from({ length: Math.floor(width / 330) }, (_, i) => ({ x: 480 + i * 330 + rng.next() * 140, y: 492 + rng.next() * 130, r: 17, kind: (['bin', 'crate', 'pram'] as const)[i % 3]! }));
  return {
    job, rng, ms: 0, durationMs: job.seconds * 1000, act: 1, over: false, width, cam: 800, alleys, from, door: from + run, dark: [[at(0.56), at(0.72)], [at(0.8), at(0.95)]], nooks, litter,
    you: { x: from - 330, y: 560, vx: 0, vy: 0, dir: 0, stride: 0, creep: false, hide: -1, paperMs: 0, downMs: 0, graceMs: 0, trip: 0 },
    mark: { x: from, y: 560, dir: 0, stride: 0, mood: 'walk', t: 0, next: 2600 + rng.next() * 1500, fear: 0, seed: 7 + Math.floor(rng.next() * 90) },
    law: { x: from - 1000, y: 520, dir: 0, stride: 0, on: false, meter: 0, mode: 'stroll', t: 0, spot: 0, lost: 0, seen: -9999 },
    walkers: Array.from({ length: 5 + Math.floor(width / 1100) }, (_, i) => { const right = i % 2 === 0; return { x: 200 + rng.next() * (width - 400), y: 470 + rng.next() * 150, vx: 0, pace: 46 + rng.next() * 30, dir: right ? 0 : Math.PI, stride: rng.next() * 6, seed: 300 + i, hero: false }; }), crowdHot: 0,
    got: 0, alley: -1, bins: [], robbedAt: -1, tally: { sure: 0, huh: 0, grabs: 0, noise: 0, lost: 0, hurt: false, caught: false, safe: false }, events: [],
  };
}
const emit = (s: TailSim, type: SneakEvent['type'], p: Pt, extra: Partial<SneakEvent> = {}): void => { s.events.push({ type, x: p.x, y: p.y, ...extra }); };
export const inDark = (s: TailSim, x: number): boolean => s.dark.some(([a, b]) => x > a && x < b);
export const inAlley = (s: TailSim, p: Pt): boolean => s.alley > 0 && Math.abs(p.x - s.alley) < 235 && p.y < FRONT + 6;
const nookNear = (s: TailSim): number => s.nooks.findIndex((x) => Math.abs(x - s.you.x) < 46 && s.you.y < 520 );
const binNear = (s: TailSim): number => s.bins.findIndex((b) => Math.hypot(b.x - s.you.x, b.y - s.you.y) < 58);
export const reachMark = (s: TailSim): boolean => s.mark.mood !== 'robbed' && s.mark.mood !== 'home' && Math.hypot(s.mark.x - s.you.x, s.mark.y - s.you.y) < 50;

export const binsIn = (alley: number): Bins[] => [-150, 10, 160].map((d, i) => ({ x: alley + d, y: 330 - (i % 2) * 70, i }));
/** The nearest court to run into; behind you rather than past the person you robbed. */
function pickAlley(s: TailSim): void { const far = (a: number): number => Math.abs(a - s.you.x) + (a > s.you.x ? 260 : 0); const best = s.alleys.reduce((a, b) => (far(b) < far(a) ? b : a)); if (s.alley < 0 || Math.abs(best - s.you.x) + 200 < Math.abs(s.alley - s.you.x)) { s.alley = best; s.bins = binsIn(best); } }
/** The moment itself. It is over in a second, and it is not a small thing to the person it happens to. */
function snatch(s: TailSim): void {
  const m = s.mark; const near = s.law.on && Math.abs(s.law.x - s.you.x) < 430; const quiet = inDark(s, m.x) && !near && m.fear < 0.6 && m.mood !== 'look';
  s.got = quiet ? 1 : 0.55; m.mood = 'robbed'; m.t = 0; m.dir = Math.PI; s.robbedAt = s.ms; s.law.seen = s.ms; if (!quiet) { s.tally.sure++; emit(s, 'sure', m, { who: 0 }); }
  emit(s, 'take', m, { n: 4 }); emit(s, 'say', m, { who: 0, text: 'purse' }); s.tally.noise += 30;
  pickAlley(s);
  s.law.on = true; if (Math.abs(s.law.x - s.you.x) < 500 || s.law.x > s.you.x) s.law.x = s.you.x + 520; s.law.mode = 'chase'; s.law.t = 0; s.law.lost = 0;
  let hero = s.walkers[0]!; for (const w of s.walkers) if (Math.abs(w.x - s.you.x - 260) < Math.abs(hero.x - s.you.x - 260)) hero = w; hero.hero = true; hero.x = Math.max(hero.x, s.you.x + 230); s.crowdHot = 6500;
}
function nab(s: TailSim, by: Pt): void { const y = s.you; s.tally.grabs++; s.tally.lost++; y.downMs = 480; y.graceMs = 2600; y.hide = -1; if (s.act === 3 && s.tally.grabs > 1) s.tally.hurt = true; s.got = Math.max(0, s.got - 0.4); emit(s, 'grabbed', by); if (s.ms > s.durationMs * 0.93) s.tally.caught = true; }

export function stepTail(s: TailSim, b: Buttons, ms: number): void {
  if (s.over) return; s.ms += ms; const dt = ms / 1000; const y = s.you; const m = s.mark; const l = s.law;
  y.downMs = Math.max(0, y.downMs - ms); y.graceMs = Math.max(0, y.graceMs - ms); y.paperMs = Math.max(0, y.paperMs - ms); y.trip = Math.max(0, y.trip - ms);
  if (s.act === 1 && s.ms > s.durationMs * 0.36) { s.act = 2; emit(s, 'twist', y); if (!l.on) { l.on = true; l.x = y.x - Math.max(620, 620 + (60 - s.job.seconds) * 20); l.y = 520; } }
  if (s.act === 2 && s.ms > s.durationMs * 0.72) { s.act = 3; emit(s, 'awake', y); }
  // You.
  const push = Math.hypot(b.mx, b.my) > 0.1;
  if (b.alt && y.downMs <= 0) { if (s.robbedAt < 0) { y.paperMs = 2100; y.vx = 0; y.vy = 0; emit(s, 'hide', y); } else y.creep = !y.creep; }
  if (b.whistle) { s.tally.noise += 8; emit(s, 'whistle', y); if (s.robbedAt < 0) { m.fear = Math.min(1, m.fear + 0.3); m.next = Math.min(m.next, 100); } }
  if (b.use && y.downMs <= 0) {
    if (y.hide >= 0) { y.hide = -1; emit(s, 'unhide', y); } else if (reachMark(s)) snatch(s);
    else { const n = nookNear(s); const k = binNear(s); if (s.robbedAt >= 0 && k >= 0) { y.hide = 100 + k; y.x = s.bins[k]!.x; y.y = s.bins[k]!.y - 16; emit(s, 'hide', y); } else if (n >= 0) { y.hide = n; y.x = s.nooks[n]!; y.y = FRONT + 4; emit(s, 'hide', y); } }
  }
  if (y.hide >= 0 && push && !b.use) y.hide = -1;
  if (y.hide >= 0 || y.downMs > 0 || y.paperMs > 0) { y.vx = 0; y.vy = 0; } else {
    const hot = s.robbedAt >= 0; const top = (y.creep ? CREEP : hot ? WALK * 1.16 : WALK) * (y.trip > 0 ? 0.45 : 1) * (s.tally.hurt ? 0.8 : 1); y.vx += (b.mx * top - y.vx) * Math.min(1, dt * 9); y.vy += (b.my * top - y.vy) * Math.min(1, dt * 9); let nx = y.x + y.vx * dt; let ny = y.y + y.vy * dt;
    for (const o of [...s.litter, ...s.bins.map((q) => ({ ...q, r: 20 }))]) { const dx = nx - o.x; const dy = ny - o.y; const d = Math.hypot(dx, dy); if (d < o.r + 11 && d > 0) { nx = o.x + (dx / d) * (o.r + 11); ny = o.y + (dy / d) * (o.r + 11); if (hot && Math.hypot(y.vx, y.vy) > 120 && y.trip <= 0) { y.trip = 380; s.tally.noise += 3; emit(s, 'creak', o); } } }
    const court = s.alleys.find((a) => Math.abs(y.x - a) < 230) ?? -999; if (ny < FRONT + 14 && Math.abs(nx - court) >= 230) ny = FRONT + 14; if (y.y < FRONT + 6 && court > 0) nx = Math.max(court - 222, Math.min(court + 222, nx)); if (hot && y.y > FRONT + 6 && s.law.mode === 'chase') pickAlley(s); y.x = Math.max(60, Math.min(s.width - 60, nx)); y.y = Math.max(230, Math.min(800, ny));
    const sp = Math.hypot(y.vx, y.vy); if (sp > 5) y.dir = Math.atan2(y.vy, y.vx); const was = Math.floor(y.stride / Math.PI); y.stride += sp * dt * 0.066; if (Math.floor(y.stride / Math.PI) !== was) { emit(s, 'step', y, { n: y.creep ? 0 : 1 }); if (s.robbedAt < 0 && Math.abs(m.x - y.x) < 175 && !y.creep) m.fear = Math.min(1, m.fear + (inDark(s, m.x) ? 0.035 : 0.075)); }
  }
  stepMark(s, ms); stepLaw(s, ms); stepStreet(s, ms);
  const want = s.robbedAt >= 0 ? y.x + (y.vx < -60 ? -160 : 0) : y.x + Math.min(330, Math.max(0, (m.x - y.x) * 0.6)); s.cam += (Math.max(800, Math.min(s.width - 800, want)) - s.cam) * Math.min(1, dt * 2.6);
  if (s.ms >= s.durationMs) { s.over = true; const near = (l.on && l.mode === 'chase' && Math.hypot(l.x - y.x, l.y - y.y) < 170 && y.hide < 0); if (near) s.tally.caught = true; s.tally.safe = !s.tally.caught && (s.robbedAt < 0 || y.hide >= 0 || inAlley(s, y)); emit(s, 'away', y); }
}
function stepMark(s: TailSim, ms: number): void {
  const m = s.mark; const y = s.you; const dt = ms / 1000; m.t += ms;
  if (m.mood === 'robbed' || m.mood === 'home') return;
  m.fear = Math.max(0, m.fear - dt * 0.035);
  if (m.mood === 'walk') {
    m.dir = 0; const go = 80 * (m.fear > 0.6 ? 1.3 : 1); m.x += go * dt; m.stride += go * dt * 0.075; m.y = 560 + Math.sin(m.x / 260) * 22; m.next -= ms * (m.fear > 0.45 ? 1.5 : 1);
    if (m.next <= 0) { m.mood = 'tell'; m.t = 0; } if (m.x >= s.door) { m.mood = 'home'; emit(s, 'door', m); return; }
  } else if (m.mood === 'tell') { if (m.t > 760) { m.mood = 'look'; m.t = 0; m.dir = Math.PI; } } else {
    const d = Math.abs(m.x - y.x); const sees = y.hide < 0 && d < 470 && y.x < m.x + 40;
    if (sees) { const rate = (y.paperMs > 0 ? 0.05 : Math.hypot(y.vx, y.vy) > 30 ? 0.95 : 0.5) * (1.25 - d / 470) * (0.8 + 0.5 * s.job.difficulty); const was = m.fear; m.fear = Math.min(1, m.fear + rate * dt); if (was < 0.45 && m.fear >= 0.45) { s.tally.huh++; emit(s, 'huh', m, { who: 0 }); emit(s, 'say', m, { who: 0, text: 'back' }); } }
    if (m.t > 1150) { y.paperMs = Math.min(y.paperMs, 120); m.mood = 'walk'; m.t = 0; m.next = 3000 + s.rng.next() * 3200; }
  }
  if (m.fear >= 1) { s.tally.sure++; emit(s, 'sure', m, { who: 0 }); emit(s, 'say', m, { who: 0, text: 'help' }); emit(s, 'scream', m); m.mood = 'home'; m.x = s.door; s.law.on = true; s.law.mode = 'chase'; s.law.t = 0; s.law.lost = 0; if (Math.abs(s.law.x - y.x) < 420) s.law.x = y.x + 520; if (s.alley < 0) { pickAlley(s); s.robbedAt = s.ms; } }
}
function stepLaw(s: TailSim, ms: number): void {
  const l = s.law; const y = s.you; if (!l.on) return; const dt = ms / 1000; l.t += ms;
  const to = (tx: number, ty: number, v: number): number => { const dx = tx - l.x; const dy = ty - l.y; const d = Math.hypot(dx, dy); if (d > 2) { l.dir = Math.atan2(dy, dx); l.x += (dx / d) * Math.min(d, v * dt); l.y += (dy / d) * Math.min(d, v * dt); l.stride += v * dt * 0.066; } return d; };
  if (l.mode === 'stroll') {
    l.dir = 0; l.x += 150 * dt; l.stride += 150 * dt * 0.066; const d = Math.abs(l.x - y.x); const close = Math.abs(s.mark.x - y.x) < 170 && s.mark.mood !== 'home';
    if (y.hide < 0 && l.x < y.x + 60 && d < 260) { const was = l.meter; l.meter = Math.min(1, l.meter + dt * (close ? 0.5 : y.paperMs > 0 ? 0.1 : 0.2)); if (was < 0.45 && l.meter >= 0.45) { s.tally.huh++; emit(s, 'huh', l, { who: 1 }); emit(s, 'say', l, { who: 1, text: 'who' }); } if (l.meter >= 1) { l.meter = 0.4; s.tally.sure++; emit(s, 'sure', l, { who: 1 }); } } else l.meter = Math.max(0, l.meter - dt * 0.15);
    if (l.x > s.width - 80 || l.x > y.x + 1300) { l.on = l.x < s.width - 80 && l.x < y.x + 1300; } return;
  }
  const free = y.graceMs <= 0 && y.downMs <= 0;
  if (l.mode === 'chase') {
    if (l.t < 500) return; const hid = y.hide >= 0; if (hid) l.lost += ms; else l.lost = 0; to(hid ? (s.alley > 0 ? s.alley + 200 : y.x) : y.x, hid ? 420 : y.y, WALK * (0.86 + 0.12 * s.job.difficulty));
    if (!hid && free && Math.hypot(l.x - y.x, l.y - y.y) < 27) nab(s, l); if (l.lost > 700) { l.mode = 'search'; l.t = 0; l.spot = 0; l.meter = 0.5; emit(s, 'lost', l, { who: 1 }); } return;
  }
  // He looks behind every bin, one after another, and says so with his torch first.
  const b = s.bins[l.spot % Math.max(1, s.bins.length)]; if (!b) return;
  if (l.t < 1300) { l.dir = Math.atan2(b.y - l.y, b.x - l.x); return; }
  const d = to(b.x + 4, b.y + 44, 104); const here = Math.hypot(b.x - y.x, b.y - y.y) < 62; const seen = y.hide < 0 && Math.hypot(y.x - l.x, y.y - l.y) < 150 && Math.cos(Math.atan2(y.y - l.y, y.x - l.x) - l.dir) > 0.75;
  if (d < 14 && here && free) { nab(s, l); l.t = 0; l.spot++; return; } if (seen && free) { l.mode = 'chase'; l.t = 0; l.lost = 0; if (s.ms - l.seen > 7000) s.tally.sure++; l.seen = s.ms; emit(s, 'sure', l, { who: 1 }); emit(s, 'say', l, { who: 1, text: 'oi' }); return; }
  if (d < 14 && l.t > 2700) { l.t = 0; l.spot = (l.spot + 1 + Math.floor(s.rng.next() * 2)) % 3; emit(s, 'say', l, { who: 1, text: 'nothing' }); }
}
function stepStreet(s: TailSim, ms: number): void {
  const dt = ms / 1000; const y = s.you; s.crowdHot = Math.max(0, s.crowdHot - ms);
  for (const w of s.walkers) {
    if (w.hero && s.crowdHot > 0) { const dx = y.x - w.x; const dy = y.y - w.y; const d = Math.hypot(dx, dy) || 1; if (y.hide < 0) { w.dir = Math.atan2(dy, dx); w.x += (dx / d) * 172 * dt; w.y += (dy / d) * 172 * dt; w.stride += 172 * dt * 0.066; if (d < 26 && y.graceMs <= 0 && y.downMs <= 0) { nab(s, w); s.crowdHot = 0; } } continue; }
    if (w.hero && s.robbedAt >= 0) { w.dir += Math.sin(s.ms / 500) * dt; w.y = Math.max(460, w.y); continue; }
    w.x += Math.cos(w.dir) * w.pace * dt; w.stride += w.pace * dt * 0.075; if (w.x < 60) w.dir = 0; if (w.x > s.width - 60) w.dir = Math.PI; if (Math.abs(w.x - s.mark.x) < 30 && Math.abs(w.y - s.mark.y) < 24) w.y += 30 * dt;
  }
}
export class TailPlay implements Playing {
  readonly s: TailSim; private readonly notes = new Notes();
  constructor(job: JobConfig, rng: RandomStream) { this.s = createTail(job, rng); }
  get ms(): number { return this.s.ms; } get durationMs(): number { return this.s.durationMs; } get over(): boolean { return this.s.over; } get act(): 1 | 2 | 3 { return this.s.act; }
  take(): SneakEvent[] { const e = this.s.events; this.s.events = []; return e; }
  private go: (Pt & { use: boolean }) | null = null;
  step(b: Buttons, ms: number): void {
    const s = this.s; let i = b;
    if (b.click) { const { x, y } = b.click; const me = Math.hypot(s.you.x - x, s.you.y - 32 - y) < 30; const paper = me && s.robbedAt < 0; if (paper) i = { ...b, alt: true }; else if (s.you.hide >= 0) i = { ...b, use: true }; else { const nook = s.nooks.find((n) => Math.abs(n - x) < 34 && y < FRONT + 20 && y > FRONT - 110); const bin = s.bins.find((q) => Math.hypot(q.x - x, q.y - 14 - y) < 34); const mark = Math.hypot(s.mark.x - x, s.mark.y - 32 - y) < 44; this.go = bin ? { x: bin.x, y: bin.y + 34, use: true } : nook !== undefined ? { x: nook, y: FRONT + 40, use: true } : { x, y, use: mark }; } }
    if (b.mx || b.my) this.go = null;
    if (this.go) { const g = this.go; const chase = g.use && s.mark.mood !== 'robbed' && s.mark.mood !== 'home' && Math.abs(g.x - s.mark.x) < 160; const tx = chase ? s.mark.x : g.x; const ty = chase ? s.mark.y : g.y; const dx = tx - s.you.x; const dy = ty - s.you.y; const d = Math.hypot(dx, dy); if (d < (g.use ? 40 : 9)) { if (g.use) i = { ...i, use: true }; this.go = null; } else i = { ...i, mx: dx / d, my: dy / d }; }
    stepTail(s, i, ms);
  }
  report(): Report { const t = this.s.tally; return { haul: this.s.got, unseen: 1 - 0.24 * t.sure - 0.06 * t.huh - 0.16 * t.grabs, clean: this.s.over && t.safe, caught: t.caught, tried: this.s.got > 0, noise: t.noise, spotted: t.sure > 0, alarm: false, hurt: t.hurt, extra: { items: this.s.got > 0 ? 1 : 0, grabbed: t.grabs, curious: t.huh, seen: t.sure, trophy: 0 } }; }

  observe(now: number): Seen {
    const s = this.s; const y = s.you; const m = s.mark; const l = s.law; const n = this.notes; const out = (d = {}): Seen => ({ warnings: n.list, desired: d }); if (s.over || y.downMs > 0) return out();
    if (s.robbedAt < 0 && m.mood !== 'home') {
      if ((m.mood === 'tell' || m.mood === 'look') && y.hide < 0 && y.paperMs < 300 && m.x - y.x < 480) { n.raise(now, 'paper', 'alt', 1300); return out(); }
      const law = l.on && l.x < y.x + 170 && y.x - l.x < 330;
      if (law) { if (y.hide >= 0) return out(); const nook = s.nooks.reduce((a, q) => (Math.abs(q - y.x - 40) < Math.abs(a - y.x - 40) ? q : a), 99999); if (nookNear(s) >= 0) { n.raise(now, 'doorway', 'confirm', 900); return out(); } if (Math.abs(nook - y.x) < 260) return out(steer(y, { x: nook, y: FRONT + 40 }, 20)); }
      if (y.hide >= 0) { n.raise(now, 'out', 'confirm', 900); return out(); } if (y.paperMs > 0) return out();
      const clear = !l.on || Math.abs(l.x - y.x) > 440; const [, end] = s.dark.find(([a, b]) => m.x > a - 60 && m.x < b - 60) ?? [0, 0]; const now_ = end > 0 && clear && m.mood === 'walk';
      if (now_ && reachMark(s)) { n.raise(now, 'purse', 'confirm', 700); return out(steer(y, m, 24)); }
      const want = now_ ? m.x - 20 : m.x - 215; const o = s.litter.find((q) => q.x - y.x > -6 && q.x - y.x < 80 && Math.abs(q.y - y.y) < 32); return out(steer(y, { x: want, y: o ? (o.y > 545 ? o.y - 50 : o.y + 50) : now_ ? m.y : 560 }, now_ ? 8 : 26));
    }
    if (s.alley < 0) return out(steer(y, { x: 200, y: 560 }, 20));
    const danger = l.on && l.mode === 'search' ? l.spot % 3 : -1;
    if (y.hide >= 100) { if (danger === y.hide - 100) n.raise(now, 'shift', 'confirm', 900); return out(); }
    if (y.hide >= 0) { n.raise(now, 'out', 'confirm', 900); return out(); }
    const pick = s.bins.filter((q) => q.i !== danger).sort((a, b) => Math.hypot(a.x - y.x, a.y - y.y) - Math.hypot(b.x - y.x, b.y - y.y) + (l.on && l.mode === 'search' ? (Math.hypot(b.x - l.x, b.y - l.y) - Math.hypot(a.x - l.x, a.y - l.y)) * 0.6 : 0))[0]!;
    if (Math.hypot(pick.x - y.x, pick.y - y.y) < 54) { n.raise(now, 'bin', 'confirm', 700); return out(); }
    if (y.y > FRONT + 4 && Math.abs(y.x - s.alley) > 190) { const o = s.litter.find((q) => y.x - q.x > -6 && y.x - q.x < 90 && Math.abs(q.y - y.y) < 32); return out(steer(y, { x: s.alley + (y.x > s.alley ? 150 : -150), y: o ? (o.y > 545 ? o.y - 54 : o.y + 54) : 520 }, 14)); }
    return out(steer(y, { x: pick.x, y: pick.y + 36 }, 10));
  }
}
