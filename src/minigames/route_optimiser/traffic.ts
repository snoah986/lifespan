/** The Run — everyone else: cars that obey the lights, people on the pavements who do not intend to be hit. */
import { byCity } from '../../world/countries';
import { ALLEY_HALF, type City, type CityEdge, type CityNode, edgeDir, hash01, kerbSide, laneOff, pointOn, type Pt, wrap } from './city';
import { cue, type CarLook, onScreen, type Ped, relative, type RunState, type TrafficCar } from './state';

export const LIGHT_CYCLE = 9000;
export type Light = 'green' | 'amber' | 'red';
export function lightFor(node: CityNode, horizontal: boolean, ms: number): Light {
  const t = (ms + Math.floor(hash01(node.id + 7) * 2) * (LIGHT_CYCLE / 2) + (horizontal ? 0 : LIGHT_CYCLE / 2)) % LIGHT_CYCLE;
  return t < 3500 ? 'green' : t < 4300 ? 'amber' : 'red';
}
/** Half the width of the road being crossed at a node. */
export function crossHalf(city: City, node: CityNode, horizontal: boolean): number {
  let h = 0;
  for (const id of node.edges) { const e = city.edges[id]!; if (e.horizontal !== horizontal) h = Math.max(h, e.half); }
  return h || ALLEY_HALF;
}

const SIZES: Readonly<Record<CarLook, { len: number; wid: number; z: number; want: number }>> = {
  car: { len: 62, wid: 28, z: 16, want: 225 }, cab: { len: 66, wid: 29, z: 20, want: 235 }, van: { len: 72, wid: 32, z: 28, want: 205 }, lorry: { len: 112, wid: 38, z: 38, want: 175 },
  milk: { len: 60, wid: 30, z: 24, want: 90 }, bus: { len: 112, wid: 39, z: 52, want: 180 }, tram: { len: 150, wid: 38, z: 40, want: 190 }, police: { len: 68, wid: 30, z: 18, want: 210 },
};
export function trafficCount(s: RunState): number {
  const busy = s.ms / s.durationMs;
  return Math.round((s.skin.night ? 7 : 10) + s.difficulty * 5 + (busy > 0.7 ? 3 : 0));
}
export function makeCar(s: RunState, look: CarLook, edge: number, dir: 1 | -1, at: number): TrafficCar {
  const z = SIZES[look]; const e = s.city.edges[edge]!; const o = laneOff(e);
  const c: TrafficCar = { id: s.ids++, look, len: z.len, wid: z.wid, z: z.z, tint: Math.floor(s.rng() * 1000), want: z.want * (0.88 + s.rng() * 0.26), edge, dir, s: at, v: z.want * 0.7, lat: o, latTo: o, turn: null, ox: 0, oy: 0, oa: 0, ova: 0, x: 0, y: 0, h: 0, waitMs: 0, pullMs: 0, blink: 0, honkMs: 0, goesAtMs: -1, parked: false, asked: false, askMs: 0, passed: false };
  place(s.city, c);
  return c;
}
function pickLook(s: RunState): CarLook {
  const r = s.rng(); const y = s.input.year; const k = s.city.key;
  if (byCity(k, { london: false, new_york: false, berlin: true }) && r > 0.94) return 'tram';
  if (r < (byCity(k, { london: 0.14, new_york: 0.34, berlin: 0.14 }))) return 'cab';
  if (r < 0.3) return 'van';
  if (r < 0.4) return 'lorry';
  if (r < 0.47 && byCity(k, { london: true, new_york: false, berlin: false })) return y < 1985 && !s.skin.night ? 'milk' : 'bus';
  if (r < 0.52) return 'bus';
  return 'car';
}
export function place(city: City, c: TrafficCar): void {
  if (c.turn) {
    const t = c.turn.t; const u = 1 - t; const { p0, p1, p2 } = c.turn;
    c.x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x; c.y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y;
    c.h = Math.atan2(u * (p1.y - p0.y) + t * (p2.y - p1.y), u * (p1.x - p0.x) + t * (p2.x - p1.x));
  } else {
    const e = city.edges[c.edge]!; const d = edgeDir(e, c.dir, city); const k = kerbSide(d, city.side);
    const p = pointOn(city, e, c.dir > 0 ? c.s : e.len - c.s);
    c.x = p.x + k.x * c.lat; c.y = p.y + k.y * c.lat;
    const drift = Math.max(-0.4, Math.min(0.4, (c.latTo - c.lat) * 0.02)) * (c.v > 5 ? 1 : 0);
    c.h = Math.atan2(d.y + k.y * drift, d.x + k.x * drift);
  }
  c.x += c.ox; c.y += c.oy; c.h = wrap(c.h + c.oa);
}

export function spawnTraffic(s: RunState, first: boolean): void {
  const want = trafficCount(s);
  for (let i = s.cars.length - 1; i >= 0; i--) {
    const c = s.cars[i]!; const d = Math.hypot(c.x - s.me.x, c.y - s.me.y);
    if (d > 1650 || (c.waitMs > 9000 && !onScreen(s, c.x, c.y, -140))) s.cars.splice(i, 1);
  }
  for (let tries = 0; tries < (first ? 160 : 5) && s.cars.length < want; tries++) {
    const e = s.city.edges[Math.floor(s.rng() * s.city.edges.length)]!; const r = s.rng(); const dir: 1 | -1 = s.rng() < 0.5 ? 1 : -1; const look = pickLook(s);
    if (e.kind === 'alley' || e.closed || e.len < 260) continue;
    const at = 120 + r * (e.len - 240);
    const p = pointOn(s.city, e, dir > 0 ? at : e.len - at);
    const d = Math.hypot(p.x - s.me.x, p.y - s.me.y);
    if (d > 1450 || d < (first ? 300 : 780) || (!first && onScreen(s, p.x, p.y, -170))) continue;
    if (s.cars.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < 190)) continue;
    s.cars.push(makeCar(s, look, e.id, dir, at));
  }
}

export function stepTraffic(s: RunState, dt: number): void {
  const city = s.city;
  for (const c of s.cars) {
    // Knocked about: slide back to where it was going.
    const back = Math.exp(-1.6 * dt); c.ox *= back; c.oy *= back; c.oa = (c.oa + c.ova * dt) * back; c.ova *= Math.exp(-3 * dt);
    c.honkMs = Math.max(0, c.honkMs - dt * 1000); c.pullMs = Math.max(0, c.pullMs - dt * 1000);
    if (c.parked) {
      if (c.goesAtMs >= 0 && s.ms >= c.goesAtMs) { c.parked = false; c.latTo = laneOff(city.edges[c.edge]!); c.v = 40; }
      place(city, c); continue;
    }
    let want = c.pullMs > 0 ? 60 : c.want;
    if (Math.hypot(c.ox, c.oy) > 8 || Math.abs(c.oa) > 0.25) want = 0;
    // The player, or anything else, in front.
    const f = Math.cos(c.h); const g = Math.sin(c.h);
    const ahead = (x: number, y: number, room: number, wid: number, theirs: number): void => {
      const dx = x - c.x; const dy = y - c.y; const d = dx * f + dy * g - c.len / 2 - room;
      if (d < -c.len / 2 || d > 260 || Math.abs(-dx * g + dy * f) > (c.wid + wid) / 2 + 3) return;
      want = Math.min(want, Math.max(0, theirs + (d - 26) * 2.2));
    };
    ahead(s.me.x, s.me.y, s.me.spec.len / 2, s.me.spec.wid, Math.max(0, Math.cos(s.me.h - c.h)) * Math.abs(s.me.v));
    if (s.rival) ahead(s.rival.x, s.rival.y, 58, 40, s.rival.v);
    for (const o of s.cars) if (o !== c && Math.abs(o.x - c.x) + Math.abs(o.y - c.y) < 420 && Math.cos(o.h - c.h) > 0.3) ahead(o.x, o.y, o.len / 2, o.wid, o.parked ? 0 : o.v);
    for (const h of s.hazards) if (h.phase === 'cross' && h.crossed > 0 && h.kind !== 'pullout') ahead(h.x, h.y, 12, 20, 0);
    if (c.pullMs > 0 && !c.turn) c.latTo = laneOff(city.edges[c.edge]!) + 24; else if (!c.turn) c.latTo = laneOff(city.edges[c.edge]!);
    c.lat += Math.max(-46 * dt, Math.min(46 * dt, c.latTo - c.lat));

    if (c.turn) {
      if (c.turn.edge >= 0) want = Math.min(want, Math.max(110, want * 0.75));
      c.v += Math.max(-560 * dt, Math.min(240 * dt, want - c.v));
      c.turn.t += (c.v * dt) / c.turn.len;
      if (c.turn.t >= 1) { const e = city.edges[c.turn.edge]!; const n = city.nodes[c.turn.dir > 0 ? e.a : e.b]!; c.edge = c.turn.edge; c.dir = c.turn.dir; c.s = crossHalf(city, n, e.horizontal) + 8; c.lat = laneOff(e); c.latTo = c.lat; c.turn = null; c.blink = 0; }
    } else {
      const e = city.edges[c.edge]!; const node = city.nodes[c.dir > 0 ? e.b : e.a]!;
      const line = node.mouth ? e.len : e.len - crossHalf(city, node, e.horizontal) - 10;
      const left = line - c.s - c.len / 2;
      if (!node.mouth && left < 240) {
        const red = node.lights && lightFor(node, e.horizontal, s.ms) !== 'green';
        const busy = !node.lights && s.cars.some((o) => o !== c && o.turn && Math.hypot(o.x - node.x, o.y - node.y) < 120 && Math.abs(Math.sin(o.h - c.h)) > 0.5);
        const player = !node.lights && Math.hypot(s.me.x - node.x, s.me.y - node.y) < 150 && Math.abs(Math.sin(s.me.h - c.h)) > 0.5;
        if ((red || busy || player) && left > -20 && c.waitMs < 7000) want = Math.min(want, Math.max(0, left * 2));
      }
      c.v += Math.max(-560 * dt, Math.min(240 * dt, want - c.v));
      c.s += c.v * dt;
      if (c.s + (node.mouth ? 0 : c.len / 2) >= line) nextRoad(s, c, e, node);
    }
    c.waitMs = c.v < 12 ? c.waitMs + dt * 1000 : 0;
    place(city, c);
  }
}
function nextRoad(s: RunState, c: TrafficCar, e: CityEdge, node: CityNode): void {
  const city = s.city; const options: number[] = [];
  for (const id of node.edges) { const f = city.edges[id]!; if (id === e.id || f.kind === 'alley' || (f.closed && node.edges.length > 2)) continue; options.push(id, ...(f.horizontal === e.horizontal ? [id, id] : [])); }
  const pick = options.length ? options[Math.floor(s.rng() * options.length)]! : e.id;
  const f = city.edges[pick]!; const dir: 1 | -1 = f.a === node.id ? 1 : -1;
  if (node.mouth && f.horizontal === e.horizontal) { c.edge = f.id; c.dir = dir; c.s = Math.max(0, c.s - e.len); return; }
  const d1 = edgeDir(e, c.dir, city); const k1 = kerbSide(d1, city.side); const d2 = edgeDir(f, dir, city); const k2 = kerbSide(d2, city.side); const o2 = laneOff(f);
  const p0 = { x: c.x - c.ox, y: c.y - c.oy }; const out = crossHalf(city, node, f.horizontal) + 8;
  const p2 = { x: node.x + d2.x * out + k2.x * o2, y: node.y + d2.y * out + k2.y * o2 };
  const p1 = f.horizontal === e.horizontal ? { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 } : { x: node.x + k1.x * c.lat + k2.x * o2, y: node.y + k1.y * c.lat + k2.y * o2 };
  const len = Math.max(40, Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y));
  c.turn = { t: 0, len: len * 0.94, p0, p1, p2, edge: f.id, dir };
  if (f.horizontal !== e.horizontal) c.blink = d1.x * d2.y - d1.y * d2.x > 0 ? 1 : -1;
}

/** The horn: people jump clear, slower cars pull in, and whoever was about to pull out thinks again. */
export function soundHorn(s: RunState): void {
  s.hornMs = 420; s.tally.horns++;
  cue(s, 'horn', s.me.x, s.me.y);
  const range = s.skin.vehicle === 'ambulance' ? 640 : 470;
  for (const c of s.cars) {
    const r = relative(s, c.x, c.y);
    if (r.f < -40 || r.f > range || Math.abs(r.l) > 95 || Math.cos(c.h - s.me.h) < 0.6) continue;
    if (c.parked && c.goesAtMs > s.ms) { c.goesAtMs = -1; c.blink = 0; }
    else if (!c.parked && !c.turn) { c.pullMs = 2600; c.blink = s.city.side; }
  }
  for (const h of s.hazards) {
    if (h.phase !== 'cross' || h.kind === 'patrol' || h.kind === 'bobby' || h.kind === 'pullout') continue;
    const r = relative(s, h.x, h.y);
    if (r.f < -10 || r.f > 640 || Math.abs(r.l) > 260) continue;
    h.phase = 'leap'; h.t = 0; h.answered = true; s.tally.leaps++;
    cue(s, 'leap', h.x, h.y);
  }
  for (const p of s.peds) { const r = relative(s, p.x, p.y); if (p.mode === 'walk' && r.f > -30 && r.f < 260 && Math.abs(r.l) < 60) leap(s, p); }
}

// ---------------------------------------------------------------------------------------------------------------------
// People on the pavement

const INSET = 18;
function ringPoint(b: { x: number; y: number; w: number; h: number }, at: number): { x: number; y: number; h: number; len: number } {
  const w = b.w - INSET * 2; const h = b.h - INSET * 2; const len = (w + h) * 2; let s = ((at % len) + len) % len;
  const x = b.x + INSET; const y = b.y + INSET;
  if (s < w) return { x: x + s, y, h: 0, len };
  s -= w; if (s < h) return { x: x + w, y: y + s, h: Math.PI / 2, len };
  s -= h; if (s < w) return { x: x + w - s, y: y + h, h: Math.PI, len };
  s -= w; return { x, y: y + h - s, h: -Math.PI / 2, len };
}
export function spawnPeople(s: RunState, first: boolean): void {
  const want = s.skin.night ? 16 : 30;
  for (let i = s.peds.length - 1; i >= 0; i--) { const p = s.peds[i]!; if (Math.hypot(p.x - s.me.x, p.y - s.me.y) > 1050) s.peds.splice(i, 1); }
  for (let tries = 0; tries < (first ? 260 : 8) && s.peds.length < want; tries++) {
    const b = s.city.blocks[Math.floor(s.rng() * s.city.blocks.length)]!; const at = s.rng() * 4000; const sp = 26 + s.rng() * 24; const dir: 1 | -1 = s.rng() < 0.5 ? 1 : -1;
    const q = ringPoint(b, at); const d = Math.hypot(q.x - s.me.x, q.y - s.me.y);
    if (d > 980 || (!first && onScreen(s, q.x, q.y, -40))) continue;
    s.peds.push({ id: s.ids++, seed: Math.floor(s.rng() * 1e6), block: b.id, s: at, dir, sp, x: q.x, y: q.y, h: q.h, mode: 'walk', t: 0, lx: 0, ly: 0, phase: s.rng() });
  }
}
export function leap(s: RunState, p: Ped): void {
  if (p.mode === 'leap') return;
  const r = relative(s, p.x, p.y); const side = r.l >= 0 ? 1 : -1;
  p.mode = 'leap'; p.t = 0; p.lx = -Math.sin(s.me.h) * side; p.ly = Math.cos(s.me.h) * side;
  s.tally.leaps++;
  cue(s, 'leap', p.x, p.y);
}
export function stepPeople(s: RunState, dt: number): void {
  const half = s.me.spec.wid / 2; const v = Math.abs(s.me.v);
  for (const p of s.peds) {
    p.t += dt * 1000;
    if (p.mode === 'leap') {
      const k = Math.max(0, 1 - p.t / 420); p.x += p.lx * 300 * k * dt; p.y += p.ly * 300 * k * dt; p.h = Math.atan2(p.ly, p.lx);
      if (p.t > 480) { p.mode = 'fist'; p.t = 0; }
    } else if (p.mode === 'fist') {
      p.h = Math.atan2(s.me.y - p.y, s.me.x - p.x);
      if (p.t > 1500) p.mode = 'walk';
    } else {
      p.s += p.sp * p.dir * dt; p.phase = (p.phase + p.sp * dt * 0.034) % 1;
      const q = ringPoint(s.city.blocks[p.block]!, p.s);
      p.x += (q.x - p.x) * Math.min(1, dt * 4); p.y += (q.y - p.y) * Math.min(1, dt * 4); p.h = q.h + (p.dir < 0 ? Math.PI : 0);
    }
    if (p.mode !== 'leap' && v > 40) {
      const r = relative(s, p.x, p.y); const reach = s.me.spec.len / 2 + 22 + v * 0.16;
      if (r.f > -s.me.spec.len / 2 && r.f < reach && Math.abs(r.l) < half + 15) leap(s, p);
    }
  }
}

/** A point beside the road, and the way across, for something about to happen there. */
export function kerbPoint(city: City, e: CityEdge, dir: 1 | -1, at: number): { road: Pt; kerb: Pt; across: Pt } {
  const d = edgeDir(e, dir, city); const k = kerbSide(d, city.side); const p = pointOn(city, e, at);
  return { road: p, kerb: { x: p.x + k.x * (e.half + 6), y: p.y + k.y * (e.half + 6) }, across: { x: -k.x, y: -k.y } };
}
