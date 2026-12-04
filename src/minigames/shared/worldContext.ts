/**
 * Optional world-linked payload shared by crime and justice minigames.
 *
 * Modules accept real case ids, suspects, witnesses, clues, stolen amounts and named crews from the
 * simulation. Standalone harness runs get deterministic ids and names instead, so a preview never
 * depends on a live save.
 */
import type { MinigameInput } from '../types';

export interface WorldContext {
  readonly caseId: string;
  readonly suspectId: string;
  readonly witnessIds: readonly string[];
  readonly forensicClues: readonly string[];
  readonly stolenAmount: number;
  readonly city: string;
  readonly year: number;
  readonly crew: readonly string[];
  readonly rivals: readonly string[];
  readonly businesses: readonly string[];
  readonly districts: readonly string[];
  readonly raw: Readonly<Record<string, unknown>>;
}

const CREW_FALLBACK = ['Mara Voss', 'Teddy Shaw', 'Iris Bell', 'Nico Hale', 'Rook Adeyemi'];
const RIVAL_FALLBACK = ['The Kestrel', 'Bell Brothers', 'Mister Glass'];
const BUSINESS_FALLBACK = ['Harbour Grill', 'Blue Line Car Wash', 'The Lantern Club', 'Kestrel Property'];
const DISTRICT_FALLBACK = ['Bermondsey', 'Soho', 'Docklands', 'Camden'];
const CLUE_FALLBACK = ['CCTV clock drift', 'partial fingerprint', 'cell-site handoff', 'ledger micro-edit'];

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function text(raw: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'string' && value.trim().length > 0) return value.trim();
  }
  return undefined;
}

function numberValue(raw: Record<string, unknown>, keys: readonly string[]): number | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  }
  return undefined;
}

function list(raw: Record<string, unknown>, keys: readonly string[]): string[] {
  for (const key of keys) {
    const value = raw[key];
    if (Array.isArray(value)) {
      return value
        .map((entry) => {
          if (typeof entry === 'string') return entry.trim();
          if (entry && typeof entry === 'object' && 'name' in entry && typeof entry.name === 'string') return entry.name.trim();
          return '';
        })
        .filter((entry) => entry.length > 0);
    }
  }
  return [];
}

/** Resolve `context`, `seedPayload`, or `params.context` into a small typed payload. */
export function readWorldContext(input: MinigameInput): WorldContext {
  const params = input.params as Record<string, unknown>;
  const merged: Record<string, unknown> = {
    ...(params.context && typeof params.context === 'object' ? (params.context as Record<string, unknown>) : {}),
    ...(params.seedPayload && typeof params.seedPayload === 'object' ? (params.seedPayload as Record<string, unknown>) : {}),
    ...(input.context ?? {}),
    ...(input.seedPayload ?? {}),
  };
  const hash = stableHash(`${input.sessionId}:${input.skin.id}:${input.year}`);
  const suffix = hash.toString(36).slice(0, 7).toUpperCase();
  const year = Math.round(numberValue(merged, ['year', 'gameYear']) ?? input.year);
  const city = text(merged, ['city', 'homeCity']) ?? input.city;
  const caseId = text(merged, ['caseId', 'case_id', 'case']) ?? `CASE-${year}-${suffix}`;
  const suspectId = text(merged, ['suspectId', 'suspect_id', 'suspect']) ?? `suspect_${suffix.toLowerCase()}`;
  const witnessIds = list(merged, ['witnessIds', 'witness_ids', 'witnesses']);
  const forensicClues = list(merged, ['forensicClues', 'forensic_clues', 'clues', 'evidence']);
  const stolenAmount = Math.max(0, numberValue(merged, ['stolenAmount', 'stolen_amount', 'haul']) ?? 8000 + (hash % 24) * 1250);

  return {
    caseId,
    suspectId,
    witnessIds: witnessIds.length ? witnessIds : ['witness_cctv', 'witness_forensic', 'witness_informant'],
    forensicClues: forensicClues.length ? forensicClues : CLUE_FALLBACK.slice(0, 3),
    stolenAmount,
    city,
    year,
    crew: list(merged, ['crew', 'crewNames', 'collaborators']).length
      ? list(merged, ['crew', 'crewNames', 'collaborators'])
      : CREW_FALLBACK,
    rivals: list(merged, ['rivals', 'rivalNames']).length ? list(merged, ['rivals', 'rivalNames']) : RIVAL_FALLBACK,
    businesses: list(merged, ['businesses', 'fronts']).length ? list(merged, ['businesses', 'fronts']) : BUSINESS_FALLBACK,
    districts: list(merged, ['districts', 'turf']).length ? list(merged, ['districts', 'turf']) : DISTRICT_FALLBACK,
    raw: merged,
  };
}
