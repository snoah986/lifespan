import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { ageOf, createNpc } from '../engine/sim';
import { answerProfile, answerRequest, dateAppMonthly, dateBlocker, datingClosed, datingServices, deckBlocker, drawDeck, goOnDate, joinDating, makeOfficial, matchesOf, officialBlocker, sayHello, serviceBlocker, setDatingChoices } from './dateApp';
import { availableStatuses, partnerOf, proposeBlocker, proposeTo } from './dating';
import { breakUp, startAffair, moveIn, planFamily } from './partner';
import { askOut, teenCircle, teenOuting } from './teenLove';

const content = loadContentDir('content');

/** A free adult (or teenager) in a given calendar year. */
function person(seed: string, age = 30, year = 2020, weeks = 20): Game {
  const start = Math.min(2010, Math.max(1945, year - age));
  const game = Game.start(createLifeState(seed, { year: start, city: 'london' }, content), content);
  const s = game.state;
  s.day += Math.round((year - start) * 365.25);
  s.player.birthDay = s.day - Math.round(age * 365.25) - 5;
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), weeks);
  s.player.attributes.charisma = 14;
  s.player.job = undefined;
  s.queue = [];
  return game;
}

/** Keep looking until somebody says yes back. */
function meet(g: Game, truth: string = 'as_described') {
  for (let week = 0; week < 60; week++) {
    drawDeck(g.sim);
    for (const p of [...g.state.dateApp!.deck]) {
      p.truth = truth as typeof p.truth;
      const r = answerProfile(g.sim, p.id, true);
      if (r.matched) return matchesOf(g.sim).find((m) => m.npc.id === r.matched)!;
    }
    g.state.day += 7;
  }
  throw new Error('nobody matched in a year');
}

describe('meeting people: adults only', () => {
  it('stays shut under 18, whatever is asked of it', () => {
    for (const age of [10, 16, 17]) {
      const g = person(`young-${age}`, age);
      expect(datingClosed(g.sim)).toMatch(/18/);
      expect(joinDating(g.sim, 'ember')).toMatch(/18/);
      expect(g.state.dateApp).toBeUndefined();
      expect(deckBlocker(g.sim)).toBeTruthy();
    }
  });

  it('never shows anybody under 18, even when asked for a lower age', () => {
    const g = person('eighteen', 18);
    joinDating(g.sim, 'ember');
    setDatingChoices(g.sim, { minAge: 5, maxAge: 12 });
    expect(g.state.dateApp!.minAge).toBeGreaterThanOrEqual(18);
    for (let i = 0; i < 30; i++) {
      drawDeck(g.sim);
      for (const p of g.state.dateApp!.deck) expect(ageOf(p as never, g.state.day)).toBeGreaterThanOrEqual(18);
      g.state.day += 7;
    }
  });
});

describe('meeting people: what the year offers', () => {
  const ids = (year: number, seeking?: 'men' | 'women') => datingServices(person(`era-${year}`, 30, year, 2).sim, seeking).map((x) => x.id);
  it('starts with the paper, then a site, then apps', () => {
    expect(ids(1955)).toContain('column');
    expect(ids(1955).some((id) => ['site', 'ember', 'latch'].includes(id))).toBe(false);
    expect(ids(2000)).toEqual(expect.arrayContaining(['column', 'site']));
    expect(ids(2020)).toEqual(['site', 'ember', 'firstword', 'latch']);
    expect(ids(2045)).toContain('kindred');
  });

  it('says plainly when the paper will not print a notice, and offers another way', () => {
    const g = person('same-1960', 30, 1960);
    const own = g.state.player.sex === 'female' ? 'women' : 'men';
    expect(serviceBlocker(g.sim, 'column', own)).toMatch(/will not print/);
    joinDating(g.sim, 'column');
    setDatingChoices(g.sim, { seeking: own });
    expect(deckBlocker(g.sim)).toMatch(/will not print/);
    joinDating(g.sim, 'word');
    drawDeck(g.sim);
    expect(g.state.dateApp!.deck.length).toBeGreaterThan(0);
    for (const p of g.state.dateApp!.deck) expect(p.sex).toBe(g.state.player.sex);
  });

  it('keeps royalty behind fame or real money', () => {
    expect(availableStatuses(person('poor', 30, 2020, 1).sim)).not.toContain('royalty');
    const rich = person('rich', 30, 2020, 240);
    expect(availableStatuses(rich.sim)).toContain('royalty');
    expect(datingServices(rich.sim).map((x) => x.id)).toContain('velvet');
  });
});

describe('meeting people: a week at a time', () => {
  it('respects the age range and who you are looking for, and makes nobody real until a match', () => {
    const g = person('deck');
    joinDating(g.sim, 'latch');
    setDatingChoices(g.sim, { seeking: 'men', minAge: 30, maxAge: 34 });
    const before = Object.keys(g.state.npcs).length;
    drawDeck(g.sim);
    expect(Object.keys(g.state.npcs)).toHaveLength(before);
    expect(g.state.dateApp!.deck).toHaveLength(4);
    for (const p of g.state.dateApp!.deck) {
      expect(p.sex).toBe('male');
      expect(ageOf(p as never, g.state.day)).toBeGreaterThanOrEqual(30);
      expect(ageOf(p as never, g.state.day)).toBeLessThanOrEqual(34);
    }
    const first = g.state.dateApp!.deck[0]!.id;
    expect(drawDeck(g.sim)).toMatch(/next week/i);
    expect(g.state.dateApp!.deck[0]!.id).toBe(first);
  });

  it('does not hand out a second deck for switching app', () => {
    const g = person('switch');
    joinDating(g.sim, 'latch');
    drawDeck(g.sim);
    joinDating(g.sim, 'ember');
    expect(drawDeck(g.sim)).toMatch(/next week/i);
  });

  it('gives the same people for the same seed, and survives a save', () => {
    const run = () => { const g = person('same'); joinDating(g.sim, 'ember'); drawDeck(g.sim); return g; };
    const a = run();
    expect(run().state.dateApp).toEqual(a.state.dateApp);
    const m = meet(a);
    const loaded = Game.load(a.save(), content);
    expect(loaded.state.dateApp).toEqual(a.state.dateApp);
    expect(matchesOf(loaded.sim).map((x) => x.npc.id)).toContain(m.npc.id);
  });
});

describe('meeting people: going out', () => {
  it('goes from a match to a couple to a wedding, one evening a week', () => {
    const g = person('flow');
    joinDating(g.sim, 'latch');
    const { match, npc } = meet(g);
    expect(dateBlocker(g.sim, npc.id)).toMatch(/hello/i);
    sayHello(g.sim, npc.id, match.tone);
    expect(npc.relationship).toBeGreaterThanOrEqual(24);
    expect(officialBlocker(g.sim, npc.id)).toBeTruthy();
    goOnDate(g.sim, npc.id, match.place);
    expect(dateBlocker(g.sim, npc.id)).toMatch(/next week/i);
    match.goodDates = 3;
    npc.relationship = 60;
    makeOfficial(g.sim, npc.id);
    expect(partnerOf(g.sim)?.id).toBe(npc.id);
    expect(datingClosed(g.sim)).toContain(npc.firstName);
    expect(matchesOf(g.sim)).toHaveLength(0);
    expect(proposeBlocker(g.sim, npc.id)).toMatch(/early/i);
    g.state.day += 200;
    const before = g.state.player.money.units;
    expect(proposeTo(g.sim, npc.id)).toMatch(/yes/i);
    expect(npc.bond).toBe('spouse');
    expect(g.state.player.money.units).toBeLessThan(before);
  });

  it('shows the truth on the date, not before, and lets you refuse to pay', () => {
    const g = person('truth');
    joinDating(g.sim, 'ember');
    const { match, npc } = meet(g, 'after_money');
    sayHello(g.sim, npc.id, 'funny');
    match.dates = 1;
    goOnDate(g.sim, npc.id, 'walk');
    expect(match.asking).toBe(true);
    const cash = g.state.player.money.units;
    answerRequest(g.sim, npc.id, false);
    expect(g.state.player.money.units).toBe(cash);
    expect(matchesOf(g.sim)).toHaveLength(0);
    expect(g.state.npcs[npc.id]).toBeDefined();
  });

  it('refuses an evening you cannot pay for, a stranger’s proposal, and lets neglected talk go quiet', () => {
    const g = person('refuse', 30, 2020, 0);
    joinDating(g.sim, 'ember');
    const { npc } = meet(g);
    sayHello(g.sim, npc.id, 'direct');
    expect(dateBlocker(g.sim, npc.id, 'dinner')).toMatch(/cannot pay/);
    expect(dateBlocker(g.sim, npc.id, 'walk')).toBeUndefined();
    expect(proposeTo(g.sim, npc.id)).toMatch(/not together/);
    g.state.day += 100;
    dateAppMonthly(g.sim);
    expect(matchesOf(g.sim)).toHaveLength(0);
  });

  it('follows the marriage law of the day', () => {
    const couple = (year: number) => {
      const g = person(`law-${year}`, 35, year);
      const npc = createNpc(g.sim, g.sim.rng.npc, { sex: g.state.player.sex, birthDay: g.state.player.birthDay, bond: 'partner', context: 'romance', relationship: 90 });
      npc.metDay = g.state.day - 900;
      return { g, npc };
    };
    const then = couple(1990);
    expect(proposeBlocker(then.g.sim, then.npc.id)).toMatch(/law/);
    const now = couple(2020);
    expect(proposeTo(now.g.sim, now.npc.id)).toMatch(/yes/i);
  });

  it('ends a relationship without a divorce when nothing is shared', () => {
    const g = person('end');
    const npc = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.player.birthDay, bond: 'partner', relationship: 40 });
    const cash = g.state.player.money.units;
    expect(breakUp(g.sim).ok).toBe(true);
    expect(npc.bond).toBe('ex_partner');
    expect(g.state.player.money.units).toBe(cash);
  });
});

describe('sixteen and seventeen', () => {
  it('only offers people you already know, within a year of your age', () => {
    const g = person('teen', 16);
    const s = g.state;
    const at = (years: number, bond: 'friend' | 'acquaintance' = 'friend') => createNpc(g.sim, g.sim.rng.npc, { birthDay: s.day - Math.round(years * 365.25) - 5, context: 'school', bond, relationship: 50 });
    const peer = at(16);
    const adult = at(19);
    const child = at(14);
    const circle = teenCircle(g.sim).map((n) => n.id);
    expect(circle).toContain(peer.id);
    expect(circle).not.toContain(adult.id);
    expect(circle).not.toContain(child.id);
    expect(askOut(g.sim, adult.id)).toMatch(/not around/i);
    for (let i = 0; i < 40 && peer.bond !== 'partner'; i++) { askOut(g.sim, peer.id); s.day += 7; }
    expect(peer.bond).toBe('partner');
    expect(teenOuting(g.sim)).toContain(peer.firstName);
    expect(moveIn(g.sim).ok).toBe(false);
    expect(startAffair(g.sim).ok).toBe(false);
    expect(planFamily(g.sim, 'trying').ok).toBe(false);
    expect(proposeBlocker(g.sim, peer.id)).toMatch(/young/);
  });

  it('is closed to adults and to under-16s', () => {
    expect(teenCircle(person('t15', 15).sim)).toHaveLength(0);
    expect(teenCircle(person('t18', 18).sim)).toHaveLength(0);
  });
});
