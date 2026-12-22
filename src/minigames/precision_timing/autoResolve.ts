/**
 * Precision Timing — stat-based auto-resolve.
 *
 * Uses the same scoring function as live play and the contract's hard cap.
 */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import {
  clamp01,
  computeScore,
  createPrecisionConfig,
  masteryGainFor,
  metricsFrom,
  type PrecisionStats,
  type PrecisionSummary,
} from './logic';
import { resolvePrecisionSkin } from './skins';

function round(value: number): number {
  return Math.round(value);
}

export function simulateSession(ability: number, input: MinigameInput): PrecisionSummary {
  const skin = resolvePrecisionSkin(input);
  const config = createPrecisionConfig(input);
  const expected = config.expectedTasks;
  const skill = clamp01(ability / AUTO_RESOLVE_SCORE_CAP);

  const commits = Math.max(1, Math.min(expected, round(expected * clamp01(0.45 + 0.5 * skill))));
  const hitRate = clamp01(0.35 + 0.6 * skill);
  const hits = Math.min(commits, round(commits * hitRate));
  const misses = commits - hits;
  const avgQuality = clamp01(0.25 + 0.65 * skill);
  const qualitySum = hits * avgQuality;
  const steadiness = clamp01(0.35 + 0.55 * skill);

  const stats: PrecisionStats = {
    commits,
    hits,
    misses,
    qualitySum,
    bestQuality: hits > 0 ? clamp01(avgQuality + 0.1) : 0,
  };

  return {
    stats,
    config,
    skinId: skin.id,
    elapsedMs: config.sessionSeconds * 1000,
    steadiness,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolvePrecisionSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateSession(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
