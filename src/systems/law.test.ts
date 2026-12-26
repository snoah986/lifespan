import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import type { LawRoute } from '../engine/state';
import { answerComplaint, briefsOnOffer, hearing, incidentOf, lawBlocker, lawMonthly, lawPay, lawRankName, prepLeft, prepOptions, prepare, promotionReady, startLawCareer, studyLaw, takeBlocker, takeCase } from './law';

import { quietPages } from '../ui/frame/sections';

const content = loadContentDir(fileURLToPath(new URL('../../content', import.meta.url)));

function graduate(seed: string, opts: { year?: number; city?: 'london' | 'new_york' | 'berlin'; major?: string; level?: 0 | 1 | 2 | 3 } = {}): Game {
  const g = Game.start(createLifeState(seed, { year: opts.year ?? 1990, city: opts.city ?? 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(24 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: opts.level ?? 3 };
  s.player.schooling = { ...s.player.schooling!, major: opts.major ?? 'law' };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings(s.country, s.day), 200);
  s.queue = [];
  return g;
}

/** Months of the law only: no events, no deaths. */
function months(g: Game, n: number): void {
  for (let i = 0; i < n; i++) { g.state.day += 30; lawMonthly(g.sim); }
}

function qualified(seed: string, route: LawRoute = 'solicitor'): Game {
  const g = graduate(seed);
  expect(startLawCareer(g.sim, route).ok).toBe(true);
  const law = g.state.law!;
  delete law.training;
  law.rank = 1;
  law.qualifiedDay = g.state.day;
  return g;
}

function withCase(seed: string, side: 'defence' | 'prosecution' = 'defence') {
  const g = qualified(seed);
  for (let i = 0; i < 24 && !briefsOnOffer(g.sim).length; i++) months(g, 1);
  expect(takeCase(g.sim, briefsOnOffer(g.sim)[0]!.id, side).ok).toBe(true);
  return { g, c: g.state.law!.cases![0]! };
}

describe('getting into the law', () => {
  it('needs a degree, and says so', () => {
    expect(lawBlocker(graduate('none', { level: 1 }).sim, 'barrister')).toMatch(/degree/);
    expect(lawBlocker(graduate('law').sim, 'barrister')).toBeUndefined();
    expect(lawBlocker(graduate('de', { city: 'berlin', major: 'history' }).sim, 'rechtsanwalt')).toMatch(/law degree/);
    // Five years' articles straight from school, while that was still how it was done.
    expect(lawBlocker(graduate('art', { year: 1960, level: 2 }).sim, 'solicitor')).toBeUndefined();
    expect(lawBlocker(graduate('art2', { year: 2005, level: 2 }).sim, 'solicitor')).toMatch(/degree/);
  });

  it('trains for years, then sits an exam that can be failed', () => {
    const g = graduate('train');
    startLawCareer(g.sim, 'solicitor');
    const s = g.state;
    expect(s.law!.rank).toBe(0);
    expect(lawPay(g.sim)).toBeDefined();
    expect(studyLaw(g.sim).ok).toBe(true);
    expect(studyLaw(g.sim).ok).toBe(false);
    months(g, 12);
    expect(s.law!.rank).toBe(0);
    const roll = vi.spyOn(g.sim.rng.legal, 'chance').mockReturnValue(false);
    s.day = s.law!.training!.until;
    lawMonthly(g.sim);
    expect(s.law!.training!.fails).toBe(1);
    roll.mockReturnValue(true);
    s.day = s.law!.training!.until;
    lawMonthly(g.sim);
    expect(s.law!.rank).toBe(1);
    expect(s.law!.qualifiedDay).toBe(s.day);
  });

  it('charges for law school in New York and pays nothing', () => {
    const g = graduate('ny', { city: 'new_york' });
    expect(startLawCareer(g.sim).ok).toBe(true);
    const before = g.state.player.money.units;
    months(g, 1);
    expect(g.state.player.money.units).toBeLessThan(before);
    expect(briefsOnOffer(g.sim)).toEqual([]);
  });

  it('names the senior rank for the reign', () => {
    const g = qualified('silk', 'barrister');
    expect(lawRankName(g.state, 2)).toBe('QC');
  });
});

describe('cases', () => {
  it('has a named client, somebody on the other side, and a date', () => {
    const { g, c } = withCase('named');
    expect(g.state.npcs[c.clientNpcId!]).toBeDefined();
    expect(g.state.npcs[c.opponentId!]).toBeDefined();
    expect(c.hearingDay).toBeGreaterThan(g.state.day);
    expect(hearing(g.sim, c.id, 'fight').ok).toBe(false);
  });

  it('gives two pieces of work a month, papers first', () => {
    const { g, c } = withCase('prep');
    expect(prepOptions(g.sim, c).find((o) => o.id === 'witness')!.reason).toMatch(/papers/);
    expect(prepare(g.sim, c.id, 'papers').ok).toBe(true);
    expect(prepare(g.sim, c.id, 'client').ok).toBe(true);
    expect(prepLeft(g.sim)).toBe(0);
    expect(prepare(g.sim, c.id, 'witness').ok).toBe(false);
    g.state.day += 31;
    expect(prepare(g.sim, c.id, 'witness').ok).toBe(true);
  });

  it('is decided on the day, pays, and the client remembers', () => {
    const { g, c } = withCase('verdict');
    const s = g.state;
    const client = s.npcs[c.clientNpcId!]!;
    const [liking, cash] = [client.relationship, s.player.money.units];
    s.day = c.hearingDay;
    expect(hearing(g.sim, c.id, 'fight', true).text).toMatch(/Not guilty|finds for you/);
    expect(s.law!.wins).toBe(1);
    expect(s.player.money.units).toBeGreaterThan(cash);
    expect(client.relationship).toBeGreaterThan(liking);
    expect(s.courtCases!.find((x) => x.id === c.courtCaseId)).toMatchObject({ status: 'closed', verdict: 'not_guilty' });
    expect(hearing(g.sim, c.id, 'fight').ok).toBe(false);
  });

  it('sends the junior if you do not turn up', () => {
    const { g, c } = withCase('junior', 'prosecution');
    g.state.day = c.hearingDay + 30;
    lawMonthly(g.sim);
    expect(g.state.law!.cases!.find((x) => x.id === c.id)!.outcome).toMatch(/junior/);
  });

  it('keeps the desk to two files, and plays as a hearing only on the day', () => {
    const { g, c } = withCase('desk');
    g.state.law!.cases!.push({ ...c, id: 'other' });
    expect(takeBlocker(g.sim)).toMatch(/full/);
    expect(g.bridgeUnavailable({ kind: 'brief', caseId: c.id })).toMatch(/later/);
    g.state.day = c.hearingDay;
    g.state.queue = [];
    expect(g.beginBridgeSession({ kind: 'brief', caseId: c.id })!.input.archetype).toBe('courtroom_trial');
  });
});

describe('conduct and getting on', () => {
  it('a bribe can end the career', () => {
    const { g, c } = withCase('bent');
    const s = g.state;
    prepare(g.sim, c.id, 'papers');
    expect(prepare(g.sim, c.id, 'bribe').ok).toBe(true);
    vi.spyOn(g.sim.rng.legal, 'chance').mockReturnValue(true);
    s.day += 30;
    lawMonthly(g.sim);
    expect(s.npcs[s.law!.complaint!.byId]).toBeDefined();
    expect(answerComplaint(g.sim, 'fight').text).toMatch(/struck off/);
    expect(s.law!.active).toBe(false);
    expect(lawBlocker(g.sim, 'solicitor')).toMatch(/struck off/);
    // The client is not left without a lawyer for ever.
    expect(s.courtCases!.find((x) => x.id === c.courtCaseId)!.defenceId).toBeUndefined();
  });

  it('takes years, not an afternoon', () => {
    const g = qualified('slow');
    Object.assign(g.state.law!, { wins: 11, reputation: 90 });
    expect(promotionReady(g.sim).ready).toBe(false);
    g.state.law!.qualifiedDay = g.state.day - 7 * 366;
    expect(promotionReady(g.sim).ready).toBe(true);
  });
});

describe('an ordinary job as a lawyer', () => {
  const start = (city: 'london' | 'new_york' | 'berlin', level: 0 | 1 | 2) => {
    const g = Game.start(createLifeState(`job-lawyer-${city}-${level}`, { year: 1980, city }, content), content);
    const s = g.state;
    s.player.birthDay = s.day - 32 * 366;
    s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
    s.player.job = { careerId: 'lawyer', level, startDay: s.day - 900, levelSince: s.day - 900, performance: 0.5, mastery: 0, intensity: 'standard', monthsPoor: 0, reviews: 0 };
    return g;
  };

  it.each([['london', 0], ['new_york', 0], ['berlin', 1], ['london', 2]] as const)('puts real cases on the desk and keeps the wage (%s, level %s)', (city, level) => {
    const g = start(city, level);
    const s = g.state;
    expect(quietPages(s).has('law')).toBe(false);
    lawMonthly(g.sim);
    expect(s.player.job?.careerId).toBe('lawyer');
    expect(s.law).toMatchObject({ active: true, employed: true });
    const offers = briefsOnOffer(g.sim);
    expect(offers.length).toBeGreaterThan(0);
    expect(incidentOf(s, offers[0]!)?.summary).toBeTruthy();
    const before = s.player.money.units;
    lawMonthly(g.sim);
    expect(s.player.money.units).toBe(before); // the job pays; the desk does not pay it twice
    expect(takeCase(g.sim, briefsOnOffer(g.sim)[0]!.id, 'defence').ok).toBe(true);
    const file = s.law!.cases![0]!;
    s.day = file.hearingDay;
    expect(hearing(g.sim, file.id, 'fight').ok).toBe(true);
    expect(s.player.money.units).toBeGreaterThan(before);
    expect(s.courtCases!.find((c) => c.id === file.courtCaseId)?.status).toBe('closed');
  });

  it('always has something waiting, rises with the job, and is left behind with it', () => {
    const g = start('london', 0);
    const s = g.state;
    for (let i = 0; i < 24; i++) { s.day += 30; lawMonthly(g.sim); expect(briefsOnOffer(g.sim).length, `month ${i}`).toBeGreaterThan(0); }
    s.player.job!.level = 1;
    lawMonthly(g.sim);
    expect(s.law!.rank).toBe(1);
    takeCase(g.sim, briefsOnOffer(g.sim)[0]!.id, 'defence');
    const court = s.law!.cases![0]!.courtCaseId;
    s.player.job = undefined;
    lawMonthly(g.sim);
    expect(s.law!.active).toBe(false);
    expect(s.courtCases!.find((c) => c.id === court)?.defenceId).toBeUndefined();
  });
});
