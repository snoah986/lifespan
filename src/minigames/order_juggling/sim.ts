/**
 * The Rush, played: one pair of hands, a room full of people, and whatever that room is famous for going wrong.
 *
 * Pure and deterministic: `step` is given 1/120 s at a time and the buttons, and everything random comes from the
 * seeded stream. Nothing here draws or makes a noise; it leaves `events` for the shell to show and sound.
 */
import type { RandomStream } from '../../engine/rng';
import { CRUSH_AT, TWIST_AT, clamp, clamp01, emptyTally, lerp, type RushConfig, type RushTally } from './logic';
import { FLOOR, Nav, blocked } from './nav';
import { SLOPPY, goodsOf, type GoodId, type SpotDef, type StationDef, type VenueDef } from './venues';
import { createTrouble, stepTrouble, type Trouble } from './trouble';

export const REACH = 92;
export const RUN = 500;
const DASH_MS = 210;
const DASH_SPEED = 1080;
const DASH_REST_MS = 620;
export const COOK_MS = 3400;
export const COOK_KEEPS_MS = 6200;
export const SHOT_MS = 2300;
const STAR_WALKS = 1e6;
/** The star, still behind the dressing-room door. */
export const locked = (p: Person): boolean => p.kind === 'star' && p.spot === 3;
export const ROLL_MS = 1700;

export interface Held { good: GoodId | 'empties'; /** Done up with a bow. */ bow: boolean; /** How well it was poured or made, 0 to 1. */ quality: number; /** How many empties are stacked. */ count: number }
export interface Want { good: GoodId; bow: boolean; done: boolean }

export type PersonState = 'coming' | 'waiting' | 'paying' | 'happy' | 'resting' | 'leaving' | 'away';
export type PersonKind = 'guest' | 'regular' | 'party' | 'star' | 'stand_in' | 'shot' | 'urgent';
export interface Person {
  readonly id: number;
  kind: PersonKind;
  /** Decides face, clothes and habits. */
  readonly seed: number;
  spot: number;
  x: number;
  y: number;
  facing: -1 | 1;
  walking: boolean;
  /** Steps taken, for the legs. */
  stride: number;
  state: PersonState;
  /** Ms in this state. */
  t: number;
  /** How long this state lasts, where that is decided in advance. */
  lasts: number;
  wants: Want[];
  patience: number;
  patienceMax: number;
  /** Cheered up or let down: 0 to 1. */
  cheer: number;
  /** What they are holding because you gave it to them. */
  given: GoodId[];
  forgave: boolean;
  sad: boolean;
}

export interface StationState { phase: 'idle' | 'running' | 'ready' | 'spoilt'; t: number; /** Last used, for the wobble. */ usedMs: number }
export interface Puddle { x: number; y: number; r: number; t: number; good: GoodId }
export interface Slide { good: GoodId; quality: number; x: number; y: number; tx: number; spot: number }

export type Focus =
  | { readonly kind: 'give'; readonly person: Person; readonly hand: number }
  | { readonly kind: 'offer'; readonly person: Person }
  | { readonly kind: 'station'; readonly station: number }
  | { readonly kind: 'clear'; readonly spot: number }
  | { readonly kind: 'shoo' };

export interface Player {
  x: number; y: number; vx: number; vy: number;
  facing: -1 | 1;
  stride: number;
  hands: [Held | null, Held | null];
  dashMs: number; dashRestMs: number;
  /** Down on the floor, being told off, or hands busy. */
  downMs: number; scoldedMs: number; busyMs: number;
  /** Losing your footing on a puddle. */
  skidMs: number;
  /** Fans hanging on. */
  clingMs: number;
  fill: { station: number; level: number; byMouse: boolean } | null;
}

export type RushEvent =
  | { readonly type: 'grab' | 'gush' | 'start' | 'ding' | 'spoil' | 'bin' | 'wrap' | 'refuse' | 'served' | 'money' | 'lost' | 'enter' | 'dash' | 'spill' | 'slip' | 'forgive' | 'smash' | 'stolen' | 'stopped' | 'bark' | 'snatch' | 'fetched' | 'squeal' | 'shaken' | 'dark' | 'light' | 'flicker' | 'scold' | 'busted' | 'clapper' | 'cut' | 'beep' | 'photo' | 'ruined' | 'slide' | 'knock' | 'shoo' | 'party' | 'crush' | 'clear'; readonly x: number; readonly y: number; readonly good?: GoodId; readonly n?: number }
  | { readonly type: 'poured'; readonly x: number; readonly y: number; readonly good: GoodId; readonly quality: number }
  | { readonly type: 'give'; readonly x: number; readonly y: number; readonly good: GoodId; readonly streak: number; readonly mood: number }
  | { readonly type: 'say'; readonly line: LineId; readonly who: number; readonly x: number; readonly y: number };

/** Something said out loud. The words are in lines.ts. */
export type LineId = 'thanks' | 'short' | 'waited' | 'forgive' | 'wrong' | 'sad' | 'sheepish' | 'party' | 'matron' | 'copper' | 'starOut' | 'starIn' | 'mum' | 'mumGoes' | 'last' | 'bow';

export interface Controls { readonly mx: number; readonly my: number; readonly press: boolean; readonly release: boolean; readonly dash: boolean; readonly drop: boolean }
export interface Errand { x: number; y: number; station?: number; spot?: number; /** Go there at a dash. */ fast?: boolean }

export interface Take { n: number; phase: 'set' | 'rolling' | 'reset'; t: number; good: boolean }
export interface Shot { n: number; phase: 'set' | 'ready' | 'count' | 'after'; t: number; last: 'none' | 'good' | 'empty' | 'ruined'; photos: ('good' | 'empty' | 'ruined')[] }

export interface Sim {
  readonly config: RushConfig;
  readonly venue: VenueDef;
  readonly rng: RandomStream;
  readonly nav: Nav;
  readonly spots: readonly SpotDef[];
  readonly durationMs: number;
  ms: number;
  act: 1 | 2 | 3;
  player: Player;
  people: Person[];
  stations: StationState[];
  dirty: boolean[];
  puddles: Puddle[];
  slides: Slide[];
  tally: RushTally;
  events: RushEvent[];
  errands: Errand[];
  trouble: Trouble;
  take: Take;
  shot: Shot;
  /** Lights out. */
  dark: boolean;
  nextId: number;
  nextArrivalMs: number;
  /** Who said something last, so the room does not all talk at once. */
  saidAtMs: number;
  regularSeed: number;
  /** Running shares of second things and of bows, so no shift is dealt more work than another. */
  shares: { pair: number; bow: number };
  over: boolean;
}

export function createSim(config: RushConfig, rng: RandomStream): Sim {
  const venue = config.venue;
  const sim: Sim = {
    config, venue, rng, nav: new Nav(venue.solids), spots: venue.spots, durationMs: config.seconds * 1000, ms: 0, act: 1,
    player: { x: venue.start.x, y: venue.start.y, vx: 0, vy: 0, facing: 1, stride: 0, hands: [null, null], dashMs: 0, dashRestMs: 0, downMs: 0, scoldedMs: 0, busyMs: 0, skidMs: 0, clingMs: 0, fill: null },
    people: [], stations: venue.stations.map(() => ({ phase: 'idle', t: 0, usedMs: -9999 })), dirty: venue.spots.map(() => false),
    puddles: [], slides: [], tally: emptyTally(), events: [], errands: [], trouble: createTrouble(venue.twist),
    take: { n: 0, phase: 'reset', t: 0, good: true }, shot: { n: 0, phase: 'after', t: 9999, last: 'none', photos: [] },
    dark: false, nextId: 1, nextArrivalMs: 900, saidAtMs: -9999, regularSeed: rng.int(1, 99999), shares: { pair: 0.2 + 0.4 * rng.next(), bow: 0.2 + 0.4 * rng.next() }, over: false,
  };
  openUp(sim);
  return sim;
}

const between = (sim: Sim, a: number, b: number): number => a + (b - a) * sim.rng.next();
export const isDrink = (good: GoodId | 'empties'): boolean => good !== 'empties' && SLOPPY.has(good);
export const liveSpots = (sim: Sim): number[] => sim.spots.flatMap((s, i) => (!s.spare || sim.act === 3 ? [i] : []));
const occupant = (sim: Sim, spot: number): Person | undefined => sim.people.find((p) => p.spot === spot && p.state !== 'leaving' && p.state !== 'away');

export function say(sim: Sim, line: LineId, who: Person | { id: number; x: number; y: number }, always = false): void {
  if (!always && sim.ms - sim.saidAtMs < 2600) return;
  sim.saidAtMs = sim.ms;
  sim.events.push({ type: 'say', line, who: who.id, x: who.x, y: who.y });
}

// ---------------------------------------------------------------------------------------------------------------------
// People

export function addPerson(sim: Sim, kind: PersonKind, spot: number, at: { x: number; y: number }, state: PersonState): Person {
  const p: Person = {
    id: sim.nextId++, kind, seed: kind === 'regular' ? sim.regularSeed : sim.rng.int(1, 99999), spot, x: at.x, y: at.y, facing: -1, walking: false, stride: sim.rng.next() * 6,
    state, t: 0, lasts: 0, wants: [], patience: 0, patienceMax: 1, cheer: 0.6, given: [], forgave: false, sad: false,
  };
  sim.people.push(p);
  return p;
}

/** Things asked for so far come round more evenly than a dice would. */
function rollGood(sim: Sim, avoid: readonly GoodId[]): GoodId {
  const waiting = sim.people.flatMap((p) => p.wants.filter((w) => !w.done).map((w) => w.good));
  const all = goodsOf(sim.venue).filter((g) => !avoid.includes(g));
  return sim.rng.weighted(all.map((item) => ({ item, weight: 3 / (1 + waiting.filter((g) => g === item).length) })));
}

/** Comes true as often as `chance` says, but evenly spaced: luck changes the order of the work, never the amount. */
function share(sim: Sim, of: 'pair' | 'bow', chance: number): boolean {
  sim.shares[of] += chance;
  if (sim.shares[of] < 1) return false;
  sim.shares[of] -= 1;
  return true;
}

export function ask(sim: Sim, p: Person, count: number, only?: readonly GoodId[]): void {
  p.wants = [];
  for (let i = 0; i < count; i++) {
    const good = only ? sim.rng.pick(only) : rollGood(sim, p.wants.map((w) => w.good));
    p.wants.push({ good, bow: Boolean(sim.venue.pays) && sim.act < 3 && share(sim, 'bow', 0.4), done: false });
  }
  p.given = [];
  p.patienceMax = sim.config.patienceMs * (count > 1 ? 1.35 : 1) * (p.kind === 'party' ? 1.25 : p.kind === 'urgent' ? 1.1 : 1);
  p.patience = p.patienceMax;
}

const wantCount = (sim: Sim): number => (sim.act === 3 ? 1 : share(sim, 'pair', sim.act === 1 ? 0.15 : lerp(0.25, 0.5, sim.config.difficulty)) ? 2 : 1);

function openUp(sim: Sim): void {
  if (sim.venue.flow === 'visit') {
    const p = addPerson(sim, 'regular', 0, sim.spots[0]!, 'waiting');
    ask(sim, p, 1);
    sim.tally.arrived++;
  } else if (sim.venue.flow === 'fixed') {
    liveSpots(sim).forEach((i, n) => {
      const p = addPerson(sim, n === 0 ? 'regular' : 'guest', i, sim.spots[i]!, 'resting');
      p.lasts = n === 0 ? 300 : 1800 + n * 1500;
    });
  } else if (sim.venue.flow === 'takes') {
    for (let i = 0; i < 3; i++) addPerson(sim, 'guest', i, sim.spots[i]!, 'resting');
  } else {
    addPerson(sim, 'shot', 0, sim.spots[0]!, 'resting');
  }
}

/** Walk somebody towards a place; true once they are there. */
export function walkTo(sim: Sim, p: { x: number; y: number; facing: -1 | 1; stride: number; walking: boolean }, tx: number, ty: number, speed: number, dt: number): boolean {
  const near = Math.hypot(tx - p.x, ty - p.y);
  const inside = p.x > FLOOR.x0 && p.x < FLOOR.x1 && tx > FLOOR.x0 && tx < FLOOR.x1;
  const to = near < 110 || !inside ? { x: tx, y: ty } : sim.nav.toward(p.x, p.y, tx, ty);
  const dx = to.x - p.x; const dy = to.y - p.y; const d = Math.hypot(dx, dy);
  const go = speed * dt;
  p.walking = near > go;
  if (near <= go) { p.x = tx; p.y = ty; return true; }
  if (d > 0.01) { p.x += (dx / d) * Math.min(go, d); p.y += (dy / d) * Math.min(go, d); }
  if (Math.abs(dx) > 4) p.facing = dx > 0 ? 1 : -1;
  p.stride += go / 34;
  return false;
}

function finish(sim: Sim, p: Person): void {
  sim.tally.served++;
  sim.tally.patience += clamp01(p.patience / p.patienceMax);
  sim.tally.mood = clamp01(sim.tally.mood + 0.025 + 0.055 * clamp01(p.patience / p.patienceMax));
  sim.events.push({ type: 'served', x: p.x, y: p.y, n: sim.tally.served });
}

function giveUp(sim: Sim, p: Person): void {
  if (p.kind === 'regular' && !p.forgave) {
    p.forgave = true;
    p.patience = p.patienceMax * 0.5;
    sim.events.push({ type: 'forgive', x: p.x, y: p.y });
    say(sim, 'forgive', p, true);
    return;
  }
  sim.tally.lost++;
  sim.tally.streak = 0;
  sim.tally.mood = clamp01(sim.tally.mood - 0.13);
  p.sad = true;
  p.cheer = Math.max(0, p.cheer - 0.5);
  sim.events.push({ type: 'lost', x: p.x, y: p.y });
  say(sim, 'sad', p);
  p.wants = [];
  p.t = 0;
  if (sim.venue.flow === 'visit' ) { p.state = 'leaving'; sim.dirty[p.spot] = false; } else { p.state = 'resting'; p.lasts = 3000; }
}

export function handOver(sim: Sim, p: Person, item: Held): void {
  const want = p.wants.find((w) => !w.done && w.good === item.good);
  if (!want || item.good === 'empties') return;
  want.done = true;
  p.given.push(item.good);
  sim.tally.handed++;
  sim.tally.streak++;
  sim.tally.bestStreak = Math.max(sim.tally.bestStreak, sim.tally.streak);
  const left = clamp01(p.patience / p.patienceMax);
  p.cheer = clamp01(p.cheer + 0.15 + 0.25 * left - (item.quality < 0.8 ? 0.2 : 0));
  p.sad = false;
  sim.tally.mood = clamp01(sim.tally.mood + (item.quality < 0.8 ? -0.03 : 0.01));
  p.patience = Math.min(p.patienceMax, p.patience + p.patienceMax * 0.2);
  sim.events.push({ type: 'give', x: p.x, y: p.y, good: item.good, streak: sim.tally.streak, mood: left });
  if (locked(p)) { if (p.wants.every((w) => w.done)) say(sim, 'starOut', p, true); }
  else if (p.kind !== 'shot') say(sim, item.quality < 0.8 ? 'short' : left < 0.35 ? 'waited' : 'thanks', p);
  if (p.wants.some((w) => !w.done)) return;
  if (p.kind === 'shot') { sim.shot.phase = 'ready'; sim.shot.t = 0; return; }
  if (locked(p)) { finish(sim, p); p.state = 'happy'; p.spot = 1; p.t = 0; p.lasts = STAR_WALKS; p.walking = true; return; }
  p.t = 0;
  if (sim.venue.pays) { p.state = 'paying'; p.patience = Math.max(p.patience, p.patienceMax * 0.7); return; }
  finish(sim, p);
  p.state = 'happy';
  p.lasts = sim.venue.flow === 'takes' ? 99999 : sim.venue.id === 'field' || sim.venue.id === 'backstage' || sim.venue.id === 'corner' ? 500 : sim.act === 3 ? 2200 : between(sim, 2600, 4200);
}

/** Where the n-th person at the till stands. */
export const tillSpot = (n: number): { x: number; y: number } => ({ x: 470 + n * 84, y: 848 - (n % 2) * 16 });
/** What was under way at the bell: things already handed over, and goods in hand but not yet rung up. */
const underway = (sim: Sim): number => sim.people.reduce((sum, p) => sum + (p.state === 'paying' ? 0.8 : p.state === 'waiting' && p.wants.length ? 0.8 * p.wants.filter((w) => w.done).length / p.wants.length : 0), 0);

export const payers = (sim: Sim): Person[] => sim.people.filter((p) => p.state === 'paying' && !p.walking);

function stepPeople(sim: Sim, dtMs: number): void {
  const dt = dtMs / 1000;
  const drain = dtMs * (sim.dark ? 1.4 : 1);
  let queue = 0;
  for (const p of sim.people) {
    p.t += dtMs;
    const spot = sim.spots[p.spot] ?? sim.spots[0]!;
    switch (p.state) {
      case 'coming': {
        // The last few steps of a sitter go round the table, not through it.
        const there = walkTo(sim, p, spot.x, spot.y, p.kind === 'party' ? 330 : sim.act === 3 ? 380 : 300, dt);
        if (there) { p.state = 'waiting'; p.t = 0; p.facing = spot.sx > spot.x ? 1 : -1; if (p.kind === 'party') say(sim, 'party', p); }
        break;
      }
      case 'waiting':
        p.walking = false;
        p.patience -= drain;
        if (!locked(p)) p.facing = sim.player.x > p.x ? 1 : -1;
        if (p.patience <= 0 && sim.venue.flow !== 'takes') { if (p.kind === 'shot') shotGoesStale(sim, p); else giveUp(sim, p); }
        break;
      case 'paying': {
        const at = tillSpot(queue++);
        if (walkTo(sim, p, at.x, at.y, 320, dt)) { p.patience -= drain; p.facing = -1; if (p.patience <= 0) giveUp(sim, p); }
        break;
      }
      case 'happy':
        if (p.kind === 'star' && p.lasts === STAR_WALKS) {
          if (walkTo(sim, p, spot.x, spot.y, 300, dt)) { p.state = 'resting'; p.facing = -1; sim.people = sim.people.filter((q) => q.kind !== 'stand_in'); }
          break;
        }
        p.walking = false;
        if (p.t >= p.lasts) {
          p.t = 0;
          if (sim.venue.flow === 'fixed') { p.state = 'resting'; p.lasts = sim.act === 3 ? 0 : between(sim, 900, 2600); } else {
            p.state = 'leaving';
            if (sim.venue.dishes && spot.pose === 'sit' && sim.act < 3) sim.dirty[p.spot] = true;
          }
        }
        break;
      case 'leaving': {
        const out = p.sad || !sim.venue.exit ? sim.venue.door : sim.venue.exit;
        if (walkTo(sim, p, out.x, out.y, p.sad ? 210 : sim.venue.id === 'field' ? 430 : 310, dt)) p.state = 'away';
        break;
      }
      case 'resting':
      case 'away':
        p.walking = false;
        break;
    }
  }
  if (sim.people.some((p) => p.state === 'away' && sim.venue.flow === 'visit')) sim.people = sim.people.filter((p) => p.state !== 'away');
}

/** Who turns up, and when. Quiet, then steady, then everybody. */
function stepArrivals(sim: Sim, dtMs: number): void {
  if (sim.venue.flow === 'takes') return stepTake(sim, dtMs);
  if (sim.venue.flow === 'shots') return stepShot(sim, dtMs);
  sim.nextArrivalMs -= dtMs;
  const waiting = sim.people.filter((p) => p.state === 'waiting' || p.state === 'coming').length;
  const cap = sim.act === 1 ? 2 : sim.act === 2 ? sim.config.crowd : 9;
  // Nobody new comes in with no time left to be served.
  if (sim.durationMs - sim.ms < 2600) return;
  if (waiting >= cap || (sim.nextArrivalMs > 0 && waiting > 0)) return;
  if (sim.venue.flow === 'fixed') {
    const next = sim.people.filter((p) => p.state === 'resting' && (p.t >= p.lasts || waiting === 0)).sort((a, b) => b.t - b.lasts - (a.t - a.lasts))[0];
    if (!next) return;
    next.state = 'waiting'; next.t = 0;
    ask(sim, next, wantCount(sim));
    sim.tally.arrived++;
    sim.nextArrivalMs = arrivalGap(sim);
    return;
  }
  const free = liveSpots(sim).filter((i) => !occupant(sim, i) && !sim.dirty[i]);
  if (!free.length) return;
  const spot = sim.act === 1 && sim.tally.arrived < 2 ? free[0]! : sim.rng.pick(free);
  const regularBack = !sim.people.some((p) => p.kind === 'regular') && (sim.act === 3 || sim.rng.chance(0.2));
  const p = addPerson(sim, regularBack ? 'regular' : 'guest', spot, { x: sim.venue.door.x, y: sim.venue.door.y }, 'coming');
  p.forgave = p.kind === 'regular' && sim.act === 3;
  ask(sim, p, wantCount(sim));
  sim.tally.arrived++;
  sim.events.push({ type: 'enter', x: p.x, y: p.y });
  sim.nextArrivalMs = arrivalGap(sim);
}
const arrivalGap = (sim: Sim): number => (sim.act === 3 ? 380 : sim.config.arrivalMs * (sim.act === 1 ? 1.15 : 1) * between(sim, 0.8, 1.2));

// ---------------------------------------------------------------------------------------------------------------------
// The studio floor: every take the set changes, and the clapper does not wait

function stepTake(sim: Sim, dtMs: number): void {
  const take = sim.take;
  take.t += dtMs;
  // The star only counts as on the set once they have deigned to reach it.
  const cast = sim.people.filter((p) => p.spot < 3 && !(p.kind === 'star' && p.walking));
  if (take.phase === 'reset') {
    if (take.t < (take.n === 0 ? 500 : 420) || sim.durationMs - sim.ms < 2400) return;
    take.n++; take.phase = 'set'; take.t = 0;
    const count = sim.act === 1 ? 1 : sim.act === 2 ? 2 : 3;
    const order = cast.filter((p) => p.kind !== 'stand_in').sort((a, b) => a.t - b.t || a.id - b.id);
    for (const p of cast) { p.given = []; p.wants = []; p.sad = false; p.state = 'resting'; }
    const playing = [...order].sort((a, b) => ((a.id + take.n) % 3) - ((b.id + take.n) % 3)).slice(0, count);
    for (const p of playing) {
      const taken = playing.flatMap((q) => q.wants.map((w) => w.good));
      ask(sim, p, 1, goodsOf(sim.venue).filter((g) => !taken.includes(g)));
      p.state = 'waiting'; p.t = 0;
      sim.tally.arrived++;
    }
    const slate = (7200 + count * 3100) * lerp(1.12, 0.86, sim.config.difficulty) * (sim.act === 3 ? 0.9 : 1);
    for (const p of playing) { p.patience = slate; p.patienceMax = slate; }
    return;
  }
  if (take.phase === 'set') {
    const waiting = cast.filter((p) => p.state === 'waiting');
    const out = waiting.some((p) => p.patience <= 0);
    if (waiting.length && !out) return;
    take.phase = 'rolling'; take.t = 0; take.good = !out;
    sim.events.push({ type: 'clapper', x: 1080, y: 520, n: take.n });
    if (out) {
      for (const p of waiting) { sim.tally.lost++; p.sad = true; p.state = 'resting'; p.wants = []; }
      sim.tally.streak = 0;
      sim.tally.mood = clamp01(sim.tally.mood - 0.1 * waiting.length);
    }
    return;
  }
  if (take.t >= (sim.act === 3 ? 900 : ROLL_MS)) { take.phase = 'reset'; take.t = 0; sim.events.push({ type: 'cut', x: 1080, y: 520, n: take.good ? 1 : 0 }); }
}

// ---------------------------------------------------------------------------------------------------------------------
// The bedroom: prop in place, timer on, and run

function shotGoesStale(sim: Sim, p: Person): void {
  sim.tally.lost++; sim.tally.streak = 0; sim.tally.mood = clamp01(sim.tally.mood - 0.12);
  sim.events.push({ type: 'lost', x: p.x, y: p.y });
  p.state = 'resting'; p.wants = []; p.given = [];
  sim.shot.phase = 'after'; sim.shot.t = 0; sim.shot.last = 'none';
}
function stepShot(sim: Sim, dtMs: number): void {
  const shot = sim.shot; const p = sim.people.find((q) => q.kind === 'shot')!;
  const before = shot.t;
  shot.t += dtMs;
  if (shot.phase === 'after') {
    if (shot.t < (sim.act === 3 ? 350 : 800) || sim.durationMs - sim.ms < 3000) return;
    shot.n++; shot.phase = 'set'; shot.t = 0; shot.last = 'none';
    ask(sim, p, sim.act === 2 && sim.rng.chance(0.45) ? 2 : 1);
    p.patience = p.patienceMax = p.patienceMax * 1.5;
    p.state = 'waiting'; p.t = 0; sim.tally.arrived++;
  } else if (shot.phase === 'count') {
    if (Math.floor(before / 600) !== Math.floor(shot.t / 600)) sim.events.push({ type: 'beep', x: 870, y: 700 });
    if (shot.t < SHOT_MS) return;
    const you = Math.hypot(sim.player.x - p.x, (sim.player.y - p.y - 10) * 1.3) < 130 && sim.player.downMs <= 0;
    const mum = sim.trouble.actors.some((a) => a.kind === 'mum' && Math.abs(a.x - p.x) < 200 && a.y < 700);
    shot.last = !you ? 'empty' : mum ? 'ruined' : 'good';
    shot.photos.push(shot.last);
    sim.events.push({ type: shot.last === 'good' ? 'photo' : 'ruined', x: p.x, y: p.y, n: shot.photos.length });
    if (shot.last !== 'good') { sim.tally.streak = 0; sim.tally.mood = clamp01(sim.tally.mood - 0.04); shot.phase = 'ready'; shot.t = 0; return; }
    sim.tally.streak++; sim.tally.bestStreak = Math.max(sim.tally.bestStreak, sim.tally.streak);
    finish(sim, p);
    p.state = 'resting'; p.wants = []; p.given = [];
    shot.phase = 'after'; shot.t = 0;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Your hands

export const freeHand = (sim: Sim): number => sim.player.hands.findIndex((h) => h === null);
const put = (sim: Sim, item: Held): boolean => { const i = freeHand(sim); if (i < 0) return false; sim.player.hands[i] = item; return true; };
export const item = (good: GoodId, quality = 1): Held => ({ good, bow: false, quality, count: 1 });
/** Which hand has what this person is waiting for? -1 if neither. */
export function handFor(sim: Sim, p: Person): number {
  return sim.player.hands.findIndex((h) => h !== null && p.wants.some((w) => !w.done && w.good === h.good && w.bow === h.bow));
}
const needsBow = (sim: Sim): number => sim.player.hands.findIndex((h) => h !== null && h.good !== 'empties' && !h.bow
  && sim.people.some((p) => (p.state === 'waiting' || p.state === 'coming') && p.wants.some((w) => !w.done && w.bow && w.good === h.good)));

export function canUse(sim: Sim, station: StationDef, state: StationState): boolean {
  const free = freeHand(sim) >= 0;
  switch (station.kind) {
    case 'grab': return free || sim.player.hands.some((h) => h?.good === station.good && !h?.bow);
    case 'hold': return free;
    case 'cook': return state.phase === 'idle' || state.phase === 'spoilt' || (state.phase === 'ready' && free);
    case 'wrap': return needsBow(sim) >= 0;
    case 'sink': return sim.player.hands.some((h) => h?.good === 'empties');
    case 'till': return payers(sim).length > 0;
    case 'camera': return sim.shot.phase === 'ready';
    case 'meter': return sim.dark;
  }
}

/** What pressing the button would do from here. */
export function focusOf(sim: Sim): Focus | null {
  const { x, y } = sim.player;
  let best: Focus | null = null; let bestRank = -Infinity;
  const offer = (f: Focus, rank: number, d: number, reach = REACH): void => { if (d <= reach && rank * 1000 - d > bestRank) { best = f; bestRank = rank * 1000 - d; } };
  for (const p of sim.people) {
    if (p.state !== 'waiting') continue;
    const spot = sim.spots[p.spot]!;
    const d = Math.min(Math.hypot(spot.sx - x, spot.sy - y), Math.hypot(p.x - x, p.y - y));
    const hand = handFor(sim, p);
    if (hand >= 0) offer({ kind: 'give', person: p, hand }, 6, d, REACH + 16);
    else if (sim.player.hands.some((h) => h && h.good !== 'empties') || locked(p)) offer({ kind: 'offer', person: p }, 1, d, 70);
  }
  sim.venue.stations.forEach((s, i) => {
    if (!canUse(sim, s, sim.stations[i]!)) return;
    offer({ kind: 'station', station: i }, s.kind === 'till' || s.kind === 'meter' || s.kind === 'camera' ? 5 : 3, Math.hypot(s.x - x, s.y - y));
  });
  sim.dirty.forEach((d, i) => {
    if (!d) return;
    if (freeHand(sim) < 0 && !sim.player.hands.some((h) => h?.good === 'empties' && h.count < 4)) return;
    offer({ kind: 'clear', spot: i }, 2, Math.hypot(sim.spots[i]!.sx - x, sim.spots[i]!.sy - y));
  });
  const mum = sim.trouble.actors.find((a) => a.kind === 'mum' && a.mode === 'work');
  if (mum) offer({ kind: 'shoo' }, 4, Math.hypot(mum.x - x, mum.y - y), REACH + 20);
  return best;
}

export function use(sim: Sim, focus: Focus, byMouse = false): void {
  const you = sim.player;
  if (focus.kind === 'give') {
    const held = you.hands[focus.hand]!;
    if (sim.trouble.watching(sim, you.x, you.y) && sim.venue.twist === 'copper') {
      you.hands[focus.hand] = null;
      you.scoldedMs = 700;
      sim.tally.seenSelling++; sim.tally.streak = 0; sim.tally.mood = clamp01(sim.tally.mood - 0.06);
      const cop = sim.trouble.actors.find((a) => a.kind === 'copper')!;
      sim.events.push({ type: 'busted', x: you.x, y: you.y });
      say(sim, 'copper', { id: -1, x: cop.x, y: cop.y }, true);
      return;
    }
    you.hands[focus.hand] = null;
    you.busyMs = 90;
    you.facing = focus.person.x >= you.x ? 1 : -1;
    handOver(sim, focus.person, held);
  } else if (focus.kind === 'offer') {
    const p = focus.person;
    you.busyMs = 200;
    if (locked(p) && !sim.player.hands.some((h) => h)) { sim.events.push({ type: 'knock', x: p.x, y: p.y }); say(sim, 'starIn', p); return; }
    p.patience -= 700;
    sim.events.push({ type: 'refuse', x: p.x, y: p.y });
    say(sim, you.hands.some((h) => h && p.wants.some((w) => !w.done && w.good === h.good)) ? 'bow' : 'wrong', p);
  } else if (focus.kind === 'clear') {
    const stack = you.hands.find((h) => h?.good === 'empties' && h.count < 4);
    if (stack) stack.count++; else put(sim, { good: 'empties', bow: false, quality: 1, count: 1 });
    sim.dirty[focus.spot] = false;
    you.busyMs = 120;
    sim.events.push({ type: 'clear', x: you.x, y: you.y });
  } else if (focus.kind === 'shoo') {
    const mum = sim.trouble.actors.find((a) => a.kind === 'mum')!;
    mum.mode = 'shooed'; mum.t = 0;
    you.busyMs = 150;
    sim.events.push({ type: 'shoo', x: mum.x, y: mum.y });
    say(sim, 'mumGoes', { id: -1, x: mum.x, y: mum.y }, true);
  } else {
    useStation(sim, focus.station, byMouse);
  }
}

function useStation(sim: Sim, index: number, byMouse: boolean): void {
  const you = sim.player; const def = sim.venue.stations[index]!; const state = sim.stations[index]!;
  state.usedMs = sim.ms;
  you.facing = def.bx > you.x + 6 ? 1 : def.bx < you.x - 6 ? -1 : you.facing;
  const at = { x: def.bx, y: def.by };
  switch (def.kind) {
    case 'grab': {
      if (freeHand(sim) < 0) { you.hands[you.hands.findIndex((h) => h?.good === def.good)] = null; sim.events.push({ type: 'bin', ...at }); return; }
      put(sim, item(def.good!));
      you.busyMs = 110;
      sim.events.push({ type: 'grab', ...at, good: def.good! });
      return;
    }
    case 'hold':
      you.fill = { station: index, level: 0, byMouse };
      sim.events.push({ type: 'start', ...at, good: def.good! });
      return;
    case 'cook':
      if (state.phase === 'idle') { state.phase = 'running'; state.t = 0; you.busyMs = 110; sim.events.push({ type: 'start', ...at, good: def.good! }); } else if (state.phase === 'ready') {
        put(sim, item(def.good!)); state.phase = 'idle'; state.t = 0; you.busyMs = 110; sim.events.push({ type: 'grab', ...at, good: def.good! });
      } else if (state.phase === 'spoilt') { state.phase = 'idle'; state.t = 0; you.busyMs = 480; sim.events.push({ type: 'bin', ...at }); }
      return;
    case 'wrap': {
      const hand = needsBow(sim);
      if (hand >= 0) { you.hands[hand]!.bow = true; you.busyMs = 420; sim.events.push({ type: 'wrap', ...at }); }
      return;
    }
    case 'sink':
      for (const i of [0, 1] as const) if (you.hands[i]?.good === 'empties') you.hands[i] = null;
      you.busyMs = 200; sim.events.push({ type: 'bin', ...at });
      return;
    case 'till': {
      const paid = payers(sim);
      for (const p of paid) { finish(sim, p); p.state = 'happy'; p.t = 0; p.lasts = 350; }
      you.busyMs = 220; sim.events.push({ type: 'money', ...at, n: paid.length });
      return;
    }
    case 'camera': sim.shot.phase = 'count'; sim.shot.t = 0; sim.events.push({ type: 'beep', ...at }); return;
    case 'meter': sim.dark = false; you.busyMs = 150; sim.tally.mood = clamp01(sim.tally.mood + 0.05); sim.events.push({ type: 'light', ...at });
  }
}

export const fillMs = (sim: Sim): number => lerp(1150, 860, sim.config.difficulty) * (sim.act === 3 ? 0.8 : 1);
/** The line on the glass is at 1. */
function stopFilling(sim: Sim): void {
  const you = sim.player; const fill = you.fill!;
  you.fill = null;
  const def = sim.venue.stations[fill.station]!; const slack = sim.config.pourSlack;
  sim.stations[fill.station]!.usedMs = sim.ms;
  if (fill.level < 0.4) return;
  const quality = fill.level < 1 - slack * 1.6 ? 0.5 : 1;
  put(sim, item(def.good!, quality));
  sim.events.push({ type: 'poured', x: def.bx, y: def.by, good: def.good!, quality });
}
function stepFilling(sim: Sim, c: Controls, dtMs: number): void {
  const you = sim.player; const fill = you.fill!;
  fill.level += dtMs / fillMs(sim);
  const def = sim.venue.stations[fill.station]!;
  if (fill.level > 1 + sim.config.pourSlack * 1.7) {
    you.fill = null;
    you.busyMs = 380;
    sim.tally.spills++; sim.tally.streak = 0;
    sim.events.push({ type: 'gush', x: def.bx, y: def.by, good: def.good! });
    if (isDrink(def.good!)) spillAt(sim, def.x, def.y + 34, def.good!);
    return;
  }
  if (fill.byMouse ? c.press || c.release : c.release) stopFilling(sim);
}

export function spillAt(sim: Sim, x: number, y: number, good: GoodId): void {
  sim.puddles.push({ x: clamp(x, FLOOR.x0, FLOOR.x1), y: clamp(y, FLOOR.y0, FLOOR.y1), r: 50, t: 0, good });
}

/** Everything you were carrying goes everywhere. */
export function fallOver(sim: Sim): void {
  const you = sim.player;
  you.downMs = 760; you.dashMs = 0; you.fill = null; you.vx *= 0.4; you.vy *= 0.4;
  you.hands.forEach((h, i) => { if (h && h.good !== 'empties' && isDrink(h.good)) spillAt(sim, you.x + (i ? 70 : -70), you.y + 14, h.good); you.hands[i as 0 | 1] = null; });
  sim.tally.spills++; sim.tally.streak = 0;
  sim.events.push({ type: 'slip', x: you.x, y: you.y });
}

function trySlide(sim: Sim): boolean {
  const lane = sim.venue.slide; const you = sim.player;
  if (!lane || you.y > lane.y || you.x < lane.x0 - 20 || you.x > lane.x1) return false;
  const p = sim.people.find((q) => q.spot === lane.spot && q.state === 'waiting');
  const hand = p ? handFor(sim, p) : -1;
  if (!p || hand < 0) return false;
  const held = you.hands[hand]!;
  if (!isDrink(held.good) || held.good === 'fryup') return false;
  you.hands[hand] = null;
  you.busyMs = 220; you.facing = 1;
  sim.slides.push({ good: held.good as GoodId, quality: held.quality, x: you.x + 30, y: 352, tx: p.x - 44, spot: lane.spot });
  sim.events.push({ type: 'slide', x: you.x, y: 352, good: held.good as GoodId });
  return true;
}
function stepSlides(sim: Sim, dt: number): void {
  for (const s of sim.slides) {
    s.x += Math.max(260, (s.tx - s.x) * 2.6) * dt;
    if (s.x < s.tx) continue;
    const p = sim.people.find((q) => q.spot === s.spot && q.state === 'waiting' && q.wants.some((w) => !w.done && w.good === s.good));
    if (p) handOver(sim, p, item(s.good, 1));
    else { sim.tally.spills++; sim.tally.streak = 0; spillAt(sim, s.tx + 10, 440, s.good); sim.events.push({ type: 'smash', x: s.tx, y: 380 }); }
    s.tx = -1;
  }
  sim.slides = sim.slides.filter((s) => s.tx >= 0);
}

function stepStations(sim: Sim, dtMs: number): void {
  const quick = sim.act === 3 ? 1.6 : 1;
  sim.venue.stations.forEach((def, i) => {
    const s = sim.stations[i]!;
    if (def.kind !== 'cook' || s.phase === 'idle' || s.phase === 'spoilt') return;
    s.t += dtMs * (s.phase === 'running' ? quick : 1);
    if (s.phase === 'running' && s.t >= COOK_MS) { s.phase = 'ready'; s.t = 0; sim.events.push({ type: 'ding', x: def.bx, y: def.by, good: def.good! }); } else if (s.phase === 'ready' && s.t >= COOK_KEEPS_MS) {
      s.phase = 'spoilt'; s.t = 0;
      sim.tally.spoiled++; sim.tally.streak = 0;
      if (def.good === 'squash') spillAt(sim, def.x, def.y + 40, 'squash');
      sim.events.push({ type: 'spoil', x: def.bx, y: def.by, good: def.good! });
    }
  });
}

/** Clicks: go there, then do the obvious thing. */
export function clickAt(sim: Sim, x: number, y: number): void {
  const you = sim.player;
  if (you.fill?.byMouse) return;
  let best: Errand | null = null; let bestD = Infinity;
  const consider = (e: Errand, d: number, reach: number): void => { if (d < reach && d < bestD) { best = e; bestD = d; } };
  for (const p of sim.people) {
    if (p.state !== 'waiting' && p.state !== 'coming') continue;
    const spot = sim.spots[p.spot]!;
    // Their body or the thought over their head.
    consider({ x: spot.sx, y: spot.sy, spot: p.spot }, Math.min(Math.hypot(p.x - x, p.y - 80 - y), Math.hypot(p.x - x, p.y - 210 - y)), 95);
  }
  sim.dirty.forEach((d, i) => { if (d) consider({ x: sim.spots[i]!.sx, y: sim.spots[i]!.sy, spot: i }, Math.hypot(sim.spots[i]!.x + 60 - x, sim.spots[i]!.y - 60 - y), 80); });
  sim.venue.stations.forEach((s, i) => consider({ x: s.x, y: s.y, station: i }, Math.min(Math.hypot(s.bx - x, s.by - y), Math.hypot(s.bx - x, s.by - 70 - y), Math.hypot(s.x - x, s.y - y)), 105));
  if (!best && Math.hypot(you.x - x, you.y - 80 - y) < 60) { dropOne(sim); return; }
  const last = sim.errands.at(-1);
  const go: Errand = best ?? { x: clamp(x, FLOOR.x0, FLOOR.x1), y: clamp(y, FLOOR.y0, FLOOR.y1) };
  if (last && Math.hypot(last.x - go.x, last.y - go.y) < 40) { last.fast = true; return; }
  // A click on the floor means now; a click on a job joins the queue.
  if (!best) sim.errands = [go];
  else { if (sim.errands.length && sim.errands.every((e) => e.station === undefined && e.spot === undefined)) sim.errands = []; if (sim.errands.length < 3) sim.errands.push(go); }
}

export function dropOne(sim: Sim): void {
  const you = sim.player;
  const i = you.hands[1] ? 1 : 0;
  if (!you.hands[i]) return;
  you.hands[i] = null;
  sim.events.push({ type: 'bin', x: you.x, y: you.y });
}

/** Catching only the corner of a table: which way to be eased round it. */
function offCorner(sim: Sim, x: number, y: number, ax: number, ay: number): -1 | 0 | 1 {
  for (const s of [1, -1] as const) if (!blocked(sim.venue.solids, x + ax * s * 16, y + ay * s * 16)) return s;
  return 0;
}

function stepPlayer(sim: Sim, c: Controls, dtMs: number): void {
  const you = sim.player; const dt = dtMs / 1000;
  you.dashMs = Math.max(0, you.dashMs - dtMs); you.dashRestMs = Math.max(0, you.dashRestMs - dtMs);
  you.busyMs = Math.max(0, you.busyMs - dtMs); you.scoldedMs = Math.max(0, you.scoldedMs - dtMs); you.skidMs = Math.max(0, you.skidMs - dtMs); you.clingMs = Math.max(0, you.clingMs - dtMs);
  if (you.downMs > 0) { you.downMs = Math.max(0, you.downMs - dtMs); you.vx *= 0.96; you.vy *= 0.96; you.x = clamp(you.x + you.vx * dt, FLOOR.x0, FLOOR.x1); return; }
  if (you.fill) { stepFilling(sim, c, dtMs); you.vx = 0; you.vy = 0; return; }

  let mx = c.mx; let my = c.my;
  let press = c.press; let byMouse = false; let dash = c.dash;
  if (mx || my) sim.errands = [];
  const errand = sim.errands[0];
  if (errand && !press) {
    const d = Math.hypot(errand.x - you.x, errand.y - you.y);
    if (d < 16) {
      sim.errands.shift();
      if (errand.station !== undefined || errand.spot !== undefined) { press = true; byMouse = true; }
    } else {
      const to = sim.nav.toward(you.x, you.y, errand.x, errand.y);
      const dd = Math.max(1, Math.hypot(to.x - you.x, to.y - you.y));
      const ease = clamp(d / 60, 0.3, 1);
      mx = ((to.x - you.x) / dd) * ease; my = ((to.y - you.y) / dd) * ease;
      if (errand.fast && d > 260) dash = true;
    }
  }
  if (you.scoldedMs > 0 || you.busyMs > 0) { mx *= 0.15; my *= 0.15; }
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }

  if (dash && you.scoldedMs <= 0 && !trySlide(sim) && you.dashRestMs <= 0) {
    if (you.clingMs > 0) { you.clingMs = 0; sim.trouble.shake(sim); }
    you.dashMs = DASH_MS; you.dashRestMs = DASH_REST_MS;
    sim.events.push({ type: 'dash', x: you.x, y: you.y });
    you.hands.forEach((h, i) => {
      if (!h || !isDrink(h.good) || !sim.rng.chance(sim.config.spillChance)) return;
      spillAt(sim, you.x + (i ? 40 : -40), you.y + 8, h.good as GoodId);
      you.hands[i as 0 | 1] = null;
      sim.tally.spills++; sim.tally.streak = 0;
      sim.events.push({ type: 'spill', x: you.x, y: you.y, good: h.good as GoodId });
    });
  }

  const pace = (sim.act === 3 ? 1.12 : 1) * (you.clingMs > 0 ? 0.42 : 1);
  if (you.dashMs > 0) {
    const dx = len > 0.05 ? mx : you.facing; const dy = len > 0.05 ? my : 0; const l = Math.max(0.01, Math.hypot(dx, dy));
    you.vx = (dx / l) * DASH_SPEED; you.vy = (dy / l) * DASH_SPEED * 0.8;
  } else {
    // Quick off the mark, quicker to stop; feet go on their own way for a moment on something wet.
    const grip = you.skidMs > 0 ? 1.6 : len > 0.05 ? 13 : 17;
    const k = 1 - Math.exp(-grip * dt);
    you.vx += (mx * RUN * pace - you.vx) * k; you.vy += (my * RUN * 0.86 * pace - you.vy) * k;
  }
  if (Math.abs(mx) > 0.2) you.facing = mx > 0 ? 1 : -1;
  const nx = clamp(you.x + you.vx * dt, FLOOR.x0, FLOOR.x1);
  if (!blocked(sim.venue.solids, nx, you.y)) you.x = nx; else { you.vx = 0; const slip = offCorner(sim, nx, you.y, 0, 1); if (slip) you.y = clamp(you.y + slip * 190 * dt, FLOOR.y0, FLOOR.y1); }
  const ny = clamp(you.y + you.vy * dt, FLOOR.y0, FLOOR.y1);
  if (!blocked(sim.venue.solids, you.x, ny)) you.y = ny; else { you.vy = 0; const slip = offCorner(sim, you.x, ny, 1, 0); if (slip) you.x = clamp(you.x + slip * 190 * dt, FLOOR.x0, FLOOR.x1); }
  you.stride += Math.hypot(you.vx, you.vy) * dt / 42;

  for (const p of sim.puddles) {
    if (p.t < 250 || p.t > 90000 || Math.hypot(you.x - p.x, (you.y - p.y) * 1.8) > p.r) continue;
    if (you.dashMs > 0) { p.t = 99999; fallOver(sim); return; }
    if (you.skidMs <= 0 && Math.hypot(you.vx, you.vy) > 300) { you.skidMs = 260; }
  }

  if (c.drop) dropOne(sim);
  if (press && you.busyMs <= 0 && you.scoldedMs <= 0) { const f = focusOf(sim); if (f) use(sim, f, byMouse); }
}

// ---------------------------------------------------------------------------------------------------------------------

export function step(sim: Sim, controls: Controls, dtMs: number): void {
  if (sim.over) return;
  sim.ms += dtMs;
  const at = sim.ms / sim.durationMs;
  const act = at >= CRUSH_AT ? 3 : at >= TWIST_AT ? 2 : 1;
  if (act !== sim.act) {
    sim.act = act;
    if (act === 3) { sim.events.push({ type: 'crush', x: 800, y: 300 }); sim.nextArrivalMs = 0; for (const p of sim.people) if (p.state === 'resting') p.lasts = Math.min(p.lasts, p.t + 600); }
  }
  stepPlayer(sim, controls, dtMs);
  stepStations(sim, dtMs);
  stepSlides(sim, dtMs / 1000);
  stepPeople(sim, dtMs);
  stepArrivals(sim, dtMs);
  stepTrouble(sim, dtMs);
  for (const p of sim.puddles) p.t += dtMs;
  if (sim.puddles.length) sim.puddles = sim.puddles.filter((p) => p.t < 8000);
  if (sim.ms >= sim.durationMs - 1e-6) { sim.over = true; sim.tally.underway = underway(sim); sim.player.fill = null; sim.errands = []; }
}
