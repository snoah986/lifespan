/**
 * Legal Argument — stat-based auto-resolve.
 *
 * The simulated session scores itself with the same averaging function as live play and passes
 * through the contract's hard cap, so character stats produce a plausible, replayable result
 * without the host mounting a game.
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
  createLegalConfig,
  incidentsFrom,
  masteryGainFor,
  metricsFrom,
  type LegalStats,
  type LegalSummary,
} from './logic';
import { resolveLegalSkin, type LegalSkin } from './skins';

/** Turn an ability (0–1) into a session that tells the same story as its score. */
export function simulateArgument(ability: number, input: MinigameInput, skin: LegalSkin): LegalSummary {
  const config = createLegalConfig(input, skin.challenges.length);
  const planned = config.plannedRounds;
  const skill = clamp01(ability);

  const both = Math.min(planned, Math.round(planned * clamp01(0.1 + skill)));
  let remaining = planned - both;
  const lawOnly = Math.min(remaining, Math.round(remaining * 0.4));
  remaining -= lawOnly;
  const evidenceOnly = Math.min(remaining, Math.round(remaining * 0.3));
  remaining -= evidenceOnly;
  const neither = remaining;

  const answered = both + lawOnly + evidenceOnly + neither;
  const stats: LegalStats = {
    answered,
    bothMatched: both,
    lawMatched: both + lawOnly,
    evidenceMatched: both + evidenceOnly,
    missed: 0,
  };
  const qualitySum = both * 1 + lawOnly * 0.45 + evidenceOnly * 0.3;
  const sessionMs = config.sessionSeconds * 1000;

  return {
    stats,
    config,
    skinId: skin.id,
    plannedRounds: planned,
    answeredRounds: answered,
    qualitySum,
    elapsedMs: Math.round(Math.min(sessionMs, sessionMs * (0.35 + 0.4 * skill))),
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveLegalSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateArgument(ability, input, skin);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
    incidents: incidentsFrom(summary),
  });
}
