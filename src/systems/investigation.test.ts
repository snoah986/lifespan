import { recordCrimeCase } from '../engine/justiceLedger';
import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { actionFlow, actionInbox } from '../engine/actions';
import { multiply, zero } from '../engine/money';
import { runPathAction, tickPaths } from '../paths/paths';
import { bribeOfficial, politicsOf } from '../paths/politics';
import { tickFraud } from '../paths/fraud';
import { MIN_EVIDENCE_STRENGTH, modelMugging, tickIncidentInvestigations , chargeFor, incidentKindForCrime } from './investigation';

const content = loadContentDir('content');

function adult(seed: string, year = 1985): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(28 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.health = 90;
  g.state.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 1000);
  s.queue = [];
  return g;
}

describe('incidents to court cases (A-WS-03)', () => {
  it('turns a modelled mugging into a CourtCase with real evidence', () => {
    const g = adult('mugging-case');
    const incident = modelMugging(g.sim);
    expect(incident.status).toBe('reported');
    expect(incident.offenderIds).toContain(g.state.player.id);
    expect(incident.evidence.length).toBeGreaterThan(0);
    expect(incident.evidence.reduce((sum, entry) => sum + entry.strength, 0)).toBeGreaterThanOrEqual(MIN_EVIDENCE_STRENGTH);
    expect(incident.evidence.every((entry) => entry.id && entry.strength > 0)).toBe(true);

    tickIncidentInvestigations(g.sim);
    const courtCase = g.state.courtCases?.find((item) => item.incidentId === incident.id);
    expect(courtCase).toBeDefined();
    expect(courtCase!.charges).toEqual(['robbery']);
    expect(incident.kind).toBe('robbery');
    // A save from before robbery had its own kind still gets the right charge.
    expect(chargeFor({ ...incident, kind: 'violence' })).toBe('robbery');
    expect(chargeFor({ ...incident, kind: 'violence', actionId: 'direct' })).toBe('assault');
    expect([incidentKindForCrime('mugging'), incidentKindForCrime('armed_robbery'), incidentKindForCrime('burglary')]).toEqual(['robbery', 'robbery', 'theft']);
    expect(courtCase!.defendantIds).toEqual([g.state.player.id]);
    expect(courtCase!.status).toBe('filed');
    expect(courtCase!.court).toBe('magistrates');
    expect(incident.status).toBe('charged');
    expect(incident.caseId).toBe(courtCase!.id);
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({
      system: 'law',
      kind: 'investigate_incident',
      actor: { type: 'system', name: 'investigation' },
      origin: 'monthly_tick',
      ok: true,
      outcome: 'case_filed',
    });
    expect(actionInbox(g.sim).at(-1)).toMatchObject({ system: 'law', title: 'Case filed: robbery' });
  });

  it('does not file a case on weak evidence; it stays under investigation', () => {
    const g = adult('weak-evidence');
    const incident = modelMugging(g.sim);
    incident.evidence = [{ id: 'ev_weak', kind: 'report', strength: 5, heldBy: 'police', note: 'An anonymous call.' }];
    tickIncidentInvestigations(g.sim);
    expect(g.state.courtCases ?? []).toHaveLength(0);
    expect(incident.status).toBe('investigating');
  });

  it('a crime arrest emits an incident with evidence', () => {
    const g = adult('arrest-incident');
    runPathAction(g.sim, 'crime_join');
    const crime = g.state.player.paths.crime;
    crime.heat = 100;
    crime.rank = 3;
    recordCrimeCase(g.sim, { crimeType: 'burglary', forensicClues: ['trace evidence'] });
    let arrest;
    for (let i = 0; i < 200 && !arrest; i++) arrest = tickPaths(g.sim).find((card) => card.eventId === 'path_arrest');
    expect(arrest).toBeDefined();
    const incident = g.state.incidents?.find((item) => item.offenderIds.includes(g.state.player.id));
    expect(incident).toBeDefined();
    expect(incident!.evidence.length).toBeGreaterThan(0);
    expect(incident!.status).toBe('reported');
  });

  it('fraud and corruption emit incidents that investigations turn into linked cases', () => {
    const fraudGame = adult('fraud-incident', 2000);
    const s = fraudGame.state;
    s.schemes = [
      {
        id: 'scheme_test',
        kind: 'tax_grant',
        started: s.day,
        partners: [],
        playerCut: 1,
        take: zero(s.player.money.currency),
        heat: 85,
        status: 'running',
      },
    ];
    const fraudCard = tickFraud(fraudGame.sim);
    expect(fraudCard?.eventId).toBe('fraud_regulator');
    const fraudIncident = s.incidents?.find((item) => item.kind === 'fraud');
    expect(fraudIncident).toBeDefined();
    expect(fraudIncident!.evidence.length).toBeGreaterThan(0);
    tickIncidentInvestigations(fraudGame.sim);
    const fraudCase = s.courtCases?.find((item) => item.incidentId === fraudIncident!.id);
    expect(fraudCase).toBeDefined();
    expect(fraudCase!.justiceCaseId).toBe(s.schemes[0]!.caseId);
    expect(fraudCase!.charges).toContain('fraud');

    const corruptionGame = adult('corruption-incident', 2000);
    const p = politicsOf(corruptionGame.sim);
    p.office = { officeId: 'uk_defence', party: 'Labour', from: corruptionGame.state.day, portfolio: 'defence' };
    vi.spyOn(corruptionGame.sim.rng.political, 'chance').mockReturnValue(false);
    const result = bribeOfficial(corruptionGame.sim, 'judge');
    vi.restoreAllMocks();
    expect(result.ok).toBe(false);
    const corruptionIncident = corruptionGame.state.incidents?.find((item) => item.kind === 'corruption');
    expect(corruptionIncident).toBeDefined();
    expect(corruptionIncident!.evidence.some((entry) => entry.kind === 'document')).toBe(true);
    tickIncidentInvestigations(corruptionGame.sim);
    const corruptionCase = corruptionGame.state.courtCases?.find((item) => item.incidentId === corruptionIncident!.id);
    expect(corruptionCase).toBeDefined();
    expect(corruptionCase!.charges).toContain('corruption');
    expect(corruptionCase!.justiceCaseId).toBeDefined();
  });
});
