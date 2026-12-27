import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game, hashPolicy, playToEnd } from '../engine/game';
import { multiply } from '../engine/money';
import { actionFlow } from '../engine/actions';
import { modelMugging, tickIncidentInvestigations } from './investigation';
import { uniformMonthly } from './uniform';
import { hearing, startLawCareer, takeCase } from './law';
import { appealCase, ruleCase } from './lawBench';
import { tickPaths } from '../paths/paths';

const content = loadContentDir('content');

function adultLife(seed: string, year = 1985): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.queue = [];
  return g;
}

function finishLife(g: Game, seed: string): Game {
  const done = playToEnd(g, hashPolicy(seed));
  expect(done.state.ended).toBe(true);
  expect(done.state.player.deathDay).toBeDefined();
  return done;
}

describe('headless whole lives for world systems (A-WS-03..07)', () => {
  it('law: incident → case → verdict → bench ruling → appeal, then a whole life', () => {
    const g = adultLife('whole-life-law');
    const s = g.state;
    startLawCareer(g.sim);
    s.law!.rank = 2;
    delete s.law!.training;
    const first = modelMugging(g.sim, { offenderIds: ['npc_whole_life_defendant'] });
    tickIncidentInvestigations(g.sim);
    const courtCase = s.courtCases!.find((item) => item.incidentId === first.id)!;
    expect(takeCase(g.sim, courtCase.id, 'defence').ok).toBe(true);
    s.day = s.law!.cases![0]!.hearingDay;
    expect(hearing(g.sim, s.law!.cases![0]!.id, 'fight').ok).toBe(true);
    expect(courtCase.verdict).toBeDefined();

    s.law!.rank = 3;
    s.law!.reputation = 70;
    const second = modelMugging(g.sim, { offenderIds: ['npc_whole_life_second'] });
    tickIncidentInvestigations(g.sim);
    const judged = s.courtCases!.find((item) => item.incidentId === second.id)!;
    expect(ruleCase(g.sim, judged.id, 'guilty', 10).outcome?.ok).toBe(true);
    expect(appealCase(g.sim, judged.id, 'conviction').outcome?.ok).toBe(true);
    expect(judged.status).toBe('closed');
    expect(actionFlow(g.sim).history.some((record) => record.system === 'law' && record.kind === 'appeal_case')).toBe(true);
    finishLife(g, 'whole-life-law');
  }, 120_000);

  it('armed forces: join, serve a tour beside named people, then a whole life', () => {
    const g = adultLife('whole-life-military');
    const s = g.state;
    s.player.birthDay = s.day - 22 * 365;
    s.player.health = 90;
    expect(g.takePathAction('military_enlist')).toBe(true);
    s.queue = [];
    s.day += 12 * 7;
    tickPaths(g.sim);
    expect(g.takePathAction('military_deploy')).toBe(true);
    s.queue = [];
    uniformMonthly(g.sim, 1);
    expect(s.uniform?.tours).toHaveLength(1);
    expect(s.npcs[s.uniform!.commanderId]).toBeDefined();
    finishLife(g, 'whole-life-military');
  }, 120_000);
});
