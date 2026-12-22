/**
 * Athletic Match — stat-based auto-resolve.
 *
 * Uses the same scoring function as live play and the contract's hard cap, so stats produce a
 * plausible, replayable performance without mounting the game.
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
  createAthleticConfig,
  masteryGainFor,
  metricsFrom,
  type AthleticStats,
  type AthleticSummary,
} from './logic';
import { resolveAthleticSkin } from './skins';

function round(value: number): number {
  return Math.round(value);
}

export function simulateMatch(ability: number, input: MinigameInput): AthleticSummary {
  const skin = resolveAthleticSkin(input);
  const config = createAthleticConfig(input);
  const beats = config.expectedAttempts;
  const skill = clamp01(ability / AUTO_RESOLVE_SCORE_CAP);

  let attempts = Math.max(1, round(beats * clamp01(0.35 + 0.5 * skill)));
  let rests = Math.max(0, round(beats * clamp01(0.24 - 0.04 * skill)));
  if (attempts + rests > beats) {
    const scale = beats / (attempts + rests);
    attempts = Math.floor(attempts * scale);
    rests = Math.max(0, beats - attempts);
  }
  if (attempts < 1) attempts = 1;

  const hitRate = clamp01(0.25 + 0.65 * skill);
  const hits = Math.min(attempts, round(attempts * hitRate));
  const misses = attempts - hits;
  const avgQuality = clamp01(0.25 + 0.65 * skill);
  const qualitySum = hits * avgQuality * clamp01(0.85 + 0.15 * skill);
  const exhausted = skill < 0.45 ? round((0.45 - skill) * 5) : 0;

  const stats: AthleticStats = {
    attempts,
    hits,
    misses,
    rests,
    qualitySum,
    exhausted,
    bestQuality: hits > 0 ? clamp01(avgQuality + 0.1) : 0,
  };

  return {
    stats,
    config,
    skinId: skin.id,
    elapsedMs: config.sessionSeconds * 1000,
    energyLeft: clamp01(0.12 + 0.18 * skill),
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveAthleticSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateMatch(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
