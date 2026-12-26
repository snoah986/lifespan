/** The Rush from stats alone: a believable shift, scored by the same rules as a played one and capped by the contract. */
import type { RandomStream } from '../../engine/rng';
import { AUTO_RESOLVE_SCORE_CAP, autoResolveScore, capAutoResolve, type MinigameInput, type MinigameResult } from '../types';
import { clamp01, computeScore, createRushConfig, emptyTally, masteryGainFor, metricsFrom, type RushConfig, type RushTally } from './logic';

/** Turn an ability (0 to 1) into a shift that tells the same story as its score. */
export function simulateShift(ability: number, config: RushConfig): RushTally {
  const skill = clamp01(ability);
  const served = Math.min(config.target, Math.round(config.target * clamp01(0.2 + 0.85 * skill)));
  const lost = Math.round((config.target - served) * (0.7 - 0.4 * skill));
  return {
    ...emptyTally(),
    served, lost, arrived: served + lost, handed: served,
    bestStreak: Math.round(served * (0.35 + 0.45 * skill)),
    mood: clamp01(0.25 + 0.7 * skill - 0.03 * lost),
    spills: Math.round((1 - skill) * 3), spoiled: Math.round((1 - skill) * 2),
    patience: served * (0.35 + 0.45 * skill),
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const config = createRushConfig(input);
  const tally = simulateShift(autoResolveScore(input, config.venue.attributes, rng), config);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(tally, config));
  return capAutoResolve(input, score, { metrics: metricsFrom(tally, config), masteryGain: masteryGainFor(score) });
}
