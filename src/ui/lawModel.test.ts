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
import { appealCase, ruleCase } from '../systems/lawBench';
import { recordCrimeCase } from '../engine/justiceLedger';
import { LawPanel } from './LawPanel';
import {
  BENCH_VERDICTS,
  activeCaseView,
  appealGrounds,
  appealView,
  benchView,
  caseEvidenceWord,
  courtWord,
  evidenceWord,
  offerGroups,
  sentenceWords,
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

  it('lets a judge rule from the bench and lets the ruling be appealed', () => {
    const g = adult('law-screen-bench');
    const s = g.state;
    expect(startLawCareer(g.sim).ok).toBe(true);
    s.law!.rank = 3;
    s.law!.reputation = 70;
    const justiceCase = recordCrimeCase(g.sim, { crimeType: 'mugging', perpetratorIds: ['npc_other'], forensicClues: ['witness'], witnessIds: [] });
    const incident = modelMugging(g.sim, { offenderIds: ['npc_other'] });
    tickIncidentInvestigations(g.sim);
    const courtCase = s.courtCases!.find((item) => item.incidentId === incident.id)!;
    courtCase.justiceCaseId = justiceCase.caseId;

    const bench = benchView(g.sim);
    const waiting = bench.find((item) => item.id === courtCase.id)!;
    expect(waiting).toBeDefined();
    expect(waiting.court).toBe("Magistrates' court");
    expect(waiting.sentenceLimitWords).toMatch(/week|year/);
    expect(waiting.summary.length).toBeGreaterThan(10);
    expect(BENCH_VERDICTS.map((option) => option.label)).toContain('Not guilty');
    expect(sentenceWords(12)).toBe('12 weeks');
    expect(sentenceWords(104)).toBe('2 years');

    const benchHtml = renderToStaticMarkup(createElement(LawPanel, { game: g, onChange: () => {} }));
    expect(benchHtml).toContain('On the bench');
    expect(benchHtml).toContain('Guilty');
    expect(benchHtml).toContain('Not guilty');
    expect(benchHtml).toContain('Dismiss the case');
    expect(benchHtml).not.toContain('not_guilty');

    const ruling = ruleCase(g.sim, courtCase.id, 'guilty', 12);
    expect(ruling.outcome?.ok).toBe(true);
    expect(courtCase.ruling).toContain('12 weeks');
    expect(benchView(g.sim).some((item) => item.id === courtCase.id)).toBe(false);

    const appeals = appealView(s);
    const open = appeals.find((item) => item.id === courtCase.id)!;
    expect(open.verdict).toBe('Guilty');
    expect(open.canAppeal).toBe(true);
    expect(open.grounds.map((ground) => ground.id)).toEqual(['conviction', 'sentence', 'procedure']);
    expect(appealGrounds('not_guilty').map((ground) => ground.id)).toEqual(['conviction', 'procedure']);

    const appealHtml = renderToStaticMarkup(createElement(LawPanel, { game: g, onChange: () => {} }));
    expect(appealHtml).toContain('Rulings open to appeal');
    expect(appealHtml).toContain('Appeal the sentence');

    const appeal = appealCase(g.sim, courtCase.id, 'sentence');
    expect(appeal.outcome?.ok).toBe(true);
    expect(courtCase.status).toBe('closed');
    expect(appealView(s).some((item) => item.id === courtCase.id)).toBe(false);
  });

  it('renders the not-in-practice gate and hides old raw status slugs', () => {
    const g = adult('law-screen-gate');
    const html = renderToStaticMarkup(createElement(LawPanel, { game: g, onChange: () => {} }));
    expect(html).toContain('Join a chambers');
    expect(html).not.toContain('not_guilty');
  });
});
