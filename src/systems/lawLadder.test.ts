import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { actionFlow, actionInbox } from '../engine/actions';
import { multiply } from '../engine/money';
import { modelMugging, tickIncidentInvestigations } from './investigation';
import { chooseTactic, clearLawCase, startLawCareer } from './law';
import { chooseDefence, lawCaseOffers, lawDefenceChoices, resolveTakenCase, takeCase } from './lawLadder';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.queue = [];
  return g;
}

describe('law ladder from the incident pool (A-WS-04)', () => {
  it('lets one lawyer prosecute a case and then defend the next', () => {
    const g = adult('law-ladder');
    const s = g.state;
    expect(startLawCareer(g.sim).ok).toBe(true);
    const first = modelMugging(g.sim, { offenderIds: ['npc_first'] });
    const second = modelMugging(g.sim, { offenderIds: ['npc_second'] });
    tickIncidentInvestigations(g.sim);
    const cases = s.courtCases ?? [];
    const prosecuted = cases.find((item) => item.incidentId === first.id)!;
    const defended = cases.find((item) => item.incidentId === second.id)!;
    expect(prosecuted).toBeDefined();
    expect(defended).toBeDefined();

    const offers = lawCaseOffers(g.sim);
    expect(offers.some((offer) => offer.courtCaseId === prosecuted.id && offer.side === 'prosecution' && offer.mode === 'counsel')).toBe(true);
    expect(offers.some((offer) => offer.courtCaseId === defended.id && offer.side === 'defence' && offer.mode === 'counsel')).toBe(true);

    const taken = takeCase(g.sim, prosecuted.id, 'prosecution');
    expect(taken.outcome?.ok).toBe(true);
    expect(taken.inbox?.title).toContain('Brief taken');
    expect(prosecuted.prosecutorId).toBe(s.player.id);
    expect(s.law?.activeCase?.side).toBe('prosecution');
    expect(s.law?.activeCase?.courtCaseId).toBe(prosecuted.id);
    expect(s.law?.activeCase?.incidentId).toBe(first.id);
    expect(s.law?.activeCase?.evidence).toHaveLength(4);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'law', kind: 'take_case', actor: { type: 'player' }, ok: true });

    expect(chooseTactic(g.sim, 'trial').ok).toBe(true);
    vi.spyOn(g.sim.rng.legal, 'next').mockReturnValue(0);
    const verdict = resolveTakenCase(g.sim);
    expect(verdict.outcome?.ok).toBe(true);
    expect(verdict.outcome?.outcome).toBe('verdict_guilty');
    expect(prosecuted.verdict).toBe('guilty');
    expect(prosecuted.status).toBe('closed');
    expect(prosecuted.ruling).toContain('Convicted');
    expect(first.status).toBe('tried');
    expect(verdict.inbox?.title).toContain('guilty');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'law', kind: 'resolve_case', ok: true });

    clearLawCase(g.sim);
    const takenDefence = takeCase(g.sim, defended.id, 'defence');
    expect(takenDefence.outcome?.ok).toBe(true);
    expect(takenDefence.inbox?.title).toContain('Brief taken');
    expect(defended.defenceId).toBe(s.player.id);
    expect(defended.prosecutorId).toBeUndefined();
    expect(s.law?.activeCase?.side).toBe('defence');
    expect(chooseTactic(g.sim, 'trial').ok).toBe(true);
    const verdictTwo = resolveTakenCase(g.sim);
    expect(verdictTwo.outcome?.outcome).toBe('verdict_not_guilty');
    expect(defended.verdict).toBe('not_guilty');
    expect(defended.ruling).toContain('Acquitted');
    expect(actionInbox(g.sim).filter((entry) => entry.system === 'law').length).toBeGreaterThanOrEqual(4);
  });

  it('offers an accused lawyer both options: defend yourself or hire counsel', () => {
    const g = adult('accused-lawyer');
    const s = g.state;
    expect(startLawCareer(g.sim).ok).toBe(true);
    const first = modelMugging(g.sim);
    tickIncidentInvestigations(g.sim);
    const selfCase = s.courtCases!.find((item) => item.incidentId === first.id)!;
    expect(selfCase.defendantIds).toContain(s.player.id);
    expect(lawCaseOffers(g.sim).filter((offer) => offer.courtCaseId === selfCase.id).map((offer) => offer.mode)).toEqual(['self', 'hire']);
    const choices = lawDefenceChoices(g.sim, selfCase.id);
    expect(choices.self).toBe(true);
    expect(choices.hire).toBe(true);

    const self = chooseDefence(g.sim, selfCase.id, 'self');
    expect(self.outcome?.ok).toBe(true);
    expect(self.outcome?.outcome).toBe('self_defence');
    expect(selfCase.defenceId).toBe(s.player.id);
    expect(selfCase.defenceId).toBe(selfCase.defendantIds[0]);
    expect(s.law?.activeCase?.side).toBe('defence');
    expect(self.inbox?.title).toContain('Defending yourself');

    clearLawCase(g.sim);
    const second = modelMugging(g.sim, { summary: 'A second mugging on the same street.' });
    tickIncidentInvestigations(g.sim);
    const hireCase = s.courtCases!.find((item) => item.incidentId === second.id)!;
    const before = s.player.money.units;
    const hired = chooseDefence(g.sim, hireCase.id, 'hire');
    expect(hired.outcome?.ok).toBe(true);
    expect(hired.outcome?.outcome).toBe('hired_counsel');
    expect(hireCase.defenceId).toBeDefined();
    expect(hireCase.defenceId).not.toBe(s.player.id);
    expect(s.npcs[hireCase.defenceId!]).toBeDefined();
    expect(s.player.money.units).toBeLessThan(before);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'law', kind: 'choose_defence', ok: true });
    expect(hired.inbox?.refs.npcIds).toContain(hireCase.defenceId);
  });

  it('refuses a brief when the desk is full or the lawyer is on the bench', () => {
    const g = adult('law-refusal');
    const s = g.state;
    startLawCareer(g.sim);
    const first = modelMugging(g.sim, { offenderIds: ['npc_one'] });
    const second = modelMugging(g.sim, { offenderIds: ['npc_two'] });
    tickIncidentInvestigations(g.sim);
    const one = s.courtCases!.find((item) => item.incidentId === first.id)!;
    const two = s.courtCases!.find((item) => item.incidentId === second.id)!;
    expect(takeCase(g.sim, one.id, 'prosecution').outcome?.ok).toBe(true);
    const full = takeCase(g.sim, two.id, 'defence');
    expect(full.outcome?.ok).toBe(false);
    expect(full.outcome?.outcome).toBe('desk_full');
    expect(full.inbox).toBeDefined();
    s.law!.activeCase = undefined;
    s.law!.rank = 3;
    const judge = takeCase(g.sim, two.id, 'defence');
    expect(judge.outcome?.ok).toBe(false);
    expect(judge.outcome?.outcome).toBe('judge_cannot_practice');
  });
});
