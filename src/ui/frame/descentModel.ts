/**
 * Start screen helpers (B-PT-07): a portrait subject that makes each rolled baby's face distinct, and a household
 * line built from that baby's own family rather than a repeated class label.
 */
import type { BabyOption } from '../../engine/creation';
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
