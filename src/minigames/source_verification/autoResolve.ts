/**
 * Source Verification — stat-based auto-resolve.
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
  createSourceConfig,
  masteryGainFor,
  metricsFrom,
  type SourceStats,
  type SourceSummary,
} from './logic';
import { resolveSourceSkin } from './skins';

function round(value: number): number {
  return Math.round(value);
}

export function simulateSession(ability: number, input: MinigameInput): SourceSummary {
  const skin = resolveSourceSkin(input);
  const config = createSourceConfig(input);
  const expected = config.expectedClaims;
  const skill = clamp01(ability / AUTO_RESOLVE_SCORE_CAP);
  const difficulty = config.difficulty;

  const filed = Math.min(expected, Math.max(1, round(expected * clamp01(0.4 + 0.5 * skill))));
  const wrongVerdicts = Math.max(
    0,
    filed - round(filed * clamp01(0.3 + 0.62 * skill - 0.25 * difficulty)),
  );
  const overclaims = Math.min(wrongVerdicts, round(filed * clamp01(0.05 + 0.04 * difficulty - 0.04 * skill)));
  const underclaims = Math.min(
    wrongVerdicts - overclaims,
    round(filed * clamp01(0.06 - 0.04 * skill)),
  );
  const verdictCorrect = filed - wrongVerdicts;
  const sourceCorrect = Math.min(filed, round(filed * clamp01(0.25 + 0.6 * skill - 0.25 * difficulty)));
  const avgQuality =
    clamp01(0.3 + 0.75 * skill - 0.35 * difficulty) * (1 - 0.5 * (overclaims / Math.max(1, filed)));
  const qualitySum = Math.max(0, filed * avgQuality - overclaims * 0.3);
  const timeouts = Math.max(0, round(expected * 0.05 * (1 - skill)));

  const stats: SourceStats = {
    filed,
    verdictCorrect,
    sourceCorrect,
    overclaims,
    underclaims,
    timeouts,
    qualitySum,
    bestQuality: filed > 0 ? clamp01(avgQuality + 0.15) : 0,
  };

  return {
    stats,
    config,
    skinId: skin.id,
    elapsedMs: config.sessionSeconds * 1000,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveSourceSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateSession(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
