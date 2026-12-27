/** Set a job going, in whichever of the ways it plays. */
import type { RandomStream } from '../../engine/rng';
import { HoldupShow } from './hall';
import { HoldupPlay } from './holdup';
import type { JobConfig } from './logic';
import { SneakShow, type Show } from './shows';
import { SneakPlay, type Playing } from './sims';
import { TailShow } from './street';
import { TailPlay } from './tail';

export type { Show } from './shows';
export function open(job: JobConfig, rng: RandomStream, city: string): { play: Playing; show: Show } {
  if (job.mode === 'tail') { const play = new TailPlay(job, rng); return { play, show: new TailShow(play, job, city) }; }
  if (job.mode === 'holdup') { const play = new HoldupPlay(job, rng); return { play, show: new HoldupShow(play, job, city) }; }
  const play = new SneakPlay(job, rng); return { play, show: new SneakShow(play, job, city) };
}
export function openPlay(job: JobConfig, rng: RandomStream): Playing { return job.mode === 'tail' ? new TailPlay(job, rng) : job.mode === 'holdup' ? new HoldupPlay(job, rng) : new SneakPlay(job, rng); }
