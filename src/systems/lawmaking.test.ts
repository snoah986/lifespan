import { dayFromYmd, yearOfDay } from '../engine/calendar';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game, hashPolicy } from '../engine/game';
import { continueAsHeir } from '../engine/heir';
import { recordCrimeCase } from '../engine/justiceLedger';
import { multiply } from '../engine/money';
import { createRng } from '../engine/rng';
import { createNpc, weeklyWage, type Sim } from '../engine/sim';
import { deserialiseState, serialiseState } from '../engine/state';
import { COURSES, fundingFor } from '../engine/university';
import { canLegislate, declareWar, decree, defenceOrder, draftBill, launchStrike, lobbyGroup, nextVoteDay, officePowers, persuade, politicsOf, resignOffice, startCampaign, tableLaw, tickPolitics, whipBill, whipOdds } from '../paths/politics';
import { arrest, tickPaths, yearlyPaths } from '../paths/paths';
import { retirementAge } from './career';
import { share } from './doctor';
import { moveAbroad, tiesHere } from './emigration';
import { householdAccount, weeklyIncome } from './finance';
import { lawfulSentence, searchChance } from './localJustice';
import { bringIn, crossLaws, endRule, lawsYearly, tearUpDecrees } from './lawmaking';
import { suspendParliament } from './royalty';
import { RULER_CARD, RULER_EVENT_IDS, raise, resolveRuler, rulerMonthly } from './rulerEvents';
import { STATUTES, capital, pubTrade, statuteOf, streetTrade, type StatuteId } from './statutes';

const content = loadContentDir('content');
const funding = (sim: Sim) => fundingFor(sim, COURSES[0]!)!;
const CITIES = ['london', 'new_york', 'berlin'] as const;

function adult(seed: string, city: (typeof CITIES)[number] = 'london', age = 40): Game {
  const game = Game.start(createLifeState(seed, { year: 1985, city }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.health = 90;
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings(s.country, s.day), 500);
  s.queue = [];
  return game;
}
function rule(g: Game): Game {
  const p = politicsOf(g.sim);
  p.regime = { kind: 'dictatorship', since: g.state.day, martialLaw: false, purges: 0 };
  return g;
}
const seat = (g: Game, officeId: string): void => {
  const p = politicsOf(g.sim);
  p.office = { officeId, party: 'Labour', from: g.state.day };
  p.standing = { credibility: 80, approval: 70, party: 90, scandal: 0, rivals: 0 };
};
const PM = { london: 'uk_pm', new_york: 'us_president', berlin: 'de_chancellor' };
const MP = { london: 'uk_mp', new_york: 'us_congress', berlin: 'de_mdb' };

describe('the law book', () => {
  it('puts everything back exactly when a law comes off, for every setting of every law', () => {
    const g = rule(adult('reverse'));
    g.state.policyModifiers.unrestBp = 4900; // near the limit, where a careless undo would leave a mark
    const before = { ...g.state.policyModifiers };
    for (const law of STATUTES.filter((x) => !x.executive && (x.from ?? 0) <= yearOfDay(g.state.day))) {
      for (const o of law.options) if (o.id !== 'as_is') expect(decree(g.sim, law.id, o.id).ok, `${law.id} ${o.id}`).toBe(true);
      expect(decree(g.sim, law.id, 'as_is').ok).toBe(true);
      expect(g.state.policyModifiers, law.id).toEqual(before);
    }
    expect(Object.keys(g.state.statutes!.UK!)).toHaveLength(0);
  });

  it('cannot be used to farm the public by flipping one law back and forth', () => {
    const g = rule(adult('farm'));
    const p = politicsOf(g.sim);
    p.standing.approval = 40;
    for (let i = 0; i < 5; i++) { decree(g.sim, 'rent', 'capped'); decree(g.sim, 'rent', 'as_is'); }
    expect(p.standing.approval).toBe(40);
  });

  it('changes the real thing each law is about', () => {
    const g = rule(adult('links'));
    const { sim, state: s } = g;
    s.player.job = { careerId: 'cleaner', level: 0, startDay: s.day } as unknown as NonNullable<typeof s.player.job>;
    const wage = weeklyWage(sim);
    decree(sim, 'lowest_pay', 'high');
    expect(weeklyWage(sim).units).toBeGreaterThan(0n);
    s.player.job = undefined;
    expect(wage.units).toBeGreaterThan(0n);

    const income = weeklyIncome(sim).units;
    decree(sim, 'basic_income', 'yes');
    expect(weeklyIncome(sim).units).toBeGreaterThan(income);
    expect(householdAccount(sim).in.map((l) => l.label)).toContain('The money everyone gets');
    decree(sim, 'income_tax', 'none');
    expect(householdAccount(sim).in.map((l) => l.label)).toContain('Tax you no longer pay');
    decree(sim, 'income_tax', 'crushing');
    expect(householdAccount(sim).out.map((l) => l.label)).toContain('Extra tax');

    decree(sim, 'pension_age', 'early');
    expect(retirementAge(sim)).toBe(55);
    decree(sim, 'pension_age', 'late');
    expect(retirementAge(sim)).toBe(72);

    decree(sim, 'health_care', 'paid');
    expect(share(sim)).toBe(1);
    decree(sim, 'health_care', 'free');
    expect(share(sim)).toBe(0);

    const plain = lawfulSentence(sim, 20, 'deal', false).months;
    decree(sim, 'drugs', 'harsh');
    expect(lawfulSentence(sim, 20, 'deal', false).months).toBe(120);
    decree(sim, 'drugs', 'legal');
    expect(lawfulSentence(sim, 20, 'deal', false).months).toBe(3);
    expect(streetTrade(s)).toBeLessThan(1);
    expect(plain).toBeGreaterThan(3);
    decree(sim, 'sentences', 'short');
    expect(lawfulSentence(sim, 20, 'fraud', false).months).toBe(10);

    s.player.birthDay = s.day - 19 * 366;
    const stops = searchChance(sim);
    decree(sim, 'police', 'total');
    expect(searchChance(sim)).toBeGreaterThan(stops);
    decree(sim, 'drink', 'banned');
    expect(pubTrade(s)).toBeLessThan(1);
    expect(funding(sim).kind).toBeDefined();
    decree(sim, 'university', 'paid');
    expect(funding(sim).kind).toBe('loan');
    decree(sim, 'university', 'free');
    expect(funding(sim).kind).toBe('grant');
  });

  it('moves the rent the player already pays, and moves it back', () => {
    const g = rule(adult('rent'));
    const s = g.state;
    const housing = s.player.assets?.housing;
    if (!housing) throw new Error('no household');
    const rent = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 0.25);
    housing.tenancy = { kind: 'private', rentWeekly: rent, depositHeld: rent, arrearsWeeks: 0, arrearsOwed: { ...rent, units: 0n }, startedDay: s.day, neighbourhood: s.player.neighbourhood };
    decree(g.sim, 'rent', 'slashed');
    expect(Number(housing.tenancy.rentWeekly.units) / Number(rent.units)).toBeCloseTo(0.6, 2);
    decree(g.sim, 'rent', 'as_is');
    expect(Number(housing.tenancy.rentWeekly.units) / Number(rent.units)).toBeCloseTo(1, 2);
  });
});

describe('laws with a vote', () => {
  it.each(CITIES)('is tabled, voted on and lived under in %s', (city) => {
    let passed = 0;
    for (let i = 0; i < 8; i++) {
      const g = adult(`vote-${city}-${i}`, city);
      seat(g, MP[city]);
      const id = tableLaw(g.sim, 'health_care', 'free');
      expect(() => tableLaw(g.sim, 'health_care', 'free')).toThrow(/already a bill/);
      if (!whipBill(g.sim, id)) { expect(statuteOf(g.state, 'health_care')).toBe('as_is'); expect(() => tableLaw(g.sim, 'health_care', 'free')).toThrow(/within the last year/); continue; }
      passed++;
      expect(share(g.sim)).toBe(0);
      expect(statuteOf(g.state, 'health_care')).toBe('free');
    }
    expect(passed).toBeGreaterThan(0);
  });

  it('makes bigger changes harder, and refuses what the office cannot do', () => {
    const g = adult('bold');
    seat(g, 'uk_mp');
    expect(whipOdds(g.sim, tableLaw(g.sim, 'lowest_pay', 'fair'))).toBeGreaterThan(whipOdds(g.sim, tableLaw(g.sim, 'borders', 'closed')));
    expect(() => tableLaw(g.sim, 'power', 'total')).toThrow(/head of the government/);
    expect(decree(g.sim, 'rent', 'capped').ok).toBe(false);
    seat(g, 'uk_councillor');
    expect(() => tableLaw(g.sim, 'income_tax', 'low')).toThrow(/council/);
    expect(tableLaw(g.sim, 'police', 'limited')).toBeTruthy();
  });

  it.each(CITIES)('can be won by an ordinary member who talks to people first, in %s', (city) => {
    const g = adult(`talk-${city}`, city);
    seat(g, MP[city]);
    politicsOf(g.sim).standing = { credibility: 50, approval: 50, party: 50, scandal: 0, rivals: 0 };
    const id = tableLaw(g.sim, 'lowest_pay', 'fair');
    const bill = g.state.politics!.bills.find((b) => b.id === id)!;
    expect(g.state.npcs[bill.doubterId!]).toBeDefined();
    const cold = whipOdds(g.sim, id);
    expect(lobbyGroup(g.sim, id, 'unions').ok).toBe(true);
    expect(persuade(g.sim, id, 'promise').ok).toBe(true);
    expect(persuade(g.sim, id, 'listen').ok).toBe(false); // one talk
    expect(whipOdds(g.sim, id)).toBeGreaterThan(cold + 0.1);
    expect(whipOdds(g.sim, id)).toBeGreaterThan(0.6);
  });

  it('can end the voting, legally', () => {
    const g = adult('enabling');
    seat(g, 'uk_pm');
    const id = tableLaw(g.sim, 'power', 'total');
    for (let i = 0; i < 60 && !g.state.politics!.regime; i++) { g.state.politics!.bills.find((b) => b.id === id)!.status = 'draft'; whipBill(g.sim, id); }
    expect(g.state.politics!.regime?.kind).toBe('dictatorship');
  });
});

describe('ruling without a ballot', () => {
  it('opens laws about new things only once somebody would ask', () => {
    const g = rule(adult('newlaws'));
    for (const law of STATUTES.filter((x) => x.from)) {
      const before = { ...g.state.policyModifiers };
      g.state.day = dayFromYmd(law.from! - 1);
      expect(decree(g.sim, law.id, law.options.at(-1)!.id).ok, law.id).toBe(false);
      g.state.day = dayFromYmd(2030);
      for (const o of law.options) if (o.id !== 'as_is') expect(decree(g.sim, law.id, o.id).ok, `${law.id} ${o.id}`).toBe(true);
      expect(decree(g.sim, law.id, 'as_is').ok).toBe(true);
      expect(g.state.policyModifiers, law.id).toEqual(before);
    }
  });
  it.each(CITIES)('needs no votes, has no elections and has every power, whatever seat you held, in %s', (city) => {
    const g = adult(`ruler-${city}`, city);
    seat(g, MP[city]);
    expect(officePowers(g.state)).not.toContain('war');
    rule(g);
    politicsOf(g.sim).standing = { credibility: 0, approval: 5, party: 0, scandal: 90, rivals: 5 };
    expect(officePowers(g.state)).toEqual(expect.arrayContaining(['executive', 'war', 'defence', 'home', 'treasury', 'foreign']));
    expect(canLegislate(g.state)).toBe(true);
    expect(nextVoteDay(g.state)).toBeUndefined();
    expect(() => startCampaign(g.sim, { officeId: PM[city] })).toThrow();
    for (const law of STATUTES.filter((x) => !x.executive && (x.from ?? 0) <= yearOfDay(g.state.day))) expect(decree(g.sim, law.id, law.options.at(-1)!.id).ok, law.id).toBe(true);
    expect(whipOdds(g.sim, draftBill(g.sim, { title: 'x', area: 'economy', direction: 'growth' }))).toBe(1);
    expect(declareWar(g.sim, 'argentina').ok).toBe(true);
    politicsOf(g.sim).forces.readiness = 10;
    expect(launchStrike(g.sim, 'iraq').ok).toBe(true);
  });

  it('cannot tour the bases over and over to buy the army', () => {
    const g = rule(adult('tour'));
    expect(defenceOrder(g.sim, 'morale').ok).toBe(true);
    const loyalty = politicsOf(g.sim).forces.loyalty;
    expect(defenceOrder(g.sim, 'morale').ok).toBe(false);
    expect(politicsOf(g.sim).forces.loyalty).toBe(loyalty);
    g.state.day += 31;
    expect(defenceOrder(g.sim, 'morale').ok).toBe(true);
  });

  it('never ends a war for you', () => {
    const g = rule(adult('long-war'));
    declareWar(g.sim, 'argentina');
    politicsOf(g.sim).forces.loyalty = 100;
    for (let i = 0; i < 20; i++) tickPolitics(g.sim);
    expect(g.state.world!.wars![0]!.endedDay).toBeUndefined();
  });

  it('is not arrested while ruling, and is afterwards', () => {
    const g = rule(adult('above'));
    const c = g.state.player.paths.crime;
    c.heat = 100;
    c.active = true;
    recordCrimeCase(g.sim, { crimeType: 'deal', forensicClues: ['a set of scales'], witnessIds: [] });
    const ids = () => { const out: string[] = []; for (let i = 0; i < 60; i++) { g.state.day += 30; c.heat = 100; out.push(...tickPaths(g.sim).map((x) => x.eventId)); } return out; };
    expect(ids().filter((id) => /arrest|questioned/.test(id))).toEqual([]);
    endRule(g.sim, 'given');
    expect(ids().some((id) => /arrest|questioned/.test(id))).toBe(true);
    expect(arrest).toBeTypeOf('function');
  });

  it('tears the decrees up at the end and brings back what was voted for', () => {
    const g = adult('torn');
    const before = { ...g.state.policyModifiers };
    politicsOf(g.sim);
    bringIn(g.sim, 'rent', 'capped', 'vote');
    bringIn(g.sim, 'university', 'free', 'vote');
    const voted = { ...g.state.policyModifiers };
    rule(g);
    decree(g.sim, 'rent', 'free');
    decree(g.sim, 'rent', 'slashed');
    decree(g.sim, 'drink', 'banned');
    endRule(g.sim, 'fallen');
    expect(statuteOf(g.state, 'rent')).toBe('capped');
    expect(statuteOf(g.state, 'university')).toBe('free');
    expect(statuteOf(g.state, 'drink')).toBe('as_is');
    expect(g.state.policyModifiers).toEqual(voted);
    expect(voted).not.toEqual(before);
    expect(tearUpDecrees(g.state)).toEqual([]);
    expect(g.state.ruler?.fallen).toBeDefined();
  });

  it('can be handed back, and then nobody comes for you', () => {
    const g = rule(adult('given'));
    decree(g.sim, 'borders', 'closed');
    expect(resignOffice(g.sim)).toMatch(/give the country back/);
    expect(g.state.politics!.regime).toBeUndefined();
    expect(statuteOf(g.state, 'borders')).toBe('as_is');
    expect(rulerMonthly(g.sim)).toEqual([]);
  });

  it('works for a king who shuts parliament', () => {
    let done = false;
    for (let i = 0; i < 10 && !done; i++) {
      const g = adult(`king-${i}`);
      g.state.royalty = { active: true, country: 'UK', house: 'Hart', rank: 'monarch', title: 'King', legitimacy: 80, publicApproval: 70, powers: 'ceremonial', scandals: 0, republicanPressure: 60, loyalistPressure: 90, marriedIn: false, disinherited: false, treasuryWeeks: 2 } as unknown as NonNullable<typeof g.state.royalty>;
      politicsOf(g.sim).forces.loyalty = 95;
      if (!suspendParliament(g.sim).ok) continue;
      done = true;
      expect(decree(g.sim, 'drink', 'banned').ok).toBe(true);
      expect(rulerMonthly(g.sim)).toHaveLength(1);
      resignOffice(g.sim);
      expect(g.state.royalty.powers).toBe('ceremonial');
      expect(g.state.royalty.active).toBe(true);
    }
    expect(done).toBe(true);
  });
});

describe('laws that reach the family', () => {
  it('stops people leaving, except the ruler’s own problem of leaving', () => {
    const g = adult('border');
    bringIn(g.sim, 'borders', 'closed', 'vote');
    expect(tiesHere(g.sim)).toMatch(/Nobody is allowed to leave/);
    rule(g);
    expect(tiesHere(g.sim)).toMatch(/You run this country/);
    expect(moveAbroad(g.sim, 'new_york').ok).toBe(false);
  });

  it('leaves its laws at the border and picks them up on the way home', () => {
    const g = adult('cross');
    const before = { ...g.state.policyModifiers };
    bringIn(g.sim, 'income_tax', 'high', 'vote');
    const there = { ...g.state.policyModifiers };
    crossLaws(g.state, 'UK', 'US');
    expect(g.state.policyModifiers).toEqual(before);
    crossLaws(g.state, 'US', 'UK');
    expect(g.state.policyModifiers).toEqual(there);
  });

  it('calls up the player at eighteen, women too if the law says everyone', () => {
    const g = adult('called', 'new_york', 18.2);
    g.state.player.sex = 'female';
    bringIn(g.sim, 'service', 'men', 'vote');
    expect(yearlyPaths(g.sim).some((c) => c.eventId === 'path_call_up')).toBe(false);
    bringIn(g.sim, 'service', 'everyone', 'vote');
    expect(yearlyPaths(g.sim).some((c) => c.eventId === 'path_call_up')).toBe(true);
    expect(yearlyPaths(g.sim).some((c) => c.eventId === 'path_call_up')).toBe(false);
  });

  it('calls up the player’s children, and a war can keep them', () => {
    let lost = 0;
    for (let i = 0; i < 40; i++) {
      const g = rule(adult(`child-${i}`));
      const child = createNpc(g.sim, createRng(`c${i}`, 'npc'), { birthDay: g.state.day - Math.round(18.3 * 365.25), sex: 'male', relation: 'child', bond: 'family', context: 'family' });
      decree(g.sim, 'service', 'men');
      lawsYearly(g.sim);
      expect(g.state.calledUp?.[child.id]).toBeDefined();
      declareWar(g.sim, 'argentina');
      g.state.day += 365;
      lawsYearly(g.sim);
      if (child.deathDay !== undefined) lost++;
    }
    expect(lost).toBeGreaterThan(0);
    expect(lost).toBeLessThan(14);
  });

  it('kills people who fight a killing charge and lose, and only for that', () => {
    const g = adult('capital');
    expect(capital(g.state, 'joint_enterprise', 30)).toBe(false);
    bringIn(g.sim, 'death_penalty', 'killing', 'vote');
    expect(capital(g.state, 'joint_enterprise', 30)).toBe(true);
    expect(capital(g.state, 'joint_enterprise', 17)).toBe(false);
    expect(capital(g.state, 'deal', 30)).toBe(false);
    expect(capital(g.state, 'treason', 30)).toBe(false);
    g.state.ruler = { since: 0, nextDay: 0, seen: {}, taken: 0, condemned: { day: g.state.day, offence: 'murder' } };
    const [card] = rulerMonthly(g.sim);
    expect(card!.title).toMatch(/death/);
    resolveRuler(g.sim, card!, 'write');
    expect(g.state.streets?.fatal).toMatch(/court/);
    g.advance();
    expect(g.state.player.deathCause).toBe('on the order of the court');
  });

  it('passes the country to the child the ruler named, and nobody else', () => {
    for (const named of [true, false]) {
      const g = rule(adult(`dynasty-${named}`));
      const s = g.state;
      const child = createNpc(g.sim, createRng('heir', 'npc'), { birthDay: s.day - 22 * 366, relation: 'child', bond: 'family', context: 'family' });
      s.legacy.push({ id: child.id, name: 'x', relation: 'child', generation: 1, birthDay: child.birthDay, parentId: s.player.id });
      rulerMonthly(g.sim);
      if (named) s.ruler!.heirId = child.id;
      decree(g.sim, 'drink', 'banned');
      s.ended = true;
      const next = continueAsHeir(s, child.id);
      expect(Boolean(next.politics?.regime)).toBe(named);
      expect(statuteOf(next, 'drink')).toBe(named ? 'banned' : 'as_is');
      expect(next.politics?.office).toBeUndefined();
      expect(deserialiseState(serialiseState(next)).player.id).toBe(child.id);
    }
  });
});

describe('what comes to a ruler’s desk', () => {
  /** A reign with everything going on, so every event has its reason. */
  function busy(seed: string, id: string): Game {
    const g = rule(adult(seed, CITIES[seed.length % 3], 50));
    const s = g.state;
    const p = politicsOf(g.sim);
    p.regime!.since = s.day - 5 * 365;
    p.standing = { ...p.standing, approval: 30, rivals: 4 };
    p.forces.loyalty = 45;
    s.policyModifiers.unrestBp = 1600;
    const rng = createRng(seed, 'npc');
    createNpc(g.sim, rng, { birthDay: s.day - 24 * 366, relation: 'child', bond: 'family', context: 'family', relationship: 50 });
    const old = createNpc(g.sim, rng, { birthDay: s.day - 45 * 366, context: 'school', relationship: -50 });
    old.grudge = 12;
    s.ruler = { since: p.regime!.since, nextDay: s.day, seen: {}, taken: 40 };
    (s.world ??= {}).tension = 50;
    const need: Partial<Record<string, [StatuteId, string]>> = { cellar: ['drink', 'banned'], orchestra: ['borders', 'closed'], misprint: ['press', 'state'], letters: ['police', 'total'], warrant: ['death_penalty', 'killing'], strike: ['income_tax', 'crushing'], students: ['university', 'paid'], mothers: ['service', 'everyone'] };
    if (need[id]) decree(g.sim, ...need[id]!);
    if (['mothers', 'shops'].includes(id)) declareWar(g.sim, 'argentina');
    if (id === 'first_week') p.regime!.since = s.ruler.since = s.day;
    return g;
  }

  it('has a reason, a full card and a real answer for every event and every choice', () => {
    for (const id of RULER_EVENT_IDS) {
      const card = raise(busy(`desk-${id}`, id).sim, id);
      expect(card, id).toBeDefined();
      expect(card!.choices.length, id).toBeGreaterThanOrEqual(2);
      for (const choice of card!.choices) {
        const g = busy(`desk-${id}`, id);
        const live = raise(g.sim, id)!;
        const before = serialiseState(g.state);
        const said = resolveRuler(g.sim, live, choice.id);
        expect(said.length, `${id} ${choice.id}`).toBeGreaterThan(20);
        expect(`${live.title} ${live.body} ${said}`, `${id} ${choice.id}`).not.toMatch(/undefined|\[object|NaN|\{\{/);
        if (!(id === 'double' && choice.id === 'no')) expect(serialiseState(g.state), `${id}:${choice.id} changes nothing`).not.toBe(before);
      }
    }
  });

  it('only comes up when there is a reason', () => {
    const g = rule(adult('quiet'));
    rulerMonthly(g.sim);
    for (const id of ['cellar', 'orchestra', 'misprint', 'letters', 'warrant', 'mothers', 'accounts']) expect(raise(g.sim, id), id).toBeUndefined();
  });

  it('keeps coming through a whole reign, a few times a year, without repeating itself', () => {
    let cards = 0, years = 0, falls = 0;
    const kinds = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const g = rule(adult(`reign-${i}`, CITIES[i % 3]));
      const policy = hashPolicy(`r${i}`);
      const from = g.state.day;
      const last: Record<string, number> = {};
      for (let step = 0; step < 400 && g.state.politics?.regime && !g.state.ended && g.state.day - from < 12 * 365; step++) {
        while (g.currentCard) {
          const card = g.currentCard;
          if (card.eventId.startsWith(RULER_CARD) && !card.outcome) {
            cards++;
            kinds.add(card.eventId);
            expect(card.day - (last[card.eventId] ?? -9999), card.eventId).toBeGreaterThan(600);
            last[card.eventId] = card.day;
          }
          if (card.choices.length && !card.outcome) g.choose(policy(card, g));
          g.acknowledge();
        }
        g.advance();
      }
      years += (g.state.day - from) / 365;
      if (!g.state.politics?.regime) falls++;
      expect(deserialiseState(serialiseState(g.state)).day).toBe(g.state.day);
    }
    expect(cards / years).toBeGreaterThan(1.5);
    expect(cards / years).toBeLessThan(6);
    expect(kinds.size).toBeGreaterThan(9);
    expect(falls).toBeLessThan(7);
  });

  it('asks a fallen ruler to answer for it, and every way out leads somewhere', () => {
    for (const choice of ['plane', 'trial', 'quiet']) {
      const g = rule(adult(`fall-${choice}`));
      rulerMonthly(g.sim);
      decree(g.sim, 'death_penalty', 'treason');
      const general = g.state.npcs[raise(g.sim, 'general')?.roles.general ?? g.state.ruler!.generalId!]!;
      general.relationship = 60;
      endRule(g.sim, 'fallen');
      expect(g.state.ruler!.fallen!.treason).toBe(true);
      const [card] = rulerMonthly(g.sim);
      expect(card!.choices.find((c) => c.id === choice)?.disabled, choice).toBeFalsy();
      expect(resolveRuler(g.sim, card!, choice)).not.toBe('');
      expect(g.state.ruler!.fallen).toBeUndefined();
      if (choice === 'plane') expect(g.state.country).not.toBe('UK');
    }
  });

  it('loads a save from before any of this, mid-reign', () => {
    const g = rule(adult('old-save'));
    const raw = JSON.parse(serialiseState(g.state));
    delete raw.ruler; delete raw.statutes;
    const loaded = Game.load(JSON.stringify(raw), content);
    expect(rulerMonthly(loaded.sim as Sim)).toHaveLength(1);
    expect(decree(loaded.sim, 'press', 'state').ok).toBe(true);
  });
});
