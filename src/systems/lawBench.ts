/**
 * Judges rule (A-WS-05): a judge hears a CourtCase from the incident pool, imposes a sentence inside the court's
 * country/era limit, changes the defendant's record (linked JusticeCase and flags), and the ruling can be appealed.
 * Every action resolves through the shared flow and files an Inbox entry.
 */
import { registerActionHandler, resolveAction, type ActionHandler } from '../engine/actions';
import { log } from '../engine/events';
import { setCaseStatus } from '../engine/justiceLedger';
import type { Sim } from '../engine/sim';
import type { GameState } from '../engine/state';
import type { ActionOutcome } from '../contracts/actions';
import type { CourtCase } from '../contracts/incidents';
import { byRegion } from '../world/countries';
import { evidenceStrength } from './investigation';
import { lawOf, sentenceText } from './law';
import { GRAVEST, stepOf } from './lawLadder';

export const RULING_ACTION = 'rule_case';
export const APPEAL_ACTION = 'appeal_case';

export type BenchVerdict = 'guilty' | 'not_guilty' | 'dismissed' | 'settled';
export type AppealGrounds = 'conviction' | 'sentence' | 'procedure';

const SENTENCE_LIMIT_WEEKS: Record<CourtCase['court'], number> = {
  magistrates: 26,
  crown: 104,
  high: 208,
  appeal: 208,
  supreme: 208,
  military: 104,
  international: 208,
};

/** Maximum sentence (weeks) for a court in the player's country and era, before appeal. */
export function benchLimitWeeks(sim: Sim, court: CourtCase['court'], severity = 3): number {
  // A killing can take the rest of a life, and the gravest robberies and frauds most of one.
  const base = severity >= 5 ? 1300 : severity === 4 ? 620 : SENTENCE_LIMIT_WEEKS[court] ?? 104;
  return byRegion(sim.state.region, {
    uk: base,
    us: court === 'magistrates' ? 52 : Math.round(base * 1.5),
    de: court === 'magistrates' ? 52 : Math.round(base * 1.25),
  });
}

function isJudge(sim: Sim): boolean {
  const law = lawOf(sim);
  return Boolean(law && law.active && !law.disbarred && law.rank >= 3);
}

function isPlayerId(s: GameState, id: string): boolean {
  return id === s.player.id || id === 'player';
}

/** Open cases waiting for a judge. */
export function benchOffers(sim: Sim): CourtCase[] {
  if (!isJudge(sim)) return [];
  const gravest = GRAVEST[stepOf(lawOf(sim)!)]!;
  return (sim.state.courtCases ?? []).filter(
    (item) => !item.judgeId && !item.defendantIds.some((id) => isPlayerId(sim.state, id)) && (item.status === 'filed' || item.status === 'pre_trial' || item.status === 'trial') && (sim.state.incidents?.find((i) => i.id === item.incidentId)?.severity ?? 1) <= gravest,
  );
}

function refuse(outcome: string, text: string): ActionOutcome {
  return {
    ok: false,
    outcome,
    text,
    inbox: { title: 'Ruling refused', text, tone: 'warning', importance: 2 },
    tags: ['refused'],
  };
}

function recordVerdict(sim: Sim, courtCase: CourtCase, verdict: BenchVerdict, sentenceWeeks?: number): void {
  const s = sim.state;
  const incident = s.incidents?.find((item) => item.id === courtCase.incidentId);
  if (incident) incident.status = 'tried';
  const guilty = verdict === 'guilty';
  if (courtCase.justiceCaseId) {
    setCaseStatus(sim, courtCase.justiceCaseId, guilty ? 'convicted' : 'acquitted', guilty && sentenceWeeks ? { sentenceYears: sentenceWeeks / 52 } : undefined);
  }
}

const ruleCaseHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const law = lawOf(sim);
  const courtCaseId = String(request.inputs.courtCaseId ?? '');
  const verdict = String(request.inputs.verdict ?? '') as BenchVerdict;
  const sentenceInput = request.inputs.sentenceWeeks;
  if (!law || !law.active) return refuse('not_in_practice', 'You do not hold a judicial office.');
  if (law.disbarred) return refuse('disbarred', 'You are struck off and cannot sit on the bench.');
  if (law.rank < 3) return refuse('not_a_judge', 'Only a judge may rule on a case.');
  const courtCase = s.courtCases?.find((item) => item.id === courtCaseId);
  if (!courtCase) return refuse('missing_case', 'No such case.');
  if (courtCase.defendantIds.some((id) => isPlayerId(s, id))) return refuse('own_case', 'Nobody sits on their own case.');
  if (courtCase.judgeId) return refuse('already_ruled', 'That case already has a judge.');
  if (courtCase.status !== 'filed' && courtCase.status !== 'pre_trial' && courtCase.status !== 'trial') {
    return refuse('closed_case', 'That case is no longer open for a ruling.');
  }
  if (!['guilty', 'not_guilty', 'dismissed', 'settled'].includes(verdict)) return refuse('bad_verdict', 'Choose a valid verdict.');
  const incident = s.incidents?.find((item) => item.id === courtCase.incidentId);
  if (!incident) return refuse('no_incident', 'A ruling needs a modelled incident.');
  let sentenceWeeks: number | undefined;
  if (verdict === 'guilty') {
    const raw = Number(sentenceInput ?? 0);
    if (!Number.isFinite(raw) || raw <= 0) return refuse('sentence_required', 'A conviction needs a sentence in weeks.');
    sentenceWeeks = Math.round(raw);
    const limit = benchLimitWeeks(sim, courtCase.court, incident.severity);
    if (sentenceWeeks > limit) {
      return refuse('sentence_above_limit', `A ${courtCase.court} court can impose at most ${limit} weeks for this offence in this era.`);
    }
  } else if (sentenceInput !== undefined && Number(sentenceInput) > 0) {
    return refuse('no_sentence_on_acquittal', 'There is no sentence when the defendant is not convicted.');
  }
  courtCase.judgeId = s.player.id;
  courtCase.verdict = verdict;
  courtCase.status = 'verdict';
  const charge = courtCase.charges[0] ?? incident.kind.replace(/_/g, ' ');
  courtCase.ruling =
    verdict === 'guilty'
      ? `Convicted of ${charge}; sentenced to ${sentenceText(sentenceWeeks!)}.`
      : verdict === 'not_guilty'
        ? `Acquitted of ${charge} and discharged.`
        : verdict === 'dismissed'
          ? `Case dismissed: ${charge}.`
          : `Settled before the court on ${charge}.`;
  recordVerdict(sim, courtCase, verdict, sentenceWeeks);
  // A ruling that flies in the face of the evidence is talked about; an ordinary one is only noticed.
  const proof = evidenceStrength(incident);
  const perverse = (verdict === 'guilty' && proof < 45) || (verdict !== 'guilty' && verdict !== 'settled' && proof > 95);
  law.reputation = Math.max(0, Math.min(100, law.reputation + (perverse ? -4 : 1)));
  const text = `You rule on ${charge}: ${courtCase.ruling}`;
  log(sim, { kind: 'milestone', title: `Ruling: ${charge}`, text, significance: 4, eventId: 'law_bench_ruling' });
  return {
    ok: true,
    outcome: `ruled_${verdict}`,
    text,
    inbox: { title: `Ruling: ${charge}`, text, tone: verdict === 'guilty' ? 'warning' : 'neutral', importance: 4 },
    refs: { caseIds: [courtCase.id], incidentIds: [incident.id], ...(courtCase.justiceCaseId ? {} : { npcIds: [] }) },
    tags: ['law', 'judge', 'ruling', verdict],
    data: { courtCaseId: courtCase.id, verdict, ...(sentenceWeeks !== undefined ? { sentenceWeeks } : {}) },
  };
};

const appealHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const law = lawOf(sim);
  const courtCaseId = String(request.inputs.courtCaseId ?? '');
  const grounds = (['conviction', 'sentence', 'procedure'].includes(String(request.inputs.grounds)) ? String(request.inputs.grounds) : 'conviction') as AppealGrounds;
  const courtCase = s.courtCases?.find((item) => item.id === courtCaseId);
  if (!courtCase) return refuse('missing_case', 'No such case.');
  if (courtCase.status !== 'verdict' || !courtCase.verdict) return refuse('not_appealable', 'Only a ruling waiting to become final can be appealed.');
  if (courtCase.court === 'supreme') return refuse('no_further_appeal', 'There is no further appeal from the supreme court.');
  const incident = s.incidents?.find((item) => item.id === courtCase.incidentId);
  const originalJudge = courtCase.judgeId;
  const judgeIsPlayer = Boolean(originalJudge && isPlayerId(s, originalJudge));
  const chance = grounds === 'sentence' ? 0.45 : grounds === 'procedure' ? 0.38 : 0.32;
  const allowed = sim.rng.legal.next() < chance;
  const previousVerdict = courtCase.verdict;
  let newVerdict: CourtCase['verdict'] = previousVerdict;
  const charge = courtCase.charges[0] ?? incident?.kind.replace(/_/g, ' ') ?? 'the charge';
  if (allowed) {
    if (grounds === 'sentence' && previousVerdict === 'guilty') {
      courtCase.ruling = `${courtCase.ruling ?? ''} On appeal: sentence reduced.`.trim();
      if (courtCase.justiceCaseId) setCaseStatus(sim, courtCase.justiceCaseId, 'convicted');
    } else {
      newVerdict = previousVerdict === 'guilty' ? 'not_guilty' : previousVerdict === 'not_guilty' ? 'guilty' : 'dismissed';
      courtCase.verdict = newVerdict;
      courtCase.ruling = `${courtCase.ruling ?? ''} On appeal: ${previousVerdict === 'guilty' ? 'conviction quashed' : 'appeal allowed'}; ${newVerdict.replace(/_/g, ' ')}.`.trim();
      if (courtCase.justiceCaseId) setCaseStatus(sim, courtCase.justiceCaseId, newVerdict === 'guilty' ? 'convicted' : 'acquitted');
      if (incident) incident.status = 'tried';
    }
  } else {
    courtCase.ruling = `${courtCase.ruling ?? ''} On appeal: ${previousVerdict.replace(/_/g, ' ')} upheld.`.trim();
  }
  courtCase.status = 'closed';
  if (law && judgeIsPlayer) {
    law.reputation = Math.max(0, Math.min(100, law.reputation + (allowed ? -8 : 2)));
  }
  const text = allowed
    ? `The appeal succeeds on ${grounds}: ${courtCase.ruling}`
    : `The appeal is dismissed on ${grounds}: ${courtCase.ruling}`;
  log(sim, {
    kind: 'milestone',
    title: `Appeal ${allowed ? 'allowed' : 'dismissed'}: ${charge}`,
    text,
    significance: 4,
    eventId: 'law_appeal',
  });
  return {
    ok: true,
    outcome: allowed ? 'appeal_allowed' : 'appeal_dismissed',
    text,
    inbox: { title: `Appeal ${allowed ? 'allowed' : 'dismissed'}: ${charge}`, text, tone: allowed === (previousVerdict === 'guilty') ? 'good' : 'warning', importance: 4 },
    refs: { caseIds: [courtCase.id], ...(incident ? { incidentIds: [incident.id] } : {}) },
    tags: ['law', 'appeal', allowed ? 'allowed' : 'dismissed', grounds],
    data: { courtCaseId: courtCase.id, allowed, verdict: newVerdict ?? previousVerdict },
  };
};

registerActionHandler('law', RULING_ACTION, ruleCaseHandler);
registerActionHandler('law', APPEAL_ACTION, appealHandler);

/** A judge rules on a case through the shared flow. */
export function ruleCase(sim: Sim, courtCaseId: string, verdict: BenchVerdict, sentenceWeeks?: number) {
  return resolveAction(sim, {
    system: 'law',
    kind: RULING_ACTION,
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { courtCaseId, verdict, ...(sentenceWeeks !== undefined ? { sentenceWeeks } : {}) },
    stream: 'legal',
    refs: { caseIds: [courtCaseId] },
  });
}

/** Appeal a ruling through the shared flow. */
export function appealCase(sim: Sim, courtCaseId: string, grounds: AppealGrounds = 'conviction') {
  return resolveAction(sim, {
    system: 'law',
    kind: APPEAL_ACTION,
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { courtCaseId, grounds },
    stream: 'legal',
    refs: { caseIds: [courtCaseId] },
  });
}

/** Two months on, some of the people you ruled against ask a higher court to look again. The rest become final. */
export function benchMonthly(sim: Sim): void {
  if (!isJudge(sim)) return;
  for (const c of sim.state.courtCases ?? []) {
    if (c.status !== 'verdict' || c.judgeId !== sim.state.player.id || sim.state.day - c.filedDay < 60) continue;
    if (c.verdict === 'guilty' && sim.rng.legal.chance(0.3)) appealCase(sim, c.id, sim.rng.legal.chance(0.6) ? 'sentence' : 'conviction');
    else c.status = 'closed';
  }
}
