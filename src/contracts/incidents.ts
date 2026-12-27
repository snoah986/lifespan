/**
 * Incident → court case contract (docs/WORLD_SYSTEMS.md §3, §9).
 *
 * Anything unlawful that happens in the simulation — a mugging, a fraud, a bribe, an unlawful order in a war, a spy
 * caught abroad — is recorded as an Incident with the people, place and evidence involved. Law turns incidents into
 * CourtCases; background cases are only ever generated from a modelled incident, never as filler.
 *
 * The existing crime justice ledger (GameState.justiceLedger / JusticeCase) stays; a CourtCase links to it through
 * `justiceCaseId` when the incident came from the crime path.
 *
 * THIS FILE IS PURE: types and Zod only.
 */
import { z } from 'zod';

export const INCIDENT_KINDS = [
  'violence',
  /** Taking from a person by force or fear: muggings and armed robbery. */
  'robbery',
  'theft',
  'fraud',
  'corruption',
  'drugs',
  'weapons',
  'espionage',
  'war_crime',
  'unlawful_order',
  'abuse_of_power',
  'electoral_fraud',
  'business_misconduct',
  'negligence',
  'other',
] as const;
export type IncidentKind = (typeof INCIDENT_KINDS)[number];

export const EVIDENCE_KINDS = ['witness', 'document', 'recording', 'forensic', 'financial', 'confession', 'intercept', 'report'] as const;

export const EvidenceSchema = z.object({
  id: z.string(),
  kind: z.enum(EVIDENCE_KINDS),
  /** 0–100: how much it proves. */
  strength: z.number().int().min(0).max(100),
  /** Who holds it now (an NPC id, "player", or an institution name). Evidence can be lost, hidden or leaked. */
  heldBy: z.string(),
  /** Plain-words description for case files. */
  note: z.string().default(''),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const PlaceSchema = z.object({
  /** "london", "new_york", "berlin", or a country id for events abroad. */
  where: z.string().min(1),
  neighbourhood: z.string().optional(),
  country: z.string().optional(),
});

/** What a handler reports; the resolver assigns id, day and status. */
export const IncidentDraftSchema = z.object({
  kind: z.enum(INCIDENT_KINDS),
  place: PlaceSchema,
  /** Person ids; "player" for the player. */
  offenderIds: z.array(z.string()).default([]),
  victimIds: z.array(z.string()).default([]),
  witnessIds: z.array(z.string()).default([]),
  evidence: z.array(EvidenceSchema.omit({ id: true })).default([]),
  /** 1 (minor) … 5 (gravest). Drives whether it is investigated and how hard. */
  severity: z.number().int().min(1).max(5),
  /** Plain words, no graphic detail (AGENTS.md §2.7). */
  summary: z.string().min(1),
  /** Who would investigate: police, military police, an international court, a regulator… */
  jurisdiction: z.string().default('police'),
});
export type IncidentDraft = z.input<typeof IncidentDraftSchema>;

export const INCIDENT_STATUSES = ['unreported', 'reported', 'investigating', 'charged', 'tried', 'closed'] as const;

export const IncidentSchema = IncidentDraftSchema.extend({
  id: z.string(),
  day: z.number().int(),
  /** The action that produced it. */
  actionId: z.string(),
  status: z.enum(INCIDENT_STATUSES),
  evidence: z.array(EvidenceSchema),
  caseId: z.string().optional(),
});
export type Incident = z.infer<typeof IncidentSchema>;

export const COURT_LEVELS = ['magistrates', 'crown', 'high', 'appeal', 'supreme', 'military', 'international'] as const;
export const CASE_STATUSES = ['filed', 'pre_trial', 'trial', 'verdict', 'appeal', 'closed'] as const;
export const VERDICTS = ['guilty', 'not_guilty', 'dismissed', 'settled', 'plea'] as const;

/** A case before a court. Lawyers argue it; a judge (possibly the player) rules it. */
export const CourtCaseSchema = z.object({
  id: z.string(),
  incidentId: z.string(),
  court: z.enum(COURT_LEVELS),
  charges: z.array(z.string()).min(1),
  /** Person ids; "player" allowed in any seat. An accused lawyer may defend themselves (defenceId === defendantId). */
  defendantIds: z.array(z.string()).min(1),
  prosecutorId: z.string().optional(),
  defenceId: z.string().optional(),
  judgeId: z.string().optional(),
  status: z.enum(CASE_STATUSES),
  verdict: z.enum(VERDICTS).optional(),
  /** Sentence or remedy in plain words, once ruled. */
  ruling: z.string().optional(),
  filedDay: z.number().int(),
  hearingDay: z.number().int().optional(),
  /** Link to the crime path's justice ledger when the incident came from there. */
  justiceCaseId: z.string().optional(),
});
export type CourtCase = z.infer<typeof CourtCaseSchema>;
