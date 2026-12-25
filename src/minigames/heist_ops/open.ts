/** Set a job going, in whichever of the ways it plays. */
import type { RandomStream } from '../../engine/rng';
import type { JobConfig } from './logic';
import { SneakPlay, type Playing } from './sims';

export function open(job: JobConfig, rng: RandomStream): Playing { return new SneakPlay(job, rng); }
