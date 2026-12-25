/** The job done off screen, from ability alone. */
import type { RandomStream } from '../../engine/rng';
import { AUTO_RESOLVE_SCORE_CAP, autoResolveScore, capAutoResolve, type MinigameInput, type MinigameResult } from '../types';
import { clamp01, createJob, worth } from './logic';

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const job = createJob(input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, clamp01(0.2 + autoResolveScore(input, job.venue.attributes, rng) * 0.8 + (rng.next() - 0.5) * 0.08));
  const luck = rng.next(); const bad = score < 0.4;
  return capAutoResolve(input, score, {
    attributeGains: Object.fromEntries(job.venue.attributes.map((id) => [id, Math.round((0.05 + 0.12 * score) * 1000) / 1000])), masteryGain: Math.round((0.08 + 0.18 * score) * 1000) / 1000,
    metrics: { loot: worth(input, score * 1.3), noise: Math.round(72 - score * 60), sessionSeconds: job.seconds },
    incidents: bad ? [luck < 0.5 ? 'spotted_by_witness' : luck < 0.75 ? 'alarm_tripped' : 'caught_inside'] : [],
  });
}
