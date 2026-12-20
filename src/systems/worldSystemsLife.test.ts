import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game, hashPolicy, playToEnd } from '../engine/game';
import { multiply } from '../engine/money';
import { actionFlow } from '../engine/actions';
import { modelMugging, tickIncidentInvestigations } from './investigation';
import { chooseTactic, startLawCareer } from './law';
import { appealCase, ruleCase } from './lawBench';
import { resolveTakenCase, takeCase } from './lawLadder';
import { enlist, requestPosting, runPromotionBoard, serveOperation } from './military';
import { recruitAsset, requestSpyBriefing, runSpyMission, spyMissions } from './spy';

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
    const first = modelMugging(g.sim, { offenderIds: ['npc_whole_life_defendant'] });
    tickIncidentInvestigations(g.sim);
    const courtCase = s.courtCases!.find((item) => item.incidentId === first.id)!;
    expect(takeCase(g.sim, courtCase.id, 'defence').outcome?.ok).toBe(true);
    expect(chooseTactic(g.sim, 'trial').ok).toBe(true);
    expect(resolveTakenCase(g.sim).outcome?.ok).toBe(true);
    expect(courtCase.verdict).toBeDefined();

    s.law!.rank = 3;
    s.law!.reputation = 70;
    const second = modelMugging(g.sim);
    tickIncidentInvestigations(g.sim);
    const judged = s.courtCases!.find((item) => item.incidentId === second.id)!;
    expect(ruleCase(g.sim, judged.id, 'guilty', 10).outcome?.ok).toBe(true);
    expect(appealCase(g.sim, judged.id, 'conviction').outcome?.ok).toBe(true);
    expect(judged.status).toBe('closed');
    expect(actionFlow(g.sim).history.some((record) => record.system === 'law' && record.kind === 'appeal_case')).toBe(true);
    finishLife(g, 'whole-life-law');
  }, 120_000);

  it('military: enlist, post, serve and reach command, then a whole life', () => {
    const g = adultLife('whole-life-military');
    const s = g.state;
    expect(enlist(g.sim, 'army').outcome?.ok).toBe(true);
    expect(requestPosting(g.sim, 'north_command').outcome?.ok).toBe(true);
    expect(serveOperation(g.sim, 'training').outcome?.ok).toBe(true);
    for (let step = 0; step < 4; step++) {
      const service = s.service!;
      service.ops = 30;
      service.evaluations = 20;
      service.intel = 100;
      service.loyalty = 80;
      service.lastBoardDay = s.day - 400;
      expect(runPromotionBoard(g.sim).outcome?.ok).toBe(true);
    }
    expect(s.service?.command).toBe(true);
    finishLife(g, 'whole-life-military');
  }, 120_000);

  it('spy: briefing, asset, Cold War mission and espionage incident, then a whole life', () => {
    const g = adultLife('whole-life-spy', 1980);
    const s = g.state;
    s.world = { ...(s.world ?? {}), tension: 75, wars: [] };
    expect(requestSpyBriefing(g.sim).outcome?.ok).toBe(true);
    const mission = spyMissions(g.sim).find((item) => item.source === 'history')!;
    expect(recruitAsset(g.sim, 'embassy clerk').outcome?.ok).toBe(true);
    const spy = vi.spyOn(g.sim.rng.service, 'next').mockReturnValueOnce(0).mockReturnValueOnce(0);
    const run = runSpyMission(g.sim, mission.id, 'unlawful', s.spy!.assets[0]!.id);
    spy.mockRestore();
    expect(run.outcome?.outcome).toBe('mission_blown');
    expect(run.incidents?.[0]?.kind).toBe('espionage');
    expect(s.incidents?.some((incident) => incident.kind === 'espionage')).toBe(true);
    finishLife(g, 'whole-life-spy');
  }, 120_000);
});
