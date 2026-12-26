import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { briefsOnOffer, hearing, incidentOf, lawLadder, lawMonthly, lawRankName, promoteLawyer, startLawCareer, takeCase } from './law';
import { benchLimitWeeks, benchOffers, ruleCase } from './lawBench';
import { deathRow, gallows, GRAVEST, LOCAL_MATTERS, rankAt, SLIGHTEST, STEP_PAY, STEP_WORK, stepOf, stepTitle, type LawStep } from './lawLadder';
import { dayFromIso } from '../engine/calendar';
import { appealList, decideAppeal, envelopeFor, lawPowers, takeEnvelope, usePower } from './lawPowers';
import { bringIn } from './lawmaking';
import { statuteOf } from './statutes';

const content = loadContentDir('content');

function lawyer(seed: string, step: LawStep, year = 1990): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(45 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.schooling = { ...s.player.schooling!, major: 'law' };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 400);
  s.queue = [];
  startLawCareer(g.sim, 'barrister');
  delete s.law!.training;
  Object.assign(s.law!, { step, rank: rankAt(step), reputation: 88, wins: 30, qualifiedDay: s.day - 30 * 366 });
  return g;
}
const months = (g: Game, n: number) => { for (let i = 0; i < n; i++) { g.state.day += 30; lawMonthly(g.sim); } };

describe('ten steps in the law', () => {
  it('has a title, work and pay for each, and work to match at every step', () => {
    for (const list of [GRAVEST, SLIGHTEST, STEP_PAY, STEP_WORK]) expect(list).toHaveLength(10);
    const g = lawyer('titles', 4);
    for (const route of ['solicitor', 'barrister', 'attorney', 'rechtsanwalt'] as const) expect(new Set(Array.from({ length: 10 }, (_, i) => stepTitle(g.state, route, i as LawStep))).size).toBe(10);
    for (let i = 0; i < 10; i++) expect(LOCAL_MATTERS.filter((m) => m.severity >= SLIGHTEST[i]! && m.severity <= GRAVEST[i]! && !m.from).length).toBeGreaterThanOrEqual(6);
  });

  it('places an older life by its rank', () => {
    expect([0, 1, 2, 3].map((rank) => stepOf({ rank }))).toEqual([0, 1, 4, 7]);
  });

  it('gives a junior small cases and a QC murder', () => {
    const seen = (step: LawStep) => {
      const g = lawyer(`seen-${step}`, step);
      for (let i = 0; i < 40; i++) months(g, 1);
      return (g.state.incidents ?? []).filter((x) => x.actionId === 'local_matter').map((x) => x.severity);
    };
    expect(Math.max(...seen(1))).toBeLessThanOrEqual(2);
    const silk = seen(4);
    expect(Math.min(...silk)).toBeGreaterThanOrEqual(3);
    expect(silk).toContain(5);
  });

  it('climbs one step at a time, and a QC may choose the bench', () => {
    const g = lawyer('climb', 1);
    vi.spyOn(g.sim.rng.legal, 'chance').mockReturnValue(true);
    const names = [lawRankName(g.state, 1)];
    for (let i = 0; i < 3; i++) { expect(promoteLawyer(g.sim).ok).toBe(true); expect(promoteLawyer(g.sim).ok).toBe(false); names.push(lawRankName(g.state, g.state.law!.rank)); g.state.day += 366; }
    expect(names).toEqual(['Junior barrister', 'Barrister', 'Leading barrister', 'QC']);
    expect(lawLadder(g.sim).map((x) => x.next)).toEqual(['Head of chambers', 'Stipendiary magistrate']);
    expect(promoteLawyer(g.sim, 6).ok).toBe(true);
    expect(g.state.law!.rank).toBe(3);
    expect(lawLadder(g.sim)[0]!.needs).toMatch(/decided enough/);
  });
});

describe('a killing', () => {
  function murder(year: number) {
    const g = lawyer(`murder-${year}`, 4, year);
    const isMurder = () => briefsOnOffer(g.sim).find((c) => c.charges[0] === 'murder');
    for (let i = 0; i < 200 && !isMurder(); i++) months(g, 1);
    expect(takeCase(g.sim, isMurder()!.id, 'defence').ok).toBe(true);
    const c = g.state.law!.cases!.find((x) => x.charge === 'murder')!;
    g.state.day = c.hearingDay;
    return { g, c, accused: g.state.npcs[c.clientNpcId!]! };
  }

  it('hangs a client in 1950 when the case is lost, and never after 1965', () => {
    const old = murder(1950);
    vi.spyOn(old.g.sim.rng.legal, 'chance').mockReturnValue(false);
    expect(hearing(old.g.sim, old.c.id, 'fight', false).text).toMatch(/sentenced to death/);
    expect(old.accused.deathDay).toBeDefined();
    expect(old.accused.tier).toBe('frozen');
    const now = murder(1990);
    expect(hearing(now.g.sim, now.c.id, 'fight', false).text).toMatch(/gets life/);
    expect(now.accused.deathDay).toBeUndefined();
  });
});

describe('New York and the death penalty', () => {
  const on = (iso: string) => ({ country: 'US' as const, day: dayFromIso(iso) });
  it('executed nobody after August 1963, and had an empty threat from 1995 to 2004', () => {
    expect(gallows(on('1963-08-15'))).toBe(true);
    expect(gallows(on('1963-08-16'))).toBe(false);
    expect(['1994-01-01', '1996-01-01', '2004-06-23', '2004-06-24'].map((d) => deathRow(on(d)))).toEqual([false, true, true, false]);
    expect(deathRow({ country: 'UK', day: dayFromIso('1999-01-01') })).toBe(false);
  });
});

describe('what a lawyer can do', () => {
  it('offers at least five things at every step past the first', () => {
    for (let i = 1; i < 10; i++) {
      const g = lawyer(`powers-${i}`, i as LawStep);
      const list = lawPowers(g.sim);
      expect(list.length).toBeGreaterThanOrEqual(5);
      expect(new Set(list.map((p) => p.id)).size).toBe(list.length);
      if (i >= 3 && i <= 5) expect(list.filter((p) => !p.reason).length).toBeGreaterThanOrEqual(5);
    }
  });

  it('runs a firm that can make or lose money', () => {
    const g = lawyer('firm', 4);
    const before = g.state.player.money.units;
    expect(usePower(g.sim, 'firm').ok).toBe(true);
    expect(g.state.player.money.units).toBeLessThan(before);
    months(g, 3);
    expect(g.state.law!.own!.last!.units).toBeGreaterThan(0n);
    g.state.law!.reputation = 25;
    let lost = 0;
    for (let i = 0; i < 6 && g.state.law!.own; i++) { months(g, 1); g.state.law!.reputation = 25; if ((g.state.law!.own?.last?.units ?? 0n) < 0n) lost++; }
    expect(lost).toBeGreaterThan(0);
  });

  it('changes the country when a test case is won, once in two years', () => {
    const g = lawyer('test', 5);
    vi.spyOn(g.sim.rng.legal, 'chance').mockReturnValue(true);
    const rent = g.state.policyModifiers.housingCostBp;
    expect(usePower(g.sim, 'tenants').ok).toBe(true);
    expect(g.state.policyModifiers.housingCostBp).toBeLessThan(rent);
    expect(usePower(g.sim, 'tenants').ok).toBe(false);
  });

  it('is paid by the wrong people, and somebody notices in the end', () => {
    const g = lawyer('wrong', 4);
    usePower(g.sim, 'retainer');
    const before = g.state.law!.bribeExposure;
    months(g, 6);
    expect(g.state.law?.bribeExposure ?? 0).toBeGreaterThan(before);
  });

  it('lets a senior judge undo a law, and makes the government remember', () => {
    const g = lawyer('strike', 8);
    bringIn(g.sim, 'rent', 'slashed', 'vote');
    const strike = lawPowers(g.sim).find((p) => p.id === 'strike:rent')!;
    expect(strike.reason).toBeUndefined();
    expect(usePower(g.sim, strike.id).ok).toBe(true);
    expect(statuteOf(g.state, 'rent')).toBe('as_is');
    expect(g.state.law!.crossed).toBeDefined();
    const low = lawyer('strike-low', 6);
    bringIn(low.sim, 'rent', 'slashed', 'vote');
    expect(lawPowers(low.sim).find((p) => p.id === 'strike:rent')!.reason).toBeDefined();
  });
});

describe('the bench', () => {
  it('keeps the first court to small things and gives life for the worst', () => {
    const g = lawyer('bench', 6);
    months(g, 30);
    expect(benchOffers(g.sim).every((c) => incidentOf(g.state, c)!.severity <= 3)).toBe(true);
    expect(benchLimitWeeks(g.sim, 'high', 5)).toBeGreaterThan(1000);
  });

  it('can be bought, for a price that is not only money', () => {
    const g = lawyer('envelope', 8);
    const find = () => benchOffers(g.sim).find((c) => envelopeFor(g.sim, c));
    for (let i = 0; i < 80 && !find(); i++) months(g, 1);
    const c = find()!;
    const [cash, risk] = [g.state.player.money.units, g.state.law!.bribeExposure];
    expect(takeEnvelope(g.sim, c.id).ok).toBe(true);
    expect(c.verdict).toBe('not_guilty');
    expect(g.state.player.money.units).toBeGreaterThan(cash);
    expect(g.state.law!.bribeExposure).toBeGreaterThan(risk);
    expect(takeEnvelope(g.sim, c.id).ok).toBe(false);
  });

  it('frees somebody other courts convicted, once', () => {
    const g = lawyer('appeal', 8);
    for (let i = 0; i < 80 && !appealList(g.sim).length; i++) months(g, 1);
    const c = appealList(g.sim)[0]!;
    expect(decideAppeal(g.sim, c.id, true).ok).toBe(true);
    expect(c.verdict).toBe('not_guilty');
    expect(appealList(g.sim)).not.toContain(c);
    expect(ruleCase(g.sim, c.id, 'guilty', 10).outcome?.ok).toBe(false);
  });
});
