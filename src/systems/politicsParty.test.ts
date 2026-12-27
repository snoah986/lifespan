import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game, hashPolicy, playToEnd } from '../engine/game';
import { actionFlow, actionInbox } from '../engine/actions';
import { multiply } from '../engine/money';
import { politicsOf } from '../paths/politics';
import {
  PARTY_IDEOLOGIES,
  attemptPartyCoup,
  authoritarianState,
  authoritarianTick,
  contestPartyElection,
  extendAuthoritarianControl,
  faceRiskBlocker,
  faceTheRisk,
  foundParty,
  growParty,
  partyOf,
} from './politicsParty';

const content = loadContentDir('content');

function adult(seed: string, year = 1995): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.queue = [];
  return g;
}

describe('own party, elections, coup and authoritarian rule (A-WS-10)', () => {
  it('founds an own party including fascist ideology, sets its axes and grows it', () => {
    expect(PARTY_IDEOLOGIES.some((entry) => entry.id === 'fascist' && entry.label === 'Fascist')).toBe(true);
    expect(PARTY_IDEOLOGIES.some((entry) => entry.id === 'far_right')).toBe(true);
    const g = adult('party-found');
    const s = g.state;
    const founded = foundParty(g.sim, { name: 'Iron Front', ideology: 'fascist', economy: 1, state: 2, nation: 2, liberty: -2 });
    expect(founded.outcome?.ok).toBe(true);
    expect(founded.outcome?.outcome).toBe('party_founded');
    expect(founded.inbox?.title).toBe('Party founded: Iron Front');
    const party = partyOf(g.sim)!;
    expect(party.ideology).toBe('fascist');
    expect(party.label).toBe('Fascist');
    expect(party.axes).toEqual({ economy: 1, state: 2, nation: 2, liberty: -2 });
    expect(party.members).toBe(50);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'politics', kind: 'found_party', ok: true });

    const again = foundParty(g.sim, { name: 'Second Party', ideology: 'liberal' });
    expect(again.outcome?.ok).toBe(false);
    expect(again.outcome?.outcome).toBe('already_founded');
    expect(again.inbox).toBeDefined();

    expect(growParty(g.sim, 'press').outcome?.outcome).toBe('party_grown');
    expect(growParty(g.sim, 'funds').outcome?.ok).toBe(true);
    for (let i = 0; i < 4; i++) expect(growParty(g.sim, 'members').outcome?.ok).toBe(true);
    expect(party.members).toBeGreaterThanOrEqual(100);
    const seat = growParty(g.sim, 'seats');
    expect(seat.outcome?.ok).toBe(true);
    expect(seat.outcome?.outcome).toBe('party_grown');
    expect(party.seats).toBe(1);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'politics', kind: 'grow_party', ok: true });
  });

  it('wins an election under the own party', () => {
    const g = adult('party-election');
    const s = g.state;
    expect(foundParty(g.sim, { name: 'Civic Alliance', ideology: 'nationalist' }).outcome?.ok).toBe(true);
    const party = partyOf(g.sim)!;
    party.members = 320;
    party.press = 30;
    party.fundsWeeks = 12;
    const spy = vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
    const result = contestPartyElection(g.sim);
    spy.mockRestore();
    expect(result.outcome?.ok).toBe(true);
    expect(result.outcome?.outcome).toBe('election_won');
    expect(politicsOf(g.sim).office?.party).toBe('Civic Alliance');
    expect(party.seats).toBe(1);
    expect(result.inbox?.title).toContain('Election won: Civic Alliance');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'politics', kind: 'contest_party_election', ok: true });
    expect(actionInbox(g.sim).at(-1)?.system).toBe('politics');
  });

  it('takes power by coup, shows authoritarian pressures and can fall to random overthrow', () => {
    const g = adult('party-coup');
    const s = g.state;
    expect(foundParty(g.sim, { name: 'National Front', ideology: 'fascist' }).outcome?.ok).toBe(true);
    const party = partyOf(g.sim)!;
    party.members = 500;
    party.press = 20;
    const coupSpy = vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
    const coup = attemptPartyCoup(g.sim);
    coupSpy.mockRestore();
    expect(coup.outcome?.ok).toBe(true);
    expect(coup.outcome?.outcome).toBe('coup_won');
    expect(politicsOf(g.sim).regime?.kind).toBe('dictatorship');
    expect(politicsOf(g.sim).authoritarian?.active).toBe(true);
    expect(coup.inbox?.title).toBe('Emergency powers');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'politics', kind: 'attempt_party_coup', ok: true });

    const initial = authoritarianState(g.sim)!;
    expect(initial.active).toBe(true);
    expect(initial.risk).toBeGreaterThanOrEqual(0);
    expect(initial.risk).toBeLessThanOrEqual(100);
    for (const value of Object.values(initial.pressures)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
    for (const control of ['press', 'courts', 'police', 'decrees'] as const) {
      const extended = extendAuthoritarianControl(g.sim, control);
      expect(extended.outcome?.ok).toBe(true);
      expect(extended.outcome?.outcome).toBe('control_extended');
      expect(extended.inbox?.title).toContain(`Authoritarian control: ${control}`);
      expect(extended.outcome?.data?.[control === 'press' ? 'value' : 'risk']).toBeTypeOf('number');
    }
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'politics', kind: 'authoritarian_control', ok: true });
    const after = authoritarianState(g.sim)!;
    expect(after.controls.press).toBe(20);
    expect(after.controls.police).toBe(20);

    const surviveSpy = vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0.99);
    // The yearly check leaves a new ruler alone for two years.
    politicsOf(g.sim).regime!.since -= 3 * 365;
    authoritarianTick(g.sim);
    surviveSpy.mockRestore();
    expect(politicsOf(g.sim).regime?.kind).toBe('dictatorship');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'politics', kind: 'authoritarian_check', ok: true, outcome: 'regime_survives' });

    const fallSpy = vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
    authoritarianTick(g.sim);
    fallSpy.mockRestore();
    expect(politicsOf(g.sim).regime).toBeUndefined();
    expect(politicsOf(g.sim).authoritarian?.active).toBe(false);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'politics', kind: 'authoritarian_check', ok: true, outcome: 'overthrown' });
    expect(actionInbox(g.sim).at(-1)?.title).toBe('Regime overthrown');
  });

  it('runs a whole life under an authoritarian regime without crashing', () => {
    const g = adult('whole-life-party');
    expect(foundParty(g.sim, { name: 'Iron Front', ideology: 'fascist' }).outcome?.ok).toBe(true);
    partyOf(g.sim)!.members = 500;
    partyOf(g.sim)!.press = 20;
    const spy = vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
    expect(attemptPartyCoup(g.sim).outcome?.outcome).toBe('coup_won');
    spy.mockRestore();
    const done = playToEnd(g, hashPolicy('whole-life-party'));
    expect(done.state.ended).toBe(true);
    expect(done.state.player.deathDay).toBeDefined();
    // The action history is capped (400 records), so check the party itself rather than its founding record.
    expect(partyOf(done.sim)).toBeDefined();
  }, 120_000);

  it('lets a ruler face the crowd: surviving buys a quiet year, losing ends it', () => {
    const rule = (seed: string): Game => {
      const g = adult(seed);
      foundParty(g.sim, { name: 'National Front', ideology: 'fascist' });
      Object.assign(partyOf(g.sim)!, { members: 500, press: 20 });
      const spy = vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(0);
      attemptPartyCoup(g.sim);
      spy.mockRestore();
      return g;
    };
    const roll = (g: Game, value: number) => {
      const spy = vi.spyOn(g.sim.rng.political, 'next').mockReturnValue(value);
      const done = faceTheRisk(g.sim);
      spy.mockRestore();
      return done;
    };
    const kept = rule('party-face-win');
    const before = authoritarianState(kept.sim)!.risk;
    expect(roll(kept, 0.99).outcome?.outcome).toBe('regime_survives');
    expect(authoritarianState(kept.sim)!.risk).toBeLessThan(before);
    expect(faceRiskBlocker(kept.sim)).toBeTruthy();
    expect(roll(kept, 0.99).outcome?.ok).toBe(false);
    kept.state.day += 366;
    expect(faceRiskBlocker(kept.sim)).toBeUndefined();

    const lost = rule('party-face-lose');
    roll(lost, 0);
    expect(politicsOf(lost.sim).regime).toBeUndefined();
    expect(faceRiskBlocker(lost.sim)).toBeTruthy();
  });
});
