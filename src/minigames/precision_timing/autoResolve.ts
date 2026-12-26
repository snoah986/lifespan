/** Steady hands decided from ability, for a player who skips the game. Capped like every other. */
import type { RandomStream } from '../../engine/rng';
import { autoResolveScore, capAutoResolve, type MinigameInput, type MinigameResult } from '../types';
import { JOB_ATTRIBUTES, jobOf } from './skins';

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const score = autoResolveScore(input, JOB_ATTRIBUTES[jobOf(input)], rng);
  return capAutoResolve(input, score, { metrics: { good_work: Math.round(score * 100) / 100 }, incidents: [], masteryGain: Math.round((0.2 + 0.5 * score) * 1000) / 1000 });
}
