/**
 * Start screen helpers (B-PT-07): a portrait subject that makes each rolled baby's face distinct, and a household
 * line built from that baby's own family rather than a repeated class label.
 */
import type { BabyOption, StartOrigin } from '../../engine/creation';
import { yearOfDay } from '../../engine/calendar';
import type { PortraitSubject } from './Portrait';

export function babyPortrait(b: BabyOption): PortraitSubject {
  return {
    id: `${b.seed}:${b.state.player.id}`,
    firstName: b.state.player.firstName,
    surname: b.state.player.surname,
    sex: b.state.player.sex,
    age: 0,
    year: yearOfDay(b.birthDay),
    familyKey: b.state.player.surname,
  };
}

const CLASS_WORD: Record<string, string> = { working: 'Working-class', middle: 'Middle-class', upper: 'Upper-class' };

export function householdLine(b: BabyOption): string {
  const cls = CLASS_WORD[b.socialClass] ?? b.socialClass;
  const jobs = b.family
    .filter((f) => f.relation === 'mother' || f.relation === 'father')
    .map((f) => f.occupation)
    .filter((o): o is string => Boolean(o));
  const unique = [...new Set(jobs)].slice(0, 2);
  return unique.length ? `${cls} family · ${unique.join(' and ')}` : `${cls} family`;
}


/** Years from 2000 on are the modern starts; older years sit behind the optional "Past eras" list. */
export const MODERN_FROM = 2000;

/** Split the start options into modern years and past eras, newest first in both groups. */
export function originGroups(origins: readonly StartOrigin[]): { modern: StartOrigin[]; past: StartOrigin[] } {
  const newestFirst = [...origins].sort((a, b) => b.year - a.year);
  return {
    modern: newestFirst.filter((o) => o.year >= MODERN_FROM),
    past: newestFirst.filter((o) => o.year < MODERN_FROM),
  };
}

/** The plain birth-year line for a start option: every life starts at birth, never as an adult. */
export function bornLine(origin: { year: number }): string {
  return `Born ${origin.year}`;
}

/** Label for the optional past-era switch, e.g. "Past eras · 1950–1990". */
export function pastEraLabel(past: readonly StartOrigin[]): string {
  if (past.length === 0) return 'Past eras';
  const years = past.map((o) => o.year);
  return `Past eras · ${Math.min(...years)}–${Math.max(...years)}`;
}
