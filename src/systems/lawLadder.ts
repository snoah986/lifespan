/**
 * Law ladder (A-WS-04): prosecution and defence briefs come from the incident pool (CourtCases backed by incidents),
 * every brief resolves through the shared action flow and files an Inbox entry, and an accused lawyer chooses to
 * defend themselves or hire counsel. Judges (A-WS-05) sit above the practising ranks and do not take briefs.
 */
import { registerActionHandler, resolveAction, type ActionHandler, type ActionResolution } from '../engine/actions';
import { log } from '../engine/events';
import { setCaseStatus } from '../engine/justiceLedger';
import { money } from '../engine/money';
import { addMoney, clamp, createNpc, newId, type Sim } from '../engine/sim';
import type { GameState, LegalCase, LegalCaseKind } from '../engine/state';
import type { ActionOutcome } from '../contracts/actions';
import type { CourtCase, Incident, IncidentKind } from '../contracts/incidents';
import { byRegion } from '../world/countries';
import { lawOf, resolveLawCase } from './law';

export type LawSide = 'prosecution' | 'defence';
export type DefenceChoice = 'self' | 'hire';

/** Cost of hiring counsel, in weeks of average earnings. */
export const HIRE_COUNSEL_WEEKS = 1.5;

export interface CaseOffer {
  id: string;
  courtCaseId: string;
  incidentId: string;
  side: LawSide;
  mode: 'counsel' | 'self' | 'hire';
  kind: LegalCaseKind;
  title: string;
  charge: string;
  court: CourtCase['court'];
  stake: LegalCase['stake'];
  feeWeeks: number;
  evidenceStrength: number;
  defendantIds: string[];
  label: string;
}

function weeksMoney(sim: Sim, weeks: number) {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  return money(sim.state.player.money.currency, BigInt(Math.round(Number(awe.units) * weeks)));
}

function spend(sim: Sim, weeks: number): boolean {
  const cost = weeksMoney(sim, weeks);
  if (sim.state.player.money.units < cost.units) return false;
  addMoney(sim, { ...cost, units: -cost.units });
  return true;
}

function isPlayerId(s: GameState, id: string): boolean {
  return id === s.player.id || id === 'player';
}

function isAccused(s: GameState, courtCase: CourtCase): boolean {
  return courtCase.defendantIds.some((id) => isPlayerId(s, id));
}

function legalKindForIncident(kind: IncidentKind): LegalCaseKind {
  if (kind === 'business_misconduct') return 'corporate';
  if (kind === 'negligence') return 'civil';
  if (kind === 'corruption' || kind === 'electoral_fraud' || kind === 'abuse_of_power') return 'political';
  return 'criminal';
}

function stakeForCourt(court: CourtCase['court']): LegalCase['stake'] {
  if (court === 'magistrates') return 'small';
  if (court === 'crown' || court === 'military') return 'major';
  return 'high';
}

function feeWeeksFor(court: CourtCase['court'], side: LawSide): number {
  if (side === 'prosecution') return court === 'magistrates' ? 0.6 : court === 'crown' ? 1.4 : 2.4;
  return court === 'magistrates' ? 0.8 : court === 'crown' ? 1.8 : 2.8;
}

function personName(s: GameState, id: string): string {
  if (isPlayerId(s, id)) return `${s.player.firstName} ${s.player.surname}`;
  const npc = s.npcs[id];
  return npc ? `${npc.firstName} ${npc.surname}` : 'a defendant';
}

function chargeOf(courtCase: CourtCase, incident: Incident): string {
  return courtCase.charges[0] ?? incident.kind.replace(/_/g, ' ');
}

/** Build the desk case file from a real CourtCase and its incident. Cases never appear without an incident. */
function buildCaseFile(sim: Sim, courtCase: CourtCase, incident: Incident, side: LawSide): LegalCase {
  const s = sim.state;
  const charge = chargeOf(courtCase, incident);
  const defendantId = courtCase.defendantIds[0] ?? '';
  const defendant = personName(s, defendantId);
  const evidence = incident.evidence.slice(0, 4).map((entry) => ({
    id: entry.id,
    label: entry.note || `${entry.kind} evidence`,
    strength: clamp(Math.round(entry.strength / 30), 1, 3),
    found: true,
  }));
  const fillers = [`The charge sheet: ${charge}`, 'The defence statement', 'The court file'];
  for (const label of fillers) {
    if (evidence.length >= 4) break;
    evidence.push({ id: newId(sim, 'lev'), label, strength: 1, found: true });
  }
  const feeWeeks = feeWeeksFor(courtCase.court, side);
  return {
    id: newId(sim, 'casefile'),
    title: `${charge.replace(/^./, (ch) => ch.toUpperCase())}: the case`,
    client: side === 'prosecution' ? byRegion(s.region, { uk: 'The Crown', us: 'The People', de: 'The State' }) : defendant,
    ...(side === 'defence' && !isPlayerId(s, defendantId) ? { clientNpcId: defendantId } : {}),
    kind: legalKindForIncident(incident.kind),
    charge,
    stake: stakeForCourt(courtCase.court),
    evidence,
    reviewed: [],
    fee: weeksMoney(sim, feeWeeks),
    stage: 'review',
    openedDay: s.day,
    side,
    courtCaseId: courtCase.id,
    incidentId: incident.id,
  };
}

/** Open briefs that come from modelled incidents and CourtCases. */
export function lawCaseOffers(sim: Sim): CaseOffer[] {
  const s = sim.state;
  const offers: CaseOffer[] = [];
  for (const courtCase of s.courtCases ?? []) {
    if (courtCase.status !== 'filed' && courtCase.status !== 'pre_trial') continue;
    const incident = s.incidents?.find((item) => item.id === courtCase.incidentId);
    if (!incident) continue;
    const charge = chargeOf(courtCase, incident);
    const accused = isAccused(s, courtCase);
    const base = {
      courtCaseId: courtCase.id,
      incidentId: incident.id,
      kind: legalKindForIncident(incident.kind),
      title: `${charge.replace(/^./, (ch) => ch.toUpperCase())}: the case`,
      charge,
      court: courtCase.court,
      stake: stakeForCourt(courtCase.court),
      evidenceStrength: incident.evidence.reduce((sum, entry) => sum + entry.strength, 0),
      defendantIds: courtCase.defendantIds,
    };
    if (accused) {
      if (courtCase.defenceId) continue;
      offers.push({ ...base, id: `${courtCase.id}:self`, side: 'defence', mode: 'self', feeWeeks: 0, label: `Defend yourself: ${charge}` });
      offers.push({
        ...base,
        id: `${courtCase.id}:hire`,
        side: 'defence',
        mode: 'hire',
        feeWeeks: HIRE_COUNSEL_WEEKS,
        label: `Hire counsel: ${charge}`,
      });
      continue;
    }
    if (!courtCase.prosecutorId) {
      offers.push({
        ...base,
        id: `${courtCase.id}:prosecution`,
        side: 'prosecution',
        mode: 'counsel',
        feeWeeks: feeWeeksFor(courtCase.court, 'prosecution'),
        label: `Prosecute: ${charge}`,
      });
    }
    if (!courtCase.defenceId) {
      offers.push({
        ...base,
        id: `${courtCase.id}:defence`,
        side: 'defence',
        mode: 'counsel',
        feeWeeks: feeWeeksFor(courtCase.court, 'defence'),
        label: `Defend: ${charge}`,
      });
    }
  }
  return offers;
}

export function lawDefenceChoices(sim: Sim, courtCaseId: string): { self: boolean; hire: boolean; hireCostWeeks: number; reason?: string } {
  const s = sim.state;
  const law = lawOf(sim);
  const courtCase = s.courtCases?.find((item) => item.id === courtCaseId);
  const hireCostWeeks = HIRE_COUNSEL_WEEKS;
  if (!law || !law.active) return { self: false, hire: false, hireCostWeeks, reason: 'You are not in practice.' };
  if (!courtCase) return { self: false, hire: false, hireCostWeeks, reason: 'No such case.' };
  if (!isAccused(s, courtCase)) return { self: false, hire: false, hireCostWeeks, reason: 'You are not the accused.' };
  if (courtCase.defenceId) return { self: false, hire: false, hireCostWeeks, reason: 'Defence counsel is already instructed.' };
  if (courtCase.status !== 'filed' && courtCase.status !== 'pre_trial' && courtCase.status !== 'trial') {
    return { self: false, hire: false, hireCostWeeks, reason: 'The case is closed.' };
  }
  const incident = s.incidents?.find((item) => item.id === courtCase.incidentId);
  if (!incident) return { self: false, hire: false, hireCostWeeks, reason: 'The case has no modelled incident.' };
  return { self: true, hire: s.player.money.units >= weeksMoney(sim, hireCostWeeks).units, hireCostWeeks };
}

function refuse(outcome: string, text: string) {
  return {
    ok: false,
    outcome,
    text,
    inbox: { title: 'Brief refused', text, tone: 'warning' as const, importance: 2 },
    tags: ['refused'],
  };
}

const takeCaseHandler: ActionHandler = (sim, request) => {
  const s = sim.state;
  const law = lawOf(sim);
  const courtCaseId = String(request.inputs.courtCaseId ?? '');
  const side: LawSide = request.inputs.side === 'prosecution' ? 'prosecution' : 'defence';
  if (!law || !law.active) return refuse('not_in_practice', 'You are not in practice.');
  if (law.disbarred) return refuse('disbarred', 'You are struck off and cannot take a brief.');
  if (law.rank >= 3) return refuse('judge_cannot_practice', 'A judge does not appear as counsel.');
  if (law.activeCase && law.activeCase.stage === 'review') return refuse('desk_full', 'Finish the case on your desk first.');
  const courtCase = s.courtCases?.find((item) => item.id === courtCaseId);
  if (!courtCase) return refuse('missing_case', 'No such case.');
  if (courtCase.status !== 'filed' && courtCase.status !== 'pre_trial') return refuse('closed_case', 'That case is no longer open.');
  if (isAccused(s, courtCase)) return refuse('own_case', 'You are the accused. Choose to defend yourself or hire counsel instead.');
  const incident = s.incidents?.find((item) => item.id === courtCase.incidentId);
  if (!incident) return refuse('no_incident', 'A case needs a modelled incident.');
  if (side === 'prosecution' && courtCase.prosecutorId) return refuse('slot_taken', 'Another prosecutor already has that brief.');
  if (side === 'defence' && courtCase.defenceId) return refuse('slot_taken', 'Another lawyer already acts for the defence.');
  const legalCase = buildCaseFile(sim, courtCase, incident, side);
  law.activeCase = legalCase;
  if (side === 'prosecution') courtCase.prosecutorId = s.player.id;
  else courtCase.defenceId = s.player.id;
  if (courtCase.status === 'filed') courtCase.status = 'pre_trial';
  const text =
    side === 'prosecution'
      ? `You take the prosecution brief: ${legalCase.charge}. The file comes from an investigated incident.`
      : `You take the defence brief: ${legalCase.charge}, acting for ${legalCase.client}.`;
  log(sim, { kind: 'milestone', title: `Brief taken: ${legalCase.charge}`, text, significance: 3, eventId: 'law_case_taken' });
  return {
    ok: true,
    outcome: 'case_taken',
    text,
    inbox: { title: `Brief taken: ${legalCase.charge}`, text, tone: 'neutral', importance: 3 },
    refs: { caseIds: [courtCase.id], incidentIds: [incident.id] },
    tags: ['law', side, 'case_taken'],
    data: { courtCaseId: courtCase.id, side },
  };
};

const resolveCaseHandler: ActionHandler = (sim) => {
  const s = sim.state;
  const law = lawOf(sim);
  const activeBefore = law?.activeCase;
  const resolved = resolveLawCase(sim);
  if (!resolved.ok) return refuse('cannot_resolve', resolved.text);
  const courtCase = activeBefore?.courtCaseId ? s.courtCases?.find((item) => item.id === activeBefore.courtCaseId) : undefined;
  let verdict: NonNullable<CourtCase['verdict']> | undefined;
  let title = 'Case closed';
  let text = resolved.text;
  if (activeBefore && courtCase) {
    const side = activeBefore.side ?? 'defence';
    const won = activeBefore.result === 'won';
    verdict =
      activeBefore.result === 'settled'
        ? 'settled'
        : activeBefore.result === 'plea'
          ? 'plea'
          : side === 'prosecution'
            ? won
              ? 'guilty'
              : 'not_guilty'
            : won
              ? 'not_guilty'
              : 'guilty';
    courtCase.verdict = verdict;
    courtCase.status = 'closed';
    const charge = activeBefore.charge;
    courtCase.ruling =
      verdict === 'guilty'
        ? `Convicted of ${charge}; sentence to be set.`
        : verdict === 'not_guilty'
          ? `Acquitted of ${charge}.`
          : verdict === 'settled'
            ? `Settled before judgment on ${charge}.`
            : `Plea entered on ${charge}.`;
    const incident = s.incidents?.find((item) => item.id === courtCase.incidentId);
    if (incident) incident.status = 'tried';
    if (courtCase.justiceCaseId) setCaseStatus(sim, courtCase.justiceCaseId, verdict === 'guilty' ? 'convicted' : 'acquitted');
    title = `${charge}: ${verdict.replace(/_/g, ' ')}`;
    text = `${resolved.text} Ruling: ${courtCase.ruling}`;
  }
  return {
    ok: true,
    outcome: verdict ? `verdict_${verdict}` : 'case_resolved',
    text,
    inbox: {
      title,
      text,
      tone: activeBefore?.result === 'lost' ? 'bad' : activeBefore?.result === 'won' ? 'good' : 'neutral',
      importance: 4,
    },
    refs: {
      caseIds: activeBefore?.courtCaseId ? [activeBefore.courtCaseId] : [],
      incidentIds: activeBefore?.incidentId ? [activeBefore.incidentId] : [],
    },
    tags: ['law', 'verdict', ...(verdict ? [verdict] : []), ...resolved.tags],
  };
};

const chooseDefenceHandler: ActionHandler = (sim, request): ActionOutcome => {
  const s = sim.state;
  const law = lawOf(sim);
  const courtCaseId = String(request.inputs.courtCaseId ?? '');
  const choice: DefenceChoice = request.inputs.choice === 'hire' ? 'hire' : 'self';
  const courtCase = s.courtCases?.find((item) => item.id === courtCaseId);
  if (!law || !law.active) return refuse('not_in_practice', 'You are not in practice.');
  if (law.disbarred) return refuse('disbarred', 'You are struck off.');
  if (!courtCase) return refuse('missing_case', 'No such case.');
  if (!isAccused(s, courtCase)) return refuse('not_accused', 'You are not the accused in that case.');
  if (courtCase.defenceId) return refuse('defence_set', 'Defence counsel is already instructed.');
  if (courtCase.status !== 'filed' && courtCase.status !== 'pre_trial' && courtCase.status !== 'trial') {
    return refuse('closed_case', 'That case is closed.');
  }
  const incident = s.incidents?.find((item) => item.id === courtCase.incidentId);
  if (!incident) return refuse('no_incident', 'A case needs a modelled incident.');
  if (choice === 'self') {
    courtCase.defenceId = s.player.id;
    if (courtCase.status === 'filed') courtCase.status = 'pre_trial';
    const legalCase = buildCaseFile(sim, courtCase, incident, 'defence');
    law.activeCase = legalCase;
    const text = `You are the accused, so you will defend yourself on ${legalCase.charge}. Nobody else has your side of it.`;
    log(sim, { kind: 'milestone', title: `Defending yourself: ${legalCase.charge}`, text, significance: 4, eventId: 'law_self_defence' });
    return {
      ok: true,
      outcome: 'self_defence',
      text,
      inbox: { title: `Defending yourself: ${legalCase.charge}`, text, tone: 'warning', importance: 4 },
      refs: { caseIds: [courtCase.id], incidentIds: [incident.id] },
      tags: ['law', 'defence', 'self_defence'],
      data: { courtCaseId: courtCase.id, choice: 'self' },
    };
  }
  if (!spend(sim, HIRE_COUNSEL_WEEKS)) return refuse('no_money', 'Hiring counsel costs 1.5 weeks of average earnings.');
  const lawyer = createNpc(sim, sim.rng.npc, {
    birthDay: s.day - 42 * 365,
    context: 'work',
    occupation: 'criminal defence solicitor',
    bond: 'acquaintance',
    relationship: 40,
  });
  courtCase.defenceId = lawyer.id;
  if (courtCase.status === 'filed') courtCase.status = 'pre_trial';
  const lawyerName = `${lawyer.firstName} ${lawyer.surname}`;
  const text = `You instruct ${lawyerName} to act for you on ${chargeOf(courtCase, incident)}. It costs 1.5 weeks, and the advice is no longer yours alone.`;
  log(sim, { kind: 'milestone', title: `Counsel instructed: ${lawyerName}`, text, significance: 3, eventId: 'law_hire_counsel' });
  return {
    ok: true,
    outcome: 'hired_counsel',
    text,
    inbox: { title: `Counsel instructed: ${lawyerName}`, text, tone: 'neutral', importance: 4 },
    refs: { caseIds: [courtCase.id], incidentIds: [incident.id], npcIds: [lawyer.id] },
    tags: ['law', 'defence', 'hired_counsel', 'cost_1.5w'],
    data: { courtCaseId: courtCase.id, choice: 'hire', lawyerId: lawyer.id },
  };
};

registerActionHandler('law', 'take_case', takeCaseHandler);
registerActionHandler('law', 'resolve_case', resolveCaseHandler);
registerActionHandler('law', 'choose_defence', chooseDefenceHandler);

/** Take a brief from the incident pool through the shared flow. */
export function takeCase(sim: Sim, courtCaseId: string, side: LawSide): ActionResolution {
  return resolveAction(sim, {
    system: 'law',
    kind: 'take_case',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { courtCaseId, side },
    stream: 'legal',
    refs: { caseIds: [courtCaseId] },
  });
}

/** Resolve the case on the desk through the shared flow; the result is written to the Inbox. */
export function resolveTakenCase(sim: Sim): ActionResolution {
  const active = lawOf(sim)?.activeCase;
  return resolveAction(sim, {
    system: 'law',
    kind: 'resolve_case',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: {},
    stream: 'legal',
    refs: {
      ...(active?.courtCaseId ? { caseIds: [active.courtCaseId] } : {}),
      ...(active?.incidentId ? { incidentIds: [active.incidentId] } : {}),
    },
  });
}

/** An accused lawyer chooses: defend yourself, or hire counsel. */
export function chooseDefence(sim: Sim, courtCaseId: string, choice: DefenceChoice): ActionResolution {
  return resolveAction(sim, {
    system: 'law',
    kind: 'choose_defence',
    actor: { type: 'player' },
    origin: 'player_choice',
    inputs: { courtCaseId, choice },
    stream: 'legal',
    refs: { caseIds: [courtCaseId] },
  });
}
