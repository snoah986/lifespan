/**
 * Incidents and their investigation into court cases (docs/WORLD_SYSTEMS.md §3, A-WS-03).
 *
 * Crime, fraud and corruption file an Incident with evidence. A monthly investigation action reads each reported
 * incident: enough evidence becomes a CourtCase, weak evidence stays under investigation. Handlers and this
 * investigation step both run through the shared action flow, so every case leaves an ActionRecord.
 */
import { ruling } from './statutes';
import { registerActionHandler, resolveAction, type QueuedRequest } from '../engine/actions';
import type { ActionOutcome } from '../contracts/actions';
import type { CourtCase, Evidence, Incident, IncidentDraft, IncidentKind } from '../contracts/incidents';
import { setCaseStatus } from '../engine/justiceLedger';
import { yearOfDay } from '../engine/calendar';
import { newId, type Sim } from '../engine/sim';
import type { JusticeCase } from '../engine/state';

export const INVESTIGATION_ACTION = 'investigate_incident';
/** Evidence strength (0–100 each, summed) needed before prosecutors file a case. */
export const MIN_EVIDENCE_STRENGTH = 20;

type EvidenceDraft = { kind: Evidence['kind']; strength: number; heldBy: string; note: string };

const CHARGE_BY_INCIDENT: Record<IncidentKind, string> = {
  violence: 'assault',
  robbery: 'robbery',
  theft: 'theft',
  fraud: 'fraud',
  corruption: 'corruption',
  drugs: 'drug supply',
  weapons: 'weapons offence',
  espionage: 'espionage',
  war_crime: 'war crime',
  unlawful_order: 'unlawful order',
  abuse_of_power: 'abuse of power',
  electoral_fraud: 'electoral fraud',
  business_misconduct: 'business misconduct',
  negligence: 'negligence',
  other: 'criminal offence',
};

/** Map a crime-path offence id to the incident category. */
export function incidentKindForCrime(crimeType: string): IncidentKind {
  const type = crimeType.toLowerCase();
  if (/fraud|scam|scheme|shell|insider|tax|grant|tender|accounting/.test(type)) return 'fraud';
  if (/bribe|bribery|corruption|political bribe/.test(type)) return 'corruption';
  if (/deal|drug|traffick|supply_line|conspiracy_to_supply|supply/.test(type)) return 'drugs';
  if (/knife_attack/.test(type)) return 'violence';
  if (/weapon|gun|knife|firearm/.test(type)) return 'weapons';
  if (/espionage|spy|intel|leak|classified/.test(type)) return 'espionage';
  if (/war_crime|war crime|civilian|prisoner/.test(type)) return 'war_crime';
  if (/unlawful_order|unlawful order/.test(type)) return 'unlawful_order';
  if (/electoral|election fraud/.test(type)) return 'electoral_fraud';
  if (/business_misconduct|antitrust|environmental liability|misconduct/.test(type)) return 'business_misconduct';
  if (/negligence/.test(type)) return 'negligence';
  if (/assault|abuse_at_home|violence|violent|murder|protection|blackmail|gang_conflict/.test(type)) return 'violence';
  // Taking something from a person by force or fear is robbery, not a theft.
  if (/mugg|robbery/.test(type)) return 'robbery';
  if (/shoplift|fence|burglary|car_theft|theft|heist|joint_enterprise/.test(type)) return 'theft';
  return 'other';
}

const CRIME_BY_INCIDENT: Partial<Record<IncidentKind, string>> = { violence: 'assault', robbery: 'mugging', drugs: 'drug_offence', weapons: 'weapon_possession', corruption: 'bribery', other: 'interfering_with_a_witness' };
/** The offence a case file should carry for something that so far only exists as an incident. */
export const crimeOfIncident = (x: Pick<Incident, 'kind'>): string => CRIME_BY_INCIDENT[x.kind] ?? x.kind;

/** What prosecutors call it. Saves from before robbery had its own kind filed it under violence. */
export function chargeFor(incident: Pick<Incident, 'kind' | 'actionId' | 'summary'>, crimeType?: string): string {
  if (incident.kind === 'robbery' || (incident.kind === 'violence' && (incident.actionId === ROBBERY_ACTION || /mugg|robbery/.test(crimeType ?? '')))) return crimeType === 'armed_robbery' ? 'armed robbery' : 'robbery';
  return CHARGE_BY_INCIDENT[incident.kind];
}
const ROBBERY_ACTION = 'modelled_mugging';

export function evidenceStrength(incident: Pick<Incident, 'evidence'>): number {
  return incident.evidence.reduce((sum, entry) => sum + entry.strength, 0);
}

export function evidenceFromClues(clues: readonly string[] = [], witnessIds: readonly string[] = []): EvidenceDraft[] {
  const out: EvidenceDraft[] = [];
  for (const clue of clues) {
    if (!clue || clue.endsWith('_scene')) continue;
    const note = clue.replace(/_/g, ' ');
    const kind: Evidence['kind'] = /trace|forensic|fingerprint|dna/.test(clue)
      ? 'forensic'
      : /email|document|ledger|record|transfer|statement/.test(clue)
        ? 'document'
        : 'report';
    out.push({ kind, strength: kind === 'forensic' ? 45 : 40, heldBy: 'police', note });
  }
  for (const id of witnessIds) {
    if (id) out.push({ kind: 'witness', strength: 50, heldBy: 'police', note: 'A witness gave a statement to police.' });
  }
  return out;
}

/** Add an incident to the pool with generated ids, day and status. */
export function fileIncident(
  sim: Sim,
  draft: {
    kind: IncidentKind;
    place: IncidentDraft['place'];
    offenderIds?: string[];
    victimIds?: string[];
    witnessIds?: string[];
    evidence?: EvidenceDraft[];
    severity: number;
    summary: string;
    jurisdiction?: string;
  },
  opts: { actionId?: string; status?: Incident['status'] } = {},
): Incident {
  const evidence: Evidence[] = (draft.evidence ?? []).map((entry) => ({
    ...entry,
    id: newId(sim, 'ev'),
  }));
  const incident: Incident = {
    id: newId(sim, 'inc'),
    day: sim.state.day,
    actionId: opts.actionId ?? 'direct',
    kind: draft.kind,
    place: draft.place,
    offenderIds: draft.offenderIds ?? [],
    victimIds: draft.victimIds ?? [],
    witnessIds: draft.witnessIds ?? [],
    evidence,
    severity: draft.severity,
    summary: draft.summary,
    jurisdiction: draft.jurisdiction ?? 'police',
    status: opts.status ?? (evidence.length ? 'reported' : 'unreported'),
  };
  (sim.state.incidents ??= []).push(incident);
  return incident;
}

/** A modelled street mugging: a real incident with evidence police can investigate. */
export function modelMugging(sim: Sim, opts: { offenderIds?: string[]; witnessIds?: string[]; summary?: string } = {}): Incident {
  const s = sim.state;
  const p = s.player;
  return fileIncident(
    sim,
    {
      kind: 'robbery',
      place: { where: s.city, neighbourhood: p.neighbourhood, country: s.country },
      offenderIds: opts.offenderIds ?? [p.id],
      victimIds: [],
      witnessIds: opts.witnessIds ?? [],
      evidence: [
        { kind: 'witness', strength: 55, heldBy: 'police', note: 'The victim and a passer-by gave a description.' },
        { kind: 'report', strength: 25, heldBy: 'police', note: 'The report was logged the same evening.' },
      ],
      severity: 2,
      summary: opts.summary ?? `A robbery on a residential street: a wallet${yearOfDay(s.day) >= 1995 ? ' and phone' : ''} taken, and a description given to police.`,
      jurisdiction: 'police',
    },
    { actionId: ROBBERY_ACTION },
  );
}

function courtForIncident(sim: Sim, incident: Incident): CourtCase['court'] {
  const jurisdiction = incident.jurisdiction.toLowerCase();
  if (jurisdiction.includes('military')) return 'military';
  if (jurisdiction.includes('international') || incident.kind === 'war_crime' || incident.kind === 'espionage') return 'international';
  if (
    jurisdiction.includes('regulator') ||
    incident.kind === 'fraud' ||
    incident.kind === 'corruption' ||
    incident.kind === 'business_misconduct' ||
    incident.kind === 'electoral_fraud'
  ) {
    return incident.severity >= 4 ? 'high' : 'crown';
  }
  if (incident.severity <= 2) return 'magistrates';
  return incident.severity >= 4 ? 'high' : 'crown';
}

function matchJusticeCase(sim: Sim, incident: Incident): JusticeCase | undefined {
  const courtCases = sim.state.courtCases ?? [];
  const candidates = (sim.state.justiceLedger ?? []).filter(
    (item) =>
      ['unsolved', 'investigating', 'charged'].includes(item.status) &&
      item.perpetratorIds.some((id) => incident.offenderIds.includes(id)) &&
      !courtCases.some((courtCase) => courtCase.justiceCaseId === item.caseId),
  );
  return candidates.find((item) => incidentKindForCrime(item.crimeType) === incident.kind) ?? candidates[0];
}

function investigateHandler(sim: Sim, request: QueuedRequest): ActionOutcome {
  const incident = (sim.state.incidents ?? []).find((item) => item.id === String(request.inputs.incidentId ?? ''));
  if (!incident) return { ok: false, outcome: 'missing_incident', text: '' };
  if (incident.caseId) {
    return { ok: true, outcome: 'already_filed', text: 'A court case is already open on this incident.', refs: { incidentIds: [incident.id], caseIds: [incident.caseId] }, tags: ['law'] };
  }
  if (incident.status === 'unreported') return { ok: false, outcome: 'not_reported', text: '' };
  // Nobody charges the person who appoints the prosecutors. The file waits.
  if (ruling(sim.state) && incident.offenderIds?.includes(sim.state.player.id)) return { ok: false, outcome: 'not_while_ruling', text: 'The file is moved to a drawer. Nobody writes down who moved it.', refs: { incidentIds: [incident.id] }, tags: ['law'] };
  // Good evidence that it happened is not evidence of who did it: with nobody named there is nobody to charge.
  const strength = evidenceStrength(incident);
  if (strength < MIN_EVIDENCE_STRENGTH || !incident.offenderIds.length) {
    incident.status = 'investigating';
    return {
      ok: false,
      outcome: 'insufficient_evidence',
      text: 'Statements are taken, but there is not enough evidence to charge anyone yet.',
      refs: { incidentIds: [incident.id] },
      tags: ['law', 'investigation'],
    };
  }
  const linked = matchJusticeCase(sim, incident);
  const charge = chargeFor(incident, linked?.crimeType);
  const courtCase: CourtCase = {
    id: newId(sim, 'cc'),
    incidentId: incident.id,
    court: courtForIncident(sim, incident),
    charges: [charge],
    defendantIds: incident.offenderIds,
    status: 'filed',
    filedDay: sim.state.day,
    hearingDay: sim.state.day + 14 + incident.severity * 14,
  };
  if (linked) {
    courtCase.justiceCaseId = linked.caseId;
    if (linked.status === 'unsolved' || linked.status === 'investigating') setCaseStatus(sim, linked.caseId, 'charged');
  }
  (sim.state.courtCases ??= []).push(courtCase);
  incident.caseId = courtCase.id;
  incident.status = 'charged';
  const courtName = courtCase.court === 'magistrates' ? "magistrates' court" : `${courtCase.court} court`;
  const text = `Prosecutors file a case: ${charge}. The file goes to the ${courtName}.`;
  return {
    ok: true,
    outcome: 'case_filed',
    text,
    inbox: { title: `Case filed: ${charge}`, text, tone: 'warning', importance: Math.min(5, 2 + incident.severity) },
    refs: {
      incidentIds: [incident.id],
      caseIds: [courtCase.id],
      npcIds: incident.offenderIds.filter((id) => id !== sim.state.player.id),
    },
    tags: ['law', 'investigation', 'case_filed'],
  };
}

/** Run the investigation step for one reported incident through the shared action flow. */
export function investigateIncident(sim: Sim, incidentId: string): void {
  registerActionHandler('law', INVESTIGATION_ACTION, investigateHandler);
  resolveAction(sim, {
    system: 'law',
    kind: INVESTIGATION_ACTION,
    actor: { type: 'system', name: 'investigation' },
    origin: 'monthly_tick',
    inputs: { incidentId },
    stream: 'legal',
  });
}

/** Monthly investigation step: each reported incident is looked at once. */
export function tickIncidentInvestigations(sim: Sim): void {
  const reported = (sim.state.incidents ?? []).filter((incident) => incident.status === 'reported' && !incident.caseId);
  if (!reported.length) return;
  registerActionHandler('law', INVESTIGATION_ACTION, investigateHandler);
  for (const incident of reported) {
    resolveAction(sim, {
      system: 'law',
      kind: INVESTIGATION_ACTION,
      actor: { type: 'system', name: 'investigation' },
      origin: 'monthly_tick',
      inputs: { incidentId: incident.id },
      stream: 'legal',
    });
  }
}
