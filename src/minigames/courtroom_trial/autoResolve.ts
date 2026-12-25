/** A hearing from stats alone: marked by the same rules as a played one and capped by the contract. */
import type { RandomStream } from '../../engine/rng';
import { AUTO_RESOLVE_SCORE_CAP, autoResolveScore, capAutoResolve, type MinigameInput, type MinigameResult } from '../types';
import { WIN_AT, clamp01, computeScore, createConfig, emptyTally, incidentsFrom, masteryGainFor, metricsFrom, outcomeOf, type CourtTally } from './logic';

/** Turn an ability (0 to 1) into a hearing that tells the same story as its score. */
export function simulateHearing(ability: number, difficulty: number): CourtTally {
  const k = clamp01(ability * 1.05 + 0.12 - difficulty * 0.22); const t = emptyTally();
  t.challenges = 5; t.hits = Math.round(5 * k); t.landed = t.hits * 0.85; t.flops = Math.round((1 - k) * 3);
  t.objections = 4; t.sustained = Math.round(4 * k); t.overruled = Math.round((1 - k) * 2); t.letGo = t.objections - t.sustained;
  t.closingRounds = 3; t.closing = 3 * k * 0.8; t.favour = clamp01(0.14 + 0.72 * k); t.patience = clamp01(0.35 + 0.6 * k); t.bestStreak = Math.round(k * 5);
  return t;
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const config = createConfig(input); const tally = simulateHearing(autoResolveScore(input, config.skin.attributes, rng), input.difficulty);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(tally)); const o = outcomeOf(tally, config, score);
  return capAutoResolve(input, score, {
    metrics: metricsFrom(tally, config, score), masteryGain: masteryGainFor(score), incidents: incidentsFrom(tally, tally.favour >= WIN_AT),
    verdict: o.verdict, sentenceMultiplier: o.sentenceMultiplier, payoutMultiplier: o.payoutMultiplier, reputationDelta: o.reputationDelta,
  });
}
