/** Set a job going, in whichever of the ways it plays. */
import type { RandomStream } from '../../engine/rng';
import type { JobConfig } from './logic';
import { SneakShow, type Show } from './shows';
import { SneakPlay, type Playing } from './sims';

export type { Show } from './shows';
export function openPlay(job: JobConfig, rng: RandomStream): Playing { return new SneakPlay(job, rng); }
export function open(job: JobConfig, rng: RandomStream, city: string): { play: Playing; show: Show } { const play = new SneakPlay(job, rng); return { play, show: new SneakShow(play, job, city) }; }
