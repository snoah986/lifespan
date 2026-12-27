/** The Run — a session nobody played: what a driver of this ability would have made of it. Pure, seeded, capped. */
import type { RandomStream } from '../../engine/rng';
import { AUTO_RESOLVE_SCORE_CAP, autoResolveScore, capAutoResolve, type MinigameInput, type MinigameResult } from '../types';
import { clamp, clamp01, durationMsOf, legSeconds } from './logic';
import { resolveRouteSkin } from './skins';

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveRouteSkin(input);
  const score = clamp(autoResolveScore(input, skin.attributes, rng), 0, AUTO_RESOLVE_SCORE_CAP);
  const T = durationMsOf(input) / 1000;
  const jobs = Math.max(2, Math.round((T * 0.78) / legSeconds(T)) + 1);
  const delivered = clamp(Math.round(jobs * clamp01(0.25 + score + (rng.next() - 0.5) * 0.12)), 0, jobs);
  const crashes = Math.round((1 - score) * 2.6 * rng.next());
  const criminal = skin.mode === 'getaway' || skin.mode === 'quiet';
  const spotted = criminal && score < 0.42 && rng.next() < 0.6 ? 1 : 0;
  const incidents = [...(delivered === jobs ? ['all_jobs_delivered'] : []), ...(spotted ? ['spotted_by_patrol'] : [])];
  return capAutoResolve(input, score, { metrics: { jobs, delivered, missed: jobs - delivered, crashes, spotted, elapsedSeconds: Math.round(T) }, masteryGain: Math.round((0.12 + 0.1 * score) * 1000) / 1000, incidents });
}
