import type { GameState } from '../../engine/state';
import { careerById } from '../careers';
import { BANKER } from './banker';
import { DOCTOR } from './doctor';
import { JOURNALIST } from './journalist';
import { POLICE } from './police';
import { SCIENTIST } from './scientist';
import { TEACHER } from './teacher';
import type { BigJob, Rung } from './types';

export * from './types';
export const BIG_JOBS: readonly BigJob[] = [DOCTOR, POLICE, JOURNALIST, TEACHER, SCIENTIST, BANKER];
export const bigJobById = (id: string | undefined): BigJob | undefined => BIG_JOBS.find((j) => j.id === id);

/** The job's own three grades, seen from the seven rungs, and the first rung of each grade. */
export const GRADE: readonly (0 | 1 | 2)[] = [0, 1, 1, 2, 2, 2, 2];
export const FIRST_RUNG: readonly Rung[] = [0, 1, 3];

/** Where somebody stands. Reads only: a life from before the ladder starts on the first rung of its grade. */
export function rungOf(s: Pick<GameState, 'player' | 'calling'>): Rung | undefined {
  const job = s.player.job;
  if (!job || !bigJobById(job.careerId)) return undefined;
  const c = s.calling;
  return c && c.careerId === job.careerId && GRADE[c.rung] === job.level ? c.rung : FIRST_RUNG[job.level]!;
}
/** The name of the job as it is held now: the rung of a big job, the grade of any other. */
export function jobTitle(s: Pick<GameState, 'player' | 'calling' | 'country'>): string | undefined {
  const job = s.player.job;
  if (!job) return undefined;
  const rung = rungOf(s);
  return rung === undefined ? careerById(job.careerId)?.titles[job.level] : bigJobById(job.careerId)!.titles[s.country][rung];
}
/** What the rung adds to the wage of its grade. */
export const rungPay = (s: Pick<GameState, 'player' | 'calling'>): number => {
  const rung = rungOf(s);
  return rung === undefined ? 1 : bigJobById(s.player.job!.careerId)!.pay[rung];
};
