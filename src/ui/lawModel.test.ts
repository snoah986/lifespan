import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { modelMugging, tickIncidentInvestigations } from '../systems/investigation';
import { startLawCareer } from '../systems/law';
import { chooseDefence, resolveTakenCase, takeCase } from '../systems/lawLadder';
import { chooseTactic } from '../systems/law';
import { LawPanel } from './LawPanel';
import {
  activeCaseView,
  caseEvidenceWord,
  courtWord,
  evidenceWord,
  offerGroups,
  sideWord,
  verdictWord,
} from './lawModel';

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

describe('law screen model (B-WS-02)', () => {
  it('uses plain words for courts, sides, evidence and verdicts', () => {
    expect(courtWord('crown')).toBe('Crown court');
    expect(courtWord('magistrates')).toBe("Magistrates' court");
    expect(sideWord('prosecution')).toBe('Prosecution');
    expect(sideWord('defence')).toBe('Defence');
    expect(evidenceWord(3)).toBe('Strong');
    expect(evidenceWord(1)).toBe('Thin');
    expect(caseEvidenceWord(80)).toBe('Strong evidence');
    expect(caseEvidenceWord(10)).toBe('Thin evidence');
    expect(verdictWord('not_guilty')).toBe('Not guilty');
    expect(verdictWord(undefined)).toBe('Not decided');
  });

  it('shows briefs on offer from reported incidents, then the case file on the desk', () => {
    const g = adult('law-screen-offers');
    const s = g.state;
    expect(startLawCareer(g.sim).ok).toBe(true);
    const first = modelMugging(g.sim, { offenderIds: ['npc_other'] });
    tickIncidentInvestigations(g.sim);
    const courtCase = s.courtCases!.find((item) => item.incidentId === first.id)!;
    const groups = offerGroups(g.sim);
    const group = groups.find((entry) => entry.courtCaseId === courtCase.id)!;
    expect(group).toBeDefined();
    expect(group.accusedPlayer).toBe(false);
    expect(group.options.map((option) => option.actionWord).sort()).toEqual(['Defend', 'Prosecute']);
    expect(group.court).toBe("Magistrates' court");
    expect(group.evidence).toMatch(/evidence$/);

    const briefHtml = renderToStaticMarkup(createElement(LawPanel, { game: g, onChange: () => {} }));
    expect(briefHtml).toContain('Take a case');
    expect(briefHtml).toContain('Prosecute');
    expect(briefHtml).toContain('Defend');
    expect(briefHtml).not.toContain('not_guilty');

    expect(takeCase(g.sim, courtCase.id, 'prosecution').outcome?.ok).toBe(true);
    const view = activeCaseView(g.sim)!;
    expect(view.side).toBe('Prosecution');
    expect(view.closed).toBe(false);
    expect(view.evidence.length).toBeGreaterThan(0);
    expect(view.evidence[0]!.strength).toMatch(/Strong|Useful|Thin/);
    expect(view.canResolve).toBe(false);
    expect(view.resolveReason).toBe('Choose a tactic first.');

    const deskHtml = renderToStaticMarkup(createElement(LawPanel, { game: g, onChange: () => {} }));
    expect(deskHtml).toContain('The case file');
    expect(deskHtml).toContain('Courtroom');
    expect(deskHtml).toContain('Charge');
    expect(deskHtml).toContain('Resolve the case');

    expect(chooseTactic(g.sim, 'settle').ok).toBe(true);
    const verdict = resolveTakenCase(g.sim);
    expect(verdict.outcome?.ok).toBe(true);
    const closed = activeCaseView(g.sim)!;
    expect(closed.closed).toBe(true);
    expect(closed.verdict).toBeDefined();
    expect(closed.ruling).toBeDefined();
    const closedHtml = renderToStaticMarkup(createElement(LawPanel, { game: g, onChange: () => {} }));
    expect(closedHtml).toContain('File it away');
    expect(closedHtml).not.toContain('not_guilty');
  });

  it('gives an accused lawyer the defend-yourself and hire-counsel choice', () => {
    const g = adult('law-screen-accused');
    const s = g.state;
    expect(startLawCareer(g.sim).ok).toBe(true);
    const incident = modelMugging(g.sim);
    tickIncidentInvestigations(g.sim);
    const courtCase = s.courtCases!.find((item) => item.incidentId === incident.id)!;
    expect(courtCase.defendantIds).toContain(s.player.id);
    const group = offerGroups(g.sim).find((entry) => entry.courtCaseId === courtCase.id)!;
    expect(group.accusedPlayer).toBe(true);
    expect(group.options.map((option) => option.actionWord).sort()).toEqual(['Defend yourself', 'Hire counsel']);
    expect(group.options.find((option) => option.mode === 'hire')!.fee).toContain('Costs');

    const html = renderToStaticMarkup(createElement(LawPanel, { game: g, onChange: () => {} }));
    expect(html).toContain('You are the accused');
    expect(html).toContain('Defend yourself');
    expect(html).toContain('Hire counsel');

    const self = chooseDefence(g.sim, courtCase.id, 'self');
    expect(self.outcome?.ok).toBe(true);
    expect(courtCase.defenceId).toBe(s.player.id);
    expect(activeCaseView(g.sim)?.side).toBe('Defence');
    expect(offerGroups(g.sim).some((entry) => entry.courtCaseId === courtCase.id && entry.accusedPlayer)).toBe(false);
  });

  it('renders the not-in-practice gate and hides old raw status slugs', () => {
    const g = adult('law-screen-gate');
    const html = renderToStaticMarkup(createElement(LawPanel, { game: g, onChange: () => {} }));
    expect(html).toContain('Join a chambers');
    expect(html).not.toContain('not_guilty');
  });
});
