/**
 * Placement Puzzle — stat-based auto-resolve.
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
  BAY_AREA,
  clamp01,
  computeScore,
  createPlacementConfig,
  masteryGainFor,
  metricsFrom,
  type PlacementStats,
  type PlacementSummary,
} from './logic';
import { resolvePlacementSkin } from './skins';

function round(value: number): number {
  return Math.round(value);
}

export function simulateSession(ability: number, input: MinigameInput): PlacementSummary {
  const skin = resolvePlacementSkin(input);
  const config = createPlacementConfig(input);
  const loads = config.loadsTotal;
  const skill = clamp01(ability / AUTO_RESOLVE_SCORE_CAP);

  const valueFactor = clamp01(0.2 + 0.68 * skill);
  const fillFactor = clamp01(0.25 + 0.6 * skill);
  const targetFactor = clamp01(0.15 + 0.75 * skill);
  const targetSum = config.referenceTarget * loads;

  const stats: PlacementStats = {
    loadsSealed: loads,
    targetsMet: Math.min(loads, round(loads * targetFactor)),
    valueSum: targetSum * valueFactor,
    targetSum,
    piecesPlaced: Math.max(1, round(loads * (2 + 3 * skill))),
    rejects: round((1 - skill) * 3 * loads),
    misinputs: round((1 - skill) * 2 * loads),
    spareClock: 0,
    removed: 0,
    packedArea: Math.min(BAY_AREA * loads, round(BAY_AREA * loads * fillFactor)),
    bestLoadValue: loads > 0 ? (targetSum * valueFactor) / loads : 0,
  };

  return {
    stats,
    config,
    skinId: skin.id,
    elapsedMs: config.totalMs,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolvePlacementSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateSession(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
