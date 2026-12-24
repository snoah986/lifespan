import { beforeAll, describe, expect, it } from 'vitest';
import { loadContentDir, type LoadedContent } from '../content/loader';
import { addYears, dayFromIso } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { bearChild } from '../engine/events';
import { Game } from '../engine/game';
import { continueAsHeir } from '../engine/heir';
import { createRng } from '../engine/rng';
import { clamp, createNpc } from '../engine/sim';
import { deserialiseState, serialiseState, type GameState, type Npc, type Person, type Sex } from '../engine/state';
import { ageHealth, annualMortality } from '../systems/health';
import { causesAt } from '../systems/mortality';
import { ordOf } from '../systems/ordinary/kit';
import { SERIOUS, affected, born, carriedInWords, carries, fate, founder, kinView, knownIlls, onset, parentsOf, relatives, settleKin, tellFamily, yearOfHealth, type Genes, type KinRecord, type Locus } from './heredity';

let content: LoadedContent;
beforeAll(() => { content = loadContentDir('content'); });

function life(seed: string, age = 35, on = '2005-06-01'): Game {
  const day = dayFromIso(on);
  const game = Game.start(createLifeState(seed, { year: Number(on.slice(0, 4)) - age, city: 'london' }, content), content);
  game.state.queue = [];
  game.state.day = day;
  game.state.player.birthDay = addYears(day, -age) - 100;
  return game;
}
const npc = (g: Game, key: string, o: Parameters<typeof createNpc>[2]): Npc => createNpc(g.sim, createRng(key, 'npc'), o);
const flat = (one: Partial<Record<Locus, number>> = {}): Genes => ({ poly: { heart: 0, pressure: 0, diabetes: 0, breast: 0, bowel: 0, dementia: 0, depression: 0, glaucoma: 0 }, one });
const N = 4000;
const count = (mother: Genes, father: Genes, sex: Sex, test: (g: Genes) => boolean): number => Array.from({ length: N }, (_, i) => born(createRng(`b${i}`, 'npc'), mother, father, sex)).filter(test).length / N;

describe('what is handed down', () => {
  it('a dominant gene goes to half the children, and is there if and only if a parent had it', () => {
    expect(count(flat({ hd: 1 }), flat(), 'male', (g) => affected(g, 'hd', 'male'))).toBeCloseTo(0.5, 1);
    expect(count(flat(), flat(), 'male', (g) => carries(g, 'hd'))).toBe(0);
  });
  it('a recessive one needs both parents, and takes a quarter of the children', () => {
    expect(count(flat({ cf: 1 }), flat({ cf: 1 }), 'female', (g) => affected(g, 'cf', 'female'))).toBeCloseTo(0.25, 1);
    expect(count(flat({ cf: 1 }), flat({ cf: 1 }), 'female', (g) => carries(g, 'cf'))).toBeCloseTo(0.75, 1);
    expect(count(flat({ cf: 1 }), flat(), 'female', (g) => affected(g, 'cf', 'female'))).toBe(0);
  });
  it('colour blindness goes from a father to no son, and through every daughter', () => {
    expect(count(flat(), flat({ cb: 1 }), 'male', (g) => carries(g, 'cb'))).toBe(0);
    expect(count(flat(), flat({ cb: 1 }), 'female', (g) => carries(g, 'cb') && !affected(g, 'cb', 'female'))).toBe(1);
    expect(count(flat({ cb: 1 }), flat(), 'male', (g) => affected(g, 'cb', 'male'))).toBeCloseTo(0.5, 1);
    const men = Array.from({ length: N }, (_, i) => founder(createRng(`f${i}`, 'npc'), 'male'));
    expect(men.filter((g) => affected(g, 'cb', 'male')).length / N).toBeCloseTo(0.08, 1);
  });
  it('a leaning is half from each side, and does not grow or shrink with the generations', () => {
    const pairs = Array.from({ length: N }, (_, i) => { const r = createRng(`p${i}`, 'npc'); const m = founder(r, 'female'); const f = founder(r, 'male'); return [m.poly.heart, born(r, m, f, 'male').poly.heart] as const; });
    const mean = pairs.reduce((n, [a, b]) => n + a * b, 0) / N;
    expect(mean).toBeGreaterThan(0.42);
    expect(mean).toBeLessThan(0.58);
    expect(pairs.reduce((n, [, b]) => n + b * b, 0) / N).toBeCloseTo(1, 0);
  });
});

describe('real families', () => {
  it('nobody has a single gene that neither parent had', () => {
    for (let i = 0; i < 60; i++) {
      const k = settleKin(life(`fam-${i}`).sim);
      for (const rec of Object.values(k.people)) if (rec.parents.length === 2) for (const l of ['hd', 'cf', 'brca', 'lynch', 'fh', 'cb'] as const) if (carries(rec.g, l)) expect(rec.parents.some((x) => carries(k.people[x]!.g, l))).toBe(true);
    }
  });
  it('a child is born to both of you; a half-sister shares one parent; an adopted child neither', () => {
    const g = life('fam-kids');
    const p = g.state.player;
    const mate = npc(g, 'mate', { sex: p.sex === 'female' ? 'male' : 'female', birthDay: p.birthDay, bond: 'spouse', relationship: 60 });
    const child = bearChild(g.sim, mate.id);
    const taken = npc(g, 'taken', { birthDay: g.state.day - 400, relation: 'child', bond: 'family', relationship: 40 });
    ordOf(g.sim).adopted.push({ npcId: taken.id, day: g.state.day });
    const mum = Object.values(g.state.npcs).find((n) => n.relation === 'mother')!;
    const half = npc(g, 'half', { birthDay: p.birthDay - 3000, parents: [mum], relation: 'sibling', bond: 'family' });
    const k = settleKin(g.sim);
    expect([...k.people[child.id]!.parents].sort()).toEqual([p.id, mate.id].sort());
    expect(k.people[taken.id]!.parents).toEqual([]);
    expect(k.people[taken.id]!.raisedBy).toContain(p.id);
    expect(k.people[half.id]!.parents.filter((x) => k.people[p.id]!.parents.includes(x))).toEqual([mum.id]);
    const names = Object.fromEntries(relatives(g.state, k).map((r) => [r.id, r.who]));
    expect(names[half.id]).toMatch(/half-/);
    expect(names[taken.id]).toBeUndefined();
  });
  it('a father who is not the father hands down nothing, and nobody is told', () => {
    const g = life('fam-other');
    settleKin(g.sim);
    const dad = Object.values(g.state.npcs).find((n) => n.relation === 'father');
    if (!dad) throw new Error('pick a seed with a father');
    ordOf(g.sim).secrets.push({ id: 'x', kind: 'not_your_father', holder: 'Ada', year: 1969, clues: 0 });
    const k = settleKin(g.sim);
    expect(k.people[g.state.player.id]!.parents).not.toContain(dad.id);
    expect(parentsOf(g.state, k, g.state.player.id)).toContain(dad.id);
    ordOf(g.sim).secrets.at(-1)!.known = true;
    expect(parentsOf(g.state, k, g.state.player.id)).not.toContain(dad.id);
  });
});

describe('older saves', () => {
  const strip = (s: GameState): GameState => { const old = deserialiseState(serialiseState(s)); delete old.kin; for (const p of [old.player, ...Object.values(old.npcs)] as Person[]) delete p.parentIds; return old; };
  it('get the same family every time, fitting what they already say, without touching a roll or being changed by a look', () => {
    const g = life('old-1', 50);
    const dad = Object.values(g.state.npcs).find((n) => n.relation === 'father' || n.relation === 'mother')!;
    Object.assign(dad, { deathDay: g.state.day - 900, deathCause: 'of heart disease', tier: 'frozen' });
    const old = strip(g.state);
    const before = serialiseState(old);
    const a = kinView(old);
    expect(serialiseState(old)).toBe(before);
    expect(kinView(deserialiseState(before))).toEqual(a);
    expect(a.people[dad.id]!.ill.heart!.since).toBeLessThan(dad.deathDay!);
    expect(a.people[old.player.id]!.parents).toContain(dad.id);
    expect(Object.keys(a.people[old.player.id]!.ill)).toEqual([]);
    const game = Game.load(serialiseState(old), content);
    const rng = JSON.stringify(Object.values(game.sim.rng).map((r) => r.getState()));
    settleKin(game.sim);
    expect(JSON.stringify(Object.values(game.sim.rng).map((r) => r.getState()))).toBe(rng);
    expect(game.state.kin).toEqual(a);
  });
});

describe('the next generation', () => {
  it('keeps its genes and what was said at home, and not what was not', () => {
    for (const spoke of [false, true]) {
      const g = life('heir-kin', 60);
      const p = g.state.player;
      const mate = npc(g, 'm', { sex: p.sex === 'female' ? 'male' : 'female', birthDay: p.birthDay, bond: 'spouse', relationship: 60 });
      const child = npc(g, 'c', { birthDay: addYears(g.state.day, -30), parents: [p, mate], relation: 'child', bond: 'family', relationship: 60 });
      const k = settleKin(g.sim);
      k.people[p.id]!.g.one.hd = 1;
      k.people[p.id]!.ill.huntington = { since: g.state.day - 900, known: g.state.day - 400, hush: true };
      const genes = structuredClone(k.people[child.id]!.g);
      if (spoke) tellFamily(g.sim, 'child');
      Object.assign(p, { deathDay: g.state.day, deathCause: 'after a fall at home' });
      g.state.ended = true;
      const next = continueAsHeir(g.state, child.id);
      const then = kinView(next);
      expect(then).toBe(next.kin);
      expect(next.player.id).toBe(child.id);
      expect(then.people[child.id]!.g).toEqual(genes);
      expect(parentsOf(next, then, child.id).sort()).toEqual([p.id, mate.id].sort());
      expect(knownIlls(next, then, p.id).includes('huntington')).toBe(spoke);
      expect(then.own.tests).toEqual({});
      expect(relatives(next, then).find((r) => r.id === p.id)!.who).toBe(p.sex === 'female' ? 'Your mother' : 'Your father');
      expect(next.kin!.root).toBe(g.state.seed);
    }
  });
});

describe('falling ill and dying of it', () => {
  const rec = (ill: KinRecord['ill'], g = flat()): KinRecord => ({ key: 'x', parents: [], g, ill, upTo: 0 });
  it('what a person has is what they are likely to die of, and treatment and early finding help', () => {
    const q = 0.02;
    const w = (f: ReturnType<typeof fate>, c: string) => f.causes.filter((x) => x.item === c).reduce((n, x) => n + x.weight, 0) / f.causes.reduce((n, x) => n + x.weight, 0);
    const well = fate(rec({}), 'female', q, 62, 2000, 10000, true);
    const ill = fate(rec({ breast: { since: 9800, known: 9800 } }), 'female', q, 62, 2000, 10000, true);
    const helped = fate(rec({ breast: { since: 9800, known: 9800, treated: 9900, early: true } }), 'female', q, 62, 2000, 10000, true);
    expect(w(well, 'of breast cancer')).toBe(0);
    expect(w(ill, 'of breast cancer')).toBeGreaterThan(0.3);
    expect(ill.q).toBeGreaterThan(helped.q);
    expect(helped.q).toBeGreaterThan(well.q);
    // Found, and left alone, it does not go away, however young you are.
    const left = fate(rec({ breast: { since: 9000, known: 9000 } }), 'female', 0.001, 34, 2000, 10000, true);
    expect(left.q).toBeGreaterThan(20 * fate(rec({ breast: { since: 9000, known: 9000, treated: 9050 } }), 'female', 0.001, 34, 2000, 10000, true).q);
    expect(w(fate(rec({ huntington: { since: 5000 } }), 'male', 0.004, 50, 2000, 9000), 'of Huntington’s disease')).toBeGreaterThan(0.5);
  });
  it('tablets, an operation and being looked at change what happens', () => {
    const how = { fitness: 10 };
    expect(onset('heart', flat({ fh: 1 }), 'male', 45, 1995, { ...how, guard: true })).toBeLessThan(onset('heart', flat({ fh: 1 }), 'male', 45, 1995, how) / 2);
    expect(onset('breast', flat({ brca: 1 }), 'female', 45, 2000, how)).toBeGreaterThan(10 * onset('breast', flat(), 'female', 45, 2000, how));
    expect(onset('breast', flat({ brca: 1 }), 'female', 45, 2000, { ...how, surgery: true })).toBeLessThan(onset('breast', flat({ brca: 1 }), 'female', 45, 2000, how) / 10);
    expect(onset('huntington', flat(), 'male', 50, 2000, how)).toBe(0);
  });
  it('does not change how long people live, only which of them', () => {
    let was = 0; let is = 0;
    for (let i = 0; i < 3000; i++) {
      const sex: Sex = i % 2 ? 'male' : 'female';
      const bd = dayFromIso('1950-01-01');
      for (const mode of [false, true]) {
        const p = { sex, birthDay: bd, health: 85, stress: 25, happiness: 60, attributes: { fitness: 6 + (i % 9), healthConstitution: 6 + (i % 8) } } as unknown as Person;
        const rng = createRng(`d${i}`, 'health');
        const r: KinRecord = { key: `k${i}`, parents: [], g: founder(createRng(`g${i}`, 'npc'), sex), ill: {}, upTo: 0 };
        for (let a = 18; a < 115; a++) {
          ageHealth(p, a, rng);
          const day = bd + a * 365;
          if (mode) for (const c of yearOfHealth('r', r, { sex, birthDay: bd, fitness: p.attributes.fitness }, a, {}, day + 400)) p.health = clamp(p.health - (SERIOUS.includes(c) ? 6 : 2), 5, 100);
          const q = annualMortality(p, 1950 + a, a);
          const f = mode ? fate(r, sex, q, a, 1950 + a, day) : { q, causes: causesAt(a, 1950 + a) };
          if (rng.chance(f.q)) { if (mode) is += a; else was += a; break; }
          rng.next();
        }
      }
    }
    expect(Math.abs(is - was) / 3000).toBeLessThan(1);
  }, 60_000);
  it('the record says in words what a life never did, and only afterwards', () => {
    const g = life('words');
    const k = settleKin(g.sim);
    k.people[g.state.player.id]!.g = flat({ cf: 1 });
    expect(carriedInWords(g.state).join(' ')).toMatch(/cystic fibrosis/);
  });
});
