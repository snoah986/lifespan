/**
 * The people you must not wake, bump into or explain yourself to. They keep their own hours, and they notice in steps:
 * something, somewhere, somebody. Every step can be seen before the next one comes.
 */
import type { Cast, Pt } from './plan';
import { seen, turnTo } from './space';
import { CREEP, emit, grab, hidden, lightAt, noise, outside, ringBell, WALK, type Sneak, type Thief } from './sneak';

export type Mood = 'asleep' | 'waking' | 'round' | 'curious' | 'search' | 'chase' | 'favour';
export interface Watcher {
  readonly def: Cast; readonly i: number;
  x: number; y: number; dir: number; stride: number;
  mode: Mood; /** 0 calm, 0.3 curious, 1 sure. */ meter: number;
  t: number; leg: number; wait: number; goal: Pt | null;
  lostMs: number; stunMs: number; wake: number; fedMs: number; backMs: number; garment: number; said: number;
  /** How long they have been on their feet and after somebody. */
  hot: number;
  via: Pt | null; viaMs: number; readonly bed: Pt; here: boolean; quietMs: number; huhAt: number; sureAt: number;
}
const CHASERS = new Set(['guard', 'police', 'sleeper', 'screw', 'boss', 'plain', 'doorman', 'docker', 'assistant', 'clerk']);
export const chases = (w: Watcher): boolean => CHASERS.has(w.def.kind);
export const upright = (w: Watcher): boolean => w.here && w.mode !== 'asleep' && w.mode !== 'waking';

/** The cone somebody sees in. A torch reaches further than a pair of eyes in the dark. */
export function cone(s: Sneak, w: Watcher): { reach: number; half: number } {
  if (w.def.kind === 'light') return { reach: w.def.range ?? 78, half: Math.PI };
  if (w.def.kind === 'camera') return { reach: w.def.range ?? 330, half: 0.3 };
  const lit = lightAt(s, w.x, w.y);
  const torch = w.def.torch || (s.dark && s.act > 1 && s.plan.twist === 'blackout' && w.def.kind !== 'dog');
  const reach = lit ? (w.def.range ?? 270) : torch ? 250 : 92;
  return { reach: reach * (w.mode === 'chase' ? 1.15 : 1), half: ((w.def.fov ?? (lit ? 76 : torch ? 52 : 110)) * Math.PI) / 360 };
}
/** Could they see this spot from where they stand, facing as they are? */
export function inView(s: Sneak, w: Watcher, p: Pt, spare = 0): boolean {
  if (!upright(w) || w.stunMs > 0 || w.fedMs > 0 || w.mode === 'favour') return false;
  const d = Math.hypot(p.x - w.x, p.y - w.y); const c = cone(s, w);
  if (w.def.kind === 'light') return d < c.reach + spare && !under(s, p);
  if (d > c.reach + spare || (d > 26 && Math.abs(turnTo(w.dir, Math.atan2(p.y - w.y, p.x - w.x))) > c.half + (spare ? 0.16 : 0))) return false;
  if (!seen(w, p, s.view)) return false;
  // A shop full of people is a fine thing to stand behind.
  return !(s.set.mode === 'lift' && s.crowd.some((k) => !k.gone && between(w, k, p)));
}
const between = (a: Pt, k: Pt, b: Pt): boolean => { const dx = b.x - a.x; const dy = b.y - a.y; const l2 = dx * dx + dy * dy || 1; const u = ((k.x - a.x) * dx + (k.y - a.y) * dy) / l2; return u > 0.12 && u < 0.92 && Math.hypot(a.x + dx * u - k.x, a.y + dy * u - k.y) < 17; };
/** Out of a searchlight: indoors, or tight against something tall. */
const under = (s: Sneak, p: Pt): boolean => s.plan.floors.some((f) => f.paper !== undefined && p.x > f.x && p.x < f.x + f.w && p.y > f.y && p.y < f.y + f.h) || s.plan.props.some((q) => q.tall > 40 && p.y > q.y - 26 && p.y < q.y + q.h + 6 && p.x > q.x - 24 && p.x < q.x + q.w + 24 && !(q.kind === 'fence' || q.kind === 'rope'));

/** How plainly you give yourself away when somebody is looking. */
function guilt(s: Sneak, t: Thief): number {
  if (t.lever >= 0) return 0.16; // tucked in beside the works, and very still
  if (s.set.mode !== 'lift') return t.creep ? 0.68 : 1;
  if (t.busyMs > 0 || (s.lock && t === s.thieves[s.me])) return 1.5;
  const hurry = Math.hypot(t.vx, t.vy) > CREEP * 1.15 * Math.max(0.62, 1 - t.weight * 0.045);
  if (t.lost > 0) return 0.8;
  if (!t.weight) return 0;
  return hurry ? 0.62 : 0.05 + Math.min(0.1, t.weight * 0.012);
}

export function stepWatcher(s: Sneak, w: Watcher, ms: number): void {
  const dt = ms / 1000; const hard = s.set.difficulty; const kind = w.def.kind;
  w.t += ms; w.stunMs = Math.max(0, w.stunMs - ms); w.fedMs = Math.max(0, w.fedMs - ms); w.quietMs = Math.max(0, w.quietMs - ms);
  if (w.mode === 'asleep') { w.wake = Math.max(0, w.wake - dt * 0.045); if (w.wake >= 1) { w.mode = 'waking'; w.t = 0; w.wake = 0; emit(s, 'wake', w, { who: w.i }); } return; }
  if (w.mode === 'waking') { if (w.t > 1300) { w.mode = 'curious'; w.t = 0; w.meter = 0.35; w.goal ??= { x: w.x + 60, y: w.y + 60 }; } return; }
  if (w.stunMs > 0) return;

  // Looking.
  let sees: Thief | null = null; let rate = 0;
  for (const t of s.thieves) {
    if (hidden(t) || t.graceMs > 0 || t.downMs > 0) continue;
    if (outside(s, t) && !t.weight && w.mode !== 'chase') continue;
    if (!inView(s, w, t)) continue;
    const c = cone(s, w); const d = Math.hypot(t.x - w.x, t.y - w.y);
    const r = guilt(s, t) * (1.15 - 0.6 * (d / c.reach)) * (0.85 + 0.75 * hard) * (s.set.mode === 'lift' ? 1 : 0.8) * (1 - 0.2 * s.set.nerve) * (kind === 'child' ? 0.8 : 1);
    if (r > rate) { rate = r; sees = t; }
  }
  if (sees && w.mode !== 'favour') {
    const was = w.meter; w.meter = Math.min(1, w.meter + rate * dt);
    if (w.meter > 0.12) w.goal = { x: sees.x, y: sees.y };
    if (was < 1 && w.meter >= 1 && w.mode !== 'chase') sure(s, w, sees);
  } else if (w.mode !== 'chase') w.meter = Math.max(0, w.meter - dt * (w.mode === 'round' ? 0.3 : 0.13));

  if (kind === 'light' || kind === 'camera') { fixture(s, w, sees, dt); return; }
  if (w.mode === 'round' && w.meter >= 0.3 && w.goal && w.fedMs <= 0) { w.mode = 'curious'; w.t = 0; w.via = null; if (s.ms - w.huhAt > 5000) s.tally.huh++; w.huhAt = s.ms; emit(s, 'huh', w, { who: w.i }); if (w.said <= 0) { w.said = 1; emit(s, 'say', w, { who: w.i, text: 'who' }); } }

  const pace = (w.def.pace ?? 74) * (s.act === 3 ? 1.12 : 1);
  switch (w.mode) {
    case 'round': round(s, w, ms, kind === 'dog' && w.fedMs > 0 ? 120 : pace); break;
    case 'curious': {
      if (kind === 'dog') { if (w.t > 700) { w.t = 0; emit(s, 'bark', w); noise(s, w.x, w.y, 250, 0.3, true); } if (w.goal) walk(s, w, w.goal, 120, dt, 46); if (w.meter <= 0.05) settleDown(w); break; }
      // First they only turn their head.
      const g = w.goal; if (!g) { settleDown(w); break; }
      if (w.t < 620 - 160 * hard) { face(w, g, dt, 7); break; }
      if (walk(s, w, g, pace * 1.12, dt, 20)) { w.mode = 'search'; w.t = 0; }
      break;
    }
    case 'search': {
      const look = Math.sin(w.t / 330); w.dir += look * dt * 2.1;
      if (w.t > 2100) { settleDown(w); if (w.said) { w.said = 0; emit(s, 'say', w, { who: w.i, text: 'nothing' }); } }
      if (w.meter >= 0.3 && sees) { w.mode = 'curious'; w.t = 900; }
      break;
    }
    case 'chase': chase(s, w, sees, dt, ms); break;
    case 'favour': if (w.t > 6500) { w.mode = 'round'; w.meter = 0; } break;
  }
}
function settleDown(w: Watcher): void { w.mode = 'round'; w.t = 0; w.via = null; w.goal = null; w.meter = Math.min(w.meter, 0.18); if (w.def.asleep && w.leg === 0) w.leg = w.def.route.length > 1 ? 1 : 0; }
function face(w: Watcher, p: Pt, dt: number, rate: number): void { w.dir += turnTo(w.dir, Math.atan2(p.y - w.y, p.x - w.x)) * Math.min(1, dt * rate); }

/** Walk towards a place. True once there. */
function walk(s: Sneak, w: Watcher, to: Pt, speed: number, dt: number, near: number): boolean {
  if (Math.hypot(to.x - w.x, to.y - w.y) <= near) return true;
  w.viaMs -= dt * 1000;
  if (!w.via || w.viaMs <= 0 || Math.hypot(w.via.x - w.x, w.via.y - w.y) < 6) { w.via = s.navAll.toward(w.x, w.y, to.x, to.y); w.viaMs = 260; }
  const d = Math.hypot(w.via.x - w.x, w.via.y - w.y); if (d < 1) { w.viaMs = 0; return s.navAll.walk(w.x, w.y, to.x, to.y) < 30; }
  const go = Math.min(d, speed * dt); face(w, w.via, dt, 9);
  // Nobody strides off sideways: turn first.
  const slow = Math.max(0.25, Math.cos(turnTo(w.dir, Math.atan2(w.via.y - w.y, w.via.x - w.x))));
  w.x += ((w.via.x - w.x) / d) * go * slow; w.y += ((w.via.y - w.y) / d) * go * slow; 
  const was = Math.floor(w.stride / Math.PI); w.stride += go * slow * 0.07;
  if (Math.floor(w.stride / Math.PI) !== was) { s.rings.push({ x: w.x, y: w.y, r: 26, t: 0, loud: false }); if (s.rings.length > 24) s.rings.shift(); }
  return false;
}
function round(s: Sneak, w: Watcher, ms: number, pace: number): void {
  const at = w.def.route[w.leg % w.def.route.length]!;
  // A dog with a sausage has found its best friend.
  if (w.def.kind === 'dog' && w.fedMs > 0) { const t = s.thieves[s.me]!; if (w.fedMs < 58600 && !outside(s, t)) walk(s, w, t, pace, ms / 1000, 52); return; }
  if (!walk(s, w, at, pace, ms / 1000, 9)) return;
  // Back in bed, and the light off, if it is still that sort of night.
  if (w.def.asleep && w.leg === 0 && s.act < 3) { w.mode = 'asleep'; w.wake = 0.15; w.meter = 0; w.said = 0; w.x = w.bed.x; w.y = w.bed.y; return; }
  if (at.look !== undefined) { const want = (at.look * Math.PI) / 180 + Math.sin(w.t / 900 + w.i) * 0.42; w.dir += turnTo(w.dir, want) * Math.min(1, ms / 170); } else w.dir += Math.sin(w.t / 700 + w.i) * (ms / 1000) * 0.9;
  w.wait -= ms;
  if (w.wait <= 0 && w.def.route.length > 1) { w.leg = (w.leg + 1) % w.def.route.length; w.wait = w.def.route[w.leg]!.wait * (s.act === 3 ? 0.6 : 1); w.via = null; }
}

/** They have seen you, and they say so. */
function sure(s: Sneak, w: Watcher, t: Thief): void {
  const kind = w.def.kind;
  if (w.def.favour && s.favour) { s.favour = false; w.mode = 'favour'; w.t = 0; w.meter = 0; w.dir = Math.atan2(w.y - t.y, w.x - t.x); emit(s, 'favour', w, { who: w.i }); emit(s, 'say', w, { who: w.i, text: 'favour' }); return; }
  if (kind !== 'dog' && s.ms - w.sureAt > 9000) s.tally.sure++; w.sureAt = s.ms;
  if (kind === 'light' || kind === 'camera') {
    if (kind === 'camera') ringBell(s, t); else emit(s, 'bell', w);
    noise(s, t.x, t.y, 520, 0.7, true); w.quietMs = 4500; w.meter = 0.5; emit(s, 'sure', w, { who: w.i }); return;
  }
  emit(s, 'sure', w, { who: w.i });
  if (kind === 'child') { emit(s, 'santa', w, { who: w.i }); emit(s, 'say', w, { who: w.i, text: 'santa' }); w.meter = 0; w.quietMs = 9000; w.mode = 'search'; w.t = -2600; noise(s, w.x, w.y, 190, 0.3, false); return; }
  if (kind === 'dog') { w.mode = 'curious'; w.t = 9999; w.meter = 0.9; return; }
  emit(s, 'say', w, { who: w.i, text: chases(w) ? (s.set.mode === 'lift' ? 'thief' : 'oi') : 'help' });
  if (!chases(w)) { emit(s, 'scream', w); noise(s, w.x, w.y, 480, 0.75, true); w.meter = 0.2; w.mode = 'search'; w.t = -1500; w.quietMs = 5000; return; }
  noise(s, w.x, w.y, 230, 0.35, true);
  w.mode = 'chase'; w.t = 0; w.lostMs = 0; w.hot = 0;
}
function chase(s: Sneak, w: Watcher, sees: Thief | null, dt: number, ms: number): void {
  const t = sees ?? nearest(s, w); const kind = w.def.kind; w.hot += ms;
  if (w.t < 420) { face(w, t, dt, 12); return; }
  const cool = Math.max(1900, Math.min(5000, s.durationMs * 0.055));
  if (sees) { w.lostMs = 0; w.goal = { x: t.x, y: t.y }; } else w.lostMs += ms;
  if (w.lostMs > cool || (outside(s, t) && !hidden(t) && w.lostMs > 300) || w.hot > 14000) { w.mode = 'search'; w.t = 0; w.meter = 0.25; emit(s, 'lost', w, { who: w.i }); return; }
  // They do not follow you into the road; they have the building to think of.
  if (outside(s, t)) { face(w, t, dt, 9); w.lostMs += ms * 2; return; }
  const quick = kind === 'guard' || kind === 'police' || kind === 'screw' || kind === 'plain' ? 0.9 : 0.8;
  walk(s, w, w.goal ?? t, WALK * (quick + 0.1 * s.set.difficulty), dt, 12);
  if (sees && !outside(s, t) && t.graceMs <= 0 && t.downMs <= 0 && Math.hypot(t.x - w.x, t.y - w.y) < 25) grab(s, t, w);
}
const nearest = (s: Sneak, w: Watcher): Thief => s.thieves.reduce((a, b) => (Math.hypot(b.x - w.x, b.y - w.y) < Math.hypot(a.x - w.x, a.y - w.y) ? b : a));

/** Searchlights slide along their beat, and stop on whatever they find. Cameras only turn their heads. */
function fixture(s: Sneak, w: Watcher, sees: Thief | null, dt: number): void {
  if (w.def.kind === 'camera') { w.dir = ((w.def.route[0]!.look ?? 90) * Math.PI) / 180 + Math.sin(s.ms / 2300 + w.i) * 0.75; return; }
  if ((sees && w.meter > 0.35) || (w.quietMs > 0 && w.goal)) { const g = w.goal!; const d = Math.hypot(g.x - w.x, g.y - w.y); const go = Math.min(d, 120 * dt); if (d > 1) { w.x += ((g.x - w.x) / d) * go; w.y += ((g.y - w.y) / d) * go; } return; }
  const to = w.def.route[w.leg % w.def.route.length]!; const d = Math.hypot(to.x - w.x, to.y - w.y); const go = (w.def.pace ?? 150) * (s.act === 3 ? 1.2 : 1) * (0.85 + 0.35 * s.set.difficulty) * dt;
  if (d <= go) { w.leg = (w.leg + 1) % w.def.route.length; return; }
  w.x += ((to.x - w.x) / d) * go; w.y += ((to.y - w.y) / d) * go;
}

export function wakeAll(s: Sneak): void {
  for (const w of s.watchers) {
    if (w.mode === 'asleep') { w.mode = 'waking'; w.t = -s.rng.next() * 1500; w.goal = { x: w.x + 40, y: w.y + 70 }; }
    // Nobody goes back to sleep now: they walk the house instead.
  }
}
