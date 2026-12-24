/** The Run — what pushes back: people with their noses in the paper, panes of glass, patrols, police and a rival bus. */
import { along, canSee, type CityEdge, drawLine, edgeDir, findRoute, hash01, nearestEdge, pointOn, wrap } from './city';
import { type Closure, type ClosureKind, type Cop, cue, type Hazard, type HazardKind, onScreen, relative, type RunState } from './state';
import { kerbPoint, makeCar } from './traffic';
import { type Controls, drive, follow, makeVehicle } from './vehicle';

/** The quiet run's limit, and how far a patrol sees. */
export const LIMIT = 270;
export const PATROL_RANGE = 310;
export const PATROL_SPREAD = 1.15;
/** Out of sight for this long and they have lost you. */
export const LOSE_MS = 3200;
export const NAB_MS = 1700;

export function say(s: RunState, text: string, at: { x: number; y: number } | null = null, holdMs = 2300): void {
  const slot = { text, atMs: s.ms, untilMs: s.ms + holdMs, at };
  if (at) { if (!s.street || s.ms > s.street.untilMs - 600) s.street = slot; } else if (!s.cabin || s.ms > s.cabin.atMs + 1500) s.cabin = slot;
}
export function sayOne(s: RunState, lines: readonly string[], at: { x: number; y: number } | null = null): void { say(s, lines[s.lines++ % lines.length]!, at); }

export function warn(s: RunState, id: string, action: 'confirm' | 'alt' | 'down', holdMs: number): void {
  if (s.warned.has(id)) return;
  s.warned.add(id);
  s.warnings.push({ id, atMs: s.ms + s.borrowedMs, action, holdMs, alternatives: action === 'confirm' ? ['alt', 'tab_next'] : action === 'alt' ? ['confirm', 'tab_next'] : ['confirm', 'up'] });
  if (s.warnings.length > 60) s.warnings.shift();
  s.tally.asked++;
  // Saw it coming? Then it was met before it was asked.
  if (s.ms - s.pressed[action] < 420) s.tally.sharp++; else s.asks.push({ action, atMs: s.ms });
}

/** The driver did something: did it answer anything, and how smartly? */
export function answer(s: RunState, action: 'confirm' | 'alt' | 'down'): void {
  s.pressed[action] = s.ms;
  for (let i = s.asks.length - 1; i >= 0; i--) {
    const a = s.asks[i]!; const age = s.ms - a.atMs;
    if (age > 1000) { s.asks.splice(i, 1); continue; }
    if (a.action !== action) continue;
    s.tally.sharp += Math.max(0.15, Math.min(1, 1.35 - age / 440)); s.asks.splice(i, 1);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Things that step into the road

const OI = ['Oi!', 'Watch it!', 'I’m walking here!', 'Maniac!', 'Are you blind?', 'Mind out!'];

export function scheduleHazards(s: RunState): void {
  if (s.ms < s.hazardAtMs || !s.line || s.me.v < 110 || s.stop?.phase === 'serving' || s.arrivedMs >= 0) return;
  const act = s.ms / s.durationMs;
  const quiet = s.skin.mode === 'quiet';
  const see = s.fog > 0.4 ? 410 : 590;
  const D = Math.min(see, Math.max(330, s.me.v * (1.45 - 0.35 * s.difficulty) + 150));
  const at = s.lineS + D; const line = s.line;
  if (at > line.length - 210) { s.hazardAtMs = s.ms + 260; return; }
  const p = along(line, at); const e = s.city.edges[line.edge[p.k]!]!; const dir = line.dir[p.k]!;
  const toBend = Math.min(p.k === 0 ? 999 : at - line.at[p.k]!, line.at[p.k + 1]! - at);
  const here = along(line, s.lineS + 40);
  if (e.kind === 'alley' || toBend < 170 || here.k !== p.k || !onScreen(s, p.x, p.y, 30) || s.closures.some((c) => c.edge === e.id)) { s.hazardAtMs = s.ms + 160; return; }
  const kinds: HazardKind[] = quiet
    ? ['patrol', 'bobby', 'reader', 'patrol', 'bobby', 'dog']
    : s.skin.mode === 'getaway' ? ['pullout', 'glass', 'reader', 'dog'] : ['reader', 'pullout', 'dog', 'glass', 'pullout'];
  const kind = kinds[s.hazardIdx % kinds.length]!;
  s.hazardIdx++;
  addHazard(s, kind, e, dir, p);
  const T = s.durationMs / 1000;
  const gap = (T < 45 ? 2700 : 4300) * (act < 0.25 ? 1.15 : act > 0.7 ? 0.7 : 0.95) * (1.2 - 0.4 * s.difficulty);
  s.hazardAtMs = s.ms + gap * (0.85 + s.rng() * 0.3);
}
export function addHazard(s: RunState, kind: HazardKind, e: CityEdge, dir: 1 | -1, p: { x: number; y: number }): Hazard {
  const a = s.city.nodes[e.a]!; const sAlong = Math.abs(e.horizontal ? p.x - a.x : p.y - a.y);
  const k = kerbPoint(s.city, e, dir, sAlong); const seed = Math.floor(s.rng() * 1e6);
  const d = edgeDir(e, dir, s.city); const farSide = kind !== 'pullout' && hash01(seed) < (kind === 'patrol' ? 0.35 : 0.2);
  let x = k.kerb.x; let y = k.kerb.y; let cx = k.across.x; let cy = k.across.y;
  if (kind === 'patrol' || kind === 'bobby') { const inset = kind === 'patrol' ? 22 : -10; x += cx * inset; y += cy * inset; }
  if (farSide) { const w = kind === 'patrol' ? (e.half + 6 - 22) * 2 : kind === 'bobby' ? (e.half + 16) * 2 : (e.half + 6) * 2; x += cx * w; y += cy * w; cx = -cx; cy = -cy; }
  const h: Hazard = { id: s.ids++, kind, seed, x0: x, y0: y, cx, cy, roadHalf: e.half, x, y, h: Math.atan2(cy, cx), t: 0, crossed: 0, phase: 'cross', carId: -1, answered: false, hit: false, warned: false };
  // Clear the kerb it happens at: nobody steps out through a parked car.
  clearKerb(s, x, y, kind === 'pullout' ? 74 : 46);
  if (kind === 'patrol' || kind === 'bobby') h.h = Math.atan2(cy * 0.5 - d.y, cx * 0.5 - d.x);
  if (kind === 'pullout') {
    const c = makeCar(s, seed % 3 === 0 ? 'van' : 'car', e.id, dir, dir > 0 ? sAlong : e.len - sAlong);
    c.lat = e.half - 15; c.latTo = c.lat; c.parked = true; c.v = 0; c.goesAtMs = s.ms + 900 - 250 * s.difficulty; c.blink = s.city.side < 0 ? 1 : -1;
    s.cars.push(c); h.carId = c.id;
  }
  s.hazards.push(h);
  return h;
}
export function clearKerb(s: RunState, x: number, y: number, r: number): void {
  for (const b of s.city.blocks) {
    if (x < b.x - 120 || y < b.y - 120 || x > b.x + b.w + 120 || y > b.y + b.h + 120) continue;
    for (const p of b.props) if (p.hitMs < 0 && Math.abs(p.x - x) < r + 20 && Math.abs(p.y - y) < r + 20 && (p.kind === 'parked' || Math.hypot(p.x - x, p.y - y) < r * 0.7)) p.gone = true;
  }
}

/** Is the player lit up by this patrol? */
export function inBeam(s: RunState, h: { x: number; y: number; h: number; t: number; seed: number }): boolean {
  const dx = s.me.x - h.x; const dy = s.me.y - h.y; const d = Math.hypot(dx, dy);
  return d < PATROL_RANGE && Math.abs(wrap(Math.atan2(dy, dx) - beamHeading(h))) < PATROL_SPREAD / 2 + 14 / Math.max(30, d);
}
export const beamHeading = (h: { h: number; t: number; seed: number }): number => h.h + Math.sin(h.t / 700 + (h.seed % 7)) * 0.26;

export function stepHazards(s: RunState, dt: number): void {
  const c = s.me; const nose = c.spec.len / 2;
  for (let i = s.hazards.length - 1; i >= 0; i--) {
    const h = s.hazards[i]!; h.t += dt * 1000;
    const r = relative(s, h.x, h.y); const gap = r.f - nose;
    if (Math.hypot(h.x - c.x, h.y - c.y) > 1100 || (h.phase === 'done' && h.t > 9000)) { s.hazards.splice(i, 1); continue; }
    const visible = onScreen(s, h.x, h.y, 24);
    if (h.kind === 'patrol' || h.kind === 'bobby') {
      if (visible && gap > 60 && gap < 560 && c.v > LIMIT * 0.8) { h.warned = true; warn(s, `patrol${h.id}`, 'down', 420); }
      continue;
    }
    if (h.kind === 'pullout') {
      const car = s.cars.find((k) => k.id === h.carId);
      if (!car || !car.parked || car.goesAtMs < 0) { if (car && car.goesAtMs < 0 && !h.answered) { h.answered = true; s.tally.polite++; } h.phase = 'done'; continue; }
      if (visible && gap > 40 && !h.warned) { h.warned = true; warn(s, `out${h.id}`, 'confirm', 90); }
      continue;
    }
    if (h.phase === 'leap') {
      // Back to the kerb they came from, at some speed.
      const k = Math.min(1, dt * 7); h.crossed += (-8 - h.crossed) * k; h.x = h.x0 + h.cx * h.crossed; h.y = h.y0 + h.cy * h.crossed;
      if (h.t > 420) { h.phase = 'done'; h.t = 0; if (h.hit || s.rng() < 0.5) say(s, OI[h.seed % OI.length]!, { x: h.x, y: h.y }, 1300); }
      continue;
    }
    if (h.phase === 'done') continue;
    if (visible && gap > 30 && !h.warned) { h.warned = true; warn(s, `step${h.id}`, s.skin.mode === 'quiet' ? 'down' : 'confirm', s.skin.mode === 'quiet' ? 640 : 90); }
    const pace = h.kind === 'dog' ? 96 : h.kind === 'glass' ? 46 : 56;
    const lag = h.t < 260 ? h.t / 260 : 1;
    h.crossed += pace * lag * dt; h.x = h.x0 + h.cx * h.crossed; h.y = h.y0 + h.cy * h.crossed;
    if (h.crossed > h.roadHalf * 2 + 16) { h.phase = 'done'; h.t = 0; if (!h.hit) s.tally.polite++; continue; }
    // Too late for the horn: the driver's foot finds the brake by itself, and everyone behind finds the floor.
    const wide = c.spec.wid / 2 + (h.kind === 'glass' ? 30 : 13);
    if (gap < 16 + c.v * 0.16 && gap > -nose * 2 && Math.abs(r.l) < wide && c.v > 90) {
      h.hit = true; h.t = 0;
      const keep = h.kind === 'glass' ? 0.5 : 0.24; c.vx *= keep; c.vy *= keep;
      s.tally.reflexes++; s.tally.jolts++;
      s.sway.vy -= 7; s.joltMs = s.ms; s.flingMs = s.ms;
      if (h.kind === 'glass') { h.phase = 'done'; s.tally.knocked++; cue(s, 'glass', h.x, h.y, 1, c.h); say(s, 'That was the last pane.', { x: h.x0, y: h.y0 }, 1900); }
      else { h.phase = 'leap'; cue(s, 'leap', h.x, h.y, 2); }
      cue(s, 'jolt', c.x, c.y);
      sayOne(s, s.skin.say.jolt);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The twist: a street that is no longer a street

export function closeAStreet(s: RunState, kind: ClosureKind): boolean {
  const now = s.stop ? route(s) : null; if (!now) return false;
  let from = s.facing > 0 ? s.on.edge.len - s.on.s : s.on.s;
  for (let k = 1; k < now.legs.length; k++) {
    const id = now.legs[k]!.edge; const e = s.city.edges[id]!; const here = from; from += e.len;
    // Near enough to come upon, far enough to do something about.
    if (here < 230 || id === s.stop!.edge || e.kind === 'alley' || e.len < 420 || e.closed || s.closures.some((c) => c.edge === id)) continue;
    const a = s.city.nodes[e.a]!; const b = s.city.nodes[e.b]!; const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
    if (kind !== 'checkpoint') {
      e.closed = true;
      const way = route(s);
      if (!way || way.length > now.length + 2000) { e.closed = false; continue; }
    }
    const bars: Closure['bars'] = [];
    const inset = kind === 'checkpoint' ? e.len / 2 : 165;
    for (const at of kind === 'checkpoint' ? [inset] : [inset, e.len - inset]) {
      const p = pointOn(s.city, e, at);
      bars.push({ broken: false, rect: e.horizontal ? { x: p.x - 6, y: p.y - e.half, w: 12, h: e.half * 2 } : { x: p.x - e.half, y: p.y - 6, w: e.half * 2, h: 12 } });
    }
    s.closures.push({ kind, edge: id, x: mx, y: my, horizontal: e.horizontal, half: e.half, len: e.len, atMs: s.ms, bars, lift: 0, passed: false });
    s.cars = s.cars.filter((c) => c.edge !== id || onScreen(s, c.x, c.y));
    if (kind === 'main') {
      s.geysers.push({ x: mx, y: my, atMs: s.ms });
      for (let i = 0; i < 7; i++) { const t = (i - 3) * (e.len / 7); const o = (hash01(id * 31 + i) - 0.5) * e.half * 1.4; s.puddles.push({ x: mx + (e.horizontal ? t : o), y: my + (e.horizontal ? o : t), r: 44 + hash01(id + i * 7) * 46 }); }
      for (const n of [a, b]) s.puddles.push({ x: n.x, y: n.y, r: 78 });
      cue(s, 'geyser', mx, my);
    }
    s.planMs = -9999;
    return true;
  }
  return false;
}
export function route(s: RunState, turn = false): ReturnType<typeof findRoute> {
  if (!s.stop) return null;
  const to = { edge: s.stop.edge, s: alongEdge(s, s.stop.edge, s.stop.x, s.stop.y), dir: s.stop.dir };
  const o = { alleyCost: s.skin.mode === 'getaway' ? 0.55 : s.me.spec.len > 90 || s.me.spec.trailer ? 6 : s.skin.mode === 'quiet' ? 0.8 : 1.05 };
  const on = findRoute(s.city, { edge: s.on.edge.id, s: s.on.s, dir: s.facing }, to, o);
  if (!turn || (on && on.length < 1500)) return on;
  // Missed it by a street? Turning round in the road is allowed, and frowned upon.
  const back = findRoute(s.city, { edge: s.on.edge.id, s: s.on.s, dir: -s.facing as 1 | -1 }, to, o);
  return back && (!on || back.length + 750 < on.length) ? back : on;
}
export function alongEdge(s: RunState, edge: number, x: number, y: number): number {
  const e = s.city.edges[edge]!; const a = s.city.nodes[e.a]!; return Math.abs(e.horizontal ? x - a.x : y - a.y);
}
export function stepClosures(s: RunState, dt: number): void {
  for (const c of s.closures) {
    if (c.kind !== 'checkpoint' || c.passed) continue;
    const d = Math.hypot(s.me.x - c.x, s.me.y - c.y);
    const r = relative(s, c.x, c.y);
    if (d < 560 && r.f > 40 && onScreen(s, c.x, c.y, 10) && s.me.v > 130) warn(s, `post${c.edge}`, 'down', 760);
    if (d < 210 && s.me.v < 135) c.lift = Math.min(1, c.lift + dt / 0.55);
    if (d < 260 && s.me.v < 135 && c.lift > 0.1 && !s.warned.has(`papers${c.edge}`)) { s.warned.add(`papers${c.edge}`); say(s, 'Evening. Anything to declare?', { x: c.x + (c.horizontal ? 0 : c.half), y: c.y + (c.horizontal ? c.half : 0) }, 1900); }
    if (c.lift >= 1 && r.f < -60 && d < 300) c.passed = true;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Police

export function addCop(s: RunState, mode: Cop['mode'], ahead: boolean): void {
  // Out of a side street, or up from behind: never out of thin air.
  let best: { x: number; y: number; h: number } | null = null; let score = Infinity;
  for (const e of s.city.edges) {
    if (e.kind === 'alley' || e.closed) continue;
    for (const dir of [1, -1] as const) for (const t of [0.3, 0.5, 0.7]) {
      const p = pointOn(s.city, e, e.len * t); const d = Math.hypot(p.x - s.me.x, p.y - s.me.y);
      if (d < 420 || d > 1300 || onScreen(s, p.x, p.y, -90)) continue;
      const r = relative(s, p.x, p.y); const k = edgeDir(e, dir, s.city); const facing = (s.me.x - p.x) * k.x + (s.me.y - p.y) * k.y;
      const q = Math.abs(d - (ahead ? 900 : 560)) + (ahead === r.f > 0 ? 0 : 700) + (facing > 0 ? 0 : 500);
      if (q < score) { score = q; best = { x: p.x, y: p.y, h: Math.atan2(k.y, k.x) }; }
    }
  }
  if (!best) return;
  const car = makeVehicle('police', best.x, best.y, best.h);
  car.vx = Math.cos(best.h) * 300; car.vy = Math.sin(best.h) * 300;
  s.cops.push({ id: s.ids++, car, mode, sees: false, line: null, from: 0, planMs: -9999, was: 0, stunMs: 0, stuckMs: 0, on: nearestEdge(s.city, best.x, best.y), wanders: 0, reverseMs: 0 });
  if (mode === 'chase') cue(s, 'siren', best.x, best.y);
}
const handling = { grip: 1, steerRate: 1, maxFactor: 1, soft: 0 };
export function stepCops(s: RunState, dt: number, bump: (cop: Cop) => void): void {
  let seen = false; let near = false;
  const look = s.steps % 12 === 0;
  for (const cop of s.cops) {
    const c = cop.car; const dx = s.me.x - c.x; const dy = s.me.y - c.y; const d = Math.hypot(dx, dy);
    if (look) { const range = cop.mode === 'chase' ? 1000 : 520; cop.sees = d < range && canSee(s.city, c, s.me); }
    if (cop.stunMs > 0) { cop.stunMs -= dt * 1000; c.vx *= Math.exp(-3 * dt); c.vy *= Math.exp(-3 * dt); c.x += c.vx * dt; c.y += c.vy * dt; c.v = 0; if (cop.stunMs <= 0 && cop.mode === 'stunned') cop.mode = 'chase'; continue; }
    if (cop.sees && cop.mode !== 'tail') { seen = true; if (cop.mode === 'search') { cop.mode = 'chase'; cue(s, 'seen', c.x, c.y); } }
    if (cop.mode === 'chase' && d < 86) near = true;
    if (s.ms - cop.planMs > (d < 500 ? 260 : 520)) {
      cop.planMs = s.ms; cop.on = nearestEdge(s.city, c.x, c.y, cop.on);
      const e = cop.on.edge; const k = edgeDir(e, 1, s.city); const dir: 1 | -1 = k.x * Math.cos(c.h) + k.y * Math.sin(c.h) >= 0 ? 1 : -1;
      let to = { edge: s.on.edge.id, s: s.on.s, dir: s.facing };
      if (cop.mode === 'search') { const w = s.city.edges[Math.floor(hash01(cop.id * 97 + Math.floor(s.ms / 6000)) * s.city.edges.length)]!; to = { edge: w.id, s: w.len / 2, dir: 1 }; }
      const way = findRoute(s.city, { edge: e.id, s: cop.on.s, dir }, to, { alleyCost: 2.6 });
      const end = pointOn(s.city, s.city.edges[to.edge]!, to.s);
      cop.line = way ? drawLine(s.city, way.legs, c, cop.mode === 'search' ? { ...end, h: 0 } : { x: s.me.x, y: s.me.y, h: s.me.h }) : null; cop.from = 0;
    }
    const k: Controls = { throttle: 0, brake: 0, steer: 0, hand: false };
    const direct = cop.sees && d < 330;
    let factor = cop.mode === 'search' ? 0.5 : 0.93 + 0.1 * s.difficulty - 0.07 * s.calm + (d > 620 ? 0.12 : 0);
    if (cop.mode === 'tail') factor = Math.min(0.9, Math.max(0.12, (Math.abs(s.me.v) + (d - 210) * 1.4) / c.spec.max));
    if (direct && cop.mode === 'chase') {
      // Up alongside and across the bows: box them in, do not ram them.
      const r = { x: s.me.x + s.me.vx * 0.28, y: s.me.y + s.me.vy * 0.28 }; const side = cop.id % 2 ? 1 : -1;
      const ax = r.x - Math.sin(s.me.h) * side * 44; const ay = r.y + Math.cos(s.me.h) * side * 44;
      const e = wrap(Math.atan2(ay - c.y, ax - c.x) - c.h); k.steer = Math.abs(e) > 0.07 ? Math.sign(e) : 0;
      k.throttle = Math.abs(e) < 1.1 && (d > 74 || s.me.v > c.v) ? 1 : 0; k.brake = d < 74 && c.v > s.me.v + 40 ? 1 : 0;
    } else if (cop.line) {
      const w = follow(c, cop.line, cop.from, { top: c.spec.max * factor, stopAt: null, was: cop.was });
      cop.was = w.steer; k.steer = w.steer; k.throttle = w.throttle ? 1 : 0; k.brake = w.brake ? 1 : 0;
    }
    if (cop.reverseMs > 0) { cop.reverseMs -= dt * 1000; k.throttle = 0; k.brake = 1; k.steer = -k.steer; }
    else if (Math.abs(c.v) < 22 && d > 100) { cop.stuckMs += dt * 1000; if (cop.stuckMs > 900) { cop.stuckMs = 0; cop.reverseMs = 700; } } else cop.stuckMs = 0;
    drive(c, k, { ...handling, maxFactor: factor }, dt);
    bump(cop);
    for (const o of s.cops) if (o !== cop) { const ox = o.car.x - c.x; const oy = o.car.y - c.y; const od = Math.hypot(ox, oy) || 1; if (od < 46) { c.x -= (ox / od) * (46 - od) * 0.5; c.y -= (oy / od) * (46 - od) * 0.5; } }
  }
  if (s.skin.mode !== 'getaway') return;
  if (seen) { s.seenMs += dt * 1000; s.unseenMs = 0; if (s.clean) { s.clean = false; } }
  else if (s.cops.length) {
    s.unseenMs += dt * 1000;
    if (s.unseenMs > LOSE_MS && !s.clean) { s.clean = true; s.tally.lostThem++; for (const c of s.cops) if (c.mode === 'chase') c.mode = 'search'; cue(s, 'lost', s.me.x, s.me.y); if (s.arrivedMs < 0) say(s, 'They’ve gone past! Shh'); }
  }
  s.nabMs = near && Math.abs(s.me.v) < 60 && s.arrivedMs < 0 ? s.nabMs + dt * 1000 : Math.max(0, s.nabMs - dt * 1600);
}

/** Copper's-eye view of the quiet run: how much they have noticed. */
export function stepNotice(s: RunState, dt: number): void {
  s.watched = false;
  const over = Math.max(0, Math.abs(s.me.v) - LIMIT * 1.06) / LIMIT;
  for (const h of s.hazards) {
    if ((h.kind !== 'patrol' && h.kind !== 'bobby') || !inBeam(s, h)) continue;
    s.watched = true;
    s.notice += (over > 0 ? 0.45 + over * 1.9 : 0) * dt * (1.05 - 0.3 * s.calm + 0.3 * s.difficulty);
    if (over > 0 && !h.hit) { h.hit = true; cue(s, 'whistle', h.x, h.y); }
  }
  for (const c of s.cops) if (c.mode === 'tail' && c.sees && Math.hypot(c.car.x - s.me.x, c.car.y - s.me.y) < 380) { s.watched = true; s.notice += (over > 0 ? 0.3 + over * 1.4 : 0) * dt; }
  if (!s.watched) s.notice = Math.max(0, s.notice - 0.035 * dt);
}

export function stepRival(s: RunState, dt: number): void {
  const r = s.rival; if (!r) return;
  if (r.phase === 'waiting') { r.v = Math.max(0, r.v - 400 * dt); if (s.stop && s.stop.id !== r.stopId && s.line && s.stop.phase === 'ahead') { 
    const on = nearestEdge(s.city, r.x, r.y); const k = edgeDir(on.edge, 1, s.city); const st = s.stop;
    const way = findRoute(s.city, { edge: on.edge.id, s: on.s, dir: k.x * Math.cos(r.h) + k.y * Math.sin(r.h) >= 0 ? 1 : -1 }, { edge: st.edge, s: alongEdge(s, st.edge, st.x, st.y), dir: st.dir }, { alleyCost: 9 });
    if (way) { r.stopId = st.id; r.took = 0; r.line = drawLine(s.city, way.legs, r, st); r.s = 0; r.phase = 'going'; r.pulled = 0; }
  } return; }
  if (r.phase === 'loading') {
    if (s.stop && s.stop.id === r.stopId && s.stop.phase === 'ahead' && r.took < Math.ceil(s.stop.crowd / 2) && s.ms - r.sinceMs > r.took * 450) { r.took++; s.stop.waiting = Math.max(0, s.stop.waiting - 1); s.tally.rivalTook++; }
    if (s.ms - r.sinceMs > 2300) { r.phase = 'waiting'; r.pulled = 1; }
    return;
  }
  const line = r.line!; const left = line.length - r.s; const stop = s.stops.find((k) => k.id === r.stopId);
  if (stop) {
    const pace = line.length / Math.max(1, (stop.parMs / 1000) * (1.42 - 0.2 * s.difficulty));
    let want = Math.min(pace * 1.12, 25 + left * 1.4);
    const me = relative(s, r.x, r.y); const near = Math.abs(me.l) < 44;
    // Sharp practice, but no ramming: it holds back behind you.
    if (near && me.f < 0 && me.f > -190) want = Math.min(want, Math.max(0, s.me.v - 10));
    r.v += Math.max(-420 * dt, Math.min(260 * dt, want - r.v)); r.s = Math.min(line.length, r.s + r.v * dt);
  }
  // It pulls up just past the shelter, leaving the bay to whoever turns up second.
  const past = Math.max(0, 1 - left / 240) * 132; const q = along(line, r.s); const p = { x: q.x + Math.cos(q.h) * past, y: q.y + Math.sin(q.h) * past, h: q.h }; const turn = Math.min(1, dt * 7);
  r.x += (p.x - r.x) * Math.min(1, dt * 14); r.y += (p.y - r.y) * Math.min(1, dt * 14); r.h = wrap(r.h + wrap(p.h - r.h) * turn);
  if (left < 6 && stop) { r.phase = stop.phase === 'ahead' ? 'loading' : 'waiting'; r.sinceMs = s.ms; if (r.phase === 'loading') cue(s, 'late', r.x, r.y); }
}
