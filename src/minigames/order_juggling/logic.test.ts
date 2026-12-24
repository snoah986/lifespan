import { describe, expect, it } from 'vitest';
import { INTENSITIES, MinigameResultSchema } from '../types';
import { buildResult, computeScore, createRushConfig, emptyTally, incidentsFrom, type RushTally } from './logic';
import { Pilot } from './pilot';
import { ask, clickAt, createSim, fallOver, handFor, item, step, use, focusOf, COOK_KEEPS_MS, COOK_MS, type Controls, type Sim } from './sim';
import { playShift, sampleInput, seeded, venueInput, SKIN_FOR } from './testFixtures';
import { Nav, blocked } from './nav';
import { VENUES, VENUE_IDS, goodsOf, venueFor, type VenueId } from './venues';

const STILL: Controls = { mx: 0, my: 0, press: false, release: false, dash: false, drop: false };
const DT = 1000 / 120;
const wait = (sim: Sim, ms: number, controls: Partial<Controls> = {}): void => { for (let t = 0; t < ms; t += DT) step(sim, { ...STILL, ...controls }, DT); };
const open = (venue: VenueId, overrides = {}): Sim => createSim(createRushConfig(venueInput(venue, overrides)), seeded('t'));
const standAt = (sim: Sim, id: string): number => { const i = sim.venue.stations.findIndex((s) => s.id === id); sim.player.x = sim.venue.stations[i]!.x; sim.player.y = sim.venue.stations[i]!.y; return i; };

describe('which room', () => {
  it('sends every job to its own room', () => {
    for (const id of VENUE_IDS) expect(venueFor(venueInput(id))).toBe(id);
    const by = (id: string, jobId: string, params = {}) => venueFor(sampleInput({ skin: { id, jobId, label: 'x', palette: '1980s' }, params }));
    expect(by('pub_bar_1950s', 'barmaid')).toBe('pub');
    expect(by('anything', 'anything')).toBe('cafe');
    expect(by('hospital_ward_1960s', 'x', { pathAction: 'fame_tour' })).toBe('backstage');
    expect(by('hospital_ward_1960s', 'x', { pathAction: 'crime_op_deal' })).toBe('corner');
  });
  it('has a floor on which everything can be reached', () => {
    for (const id of VENUE_IDS) {
      const v = VENUES[id]; const nav = new Nav(v.solids);
      expect(blocked(v.solids, v.start.x, v.start.y), id).toBe(false);
      expect(goodsOf(v).length, id).toBeGreaterThanOrEqual(3);
      for (const [x, y] of [...v.stations.map((s) => [s.x, s.y] as const), ...v.spots.map((s) => [s.sx, s.sy] as const)]) {
        expect(blocked(v.solids, x, y), `${id} ${x},${y}`).toBe(false);
        let at = { x: v.start.x, y: v.start.y };
        for (let i = 0; i < 80 && Math.hypot(at.x - x, at.y - y) > 1; i++) at = nav.toward(at.x, at.y, x, y);
        expect(Math.hypot(at.x - x, at.y - y), `${id} ${x},${y}`).toBeLessThan(1);
      }
    }
  });
});

describe('two hands', () => {
  it('carries two things and no more', () => {
    const sim = open('shop'); const tin = standAt(sim, 'tin'); const hat = standAt(sim, 'hat');
    for (const i of [tin, hat]) use(sim, { kind: 'station', station: i });
    expect(sim.player.hands.map((h) => h?.good)).toEqual(['tin', 'hat']);
    standAt(sim, 'kettle');
    expect(focusOf(sim)).toBeNull();
  });
  it('pours well at the line, short before it, and all over the floor past it', () => {
    const pour = (ms: number): Sim => { const sim = open('pub'); standAt(sim, 'bitter'); step(sim, { ...STILL, press: true }, DT); wait(sim, ms); step(sim, { ...STILL, release: true }, DT); return sim; };
    expect(pour(1000).player.hands[0]).toMatchObject({ good: 'bitter', quality: 1 });
    expect(pour(600).player.hands[0]).toMatchObject({ good: 'bitter', quality: 0.5 });
    const flood = pour(1900);
    expect(flood.player.hands[0]).toBeNull();
    expect([flood.tally.spills, flood.puddles.length]).toEqual([1, 1]);
  });
  it('cooks while you are away, and spoils if you forget', () => {
    const sim = open('cafe'); const i = standAt(sim, 'fryup'); use(sim, { kind: 'station', station: i });
    wait(sim, COOK_MS + 60);
    expect(sim.stations[i]!.phase).toBe('ready');
    wait(sim, COOK_KEEPS_MS + 60);
    expect([sim.stations[i]!.phase, sim.tally.spoiled]).toEqual(['spoilt', 1]);
  });
  it('slides a pint along the bar into a waiting hand', () => {
    const sim = open('pub'); const lane = sim.venue.slide!; const p = sim.people[0]!; const spot = sim.spots[lane.spot]!;
    p.spot = lane.spot; p.x = spot.x; p.y = spot.y; p.wants = [{ good: 'bitter', bow: false, done: false }];
    sim.player.x = 300; sim.player.y = 456; sim.player.hands[0] = item('bitter');
    step(sim, { ...STILL, dash: true }, DT);
    expect(sim.slides).toHaveLength(1);
    wait(sim, 3000);
    expect(p.given).toEqual(['bitter']);
    expect(sim.tally.served).toBe(1);
  });
  it('goes flying when you dash through a puddle, and drops the lot', () => {
    const sim = open('shop'); sim.player.hands = [item('tin'), item('hat')];
    fallOver(sim);
    expect(sim.player.hands).toEqual([null, null]);
    expect(sim.player.downMs).toBeGreaterThan(0);
  });
  it('wants the bow on when there is a bow in the thought', () => {
    const sim = open('shop'); const p = sim.people[0]!; p.wants = [{ good: 'hat', bow: true, done: false }]; sim.player.hands[0] = item('hat');
    expect(handFor(sim, p)).toBe(-1);
    use(sim, { kind: 'station', station: standAt(sim, 'wrap') });
    expect(handFor(sim, p)).toBe(0);
  });
});

describe('people', () => {
  it('lets the regular forgive you once', () => {
    const sim = open('cafe'); const p = sim.people[0]!; expect(p.kind).toBe('regular');
    p.patience = 1; wait(sim, 20);
    expect([p.forgave, p.state, sim.tally.lost]).toEqual([true, 'waiting', 0]);
    p.patience = 1; wait(sim, 20);
    expect([p.state, p.sad, sim.tally.lost]).toEqual(['leaving', true, 1]);
  });
  it('gives every room its own trouble once the first act is over, and none before', () => {
    for (const id of VENUE_IDS) {
      let early = 0; let count = 0;
      playShift(venueInput(id), 'careful', 'p2', (sim) => { if (sim.act === 1) early += sim.trouble.count; count = Math.max(count, sim.trouble.count); });
      expect(early, id).toBe(0);
      expect(count, id).toBeGreaterThan(0);
    }
  }, 60000);
  it('turns the shoplifter back when you stand in the doorway', () => {
    const run = (block: boolean): RushTally => {
      const sim = open('shop'); sim.ms = sim.durationMs * 0.3;
      for (let t = 0; t < 16000; t += DT) { if (block) { sim.player.x = sim.venue.door.x - 20; sim.player.y = sim.venue.door.y + 40; } step(sim, STILL, DT); }
      return sim.tally;
    };
    expect(run(true).thievesStopped).toBeGreaterThan(0);
    expect(run(false).stolen).toBeGreaterThan(0);
  });
});

describe('a whole shift', () => {
  it('deals out bows evenly, whatever the seed', () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const sim = createSim(createRushConfig(venueInput('shop')), seeded(seed)); const p = sim.people[0]!; let bows = 0;
      for (let i = 0; i < 20; i++) { ask(sim, p, 1); bows += p.wants.filter((w) => w.bow).length; }
      expect(Math.abs(bows - 8), seed).toBeLessThanOrEqual(1);
    }
  });
  it('counts what was half done at the bell for something, but less than finishing', () => {
    const sim = open('shop'); const p = sim.people[0]!;
    p.wants = [{ good: 'hat', bow: false, done: true }, { good: 'tin', bow: false, done: false }]; sim.ms = sim.durationMs - 1;
    step(sim, STILL, DT);
    expect(sim.over).toBe(true);
    expect(sim.tally.underway).toBeCloseTo(0.4);
    expect(sim.tally.served).toBe(0);
  });
  it('ends on the dot at every length and intensity, with a result the engine accepts', () => {
    for (const [i, seconds] of [30, 60, 90, 105, 150].entries()) for (const intensity of INTENSITIES) {
      const input = venueInput(VENUE_IDS[(i * 3) % 10]!, { targetDurationSec: seconds, intensity });
      const { sim } = playShift(input, 'idle', 'x');
      expect(sim.ms).toBeCloseTo(seconds * 1000, 3);
      expect(() => MinigameResultSchema.parse(buildResult(input, sim.config, sim.tally))).not.toThrow();
    }
  }, 60000);
  it('rewards care and practice in every room, and nothing else', () => {
    const mean = (id: VenueId, who: 'masher' | 'careful' | 'practised'): number => { const s = ['p1', 'p2', 'p3', 'p4'].map((seed) => playShift(venueInput(id), who, seed).score); return s.reduce((a, b) => a + b, 0) / 4; };
    let careful = 0; let practised = 0;
    for (const id of VENUE_IDS) {
      const c = mean(id, 'careful'); careful += c; practised += mean(id, 'practised');
      expect(c, id).toBeGreaterThan(0.45); expect(c, id).toBeLessThan(0.92);
      expect(mean(id, 'masher'), id).toBeLessThan(0.3);
      expect(playShift(venueInput(id), 'idle').score, id).toBeLessThan(0.1);
    }
    expect(practised).toBeGreaterThan(careful + 0.3);
  }, 120000);
  it('is the same shift for the same seed and the same buttons', () => {
    const a = playShift(venueInput('field'), 'careful', 'same'); const b = playShift(venueInput('field'), 'careful', 'same');
    expect(a.sim.tally).toEqual(b.sim.tally);
    expect(playShift(venueInput('field'), 'careful', 'other').events).not.toEqual(a.events);
  });
  it('can be worked with nothing but a mouse', () => {
    for (const id of VENUE_IDS) {
      const sim = open(id); const pilot = new Pilot(); let last = -999; let was = '';
      while (!sim.over) {
        pilot.observe(sim);
        const goal = (pilot as unknown as { goal: { key: string; x: number; y: number; press?: string } | null }).goal;
        let stop = false; let dash = false;
        const fill = sim.player.fill;
        if (fill) stop = fill.level >= 0.98;
        else if (goal && sim.ms - last > 350 && (!sim.errands.length || goal.key !== was)) {
          if (goal.press === 'alt') dash = true;
          else if (goal.key.startsWith('drop')) clickAt(sim, sim.player.x, sim.player.y - 80);
          else {
            // People are clicked on, tables are clicked on, everything else where it stands.
            const who = /^give(\d+)/.exec(goal.key); const table = /^clear(\d+)/.exec(goal.key);
            const p = who ? sim.people.find((q) => q.id === Number(who[1])) : undefined; const spot = table ? sim.spots[Number(table[1])] : undefined;
            sim.errands = [];
            if (p) clickAt(sim, p.x, p.y - 80); else if (spot) clickAt(sim, spot.x + 60, spot.y - 60); else clickAt(sim, goal.x, goal.y);
          }
          last = sim.ms; was = goal.key;
        }
        for (let i = 0; i < 4 && !sim.over; i++) step(sim, { ...STILL, press: stop && i === 0, dash: dash && i === 0 }, DT);
        sim.events = [];
      }
      expect(computeScore(sim.tally, sim.config), id).toBeGreaterThan(0.4);
    }
  }, 60000);
});

describe('score and report', () => {
  const config = createRushConfig(venueInput('cafe'));
  it('is mostly people served and how promptly, then mood, then the streak', () => {
    const perfect = { ...emptyTally(), served: config.target, patience: config.target * 0.8, mood: 1, bestStreak: config.streakTarget };
    expect(computeScore(perfect, config)).toBe(1);
    expect(computeScore({ ...perfect, mood: 0 }, config)).toBeCloseTo(0.75);
    expect(computeScore({ ...perfect, patience: 0 }, config)).toBeCloseTo(0.8);
    expect(computeScore({ ...perfect, bestStreak: 0 }, config)).toBeCloseTo(0.85);
    expect(computeScore(emptyTally(), config)).toBe(0);
    // Spills cost time, never points.
    expect(computeScore({ ...perfect, spills: 9, spoiled: 9 }, config)).toBe(1);
  });
  it('reports what the rest of the game reads', () => {
    const r = buildResult(venueInput('cafe'), config, { ...emptyTally(), served: 5, lost: 3, bestStreak: 4 });
    expect(r.metrics).toMatchObject({ served: 5, lost: 3, bestStreak: 4, ordersServed: 5, ordersLost: 3, streakMax: 4 });
    expect(r.incidents).toEqual(['orders_walked_out']);
  });
  it('only reports what happened', () => {
    expect(incidentsFrom(emptyTally(), config)).toEqual([]);
    const seen = { ...emptyTally(), seenSelling: 1 };
    expect(incidentsFrom(seen, config)).toEqual([]);
    expect(incidentsFrom(seen, createRushConfig(venueInput('corner')))).toEqual(['spotted_by_patrol']);
  });
  it('names a skin for every room', () => expect(Object.keys(SKIN_FOR).sort()).toEqual([...VENUE_IDS].sort()));
});
