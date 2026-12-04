/** Live Performance — stat-based auto-resolve. */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { readWorldContext } from '../shared/worldContext';
import { MAX_LIVE_SECONDS, MIN_LIVE_SECONDS } from './logic';
import { resolveLiveSkin } from './skins';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveLiveSkin(input);
  const context = readWorldContext(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const jitter = (rng.next() - 0.5) * 0.09;
  // Standing fills a room before the first cue; attention already on you tightens it.
  const contextBias =
    ((context.clout - 50) * 0.08 + (context.reputation - 50) * 0.08 - (context.pressHeat - 50) * 0.09) / 100;
  const score = Math.min(
    AUTO_RESOLVE_SCORE_CAP,
    clamp01(0.4 + ability * 0.42 - input.difficulty * 0.12 + contextBias + jitter),
  );
  const safe = Math.round(3 + score * 8);
  const showstoppers = Math.max(0, Math.round(score * 5 - 1));
  const hits = Math.round(showstoppers * (0.2 + score * 0.6));
  const walkout = score < 0.18 ? 1 : 0;
  const debate = skin.id === 'election_debate';
  const promised = debate ? Math.round(1 + score * 3) : 0;
  const budgetRisk = debate ? Math.round((1 - score) * 55 + promised * 6) : 0;
  const sessionSeconds = Math.round(
    Math.min(MAX_LIVE_SECONDS, Math.max(MIN_LIVE_SECONDS, input.targetDurationSec)),
  );
  // Deterministic stand-in for the live streak/gamble ledger (no extra rng draws).
  const bestStreak = Math.round(score * 5);
  const gambles = Math.max(0, Math.round(score * 3 - 1));
  const gambleWins = Math.round(gambles * score);
  const riskTier = score >= 0.72 ? 3 : score >= 0.5 ? 2 : score >= 0.28 ? 1 : 0;
  return capAutoResolve(input, score, {
    masteryGain: Math.round((0.08 + 0.18 * score) * 1000) / 1000,
    metrics: {
      hype: Math.round(38 + score * 55),
      composure: Math.round(52 + score * 42),
      stamina: Math.round(48 + score * 44),
      safe,
      showstoppers,
      showstopperHits: hits,
      showstopperMisses: showstoppers - hits,
      missed: Math.round((1 - score) * 4),
      recovered: Math.round((1 - score) * 3),
      promised,
      budgetRisk,
      voterSwing: debate ? Math.round(clamp01(score * 0.8 + 0.1) * 100) : 0,
      clout: context.clout,
      reputation: context.reputation,
      pressHeat: context.pressHeat,
      rivals: context.rivals.length,
      planks: context.policyPlanks.length,
      bestStreak,
      streak: bestStreak,
      momentum: Math.round(score * 100) / 100,
      tier: riskTier,
      gambles,
      gambleWins,
      gambleLosses: gambles - gambleWins,
      gambleRate: gambles === 0 ? 0 : Math.round((gambleWins / gambles) * 100) / 100,
      finale: walkout ? 0 : 1,
      sessionSeconds,
    },
    incidents: walkout
      ? ['walkout', ...(debate ? ['promises_made'] : [])]
      : [
          ...(score > 0.5 ? ['standing_ovation', 'showstopper_landed'] : ['finale']),
          ...(riskTier === 3 ? ['blazing_streak'] : riskTier === 2 ? ['hot_streak'] : []),
          ...(gambleWins > 0 ? ['gamble_landed'] : []),
          ...(gambles - gambleWins > 0 ? ['gamble_missed'] : []),
          ...(debate ? ['promises_made'] : []),
        ],
  });
}
