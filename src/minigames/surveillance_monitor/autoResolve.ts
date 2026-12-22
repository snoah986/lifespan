/**
 * Surveillance Monitor — stat-based auto-resolve.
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
  createSurveillanceConfig,
  masteryGainFor,
  metricsFrom,
  type MonitorStats,
  type MonitorSummary,
} from './logic';
import { resolveSurveillanceSkin } from './skins';

function round(value: number): number {
  return Math.round(value);
}

export function simulateShift(ability: number, input: MinigameInput): MonitorSummary {
  const skin = resolveSurveillanceSkin(input);
  const config = createSurveillanceConfig(input);
  const skill = clamp01(ability / AUTO_RESOLVE_SCORE_CAP);

  const incidents = config.expectedIncidents;
  const noise = Math.max(0, config.expectedEvents - incidents);
  const resolveRate = clamp01(0.55 + 0.42 * skill);
  const catchRate = clamp01(0.4 + 0.58 * skill);
  const alertness = clamp01(0.6 + 0.4 * skill);

  const incidentDecisions = Math.min(incidents, round(incidents * resolveRate));
  const caught = Math.min(incidentDecisions, round(incidentDecisions * catchRate));
  const missed = incidentDecisions - caught;
  const noiseDecisions = Math.min(noise, round(noise * resolveRate));
  const falseAlarms = Math.min(noiseDecisions, round(noiseDecisions * (1 - alertness) * 0.35));
  const cleared = Math.min(noiseDecisions - falseAlarms, round(noiseDecisions * alertness * 0.6));
  const ignored = Math.max(0, noise - falseAlarms - cleared);

  const stats: MonitorStats = {
    spawned: config.expectedEvents,
    incidents,
    noise,
    flagged: caught + falseAlarms,
    dismissed: missed + cleared,
    caught,
    missed,
    falseAlarms,
    cleared,
    ignored,
  };

  return {
    stats,
    config,
    skinId: skin.id,
    elapsedMs: config.sessionSeconds * 1000,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveSurveillanceSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateShift(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
