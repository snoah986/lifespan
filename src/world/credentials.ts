/**
 * Resolves the player's earned qualifications (recorded by `recordEducationChange` with generic ids: `level1`,
 * `level2`, `degree`) to the credential ids the qualification and migration packs use (`gcse`, `abitur`,
 * `bachelors_degree`…), for the country and year in which each one was earned. Pure and deterministic.
 */
import { yearOfDay, type Day } from '../engine/calendar';
import type { Sim } from '../engine/sim';
import { yearOf, type Country, type QualificationPack } from './historyTypes';

type QualificationMapping = QualificationPack['mappings'][number];
export type CredentialLevel = QualificationMapping['level'];

/** The facts about an earned qualification that decide which credential it is. */
export interface EarnedQualification {
  /** Generic id from `recordEducationChange`: `level1`, `level2` or `degree`. */
  id: string;
  day: Day;
  /** Grade word at award (`excellent`, `good`, `fair`, `poor`). */
  grade?: string;
  /** Sixth-form / college track (`TRACKS` in schooling.ts) for `level2`. */
  track?: string;
}

interface Candidates {
  level: CredentialLevel;
  /** Credential ids in preference order; the packs decide which exist and are in force in the year. */
  ids: readonly string[];
}

const weakPass = (q: EarnedQualification) => q.grade === 'poor';

/**
 * Which pack credentials each generic qualification can stand for, per country. An empty list means the game's
 * qualification has no credential in that country's pack (US "high school credits", a German Fachabitur).
 */
const CANDIDATES: Record<Country, Record<string, (q: EarnedQualification) => Candidates | undefined>> = {
  UK: {
    // Before 1988 the less academic pupils sat the CSE; the GCSE replaced both from 1988.
    level1: (q) => ({ level: 'school', ids: weakPass(q) ? ['cse', 'gcse'] : ['o_levels', 'gcse'] }),
    level2: (q) => {
      const track = q.track ?? 'academic';
      if (track === 'academic') return { level: 'post16', ids: ['a_levels'] };
      if (track === 'applied') return { level: 'trade', ids: ['btec_level_3'] };
      return undefined;
    },
    degree: () => ({ level: 'undergraduate', ids: ['bachelors_degree'] }),
  },
  US: {
    // `level1` is a partway mark (credits), not a diploma; the diploma comes with `level2` on every track.
    level2: () => ({ level: 'school', ids: ['high_school_diploma'] }),
    degree: () => ({ level: 'undergraduate', ids: ['bachelors_degree'] }),
  },
  DE: {
    level1: (q) => ({ level: 'school', ids: weakPass(q) ? ['hauptschulabschluss'] : ['msa'] }),
    level2: (q) => {
      const track = q.track ?? 'academic';
      if (track === 'academic') return { level: 'post16', ids: ['abitur'] };
      if (track === 'apprenticeship') return { level: 'trade', ids: ['gesellenbrief'] };
      return undefined;
    },
    degree: () => ({ level: 'undergraduate', ids: ['bachelor', 'diplom'] }),
  },
};

function inForce(mapping: QualificationMapping, year: number): boolean {
  return (mapping.validFrom === undefined || yearOf(mapping.validFrom) <= year) && (mapping.validTo === undefined || year <= yearOf(mapping.validTo));
}

/**
 * The pack credential id an earned qualification stands for in `country`, or undefined if none. Among candidates
 * that exist in the country's pack at the expected level and are in force in the award year, the newest
 * (latest `validFrom`) wins, so in a changeover year the new credential replaces the old; ties go to preference order.
 */
export function resolveCredential(packs: readonly QualificationPack[], country: Country, qualification: EarnedQualification): string | undefined {
  const candidates = CANDIDATES[country][qualification.id]?.(qualification);
  if (!candidates) return undefined;
  const year = yearOfDay(qualification.day);
  const mappings = packs.filter((pack) => pack.country === country).flatMap((pack) => pack.mappings);
  let best: { id: string; from: number } | undefined;
  for (const id of candidates.ids) {
    const mapping = mappings.find((m) => m.credential === id && m.level === candidates.level && inForce(m, year));
    if (!mapping) continue;
    const from = mapping.validFrom === undefined ? -Infinity : yearOf(mapping.validFrom);
    if (!best || from > best.from) best = { id, from };
  }
  return best?.id;
}

/** The country a qualification was earned in: the destination if awarded after the day of entry, else the home country. */
export function countryOfAward(sim: Sim, day: Day): Country {
  const status = sim.state.immigration;
  if (!status) return sim.state.country;
  return day > status.enteredDay ? status.destination : status.homeCountry;
}

/** Every pack credential the player holds, with the country it was earned in. */
export function playerCredentials(sim: Sim): { country: Country; credential: string }[] {
  const sc = sim.state.player.schooling;
  if (!sc) return [];
  const out: { country: Country; credential: string }[] = [];
  for (const q of sc.qualifications) {
    const country = countryOfAward(sim, q.day);
    // A qualification already recorded under its pack id (older saves, tests) stands as it is.
    const credential = resolveCredential(sim.content.qualifications, country, { id: q.id, day: q.day, ...(q.grade ? { grade: q.grade } : {}), ...(sc.track ? { track: sc.track } : {}) }) ?? q.id;
    if (!out.some((entry) => entry.country === country && entry.credential === credential)) out.push({ country, credential });
  }
  return out;
}
