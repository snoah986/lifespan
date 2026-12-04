/**
 * Order Juggling — stat-based auto-resolve.
 *
 * The simulated shift uses the same scoring function as live play and the contract's hard cap, so a
 * character's stats produce a plausible, replayable set of numbers without the host mounting a game.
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
  createOrderConfig,
  expectedTaskCount,
  masteryGainFor,
  metricsFrom,
  type OrderStats,
  type OrderSummary,
} from './logic';
import { resolveOrderSkin } from './skins';

function round(value: number): number {
  return Math.round(value);
}

/** Turn an ability (0–1) into a shift that tells the same story as its score. */
export function simulateShift(ability: number, input: MinigameInput): OrderSummary {
  const skin = resolveOrderSkin(input);
  const config = createOrderConfig(input);
  const expected = expectedTaskCount(config);
  const skill = clamp01(ability);

  const served = Math.min(expected, round(expected * clamp01(0.4 + 0.72 * skill)));
  const steps = served * config.stepsPerTask;
  const wrongStation = round(steps * (1 - skill) * 0.22);
  const stationBlocked = round(steps * (1 - skill) * 0.12);
  const remaining = Math.max(0, expected - served);
  const lost = Math.min(remaining, round(remaining * clamp(0.55 + 0.35 * (1 - skill), 0, 1)));
  const skipped = Math.max(0, remaining - lost);

  const stats: OrderStats = {
    spawned: expected,
    served,
    lost,
    skipped,
    walkedOut: 0,
    stepsCompleted: steps,
    wrongStation,
    stationBlocked,
    patienceSum: served * clamp01(0.4 + 0.5 * skill),
  };

  return {
    stats,
    config,
    skinId: skin.id,
    bestStreak: round(steps * (0.35 + 0.4 * skill)),
    elapsedMs: config.sessionSeconds * 1000,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveOrderSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateShift(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
