/**
 * Diagnostic Puzzle — stat-based auto-resolve.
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
  createDiagnosticConfig,
  masteryGainFor,
  metricsFrom,
  type DiagnosticStats,
  type DiagnosticSummary,
} from './logic';
import { resolveDiagnosticSkin } from './skins';

function round(value: number): number {
  return Math.round(value);
}

export function simulateShift(ability: number, input: MinigameInput): DiagnosticSummary {
  const skin = resolveDiagnosticSkin(input);
  const config = createDiagnosticConfig(input);
  const expected = config.expectedCases;
  const skill = clamp01(ability / AUTO_RESOLVE_SCORE_CAP);

  const closed = Math.max(1, Math.min(expected, round(expected * clamp01(0.5 + 0.5 * skill))));
  const accuracyRate = clamp01(0.45 + 0.5 * skill);
  const solved = Math.min(closed, round(closed * accuracyRate));
  const wrong = closed - solved;
  const carePerCase = clamp01((0.55 + 0.45 * skill) * (0.86 + 0.12 * skill));
  const qualitySum = solved * carePerCase;
  const certaintySum = closed * carePerCase;
  const testsRun = Math.max(closed, round(closed * (2.1 + (1 - skill) * 1.5)));

  const stats: DiagnosticStats = {
    casesSolved: solved,
    casesWrong: wrong,
    testsRun,
    qualitySum,
    certaintySum,
    handsOn: solved * 2,
    bedside: closed * carePerCase,
    solved,
    missed: wrong,
    responses: closed * 3,
    responseQualitySum: closed * 3 * (0.4 + 0.6 * skill),
  };

  return {
    stats,
    config,
    skinId: skin.id,
    elapsedMs: config.sessionSeconds * 1000,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveDiagnosticSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateShift(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
