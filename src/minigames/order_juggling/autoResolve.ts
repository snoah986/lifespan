import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import {
  buildResult,
  computeScore,
  createRushConfig,
  expectedTaskCount,
  masteryGainFor,
  metricsFrom,
  type RushSummary,
  type RushStats,
} from './logic';
import { resolveOrderSkin } from './skins';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveOrderSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const config = createRushConfig(input);
  const expected = expectedTaskCount(config);
  const skill = clamp01(ability);
  const served = Math.min(expected, Math.round(expected * clamp01(0.42 + 0.7 * skill)));
  const lost = Math.min(Math.max(0, expected - served), Math.round((expected - served) * clamp(0.45 + 0.4 * (1 - skill), 0, 1)));
  const steps = served * config.orderSteps;
  const wrongStation = Math.round(steps * (1 - skill) * 0.18);
  const stationBlocked = Math.round(steps * (1 - skill) * 0.1);
  const patienceSum = served * clamp01(0.42 + 0.5 * skill);
  const bestStreak = Math.round(steps * (0.32 + 0.38 * skill));
  const stats: RushStats = {
    spawned: expected,
    served,
    lost,
    walkedOut: 0,
    stepsCompleted: steps,
    wrongStation,
    stationBlocked,
    patienceSum,
    bestStreak,
    currentStreak: 0,
  };
  const summary: RushSummary = {
    stats,
    config,
    skinId: skin.id,
    mood: served > 0 ? patienceSum / served : 0,
    elapsedMs: config.sessionSeconds * 1000,
  };
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
