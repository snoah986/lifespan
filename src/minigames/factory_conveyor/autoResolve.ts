/**
 * Factory Conveyor — stat-based auto-resolve.
 *
 * Uses the shared helper from the contract and the same scoring rules as live play, then caps the
 * result so a simulated shift can never beat a competent player (AGENTS.md / DESIGN §4.3).
 */
import type { VisibleAttributeId } from '../../engine/attributes';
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
  clamp01,
  computeScore,
  createConveyorConfig,
  expectedItemCount,
  masteryGainFor,
  type ConveyorConfig,
  type ConveyorStats,
  type ConveyorSummary,
} from './logic';

export const AUTO_RESOLVE_STATS: readonly VisibleAttributeId[] = [
  'coordination',
  'stamina',
  'stressTolerance',
];

function round(value: number): number {
  return Math.round(value);
}

/**
 * Turn an ability score into a plausible shift, so metrics tell the same story as the score.
 * Pure and deterministic: the only randomness is the contract's `autoResolveScore` jitter.
 */
export function simulateShift(ability: number, config: ConveyorConfig): ConveyorSummary {
  const expected = expectedItemCount(config);
  const skill = clamp01(ability);

  const decided = round(expected * clamp01(0.48 + 0.52 * skill));
  const mistakes = round(decided * (1 - skill) * 0.45);
  const correct = Math.max(0, decided - mistakes);
  const escaped = Math.min(mistakes, round(mistakes * 0.45));
  const wrong = Math.max(0, mistakes - escaped);
  const perfect = Math.round(correct * (0.2 + 0.45 * skill));
  const good = Math.max(0, correct - perfect);
  const deferred = round(Math.max(0, expected - decided) * 0.3);
  const missed = Math.max(0, expected - decided - deferred);
  const misfires = round(expected * 0.04 * (1 - skill));

  const stats: ConveyorStats = {
    spawned: expected,
    perfect,
    good,
    wrong,
    deferred,
    missed,
    escaped,
    misfires,
  };

  return {
    stats,
    bestCombo: Math.round(correct * (0.3 + 0.55 * skill)),
    config,
    elapsedMs: config.sessionSeconds * 1000,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const ability = autoResolveScore(input, AUTO_RESOLVE_STATS, rng);
  const config = createConveyorConfig(input);
  const summary = simulateShift(ability, config);
  // The same weighting as live play, then the hard cap: auto-resolve never beats a real player.
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  const metrics = buildResult(input, summary, { autoResolved: true, score }).metrics;
  // capAutoResolve is the contract's single source of the cap and the auto-resolved shape.
  return capAutoResolve(input, score, { metrics, masteryGain: masteryGainFor(score) });
}
