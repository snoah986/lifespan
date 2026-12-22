/**
 * Resource Management — stat-based auto-resolve.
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
  clamp,
  clamp01,
  computeScore,
  createResourceConfig,
  masteryGainFor,
  metricsFrom,
  type ResourceStats,
  type ResourceSummary,
} from './logic';
import { resolveResourceSkin } from './skins';

function round(value: number): number {
  return Math.round(value);
}

export function simulateShift(ability: number, input: MinigameInput): ResourceSummary {
  const skin = resolveResourceSkin(input);
  const config = createResourceConfig(input);
  const beats = config.totalBeats;
  const skill = clamp01(ability / AUTO_RESOLVE_SCORE_CAP);

  const avgDemandPerNeed = (1 + config.maxDemand) / 2;
  const totalDemandUnits = beats * 3 * avgDemandPerNeed;
  const avgUrgency = 2;
  const supplyAvailable = config.startStock + Math.max(0, beats - 1) * config.supplyPerBeat;
  const supplyRatio = clamp01(supplyAvailable / Math.max(1, totalDemandUnits));

  const serviceTarget = Math.min(0.97 * supplyRatio, clamp01(0.18 + 0.78 * skill));
  const weightedDemand = totalDemandUnits * avgUrgency;
  const weightedServed = weightedDemand * serviceTarget;
  const servedUnits = weightedServed / avgUrgency;
  const wasted = Math.min(servedUnits, round(totalDemandUnits * clamp01(0.25 * (1 - skill))));
  const allocated = round(servedUnits + wasted);
  const stockLeft = clamp(supplyAvailable - allocated, 0, config.stockCap);
  const committed = round(beats * clamp01(0.5 + 0.5 * skill));

  const perNeedServed = Math.round(servedUnits / 3);
  const perNeedDemand = Math.round(totalDemandUnits / 3);
  const stats: ResourceStats = {
    beats,
    committed,
    autoCommitted: beats - committed,
    allocated,
    served: round(servedUnits),
    demand: round(totalDemandUnits),
    wasted,
    weightedServed,
    weightedDemand,
    dryBeats: stockLeft <= 0 ? 1 : 0,
    servedByNeed: [perNeedServed, perNeedServed, perNeedServed],
    demandByNeed: [perNeedDemand, perNeedDemand, perNeedDemand],
  };

  return {
    stats,
    config,
    skinId: skin.id,
    elapsedMs: config.totalDurationMs,
    stockLeft,
    startStock: config.startStock,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveResourceSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateShift(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
