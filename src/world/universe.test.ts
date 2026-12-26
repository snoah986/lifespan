import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromYmd, yearOfDay } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { continueAsHeir } from '../engine/heir';
import { createNextLife, rivalOf } from '../engine/newLife';
import { serialiseState, deserialiseState } from '../engine/state';
import { bringIn } from '../systems/lawmaking';
import { statuteOf } from '../systems/statutes';
import { AXES, DECADES, advanceFuture, chooseDecade, driftAxes, leaderAt, resolveFuture, tickFuture } from './future';
import { factsOf, recordLife, recordWorld } from './record';
import { echoFromBefore, resolveWorldEcho } from './worldEchoes';

const content = loadContentDir('content');
function at(year: number, seed = 'world', age = 30): Game {
  const g = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  g.state.day = dayFromYmd(year, 3, 1);
  g.state.player.birthDay = dayFromYmd(year - age, 3, 1);
  g.state.queue = [];
  return g;
}
const end = (g: Game) => { g.state.player.deathDay = g.state.day; g.state.player.deathCause = 'in their sleep'; g.state.ended = true; };

describe('what the world remembers', () => {
  it('writes a law down once, keeps it, and marks it ended when it goes', () => {
    const g = at(2020);
    bringIn(g.sim, 'rent', 'capped', 'vote');
    recordWorld(g.sim); recordWorld(g.sim);
    const laws = factsOf(g.state).filter((f) => f.kind === 'law');
    expect(laws).toHaveLength(1);
    expect(laws[0]!.open).toBe(true);
    bringIn(g.sim, 'rent', 'as_is', 'vote');
    recordWorld(g.sim);
    expect(factsOf(g.state).filter((f) => f.kind === 'law')[0]).toMatchObject({ endedDay: g.state.day });
    expect(factsOf(g.state).filter((f) => f.kind === 'law')[0]!.open).toBeUndefined();
  });
  it('only calls a case cold after two years, and only a serious one', () => {
    const g = at(2020);
    const base = { city: 'london' as const, perpetratorIds: [], stolenAmount: g.state.player.money, forensicClues: [], witnessIds: [], status: 'unsolved' as const };
    g.state.justiceLedger = [{ ...base, caseId: 'a', crimeType: 'murder', year: 2010 }, { ...base, caseId: 'b', crimeType: 'murder', year: 2019 }, { ...base, caseId: 'c', crimeType: 'shoplifting', year: 2010 }];
    recordWorld(g.sim);
    expect(factsOf(g.state).filter((f) => f.kind === 'case').map((f) => f.title)).toEqual(['The 2010 murder']);
  });
  it('survives a save, a load and an heir', () => {
    const g = at(2020);
    bringIn(g.sim, 'health_care', 'free', 'vote');
    recordWorld(g.sim);
    const back = deserialiseState(serialiseState(g.state));
    expect(back.universe).toEqual(g.state.universe);
  });
});

describe('a new life in the same world', () => {
  const old = at(2031, 'elder', 70);
  bringIn(old.sim, 'police', 'total', 'vote');
  old.state.politics!.terms = [{ officeId: 'uk_prime_minister', party: 'Labour', from: dayFromYmd(2020), to: dayFromYmd(2025) }];
  const foe = Object.values(old.state.npcs)[0]!;
  Object.assign(foe, { relation: undefined, nemesis: true, grudge: 18, birthDay: dayFromYmd(2003), firstName: 'Rowan', surname: 'Pike', deathDay: undefined });
  end(old);
  recordLife(old.sim);

  it('keeps the laws and their effects, and starts everything private again', () => {
    const next = createNextLife(old.state, { who: 'stranger', gap: 1 }, content, 'baby');
    expect(yearOfDay(next.day)).toBe(2032);
    expect(statuteOf(next, 'police')).toBe('total');
    expect(next.policyModifiers.policeHeatBp).toBe(old.state.policyModifiers.policeHeatBp + (next.universe!.future!.decade?.applied.policeHeatBp ?? 0));
    expect(next.universe!.lives.map((l) => l.name)).toHaveLength(1);
    expect(next.justiceLedger).toEqual([]);
    expect(next.player.flags).not.toContain('politician');
    const g = Game.start(next, content);
    expect(g.state.day).toBe(next.day);
  });
  it('can be born to the family that hated them', () => {
    expect(rivalOf(old.state)).toMatchObject({ surname: 'Pike' });
    const next = createNextLife(old.state, { who: 'rival', gap: 1 }, content, 'baby2');
    expect(next.player.surname).toBe('Pike');
    expect(Object.values(next.npcs).some((n) => n.firstName === 'Rowan' && n.surname === 'Pike' && (n.relation === 'mother' || n.relation === 'father'))).toBe(true);
  });
  it('leaves the finished life alone and gives the same baby for the same seed', () => {
    const before = serialiseState(old.state);
    const a = createNextLife(old.state, { who: 'stranger', gap: 20 }, content, 'same');
    const b = createNextLife(old.state, { who: 'stranger', gap: 20 }, content, 'same');
    expect(serialiseState(a)).toBe(serialiseState(b));
    expect(serialiseState(old.state)).toBe(before);
    expect(yearOfDay(a.day)).toBe(2051);
    expect(a.universe!.future!.past.length + 1).toBeGreaterThanOrEqual(2);
  });
  it('does not carry one country’s laws into another', () => {
    const next = createNextLife(old.state, { who: 'stranger', gap: 1, city: 'berlin' }, content, 'berliner');
    expect(statuteOf(next, 'police')).toBe('as_is');
  });
  it('brings old facts back as cards, each once, with every answer working', () => {
    const g = Game.start(createNextLife(old.state, { who: 'stranger', gap: 1 }, content, 'grown'), content);
    const born = g.state.player.birthDay;
    let cards = 0;
    for (let y = 16; y < 80; y++) {
      g.state.day = born + Math.round(y * 365.25);
      g.state.queue = [];
      for (const card of echoFromBefore(g.sim)) { cards++; expect(resolveWorldEcho(g.sim, card, card.choices[y % card.choices.length]!.id)).toBeTruthy(); }
    }
    expect(cards).toBeGreaterThan(1);
    expect(new Set(Object.keys(g.state.universe!.echoed!)).size).toBe(cards);
  });
});

describe('the future', () => {
  it('stays shut until the record ends', () => {
    const g = at(2025);
    expect(tickFuture(g.sim)).toEqual([]);
    expect(g.state.universe?.future).toBeUndefined();
  });
  it('gives the same future every time, whatever else is rolled', () => {
    const run = (noise: boolean) => { const g = at(2027, 'twice'); for (let y = 2027; y < 2070; y++) { g.state.day = dayFromYmd(y, 6, 1); if (noise) g.sim.rng.events.next(); advanceFuture(g.sim, y); } return g.state.universe; };
    expect(run(true)).toEqual(run(false));
  });
  it('follows the laws: police powers bring cameras, barriers keep the water out', () => {
    const settle = (law?: [Parameters<typeof bringIn>[1], string]) => {
      let sum = { watch: 0, water: 0 };
      for (let i = 0; i < 12; i++) { const g = at(2027, `law${i}`); if (law) bringIn(g.sim, law[0], law[1], 'vote'); let axes = { watch: 45, water: 24, machines: 34, fairness: 44, order: 62, fear: 22 }; for (let y = 2027; y < 2045; y++) axes = driftAxes(g.state, axes, y); sum = { watch: sum.watch + axes.watch, water: sum.water + axes.water }; }
      return sum;
    };
    const plain = settle();
    expect(settle(['police', 'total']).watch).toBeGreaterThan(plain.watch + 150);
    expect(settle(['water', 'walls']).water).toBeLessThan(plain.water - 150);
  });
  it('names the real cause', () => {
    const g = at(2030, 'cause');
    bringIn(g.sim, 'police', 'total', 'vote');
    const d = chooseDecade(g.state, { watch: 95, water: 10, machines: 20, fairness: 40, order: 60, fear: 20 }, 2030);
    expect(d.id).toBe('watched');
    expect(d.causes[0]).toBe('the police powers law');
  });
  it('gives different worlds different decades, and uses every kind', () => {
    const seen = new Map<string, number>();
    for (let i = 0; i < 60; i++) { const g = at(2027, `w${i}`); advanceFuture(g.sim, 2075); const f = g.state.universe!.future!; for (const d of [...f.past, f.decade!]) seen.set(d.id, (seen.get(d.id) ?? 0) + 1); }
    const total = [...seen.values()].reduce((a, b) => a + b, 0);
    expect(seen.size).toBeGreaterThanOrEqual(7);
    expect(Math.max(...seen.values()) / total).toBeLessThan(0.45);
  });
  it('takes one decade’s effects off before the next goes on', () => {
    const g = at(2027, 'lift');
    const before = { ...g.state.policyModifiers };
    advanceFuture(g.sim, 2069);
    const { applied } = g.state.universe!.future!.decade!;
    for (const [k, v] of Object.entries(g.state.policyModifiers)) expect(v, k).toBe(before[k as keyof typeof before] + (applied[k as keyof typeof applied] ?? 0));
  });
  it('elects people who do not exist, and never leaves the chair empty', () => {
    const g = at(2027, 'vote');
    advanceFuture(g.sim, 2070);
    for (const year of [2027, 2031, 2050, 2070]) expect(leaderAt(g.sim, 'uk_prime_minister', dayFromYmd(year, 12, 1))?.name).toBeTruthy();
    expect(new Set(g.state.universe!.future!.leaders.map((l) => l.name)).size).toBeGreaterThan(4);
  });
  it('answers every choice of every happening', () => {
    const g = at(2040, 'cards');
    advanceFuture(g.sim, 2040);
    for (const d of DECADES) for (const h of d.happenings) for (const c of h.choices ?? []) {
      const told = resolveFuture(g.sim, { eventId: `future_${d.id}:${h.id}`, title: h.title } as never, c.id);
      expect(told, `${d.id}:${h.id}:${c.id}`).toBeTruthy();
    }
    for (const a of AXES) expect(g.state.universe!.future!.axes[a]).toBeLessThanOrEqual(100);
  });
  it('is still there when a child takes over', () => {
    const g = at(2035, 'line', 60);
    advanceFuture(g.sim, 2035);
    const child = { ...structuredClone(Object.values(g.state.npcs)[0]!), id: 'kid1', relation: 'child' as const, parentIds: undefined, birthDay: dayFromYmd(2005), deathDay: undefined };
    g.state.npcs.kid1 = child;
    end(g);
    expect(continueAsHeir(g.state, child.id).universe).toEqual(g.state.universe);
  });
});
