/** The one thing each room is famous for going wrong. Every bit of it is shown before it bites. */
import { clamp01, lerp } from './logic';
import { FLOOR } from './nav';
import type { TwistId } from './venues';
import { addPerson, ask, say, walkTo, type Held, type Sim } from './sim';

export type ActorKind = 'thief' | 'matron' | 'copper' | 'dog' | 'fan' | 'mum';
export interface Actor {
  readonly kind: ActorKind;
  readonly seed: number;
  x: number; y: number;
  facing: -1 | 1;
  walking: boolean;
  stride: number;
  mode: 'enter' | 'browse' | 'take' | 'sneak' | 'caught' | 'stroll' | 'turn' | 'look' | 'chase' | 'flee' | 'cling' | 'leave' | 'work' | 'shooed' | 'gone';
  t: number;
  tx: number; ty: number;
  item: Held | null;
  /** How often they have changed their mind. */
  n: number;
}
export interface Trouble {
  readonly id: TwistId;
  actors: Actor[];
  /** Until the next one, once the trouble has started. */
  nextMs: number;
  count: number;
  /** Would whoever is on patrol see what happens here, right now? */
  watching(sim: Sim, x: number, y: number): boolean;
  /** Shake off whoever is hanging on. */
  shake(sim: Sim): void;
}

export const LOOK_RANGE = 430;
const THIEF_DOOR = 112;

export function createTrouble(id: TwistId): Trouble {
  return {
    id, actors: [], nextMs: 0, count: 0,
    watching: (sim, x, y) => sim.trouble.actors.some((a) => (a.kind === 'matron' || a.kind === 'copper') && a.mode === 'look' && Math.abs(y - a.y) < 330 && (x - a.x) * a.facing > -30 && (x - a.x) * a.facing < LOOK_RANGE),
    shake: (sim) => {
      for (const a of sim.trouble.actors) if (a.mode === 'cling') { a.mode = 'leave'; a.t = 0; }
      sim.events.push({ type: 'shaken', x: sim.player.x, y: sim.player.y });
    },
  };
}

function enter(sim: Sim, kind: ActorKind, x: number, y: number, mode: Actor['mode']): Actor {
  const a: Actor = { kind, seed: sim.rng.int(1, 99999), x, y, facing: x < 800 ? 1 : -1, walking: false, stride: 0, mode, t: 0, tx: x, ty: y, item: null, n: 0 };
  sim.trouble.actors.push(a);
  return a;
}
const go = (a: Actor, mode: Actor['mode']): void => { a.mode = mode; a.t = 0; };
const rest = (sim: Sim, long: number, short: number): number => lerp(long, short, sim.config.difficulty);

/** First time and every time after: is it time for more? */
function due(sim: Sim, dtMs: number, wait: number): boolean {
  const tr = sim.trouble;
  if (sim.act === 1) return false;
  if (tr.count > 0) { if (tr.actors.length) return false; tr.nextMs -= dtMs; if (tr.nextMs > 0) return false; }
  // The last few seconds belong to the Crush.
  if (sim.durationMs - sim.ms < 5000) return false;
  tr.count++; tr.nextMs = wait;
  return true;
}

export function stepTrouble(sim: Sim, dtMs: number): void {
  const tr = sim.trouble;
  START[tr.id](sim, dtMs);
  for (const a of tr.actors) { a.t += dtMs; ACT[a.kind](sim, a, dtMs / 1000); }
  if (tr.actors.some((a) => a.mode === 'gone')) tr.actors = tr.actors.filter((a) => a.mode !== 'gone');
}

const START: Readonly<Record<TwistId, (sim: Sim, dtMs: number) => void>> = {
  thief(sim, dtMs) {
    if (!due(sim, dtMs, rest(sim, 11000, 7000))) return;
    const a = enter(sim, 'thief', sim.venue.door.x, sim.venue.door.y, 'enter');
    const shelf = sim.rng.pick(sim.venue.stations.filter((s) => s.kind === 'grab'));
    a.tx = shelf.x + 40; a.ty = shelf.y + 16;
  },
  party(sim, dtMs) {
    if (!due(sim, dtMs, rest(sim, 26000, 20000))) return;
    const free = sim.spots.flatMap((_, i) => (sim.dirty[i] || sim.people.some((p) => p.spot === i && p.state !== 'leaving') ? [] : [i]));
    // They have all seen the same thing on the next table, and they all want it.
    const goods = sim.venue.stations.filter((s) => s.good && s.kind !== 'cook').map((s) => s.good!);
    const same = [sim.rng.pick(goods), sim.rng.pick(goods)];
    const seed = sim.rng.int(1, 9999);
    free.slice(0, sim.config.seconds < 45 ? 3 : 5).forEach((spot, i) => {
      const p = addPerson(sim, 'party', spot, { x: sim.venue.door.x + i * 46, y: sim.venue.door.y + (i % 2) * 22 }, 'coming');
      (p as { seed: number }).seed = seed * 10 + i;
      ask(sim, p, 1, same);
      sim.tally.arrived++;
    });
    sim.events.push({ type: 'party', x: sim.venue.door.x, y: sim.venue.door.y });
  },
  matron(sim, dtMs) {
    if (!due(sim, dtMs, rest(sim, 9000, 4000))) return;
    const a = enter(sim, 'matron', sim.venue.door.x, 600, 'stroll');
    a.facing = -1; a.tx = 200; a.ty = 612;
    if (sim.trouble.count === 1) {
      const p = addPerson(sim, 'urgent', 4, { x: 1560, y: sim.spots[4]!.y }, 'coming');
      ask(sim, p, 2);
      sim.tally.arrived++;
    }
  },
  copper(sim, dtMs) {
    if (!due(sim, dtMs, rest(sim, 7000, 3000))) return;
    const left = sim.rng.chance(0.5);
    const a = enter(sim, 'copper', left ? -40 : 1640, 716, 'stroll');
    a.facing = left ? 1 : -1; a.tx = left ? 1660 : -60; a.ty = 716;
  },
  blackout(sim, dtMs) {
    const tr = sim.trouble;
    if (sim.act === 1 || sim.dark) return;
    tr.nextMs -= dtMs;
    // A stutter first, long enough to see it coming.
    if (tr.nextMs <= 700 && tr.nextMs + dtMs > 700) sim.events.push({ type: 'flicker', x: 800, y: 200 });
    if (tr.nextMs > 0 || sim.durationMs - sim.ms < 4000) return;
    if (tr.count === 0) { tr.count = 1; tr.nextMs = 900; return; }
    tr.count++; tr.nextMs = rest(sim, 16000, 11000);
    sim.dark = true;
    sim.events.push({ type: 'dark', x: 800, y: 300 });
  },
  dog(sim, dtMs) {
    if (!due(sim, dtMs, rest(sim, 6500, 3500))) return;
    const left = sim.rng.chance(0.5);
    enter(sim, 'dog', left ? 10 : 1590, 700, 'enter');
    sim.events.push({ type: 'bark', x: left ? 60 : 1540, y: 640 });
  },
  fans(sim, dtMs) {
    if (!due(sim, dtMs, rest(sim, 7000, 4000))) return;
    for (let i = 0; i < 2; i++) { const a = enter(sim, 'fan', sim.venue.door.x - i * 50, sim.venue.door.y + i * 60, 'enter'); a.n = i; }
    sim.events.push({ type: 'squeal', x: sim.venue.door.x, y: sim.venue.door.y });
  },
  star(sim) {
    if (sim.act === 1 || sim.trouble.count > 0 || sim.take.phase !== 'reset') return;
    sim.trouble.count = 1;
    const mark = sim.people.find((p) => p.spot === 1)!;
    mark.kind = 'stand_in'; mark.wants = []; mark.given = []; mark.state = 'resting';
    const star = addPerson(sim, 'star', 3, sim.spots[3]!, 'waiting');
    star.wants = [{ good: 'bouquet', bow: false, done: false }, { good: 'tea', bow: false, done: false }];
    star.patience = star.patienceMax = 1e6;
    sim.tally.arrived++;
    say(sim, 'starIn', star, true);
    sim.events.push({ type: 'knock', x: star.x, y: star.y });
  },
  hoover(sim, dtMs) {
    if (!due(sim, dtMs, rest(sim, 9000, 5000))) return;
    const a = enter(sim, 'mum', sim.venue.door.x, sim.venue.door.y, 'enter');
    a.tx = 1000; a.ty = 560;
    say(sim, 'mum', { id: -1, x: a.x, y: a.y }, true);
  },
};

/** Stroll, stop, turn the head, have a good look. */
function patrol(sim: Sim, a: Actor, dt: number): void {
  if (a.mode === 'stroll') {
    if (walkTo(sim, a, a.tx, a.ty, 130, dt)) { if (a.kind === 'matron' && a.tx < 800) { a.tx = sim.venue.door.x; return; } go(a, 'gone'); return; }
    a.facing = a.tx > a.x ? 1 : -1;
    if (a.t > rest(sim, 2600, 1800)) { go(a, 'turn'); a.walking = false; }
  } else if (a.mode === 'turn') {
    // Half a second of turning round is all the warning there is.
    if (a.t > rest(sim, 750, 480)) { go(a, 'look'); if (sim.player.x !== a.x) a.facing = sim.player.x > a.x ? 1 : -1; }
  } else if (a.t > rest(sim, 1300, 1900)) go(a, 'stroll');
}

const ACT: Readonly<Record<ActorKind, (sim: Sim, a: Actor, dt: number) => void>> = {
  thief(sim, a, dt) {
    const door = sim.venue.door; const you = sim.player;
    if (a.mode === 'enter') { if (walkTo(sim, a, a.tx, a.ty, 260, dt)) { go(a, 'browse'); a.facing = -1; } } else if (a.mode === 'browse') {
      a.facing = Math.floor(a.t / 420) % 2 ? 1 : -1;
      if (a.t > rest(sim, 1700, 1000)) go(a, 'take');
    } else if (a.mode === 'take') {
      if (a.t < 650 || a.item) return;
      const shelf = [...sim.venue.stations].sort((p, q) => Math.abs(p.x + 40 - a.tx) - Math.abs(q.x + 40 - a.tx))[0]!;
      a.item = { good: shelf.good!, bow: false, quality: 1, count: 1 };
      sim.events.push({ type: 'snatch', x: a.x, y: a.y });
      go(a, 'sneak');
    } else if (a.mode === 'sneak') {
      const left = Math.hypot(door.x - a.x, door.y - a.y);
      const there = walkTo(sim, a, door.x, door.y + 6, rest(sim, 150, 190), dt);
      // Stand in the doorway and they think better of it. Nobody is touched.
      if (left < 190 && Math.hypot(you.x - door.x, you.y - door.y - 30) < THIEF_DOOR && you.downMs <= 0) {
        go(a, 'caught');
        sim.tally.thievesStopped++; sim.tally.streak++; sim.tally.bestStreak = Math.max(sim.tally.bestStreak, sim.tally.streak);
        sim.tally.mood = clamp01(sim.tally.mood + 0.08);
        sim.events.push({ type: 'stopped', x: a.x, y: a.y });
        say(sim, 'sheepish', { id: -1, x: a.x, y: a.y }, true);
      } else if (there) {
        sim.tally.stolen++; sim.tally.streak = 0; sim.tally.mood = clamp01(sim.tally.mood - 0.1);
        sim.events.push({ type: 'stolen', x: a.x, y: a.y });
        go(a, 'gone');
      }
    } else if (a.mode === 'caught') { a.walking = false; if (a.t > 1100) { a.item = null; go(a, 'leave'); } } else if (walkTo(sim, a, door.x, door.y, 330, dt)) go(a, 'gone');
  },
  matron(sim, a, dt) {
    patrol(sim, a, dt);
    const you = sim.player;
    if (you.dashMs > 0 && you.scoldedMs <= 0 && sim.trouble.watching(sim, you.x, you.y)) {
      you.dashMs = 0; you.scoldedMs = 1100; you.vx = 0; you.vy = 0;
      sim.tally.mood = clamp01(sim.tally.mood - 0.05);
      sim.events.push({ type: 'scold', x: you.x, y: you.y });
      say(sim, 'matron', { id: -1, x: a.x, y: a.y }, true);
    }
  },
  copper: patrol,
  dog(sim, a, dt) {
    const you = sim.player; const near = Math.hypot(you.x - a.x, (you.y - a.y) * 1.3);
    const hand = you.hands.findIndex((h) => h !== null);
    if (a.mode === 'enter') { if (a.t > 800) go(a, 'chase'); } else if (a.mode === 'chase') {
      const speed = rest(sim, 300, 390);
      if (hand >= 0) { a.tx = you.x; a.ty = you.y; } else if (Math.hypot(a.tx - a.x, a.ty - a.y) < 40 || a.t < 20) { a.tx = 300 + sim.rng.next() * 1000; a.ty = 520 + sim.rng.next() * 300; }
      walkTo(sim, a, a.tx, a.ty, hand >= 0 ? speed : 200, dt);
      if (hand >= 0 && near < 54 && you.dashMs <= 0 && you.downMs <= 0) {
        a.item = you.hands[hand]!; you.hands[hand] = null;
        if (a.item.good !== 'empties') sim.events.push({ type: 'snatch', x: a.x, y: a.y, good: a.item.good });
        go(a, 'flee'); a.n = 0; a.tx = a.x; a.ty = a.y;
      } else if (a.t > 7000) go(a, 'leave');
    } else if (a.mode === 'flee') {
      if (Math.hypot(a.tx - a.x, a.ty - a.y) < 50) {
        a.n++;
        // Away from you, mostly, and round again.
        a.tx = you.x < 800 ? 900 + sim.rng.next() * 560 : 120 + sim.rng.next() * 560; a.ty = 480 + sim.rng.next() * 340;
      }
      walkTo(sim, a, a.tx, a.ty, rest(sim, 330, 400), dt);
      if (a.t > 450 && near < 78 && a.item) {
        const free = you.hands.findIndex((h) => h === null);
        if (free >= 0) you.hands[free as 0 | 1] = a.item;
        a.item = null;
        sim.tally.mood = clamp01(sim.tally.mood + 0.05);
        sim.events.push({ type: 'fetched', x: a.x, y: a.y });
        go(a, 'leave');
      } else if (a.t > 5200) go(a, 'leave');
    } else { const out = a.x < 800 ? -60 : 1660; a.facing = out < a.x ? -1 : 1; a.walking = true; a.x += a.facing * 480 * dt; a.stride += dt * 12; if (a.x < -50 || a.x > 1650) go(a, 'gone'); }
  },
  fan(sim, a, dt) {
    const you = sim.player;
    if (a.mode === 'enter') { if (a.t > 850) go(a, 'chase'); } else if (a.mode === 'chase') {
      walkTo(sim, a, you.x + (a.n ? 36 : -36), you.y + 4, rest(sim, 270, 350), dt);
      if (Math.hypot(you.x - a.x, you.y - a.y) < 62 && you.dashMs <= 0) { go(a, 'cling'); you.clingMs = 2600; } else if (a.t > 6000) go(a, 'leave');
    } else if (a.mode === 'cling') {
      a.x = you.x + (a.n ? 44 : -44); a.y = you.y + 3; a.facing = a.n ? -1 : 1; a.walking = Math.hypot(you.vx, you.vy) > 40; a.stride = you.stride;
      if (you.clingMs <= 0) go(a, 'leave');
    } else if (walkTo(sim, a, sim.venue.door.x - 60, sim.venue.door.y, 300, dt) || a.x < FLOOR.x0) go(a, 'gone');
  },
  mum(sim, a, dt) {
    if (a.mode === 'enter') { if (walkTo(sim, a, a.tx, a.ty, 230, dt)) go(a, 'work'); } else if (a.mode === 'work') {
      // Back and forth across the shot, thoroughly.
      if (walkTo(sim, a, a.tx, a.ty, 120, dt)) { a.n++; a.tx = a.n % 2 ? 720 : 1010; a.ty = 540 + (a.n % 3) * 20; }
      if (a.t > 15000) go(a, 'leave');
    } else if (walkTo(sim, a, sim.venue.door.x, sim.venue.door.y, 340, dt)) go(a, 'gone');
  },
};
