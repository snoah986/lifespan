import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { actionFlow, actionInbox } from '../engine/actions';
import { recordCrimeCase } from '../engine/justiceLedger';
import { multiply } from '../engine/money';
import { modelMugging, tickIncidentInvestigations } from './investigation';
import { startLawCareer } from './law';
import { appealCase, benchLimitWeeks, benchOffers, ruleCase } from './lawBench';

const content = loadContentDir('content');

function judgeGame(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.queue = [];
  startLawCareer(g.sim);
  s.law!.rank = 3;
  s.law!.reputation = 70;
  return g;
}

function caseWithRecord(g: Game, offenderIds?: string[], crimeType = 'mugging') {
  const s = g.state;
  const justiceCase = recordCrimeCase(g.sim, { crimeType, perpetratorIds: offenderIds ?? [s.player.id], forensicClues: ['witness'], witnessIds: [] });
  const incident = modelMugging(g.sim, offenderIds ? { offenderIds } : {});
  tickIncidentInvestigations(g.sim);
  const courtCase = s.courtCases!.find((item) => item.incidentId === incident.id)!;
  courtCase.justiceCaseId = justiceCase.caseId;
  return { incident, courtCase, justiceCase };
}

describe('judges rule and rulings can be appealed (A-WS-05)', () => {
  it('a judge ruling changes the defendant record inside the era limit', () => {
    const g = judgeGame('judge-rule');
    const s = g.state;
    const { incident, courtCase, justiceCase } = caseWithRecord(g, ['npc_other']);
    expect(benchOffers(g.sim)).toContain(courtCase);
    const limit = benchLimitWeeks(g.sim, courtCase.court);
    expect(limit).toBeGreaterThan(0);

    const ruling = ruleCase(g.sim, courtCase.id, 'guilty', 12);
    expect(ruling.outcome?.ok).toBe(true);
    expect(ruling.outcome?.outcome).toBe('ruled_guilty');
    expect(courtCase.judgeId).toBe(s.player.id);
    expect(courtCase.verdict).toBe('guilty');
    expect(courtCase.status).toBe('verdict');
    expect(courtCase.ruling).toContain('3 months');
    expect(incident.status).toBe('tried');
    expect(justiceCase.status).toBe('convicted');
    expect(justiceCase.sentenceYears).toBe(1);
    expect(ruling.inbox?.title).toContain('Ruling');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'law', kind: 'rule_case', ok: true });
    expect(actionInbox(g.sim).at(-1)?.system).toBe('law');
  });

  it('will not let a judge sit on their own case', () => {
    const g = judgeGame('judge-own');
    const { courtCase } = caseWithRecord(g);
    expect(benchOffers(g.sim)).not.toContain(courtCase);
    expect(ruleCase(g.sim, courtCase.id, 'not_guilty').outcome?.outcome).toBe('own_case');
  });

  it('refuses a sentence above the country-era limit and sentences on acquittal', () => {
    const g = judgeGame('judge-limits');
    const s = g.state;
    const { courtCase } = caseWithRecord(g, ['npc_other']);
    const tooLong = ruleCase(g.sim, courtCase.id, 'guilty', benchLimitWeeks(g.sim, courtCase.court) + 1);
    expect(tooLong.outcome?.ok).toBe(false);
    expect(tooLong.outcome?.outcome).toBe('sentence_above_limit');
    expect(courtCase.judgeId).toBeUndefined();
    expect(tooLong.inbox).toBeDefined();

    const noSentence = ruleCase(g.sim, courtCase.id, 'not_guilty', 4);
    expect(noSentence.outcome?.ok).toBe(false);
    expect(noSentence.outcome?.outcome).toBe('no_sentence_on_acquittal');

    s.law!.rank = 2;
    const notJudge = ruleCase(g.sim, courtCase.id, 'guilty', 4);
    expect(notJudge.outcome?.ok).toBe(false);
    expect(notJudge.outcome?.outcome).toBe('not_a_judge');
    expect(benchOffers(g.sim)).toHaveLength(0);
  });

  it('allows an appeal that changes the verdict and the linked record', () => {
    const g = judgeGame('judge-appeal');
    const s = g.state;
    const { courtCase, justiceCase } = caseWithRecord(g, ['npc_other']);
    expect(ruleCase(g.sim, courtCase.id, 'guilty', 10).outcome?.ok).toBe(true);
    const beforeRep = s.law!.reputation;
    vi.spyOn(g.sim.rng.legal, 'next').mockReturnValue(0);
    const appeal = appealCase(g.sim, courtCase.id, 'conviction');
    expect(appeal.outcome?.ok).toBe(true);
    expect(appeal.outcome?.outcome).toBe('appeal_allowed');
    expect(courtCase.verdict).toBe('not_guilty');
    expect(courtCase.status).toBe('closed');
    expect(courtCase.ruling).toContain('quashed');
    expect(courtCase.ruling).toContain('not guilty');
    expect(justiceCase.status).toBe('acquitted');
    expect(s.law!.reputation).toBeLessThan(beforeRep);
    expect(appeal.inbox?.title).toContain('Appeal allowed');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'law', kind: 'appeal_case', ok: true });
  });
});
