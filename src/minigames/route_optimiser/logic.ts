/**
 * The Run — the whole simulation: pure, seeded, and advanced in steps of 1/120 s.
 *
 * You drive. The way is drawn on the road; the clock, the traffic and somebody with a reason to be awkward do the rest.
 * Act one is clear streets, act two shuts one of them, and act three is the last stop with everything at once.
 */
import { byCity } from '../../world/countries';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema, gradeForScore, type MinigameInput, type MinigameResult } from '../types';
import {
  blocksAround, type Block, buildCity, drawLine, edgeDir, hash01, kerbSide, nearestEdge, pointOn, project, type Prop, surfaceAt, wrap,
} from './city';
import type { RouteSkin, StopKind } from './skins';
import { cue, onScreen, relative, type RunState, type Stop } from './state';
import { crossHalf, lightFor, soundHorn, spawnPeople, spawnTraffic, stepPeople, stepTraffic } from './traffic';
import { addCop, answer, clearKerb, closeAStreet, LIMIT, NAB_MS, route, say, sayOne, scheduleHazards, stepClosures, stepCops, stepHazards, stepNotice, stepRival, warn } from './trouble';
import { type Controls, drive, follow, hull, makeVehicle, SPECS } from './vehicle';

export const ROUTE_OPTIMISER_ID = 'route_optimiser' as const;
export const ACT_TWO = 0.27;
export const ACT_THREE = 0.7;
export const PICTURE_MS = 1500;
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const clamp01 = (v: number): number => clamp(Number.isFinite(v) ? v : 0, 0, 1);
const round3 = (v: number): number => Math.round(v * 1000) / 1000;

export function durationMsOf(input: MinigameInput): number {
  return Math.round(clamp(Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75, 15, 300)) * 1000;
}
/** How long one errand should take, stop to stop, for a decent driver. */
export const legSeconds = (T: number): number => clamp(5.4 + T / 17, 6.4, 13.5);

// ---------------------------------------------------------------------------------------------------------------------
// Setting off

export function createRun(input: MinigameInput, skin: RouteSkin, stream: RandomStream): RunState {
  const rng = (): number => stream.next();
  const key = String(input.city).includes('york') ? 'new_york' : String(input.city).includes('berlin') ? 'berlin' : 'london';
  const city = buildCity(key, input.year, rng);
  const ability = (id: 'coordination' | 'stressTolerance'): number => ((input.attributes[id] ?? 10) - 1) / 19;
  const mastery = clamp01((input.mastery ?? 0) / 20);
  // Start somewhere in the middle, on a proper street, pointing down it.
  const starts = city.edges.filter((e) => e.kind !== 'alley' && e.len > 460 && [e.a, e.b].every((n) => { const q = city.nodes[n]!; return q.x > city.xs[1]! - 1 && q.x < city.xs[6]! + 1 && q.y > city.ys[1]! - 1 && q.y < city.ys[6]! + 1; }));
  const e = starts[Math.floor(rng() * starts.length)] ?? city.edges[0]!;
  const facing: 1 | -1 = rng() < 0.5 ? 1 : -1; const d = edgeDir(e, facing, city); const k = kerbSide(d, city.side);
  const p = pointOn(city, e, facing > 0 ? 190 : e.len - 190); const x = p.x + k.x * 32; const y = p.y + k.y * 32; const h = Math.atan2(d.y, d.x);
  const spec = SPECS[skin.vehicle];
  const s: RunState = {
    input, skin, city, rng, durationMs: durationMsOf(input), difficulty: clamp01(input.difficulty),
    skill: clamp01(ability('coordination') * 0.65 + mastery * 0.35), calm: clamp01(ability('stressTolerance') * 0.75 + mastery * 0.25),
    ms: 0, steps: 0, borrowedMs: 0,
    me: makeVehicle(skin.vehicle, x, y, h), on: { edge: e, s: 0, off: 0 }, facing,
    cam: { x: x + d.x * 120, y: y + d.y * 120, h, tall: 720 },
    line: null, lineEdges: new Set(), lineS: 0, lineD: 0, planMs: -9999, was: 0, stuckMs: 0, backMs: 0, waitMs: 0, offMs: 0, wish: { up: false, down: false, left: false, right: false },
    corner: { d: Infinity, bend: 0, x: 0, y: 0, key: '', hot: false },
    stops: [], stop: null, nextKind: 0, cars: [], peds: [], hazards: [], cops: [], rival: null, closures: [], geysers: [], puddles: [],
    ids: 1, hazardAtMs: 2300, hazardIdx: Math.floor(rng() * 5), warned: new Set(), asks: [], pressed: { confirm: -9999, alt: -9999, down: -9999 }, warnings: [], twists: 0,
    rain: 0, fog: 0, beatMs: 0, hands: { hand: false, brake: false },
    sway: { x: 0, y: 0, vx: 0, vy: 0 }, comfort: 1, load: 6, loadMax: 6, joltMs: -9999, flingMs: -9999, aboard: skin.mode === 'bus' ? 2 : 0,
    notice: 0, heldMs: 0, seenMs: 0, unseenMs: 0, nabMs: 0, clean: false, watched: false,
    condition: 1, injured: false, hitMs: -9999, hitBy: '', hornMs: 0, pushMs: -9999, surface: 'road', cabin: null, street: null, lines: Math.floor(rng() * 3), cues: [], skids: [],
    tally: { crashes: 0, scrapes: 0, knocked: 0, leaps: 0, reflexes: 0, near: 0, slides: 0, horns: 0, jolts: 0, boarded: 0, offered: 0, spotted: 0, redLights: 0, nabbed: 0, lostThem: 0, rivalTook: 0, polite: 0, asked: 0, sharp: 0 },
    arrivedMs: -1, seenArriving: false, pictureMs: -1, outcome: null, touched: [],
  };
  clearKerb(s, x, y, 90 + spec.len);
  // Standing water, where the gutters gave up.
  for (let i = 0; i < 60; i++) { const g = city.edges[Math.floor(rng() * city.edges.length)]!; const q = pointOn(city, g, rng() * g.len); const o = (rng() < 0.5 ? -1 : 1) * (g.half - 20) * (g.kind === 'alley' ? 0.3 : 1); s.puddles.push({ x: q.x + (g.horizontal ? 0 : o), y: q.y + (g.horizontal ? o : 0), r: 16 + rng() * 22 }); }
  nearestEdge(city, x, y, s.on);
  nextStop(s);
  if (skin.id === 'bus') s.rival = { line: null, s: 0, v: 0, x: x - d.x * 210, y: y - d.y * 210, h, stopId: -1, phase: 'waiting', sinceMs: 0, took: 0, pulled: 0 };
  if (s.rival) clearKerb(s, s.rival.x, s.rival.y, 120);
  spawnTraffic(s, true); spawnPeople(s, true);
  plan(s); wish(s);
  return s;
}

/** Pick the next place to go: about the right distance away, on the right side of a proper street. */
function nextStop(s: RunState): void {
  const T = s.durationMs / 1000; const t = s.ms / 1000; const leg = legSeconds(T);
  const final = s.stops.length > 0 && t + leg > T * (ACT_THREE + 0.08);
  const spec = s.me.spec; const cruise = (s.skin.mode === 'quiet' ? LIMIT * 0.8 : spec.max * 0.54);
  const secs = final ? Math.max(5.2, (T * 0.9 - t) * 0.86) : leg - 1.7;
  const wanted = clamp(secs * cruise, 900, 5200);
  const kind: StopKind = final ? s.skin.finish : s.skin.stops[s.nextKind++ % s.skin.stops.length]!;
  let best: { edge: number; dir: 1 | -1; at: number; length: number } | null = null; let score = Infinity;
  for (const e of s.city.edges) {
    if (e.kind === 'alley' || e.closed || e.len < 400 || e.id === s.on.edge.id) continue;
    const m = pointOn(s.city, e, e.len / 2); const crow = Math.abs(m.x - s.me.x) + Math.abs(m.y - s.me.y);
    if (crow > wanted * 1.15 || crow < 420) continue;
    for (const dir of [1, -1] as const) {
      const at = e.len * (dir > 0 ? 0.62 : 0.38);
      const jitter = s.rng() * 420;
      if (Math.abs(crow - wanted) + jitter - 500 > score) continue;
      s.stop = null;
      const way = routeTo(s, e.id, at, dir);
      if (!way) continue;
      const q = Math.abs(way.length - wanted) + jitter + (s.stops.some((k) => k.edge === e.id) ? 900 : 0);
      if (q < score) { score = q; best = { edge: e.id, dir, at, length: way.length }; }
    }
  }
  const pick = best ?? { edge: s.on.edge.id, dir: s.facing, at: s.on.edge.len / 2, length: 600 };
  const e = s.city.edges[pick.edge]!; const d = edgeDir(e, pick.dir, s.city); const k = kerbSide(d, s.city.side); const p = pointOn(s.city, e, pick.at);
  const off = e.half - spec.wid / 2 - 9; const x = p.x + k.x * off; const y = p.y + k.y * off;
  const parMs = Math.round((pick.length / cruise) * 1000 + 700);
  const loose = 1.18 - 0.12 * s.difficulty;
  const crowd = s.skin.mode === 'bus' ? 3 + Math.floor(s.rng() * 3) + (final ? 2 : 0) : 1;
  const stop: Stop = {
    id: s.ids++, kind, final, weight: final ? 2 : 1, edge: pick.edge, dir: pick.dir, x, y, h: Math.atan2(d.y, d.x), kx: p.x + k.x * (e.half + 15), ky: p.y + k.y * (e.half + 15), seed: Math.floor(s.rng() * 1e6),
    setAtMs: s.ms, parMs, dueMs: s.ms + parMs * loose, goneMs: final ? s.durationMs : Math.min(s.ms + parMs * loose + Math.max(3200, parMs * 0.75), s.durationMs * (ACT_THREE + 0.06)),
    waiting: crowd, crowd, phase: 'ahead', sinceMs: 0, accuracy: 0, early: 0, sulk: 0,
  };
  s.stops.push(stop); s.stop = stop; s.tally.offered += s.skin.mode === 'bus' ? crowd : 0;
  clearKerb(s, x, y, kind === 'gate' ? 40 : 100 + spec.len * 0.4);
  if (kind !== 'gate') { clearKerb(s, x - d.x * 130, y - d.y * 130, 90); clearKerb(s, x + d.x * 130, y + d.y * 130, 80); }
  s.planMs = -9999;
  if (final) { say(s, s.skin.say.last, null, 3000); cue(s, 'last', x, y); }
}
function routeTo(s: RunState, edge: number, at: number, dir: 1 | -1): ReturnType<typeof route> {
  const e = s.city.edges[edge]!; const p = pointOn(s.city, e, at);
  s.stop = { edge, dir, x: p.x, y: p.y } as Stop;
  const way = route(s); s.stop = null;
  return way;
}

function plan(s: RunState): void {
  s.planMs = s.ms;
  if (!s.stop) { s.line = null; return; }
  const way = route(s, true);
  if (!way) { s.line = null; return; }
  s.line = drawLine(s.city, way.legs, s.me, s.stop); s.lineS = 0; s.lineD = 0;
  s.lineEdges.clear(); for (const l of way.legs) s.lineEdges.add(l.edge);
}

// ---------------------------------------------------------------------------------------------------------------------
// A step

export function stepRun(s: RunState, k: Controls, horn: boolean, dt: number): void {
  s.ms += dt * 1000; s.steps++;
  const act = s.ms / s.durationMs;
  const over = s.arrivedMs >= 0;
  const c = s.me;
  s.hornMs = Math.max(0, s.hornMs - dt * 1000);
  if (!over) { if (horn) answer(s, 'confirm'); if (k.hand && !s.hands.hand) answer(s, 'alt'); if (k.brake > 0 && !s.hands.brake) answer(s, 'down'); }
  s.hands.hand = k.hand; s.hands.brake = k.brake > 0;
  if (horn && !over && s.hornMs < 120) { soundHorn(s); if (s.skin.mode === 'quiet') s.notice += s.watched ? 0.22 : 0.05; }

  // Weather: dry, then whatever the last act has saved up.
  const wet = act > ACT_THREE - 0.02 && s.skin.mode !== 'quiet' ? 1 : 0; s.rain += (wet - s.rain) * dt * 0.8;
  const thick = (s.skin.mode === 'quiet' ? act > ACT_THREE : s.twists >= 2 && act > 0.5 && act < ACT_THREE) ? 1 : 0; s.fog += (thick - s.fog) * dt * 0.5;

  if (s.steps % 4 === 0) { nearestEdge(s.city, c.x, c.y, s.on); const d = edgeDir(s.on.edge, 1, s.city); const dot = d.x * Math.cos(c.h) + d.y * Math.sin(c.h); if (Math.abs(dot) > 0.35) s.facing = dot > 0 ? 1 : -1; s.surface = surfaceAt(s.city, c.x, c.y); }
  let slick = 1;
  for (const p of s.puddles) if (Math.abs(p.x - c.x) < p.r && Math.abs(p.y - c.y) < p.r && Math.hypot(p.x - c.x, p.y - c.y) < p.r) { slick = p.r > 40 ? 0.42 : 0.7; if (Math.abs(c.v) > 130 && s.steps % 10 === 0) cue(s, 'splash', c.x, c.y, p.r > 40 ? 2 : 1, c.h); break; }

  // The driver.
  const serving = s.stop?.phase === 'serving';
  const held = serving || s.heldMs > 0 || over;
  s.heldMs = Math.max(0, s.heldMs - dt * 1000);
  const ctl: Controls = held ? { throttle: 0, brake: Math.abs(c.v) > 6 ? 0.8 : 0, steer: over ? 0 : k.steer * 0.3, hand: false } : k;
  const off = s.surface === 'pavement' ? 0.8 : s.surface === 'grass' ? 0.72 : 1;
  const paid = drive(c, ctl, { grip: (1 - 0.28 * s.rain) * slick * (0.92 + 0.3 * s.skill), steerRate: 0.94 + 0.22 * s.skill, maxFactor: off, soft: 0 }, dt);
  if (held && Math.abs(c.v) < 8 && ctl.brake === 0) { c.vx *= 0.8; c.vy *= 0.8; }
  if (paid) { s.tally.slides++; s.pushMs = s.ms; cue(s, 'boost', c.x, c.y, 1, c.h); if (s.skin.mode === 'quiet') s.notice += s.watched ? 0.3 : 0.06; }
  if (Math.abs(c.slip) > 0.16 && Math.abs(c.v) > 90 && s.steps % 3 === 0) { s.skids.push({ x: c.x - Math.cos(c.h) * c.spec.len * 0.33, y: c.y - Math.sin(c.h) * c.spec.len * 0.33, a: c.h, w: c.spec.wid * 0.7 }); if (s.skids.length > 420) s.skids.splice(0, 60); if (s.steps % 9 === 0) cue(s, 'slide', c.x, c.y, Math.abs(c.slip), c.h); }
  // Hands off the wheel and near enough straight: the car finds the line of the road by itself.
  if (ctl.steer === 0 && Math.abs(c.v) > 50 && !ctl.hand) {
    const d = edgeDir(s.on.edge, s.facing, s.city); const e = wrap(Math.atan2(d.y, d.x) - c.h);
    if (Math.abs(e) < 0.5) c.h = wrap(c.h + e * (1 - Math.exp(-(2 + 2.4 * s.skill) * dt)));
  }
  collideWorld(s, c, dt, true);
  collideCars(s);
  if (s.steps % 2 === 0) hitProps(s, dt * 2);
  camera(s, dt);

  // Everyone else.
  if (s.steps % 24 === 0) { spawnTraffic(s, false); spawnPeople(s, false); }
  stepTraffic(s, dt); stepPeople(s, dt); stepHazards(s, dt); stepClosures(s, dt); stepRival(s, dt);
  stepCops(s, dt, (cop) => { collideWorld(s, cop.car, dt, false); bumpCop(s, cop.car, cop); });
  if (s.skin.mode === 'quiet') stepNotice(s, dt);
  if (!over) { scheduleHazards(s); acts(s, act); trouble(s); }
  stepBack(s, dt);

  // The errand.
  if (s.steps % 4 === 0 && !over) {
    if (s.stop) errand(s);
    if (s.line) { const p = project(s.line, c.x, c.y, Math.max(0, s.lineS - 120)); s.lineS = p.s; s.lineD = p.d; }
    // Think again when properly off the line: further off counts sooner.
    const e = s.on.edge; const deep = Math.min(s.on.s, e.len - s.on.s) > 170;
    s.offMs = s.lineD > 130 || (deep && !s.lineEdges.has(e.id)) ? s.offMs + dt * 4000 : 0;
    if (s.ms - s.planMs > 500 && (!s.line || s.offMs > (s.lineD > 260 ? 60 : 420))) { plan(s); s.offMs = 0; }
    else if (s.planMs < 0) plan(s);
    wish(s);
  }
  // Last act: the heart of the thing beats faster as the clock runs down.
  const bpm = act < ACT_THREE ? 0 : 104 + (act - ACT_THREE) * 190;
  if (bpm && !over) { s.beatMs += dt * 1000; if (s.beatMs > 60000 / bpm) { s.beatMs = 0; cue(s, 'beat', c.x, c.y, act); } }

  if (!over && s.ms >= s.durationMs) { s.arrivedMs = s.ms; s.pictureMs = s.ms; settle(s, false); }
  if (over && s.pictureMs < 0 && s.ms >= Math.min(s.durationMs, s.arrivedMs + 1500)) s.pictureMs = s.ms;
}
/** The picture is held long enough to enjoy, and the session never ends early. */
export function finished(s: RunState): boolean {
  if (s.pictureMs < 0) return false;
  return s.ms >= Math.min(s.durationMs + PICTURE_MS, Math.max(s.durationMs * 0.93, s.pictureMs + 2300));
}

function acts(s: RunState, act: number): void {
  const T = s.durationMs / 1000;
  if (s.twists === 0 && act > 0.31 && s.steps % 30 === 0) { if (closeAStreet(s, s.skin.mode === 'quiet' ? 'checkpoint' : s.skin.mode === 'getaway' ? 'roadblock' : s.input.sessionId.length % 2 ? 'parade' : 'main')) { s.twists = 1; if (s.skin.mode === 'getaway') addCop(s, 'chase', true); } else if (act > 0.6) s.twists = 1; }
  if (s.twists === 1 && T >= 60 && act > 0.5 && s.steps % 30 === 0) { if (closeAStreet(s, s.skin.mode === 'getaway' ? 'roadblock' : s.skin.mode === 'quiet' ? 'checkpoint' : s.input.sessionId.length % 2 ? 'main' : 'parade') || act > 0.64) s.twists = 2; }
  if (s.skin.mode === 'getaway') {
    const want = act < 0.05 ? 0 : act < 0.4 ? 1 : act < ACT_THREE ? 2 : 2 + (s.difficulty > 0.35 ? 1 : 0);
    if (s.cops.length < want && s.steps % 60 === 0) addCop(s, 'chase', s.cops.length > 0);
    for (let i = s.cops.length - 1; i >= 0; i--) { const c = s.cops[i]!; if (Math.hypot(c.car.x - s.me.x, c.car.y - s.me.y) > 2100) s.cops.splice(i, 1); }
  }
  if (s.skin.mode === 'quiet' && act > ACT_THREE + 0.03 && !s.warned.has('tail')) { s.warned.add('tail'); addCop(s, 'tail', false); if (s.cops.length) say(s, 'Don’t look round. Behind us'); }
}

function trouble(s: RunState): void {
  if (s.skin.mode === 'getaway' && s.nabMs > NAB_MS) {
    s.nabMs = 0; s.tally.nabbed++; s.condition = Math.max(0, s.condition - 0.15);
    if (s.ms > s.durationMs * 0.8) { s.arrivedMs = s.ms; settle(s, false); return; }
    for (const c of s.cops) { c.mode = 'stunned'; c.stunMs = 2600; }
    say(s, 'He had the door handle! Go! GO!'); cue(s, 'whistle', s.me.x, s.me.y);
  }
  if (s.skin.mode === 'quiet' && s.notice >= 1) {
    s.notice = 0.45; s.tally.spotted++; s.heldMs = 2300; cue(s, 'whistle', s.me.x, s.me.y); cue(s, 'siren', s.me.x, s.me.y);
    say(s, 'In a hurry, are we, sir?', { x: s.me.x + 40, y: s.me.y - 40 }, 2200);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The errand: getting there, stopping well, and what they thought of it

export const BAY = { long: 74, wide: 46 } as const;
function errand(s: RunState): void {
  const st = s.stop!; const c = s.me;
  const f = Math.cos(st.h); const g = Math.sin(st.h); const dx = c.x - st.x; const dy = c.y - st.y;
  const alongBay = dx * f + dy * g; const across = -dx * g + dy * f;
  if (st.phase === 'ahead') {
    const gate = st.kind === 'gate';
    const slack = 1 + 0.2 * s.skill;
    const inside = Math.abs(alongBay) < (gate ? 70 : BAY.long * slack) && Math.abs(across) < (gate ? 95 : BAY.wide * slack);
    if (inside && (gate || Math.abs(c.v) < 34)) {
      st.phase = 'serving'; st.sinceMs = s.ms;
      st.accuracy = gate ? 1 : clamp01(1.08 - Math.abs(alongBay) / (BAY.long * 1.25) - Math.max(0, Math.abs(across) - 16) / 90);
      st.early = clamp01(1 - (s.ms - st.setAtMs - st.parMs * 0.92) / Math.max(1, (st.dueMs - st.setAtMs) * 0.62));
      if (gate) { done(s, st); return; }
      cue(s, 'door', st.kx, st.ky);
      return;
    }
    if (s.ms > st.dueMs) { if (!st.sulk) { st.sulk = 1; if (onScreen(s, st.kx, st.ky)) sayOne(s, s.skin.say.late, { x: st.kx, y: st.ky }); } }
    if (s.ms > st.goneMs && !st.final) { st.phase = 'missed'; st.sinceMs = s.ms; cue(s, 'late', st.x, st.y); if (s.skin.mode === 'bus') st.waiting = 0; sayOne(s, s.skin.say.late); nextStop(s); }
  } else if (st.phase === 'serving') {
    const T = s.durationMs / 1000; const dwell = T < 45 ? 900 : 1300;
    if (s.ms - st.sinceMs > dwell) done(s, st);
  }
}
function done(s: RunState, st: Stop): void {
  st.phase = 'done'; st.sinceMs = s.ms;
  if (s.skin.mode === 'bus') { s.tally.boarded += st.waiting; s.aboard += st.waiting; }
  else if (st.kind === 'hail' || st.kind === 'patient' || st.kind === 'mate' || st.kind === 'quay') s.aboard = 1;
  else if (st.kind === 'setdown' || st.kind === 'hospital') s.aboard = 0;
  s.comfort = Math.min(1, s.comfort + 0.05);
  cue(s, 'served', st.kx, st.ky, st.accuracy);
  if (st.final) { s.arrivedMs = s.ms; s.seenArriving = s.skin.mode === 'getaway' && s.cops.some((c) => c.sees && Math.hypot(c.car.x - s.me.x, c.car.y - s.me.y) < 700); settle(s, true); cue(s, 'cheer', st.kx, st.ky, scoreOf(s)); return; }
  if (st.accuracy > 0.86 && s.skin.mode === 'bus') { cue(s, 'cheer', st.kx, st.ky, 0.4); s.comfort = Math.min(1, s.comfort + 0.05); }
  if (s.skin.stops[(s.nextKind - 1) % s.skin.stops.length] !== 'gate') sayOne(s, s.skin.say.served);
  nextStop(s);
}
function settle(s: RunState, there: boolean): void {
  const sc = scoreOf(s);
  s.outcome = !there ? 'lost' : sc >= 0.62 && !s.seenArriving ? 'won' : 'soso';
}

// ---------------------------------------------------------------------------------------------------------------------
// The back of the vehicle

function stepBack(s: RunState, dt: number): void {
  const c = s.me; const w = s.sway; const tall = s.skin.mode === 'bus' ? 1.25 : 1;
  const px = clamp(-c.ax / 950, -1.6, 1.6) * tall; const py = clamp(-c.ay / 1050, -1.6, 1.6) * tall;
  // y is along the vehicle (forward is +), x across it.
  w.vy += ((px - w.y) * 34 - w.vy * 6.4) * dt; w.vx += ((py - w.x) * 34 - w.vx * 6.4) * dt; w.y += w.vy * dt; w.x += w.vx * dt;
  const lean = Math.hypot(w.x, w.y); const tough = 0.62 + 0.14 * s.skill - 0.06 * s.difficulty;
  if (lean > tough) s.comfort = Math.max(0, s.comfort - (lean - tough) * 0.42 * dt); else if (Math.abs(c.v) > 90) s.comfort = Math.min(1, s.comfort + 0.012 * dt);
  if (lean > tough + 0.42 && s.ms - s.joltMs > 1500 && s.arrivedMs < 0) {
    s.joltMs = s.ms; s.flingMs = s.ms; s.tally.jolts++; s.comfort = Math.max(0, s.comfort - 0.06);
    if (s.load > 0 && hasLoad(s)) { s.load--; cue(s, 'spill', c.spec.trailer ? c.tx : c.x, c.spec.trailer ? c.ty : c.y, 1, c.h + (w.x > 0 ? 1.2 : -1.2)); }
    cue(s, 'jolt', c.x, c.y); sayOne(s, s.skin.say.jolt);
  }
}
export const hasLoad = (s: RunState): boolean => s.skin.id === 'courier' || s.skin.id === 'freight' || s.skin.id === 'tour' || s.skin.id === 'smuggling';

// ---------------------------------------------------------------------------------------------------------------------
// Hitting things

const near: Block[] = []; const body: ReturnType<typeof hull> = [];
function collideWorld(s: RunState, c: RunState['me'], dt: number, mine: boolean): void {
  hull(c, body); blocksAround(s.city, c.x, c.y, 150, near);
  let hardest = 0; let hx = 0; let hy = 0; let what = 'wall'; let kind = 'wall';
  const push = (nx: number, ny: number, deep: number, b: (typeof body)[number], bounce: number): void => {
    if (b.tail) { c.tx += nx * deep; c.ty += ny * deep; c.vx *= 1 - 1.2 * dt; c.vy *= 1 - 1.2 * dt; return; }
    c.x += nx * deep; c.y += ny * deep;
    const into = -(c.vx * nx + c.vy * ny);
    if (into > 0) {
      c.vx += nx * into * (1 + bounce); c.vy += ny * into * (1 + bounce);
      if (into > hardest) { hardest = into; what = kind; hx = b.x - nx * b.r; hy = b.y - ny * b.r; }
    }
    // Turn along the wall, not into it.
    const t = Math.atan2(nx, -ny); const a = Math.abs(wrap(t - c.h)) < Math.PI / 2 ? t : t + Math.PI;
    c.h = wrap(c.h + wrap(a - c.h) * Math.min(1, 4.5 * dt));
    for (const o of body) if (!o.tail) { o.x += nx * deep; o.y += ny * deep; }
  };
  const rect = (r: { x: number; y: number; w: number; h: number }, bounce: number): boolean => {
    let any = false;
    for (const b of body) {
      const qx = clamp(b.x, r.x, r.x + r.w); const qy = clamp(b.y, r.y, r.y + r.h); const dx = b.x - qx; const dy = b.y - qy; const d2 = dx * dx + dy * dy;
      if (d2 >= b.r * b.r) continue;
      any = true;
      if (d2 > 1e-6) { const d = Math.sqrt(d2); push(dx / d, dy / d, b.r - d, b, bounce); }
      else { const l = b.x - r.x; const rr = r.x + r.w - b.x; const t = b.y - r.y; const bt = r.y + r.h - b.y; const m = Math.min(l, rr, t, bt); push(m === l ? -1 : m === rr ? 1 : 0, m === l || m === rr ? 0 : m === t ? -1 : 1, m + b.r, b, bounce); }
    }
    return any;
  };
  for (const block of near) {
    if (c.x < block.x - 120 || c.y < block.y - 120 || c.x > block.x + block.w + 120 || c.y > block.y + block.h + 120) continue;
    kind = 'wall';
    for (const q of block.solids) if (Math.abs(q.x + q.w / 2 - c.x) < q.w / 2 + 130 && Math.abs(q.y + q.h / 2 - c.y) < q.h / 2 + 130) rect(q, 0.22);
    for (const p of block.props) if (!p.gone && (p.kind === 'tree' || p.kind === 'column' || p.kind === 'parked') && Math.abs(p.x - c.x) + Math.abs(p.y - c.y) < 190) {
      kind = p.kind;
      if (p.kind === 'parked') { const h = Math.abs(Math.cos(p.a)) > 0.5; const hit = rect(h ? { x: p.x - 29, y: p.y - 13, w: 58, h: 26 } : { x: p.x - 13, y: p.y - 29, w: 26, h: 58 }, 0.12); if (hit && p.hitMs < 0 && hardest > 60) { p.hitMs = s.ms; s.touched.push(p); } }
      else rect({ x: p.x - 5, y: p.y - 5, w: 10, h: 10 }, 0.2);
    }
  }
  kind = 'bar';
  for (const cl of s.closures) for (const bar of cl.bars) {
    if (bar.broken) continue;
    if (cl.kind === 'checkpoint') {
      if (!mine || cl.lift > 0.75 || Math.abs(c.x - cl.x) > 90 || Math.abs(c.y - cl.y) > 130) continue;
      const slow = Math.abs(c.v) < 90;
      if (slow) { rect(bar.rect, 0); continue; }
      if (rectTouch(bar.rect)) { bar.broken = true; cl.passed = true; s.notice += 0.62; s.condition = Math.max(0, s.condition - 0.1); s.tally.knocked++; c.vx *= 0.8; c.vy *= 0.8; cue(s, 'pole', cl.x, cl.y, 1, c.h); say(s, `That was ${byCity(s.input.city, { london: s.input.year < 1952 || s.input.year > 2022 ? 'the King’s' : 'the Queen’s', new_york: 'the city’s', berlin: 'the city’s' })} pole!`, { x: cl.x, y: cl.y }, 1900); }
    } else rect(bar.rect, 0.15);
  }
  if (hardest <= 34 || !mine) return;
  struck(s, hardest, hx, hy, what);
  function rectTouch(r: { x: number; y: number; w: number; h: number }): boolean { return body.some((b) => !b.tail && Math.hypot(b.x - clamp(b.x, r.x, r.x + r.w), b.y - clamp(b.y, r.y, r.y + r.h)) < b.r); }
}
function struck(s: RunState, force: number, x: number, y: number, by: string): void {
  if (s.ms - s.hitMs < 420) return;
  s.hitMs = s.ms; s.hitBy = by;
  const c = s.me;
  if (force < 130) { s.tally.scrapes++; s.condition = Math.max(0, s.condition - 0.025); cue(s, 'bump', x, y, force / 130); if (s.skin.mode === 'quiet') s.notice += s.watched ? 0.25 : 0.05; return; }
  s.tally.crashes++; s.condition = Math.max(0, s.condition - 0.08 - force / 4200); s.comfort = Math.max(0, s.comfort - 0.08);
  s.sway.vy += c.v >= 0 ? 5 : -5; if (s.skin.mode === 'quiet') s.notice += 0.3;
  cue(s, 'crash', x, y, force / 300, c.h);
  // Only a proper head-on at speed hurts anybody, and only the driver's dignity and neck.
  if (by !== 'car' && force > 400 && force > c.spec.max * 0.84) s.injured = true;
}
function collideCars(s: RunState): void {
  const c = s.me; hull(c, body);
  const each = (o: { x: number; y: number; h: number; len: number; wid: number }, theirs: { x: number; y: number }, shove: (nx: number, ny: number, deep: number, f: number) => void): void => {
    if (Math.abs(o.x - c.x) > 190 || Math.abs(o.y - c.y) > 190) return;
    const reach = o.len / 2 - o.wid / 2; const f = Math.cos(o.h); const g = Math.sin(o.h);
    for (const b of body) for (const t of [-1, 0, 1]) {
      const dx = b.x - (o.x + f * reach * t); const dy = b.y - (o.y + g * reach * t); const need = b.r + o.wid / 2 - 2; const d = Math.hypot(dx, dy);
      if (d >= need || d < 1e-3) continue;
      const nx = dx / d; const ny = dy / d; const deep = need - d;
      if (b.tail) { c.tx += nx * deep * 0.7; c.ty += ny * deep * 0.7; shove(-nx, -ny, deep * 0.6, 20); continue; }
      c.x += nx * deep * 0.6; c.y += ny * deep * 0.6; b.x += nx * deep * 0.6; b.y += ny * deep * 0.6;
      const into = -((c.vx - theirs.x) * nx + (c.vy - theirs.y) * ny);
      if (into > 0) { c.vx += nx * into * 0.62; c.vy += ny * into * 0.62; shove(-nx, -ny, deep * 0.6, into); if (into > 34) struck(s, into * 0.72, b.x - nx * b.r, b.y - ny * b.r, 'car'); }
    }
  };
  for (const o of s.cars) {
    each(o, { x: Math.cos(o.h) * o.v, y: Math.sin(o.h) * o.v }, (nx, ny, deep, f) => { o.ox += nx * (deep + f * 0.05); o.oy += ny * (deep + f * 0.05); o.ova += (hash01(o.id) - 0.5) * f * 0.02; o.v *= 0.8; if (o.honkMs <= 0) o.honkMs = 900; o.parked = o.parked && o.goesAtMs < 0; });
    // Close enough to count the rivets, and no harm done.
    if (!o.parked && !o.passed && Math.abs(c.v) > 260) { const r = relative(s, o.x, o.y); if (Math.abs(r.f) < 40 && Math.abs(r.l) < (c.spec.wid + o.wid) / 2 + 22 && Math.abs(r.l) > (c.spec.wid + o.wid) / 2) { o.passed = true; s.tally.near++; cue(s, 'near', o.x, o.y); } }
  }
  if (s.rival) { const r = s.rival; each({ x: r.x, y: r.y, h: r.h, len: 112, wid: 39 }, { x: Math.cos(r.h) * r.v, y: Math.sin(r.h) * r.v }, () => { r.v *= 0.9; }); }
}
function bumpCop(s: RunState, o: RunState['me'], cop: RunState['cops'][number]): void {
  const c = s.me; const dx = o.x - c.x; const dy = o.y - c.y; const d = Math.hypot(dx, dy); const r = relative(s, o.x, o.y);
  const need = (c.spec.wid + o.spec.wid) / 2 + Math.min(1, Math.abs(r.f) / 40) * 26;
  if (d >= need || d < 1e-3) return;
  const nx = dx / d; const ny = dy / d; const deep = need - d;
  o.x += nx * deep * 0.7; o.y += ny * deep * 0.7; c.x -= nx * deep * 0.3; c.y -= ny * deep * 0.3;
  const into = -((o.vx - c.vx) * nx + (o.vy - c.vy) * ny);
  if (into > 0) { o.vx += nx * into * 0.7; o.vy += ny * into * 0.7; c.vx -= nx * into * 0.3; c.vy -= ny * into * 0.3; if (into > 60) { struck(s, Math.min(125, into * 0.45), c.x + nx * 20, c.y + ny * 20, 'cop'); if (into > 220) cop.stunMs = 1100; } }
}

function hitProps(s: RunState, dt: number): void {
  const c = s.me; hull(c, body); blocksAround(s.city, c.x, c.y, 90, near);
  if (Math.abs(c.v) > 36) for (const block of near) for (const p of block.props) {
    if (p.gone || p.hitMs >= 0 || p.kind === 'tree' || p.kind === 'column' || p.kind === 'parked' || Math.abs(p.x - c.x) + Math.abs(p.y - c.y) > 130) continue;
    if (!body.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < b.r + p.r)) continue;
    p.hitMs = s.ms; const a = Math.atan2(p.y - c.y, p.x - c.x); const v = Math.abs(c.v);
    p.vx = c.vx * 0.9 + Math.cos(a) * v * 0.4; p.vy = c.vy * 0.9 + Math.sin(a) * v * 0.4;
    s.touched.push(p); s.tally.knocked++;
    const drag = p.kind === 'lamp' || p.kind === 'phonebox' ? 0.72 : 0.88; c.vx *= drag; c.vy *= drag;
    s.condition = Math.max(0, s.condition - 0.02); s.sway.vy += 1.6;
    if (s.skin.mode === 'quiet') s.notice += s.watched ? 0.3 : 0.08;
    if (p.kind === 'hydrant') s.geysers.push({ x: p.x, y: p.y, atMs: s.ms });
    cue(s, 'knock', p.x, p.y, p.kind === 'stall' ? 1 : p.kind === 'phonebox' ? 2 : p.kind === 'postbox' ? 3 : p.kind === 'hydrant' ? 4 : 0, c.h);
    if (p.kind === 'stall') say(s, 'My oranges!', { x: p.x, y: p.y }, 1700);
  }
  for (const p of s.touched as Prop[]) { if (p.kind === 'parked' || p.kind === 'lamp' || p.kind === 'hydrant') continue; const k = Math.exp(-2.6 * dt); p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= k; p.vy *= k; }
}

// ---------------------------------------------------------------------------------------------------------------------
// Eyes

function camera(s: RunState, dt: number): void {
  const c = s.me; const cam = s.cam; const v = Math.max(0, c.v);
  cam.x += (c.x + c.vx * 0.09 - cam.x) * Math.min(1, dt * 9); cam.y += (c.y + c.vy * 0.09 - cam.y) * Math.min(1, dt * 9);
  // The view swings after the nose, a beat behind, so a slide looks like a slide.
  cam.h = wrap(cam.h + wrap(c.h - cam.h) * (1 - Math.exp(-3.4 * dt)));
  const tall = (s.skin.vehicle === 'bus' || c.spec.trailer ? 800 : 720) + Math.min(1, v / 560) * 210;
  cam.tall += (tall - cam.tall) * Math.min(1, dt * 1.5);
}

// ---------------------------------------------------------------------------------------------------------------------
// What a sensible driver would be doing

function wish(s: RunState): void {
  const c = s.me; const w = s.wish; w.up = false; w.down = false; w.left = false; w.right = false; s.corner.hot = false;
  const line = s.line; const st = s.stop;
  if (!line || !st || st.phase !== 'ahead' || s.heldMs > 0) { s.corner.d = Infinity; return; }
  const nose = c.spec.len / 2; const quiet = s.skin.mode === 'quiet'; const gate = st.kind === 'gate';
  let top = c.spec.max * (s.skin.mode === 'bus' ? 0.82 : s.skin.mode === 'getaway' ? 0.96 : 0.86) * (1 - 0.12 * s.rain);
  if (quiet) { const lit = s.hazards.some((h) => (h.kind === 'patrol' || h.kind === 'bobby') && Math.hypot(h.x - c.x, h.y - c.y) < 420 && relative(s, h.x, h.y).f > -60); const slow = c.v < LIMIT * 1.12; top = (lit && slow) || s.cops.some((k) => k.mode === 'tail' && k.sees) ? LIMIT * 0.94 : LIMIT * 1.38; }
  for (const cl of s.closures) if (cl.kind === 'checkpoint' && !cl.passed) { const r = relative(s, cl.x, cl.y); if (r.f > -20 && Math.abs(r.l) < 130) { if (r.f < 230) top = Math.min(top, cl.lift < 0.8 && r.f < nose + 46 ? 8 : 112); else if (r.f < 420 && c.v < 190) top = Math.min(top, 170); } }
  let gap: number | undefined; let shift = 0;
  const f = Math.cos(c.h); const g = Math.sin(c.h);
  // Nose against something: back off and have another go. Waited long enough: go round.
  const dtMs = 1000 / 30;
  if (s.backMs > 0) { s.backMs -= dtMs; w.down = true; const e = wrap(Math.atan2(line.pts[1]!.y - c.y, line.pts[1]!.x - c.x) - c.h); if (c.v < -10) { w.left = e > 0.1; w.right = e < -0.1; } return; }
  const patient = s.waitMs < 1700;
  const see = (x: number, y: number, len: number, wid: number, vx: number, vy: number, slowOnly: boolean): void => {
    const dx = x - c.x; const dy = y - c.y; const fwd = dx * f + dy * g - nose - len; const lat = -dx * g + dy * f; const their = vx * f + vy * g;
    if (fwd < -30 || fwd > 420 || Math.abs(lat) > (c.spec.wid + wid) / 2 + 7) return;
    if (slowOnly ? c.v > 130 : !patient) return;
    const clearance = fwd - 16 + (Math.max(0, their) * Math.max(0, their)) / (c.spec.brake);
    gap = Math.min(gap ?? Infinity, clearance);
  };
  for (const o of s.cars) {
    const r = relative(s, o.x, o.y); const same = Math.cos(o.h - c.h);
    // Room to go round a dawdler, if nothing is coming the other way.
    if (same > 0.7 && !o.turn && r.f > 30 && r.f < 300 && Math.abs(r.l) < 46 && o.v < c.v + 40 && o.v < 260 && s.on.edge.kind !== 'alley' && Math.abs(line.length - s.lineS) > 380 && s.corner.d > r.f + 150) {
      const clear = !s.cars.some((q) => q !== o && Math.cos(q.h - c.h) < 0.2 && relative(s, q.x, q.y).f > -30 && relative(s, q.x, q.y).f < 620 && Math.abs(relative(s, q.x, q.y).l) < 120);
      if (clear) { shift = o.wid / 2 + c.spec.wid / 2 + 14; continue; }
    }
    if (same > 0.7 && !o.parked && (!o.asked || s.ms - o.askMs > 2600) && r.f > 60 && r.f < 330 && Math.abs(r.l) < 40 && o.v < c.v - 60 && !quiet && onScreen(s, o.x, o.y, 20)) { o.asked = true; o.askMs = s.ms; warn(s, `slow${o.id}:${Math.round(s.ms / 2600)}`, 'confirm', 90); }
    see(o.x, o.y, o.len / 2 * Math.max(0.5, Math.abs(same)), o.wid, Math.cos(o.h) * o.v, Math.sin(o.h) * o.v, false);
  }
  if (s.rival) see(s.rival.x, s.rival.y, 56, 39, Math.cos(s.rival.h) * s.rival.v, Math.sin(s.rival.h) * s.rival.v, false);
  for (const h of s.hazards) if (h.phase === 'cross' && h.kind !== 'pullout' && h.kind !== 'patrol' && h.kind !== 'bobby') see(h.x, h.y, 12, 60, 0, 0, true);
  if (quiet && s.lineS < line.length - 200) {
    // Saints stop at red lights.
    const e = s.on.edge; const node = s.city.nodes[s.facing > 0 ? e.b : e.a]!;
    if (node.lights) { const left = (s.facing > 0 ? e.len - s.on.s : s.on.s) - crossHalf(s.city, node, e.horizontal) - nose; if (left > -6 && left < 420 && lightFor(node, e.horizontal, s.ms) === 'red' && c.v < 420) gap = Math.min(gap ?? Infinity, left - 8); }
  }
  let toLine = line;
  if (shift) { const k = kerbSide({ x: f, y: g }, s.city.side); toLine = { ...line, pts: line.pts.map((p) => ({ x: p.x - k.x * shift, y: p.y - k.y * shift })) }; }
  const canSlide = s.skin.mode !== 'bus' && s.skin.mode !== 'quiet' && !(s.skin.id === 'emergency' && s.aboard) && !c.spec.trailer;
  const o = follow(c, toLine, Math.max(0, s.lineS - 60), { top, stopAt: gate ? null : line.length, was: s.was, sliding: canSlide, ...(gap !== undefined ? { gap } : {}) });
  s.was = o.steer; w.left = o.steer < 0; w.right = o.steer > 0; w.up = o.throttle && !o.brake; w.down = o.brake;
  const still = Math.abs(c.v) < 16;
  s.waitMs = gap !== undefined && still && gap < 30 ? s.waitMs + dtMs : Math.max(0, s.waitMs - dtMs * 0.5);
  s.stuckMs = still && w.up ? s.stuckMs + dtMs : 0;
  if (s.stuckMs > 650) { s.stuckMs = 0; s.backMs = 750; }
  // The next corner: painted on the road, and hot when it is time to throw the tail out.
  let i = 1; while (i + 1 < line.pts.length && (Math.abs(line.bend[i]!) < 0.5 || line.at[i]! < s.lineS - 20)) i++;
  if (i + 1 < line.pts.length) {
    const p = line.pts[i]!; s.corner.d = line.at[i]! - s.lineS; s.corner.bend = line.bend[i]!; s.corner.x = p.x; s.corner.y = p.y; s.corner.key = `${Math.round(p.x)},${Math.round(p.y)}`;
    const lead = 20 + c.v * 0.22;
    if (canSlide && s.corner.d < lead && s.corner.d > -20 && c.v > 170) { s.corner.hot = true; if (s.corner.d > 20 && onScreen(s, p.x, p.y, 10)) warn(s, `turn${s.corner.key}:${st.id}`, 'alt', 220); }
  } else s.corner.d = Infinity;
  if (s.skin.mode === 'bus' || s.skin.id === 'freight') {
    // Late on the pedal is hard on the pedal: the bus asks for its brakes early.
    const left = line.length - s.lineS; const need = (c.v * c.v) / (2 * c.spec.brake * 0.62) + c.v * 0.34;
    if (left < need + 40 && left > 30 && c.v > 120 && onScreen(s, st.x, st.y, 6)) warn(s, `bay${st.id}`, 'down', clamp((c.v / (c.spec.brake * 0.8)) * 1000, 220, 760));
  }
}

/** Holding the mouse button drives towards it: further is faster, behind you is the brake. */
export function pointerControls(s: RunState, wx: number, wy: number): Controls & { self: boolean } {
  const c = s.me; const dx = wx - c.x; const dy = wy - c.y; const d = Math.hypot(dx, dy); const e = wrap(Math.atan2(dy, dx) - c.h);
  if (d < c.spec.len * 0.62) return { throttle: 0, brake: 1, steer: 0, hand: false, self: true };
  if (Math.abs(e) > 2.1) return { throttle: 0, brake: 1, steer: c.v < -5 ? -Math.sign(e) : Math.sign(e), hand: false, self: false };
  const want = clamp((d - 60) / 330, 0.12, 1) * c.spec.max;
  return { throttle: c.v < want ? 1 : 0, brake: c.v > want * 1.18 + 20 ? 1 : 0, steer: clamp(e * 3.2, -1, 1), hand: Math.abs(e) > 0.75 && c.v > 230, self: false };
}

// ---------------------------------------------------------------------------------------------------------------------
// The reckoning

export function progressOf(s: RunState): number {
  let all = 0; let got = 0;
  for (const st of s.stops) { all += st.weight; if (st.phase === 'done') got += st.weight; }
  // The last stop always counts, whether or not you have heard about it yet.
  if (!s.stops.some((x) => x.final)) all += 2;
  return all ? got / all : 0;
}
/** How sharply the drive was driven: horns, slides and brakes that came when they were wanted. */
const sharpness = (s: RunState): number => clamp01(s.tally.sharp / Math.max(4, s.tally.asked));
export function scoreOf(s: RunState): number {
  const p = progressOf(s); const done = s.stops.filter((x) => x.phase === 'done');
  const total = Math.max(1, s.stops.length + (s.stops.some((x) => x.final) ? 0 : 1));
  const early = done.reduce((n, x) => n + x.early, 0) / total;
  const arrived = done.some((x) => x.final); const T = s.durationMs / 1000;
  const sharp = sharpness(s) * Math.min(1, p * 1.1);
  switch (s.skin.mode) {
    case 'bus': {
      const neat = done.reduce((n, x) => n + x.accuracy, 0) / total;
      return clamp01(0.34 * (0.35 * p + 0.65 * early) + 0.3 * p * (0.6 * s.comfort + 0.4 * neat) + 0.2 * (s.tally.offered ? s.tally.boarded / s.tally.offered : 0) * (0.4 + 0.6 * p) + 0.16 * sharp);
    }
    case 'delivery': return clamp01(0.46 * p + 0.14 * early + 0.14 * p * (hasLoad(s) ? (s.load / s.loadMax) * 0.6 + s.condition * 0.4 : s.comfort * 0.6 + s.condition * 0.4) + 0.26 * sharp);
    case 'getaway': {
      const lost = Math.min(1, s.tally.lostThem / 1.2);
      const escaped = arrived ? (s.seenArriving ? 0.6 : 0.8 + 0.2 * lost) : 0.42 * p * (0.5 + 0.5 * lost);
      const style = Math.min(1, (s.tally.near * 0.7 + s.tally.slides * 1.5) / (T / 5));
      return clamp01((0.6 * escaped + (0.12 * style + 0.13 * s.condition) * Math.min(1, p * 1.15) + 0.15 * sharp) * (1 - 0.1 * Math.min(3, s.tally.nabbed)));
    }
    case 'quiet': return clamp01(0.44 * (0.8 * p + 0.2 * early) + 0.42 * p * clamp01(1 - s.tally.spotted * 0.34 - s.notice * 0.3) + 0.14 * sharp);
  }
}
export function metricsOf(s: RunState): Record<string, number> {
  const done = s.stops.filter((x) => x.phase === 'done').length; const t = s.tally;
  return {
    jobs: s.stops.length, delivered: done, missed: s.stops.filter((x) => x.phase === 'missed').length, crashes: t.crashes, scrapes: t.scrapes,
    slides: t.slides, nearMisses: t.near, leaps: t.leaps, knockedOver: t.knocked, comfort: round3(s.comfort), condition: round3(s.condition),
    passengers: t.boarded, loadKept: hasLoad(s) ? s.load : 0, spotted: t.spotted + t.nabbed, lostThem: t.lostThem, elapsedSeconds: Math.round(Math.min(s.ms, s.durationMs) / 1000),
  };
}
export function incidentsOf(s: RunState): string[] {
  const out: string[] = [];
  if (s.stops.length > 0 && s.stops.every((x) => x.phase === 'done') && s.stops.some((x) => x.final)) out.push('all_jobs_delivered');
  if (s.outcome === 'won' && s.tally.crashes + s.tally.scrapes + s.tally.knocked === 0) out.push('clean_run');
  if (s.tally.spotted > 0 || s.tally.nabbed > 0 || (s.skin.mode === 'getaway' && s.seenArriving)) out.push('spotted_by_patrol');
  if (s.injured) out.push('crash_injury');
  return out;
}
export function resultOf(s: RunState): MinigameResult {
  const score = round3(scoreOf(s));
  const gains: MinigameResult['attributeGains'] = {};
  if (score > 0.3) gains.coordination = round3(0.12 * score);
  if (score > 0.45) gains.stressTolerance = round3(0.08 * score);
  return MinigameResultSchema.parse({
    sessionId: s.input.sessionId, archetype: s.input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false,
    durationMs: Math.round(Math.min(s.ms, s.durationMs)), attributeGains: gains, masteryGain: round3(0.1 + 0.2 * score), metrics: metricsOf(s), incidents: incidentsOf(s),
  });
}
