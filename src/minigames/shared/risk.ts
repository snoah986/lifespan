/**
 * Shared streak / momentum / gamble loop for the story minigames.
 *
 * Every module keeps a `RiskTrack` in its state: clean successes build a streak and
 * momentum, failures break it, and the "push your luck" action trades safety for a
 * momentum-scaled payout. Everything is pure and deterministic — the caller passes the
 * seeded minigame stream, never Math.random.
 */
import type { RandomStream } from '../../engine/rng';

export type RiskTier = 'cold' | 'warm' | 'hot' | 'blazing';

export const RISK_TIERS: readonly RiskTier[] = ['cold', 'warm', 'hot', 'blazing'];

export interface RiskTrack {
  /** Consecutive clean results; reset by any failure. */
  streak: number;
  bestStreak: number;
  /** 0 … 1 momentum that decays a little on every action and feeds gamble odds. */
  momentum: number;
  gambles: number;
  gambleWins: number;
  gambleLosses: number;
}

export interface GambleOutcome {
  /** True when the bold play landed. */
  win: boolean;
  /** Payout multiplier applied by the caller (1 on a loss). */
  multiplier: number;
  /** 0 … 1 chance that was rolled, clamped so a gamble is never a certainty. */
  chance: number;
}

/** Streak needed to leave the cold tier. */
export const TIER_STEPS: Readonly<Record<RiskTier, number>> = {
  cold: 0,
  warm: 2,
  hot: 4,
  blazing: 7,
};

export function createRiskTrack(): RiskTrack {
  return { streak: 0, bestStreak: 0, momentum: 0, gambles: 0, gambleWins: 0, gambleLosses: 0 };
}

export function riskTier(track: RiskTrack): RiskTier {
  if (track.streak >= TIER_STEPS.blazing) return 'blazing';
  if (track.streak >= TIER_STEPS.hot) return 'hot';
  if (track.streak >= TIER_STEPS.warm) return 'warm';
  return 'cold';
}

/** 1 at no streak, up to 1.6 while blazing; the multiplier on gamble payouts. */
export function momentumMultiplier(track: RiskTrack): number {
  const tier = riskTier(track);
  const base = tier === 'blazing' ? 1.45 : tier === 'hot' ? 1.3 : tier === 'warm' ? 1.15 : 1;
  return Math.round((base + track.momentum * 0.15) * 100) / 100;
}

/** A clean result extends the streak and warms momentum. */
export function awardStreak(track: RiskTrack, weight = 1): void {
  track.streak += 1;
  track.bestStreak = Math.max(track.bestStreak, track.streak);
  track.momentum = Math.min(1, track.momentum + 0.18 * Math.max(0.2, weight));
}

/** A failure resets the streak and cools momentum; it never goes negative. */
export function breakStreak(track: RiskTrack, weight = 1): void {
  track.streak = 0;
  track.momentum = Math.max(0, track.momentum - 0.25 * Math.max(0.2, weight));
}

/** Slow decay applied every turn so momentum has to be earned again. */
export function decayMomentum(track: RiskTrack, amount = 0.04): void {
  track.momentum = Math.max(0, track.momentum - amount);
}

/**
 * Resolve a "push your luck" play. `baseChance` is the module's own odds at no momentum;
 * the streak tier and momentum lift it slightly, and it is always capped below certainty
 * so the gamble keeps real downside.
 */
export function resolveGamble(
  track: RiskTrack,
  rng: RandomStream,
  baseChance: number,
  options: { readonly floor?: number; readonly ceiling?: number } = {},
): GambleOutcome {
  const floor = options.floor ?? 0.2;
  const ceiling = options.ceiling ?? 0.78;
  const lift = track.momentum * 0.12 + Math.min(0.12, track.streak * 0.015);
  const chance = Math.min(ceiling, Math.max(floor, baseChance + lift));
  const win = rng.next() < chance;
  track.gambles += 1;
  if (win) {
    track.gambleWins += 1;
    awardStreak(track, 1.4);
    return { win, multiplier: momentumMultiplier(track), chance };
  }
  track.gambleLosses += 1;
  breakStreak(track, 1.5);
  return { win, multiplier: 1, chance };
}

export interface RiskMetrics {
  streak: number;
  bestStreak: number;
  momentum: number;
  tier: number;
  gambles: number;
  gambleWins: number;
  gambleLosses: number;
  gambleRate: number;
}

/** Numeric metrics for the shared result payload (regime codes are 0-based indices). */
export function riskMetrics(track: RiskTrack): RiskMetrics {
  return {
    streak: track.streak,
    bestStreak: track.bestStreak,
    momentum: Math.round(track.momentum * 100) / 100,
    tier: RISK_TIERS.indexOf(riskTier(track)),
    gambles: track.gambles,
    gambleWins: track.gambleWins,
    gambleLosses: track.gambleLosses,
    gambleRate: track.gambles === 0 ? 0 : Math.round((track.gambleWins / track.gambles) * 100) / 100,
  };
}

/** Incident tags for the result payload, keeping the snake_case contract. */
export function riskIncidents(track: RiskTrack): string[] {
  const incidents: string[] = [];
  const tier = riskTier(track);
  if (tier === 'blazing') incidents.push('blazing_streak');
  else if (tier === 'hot') incidents.push('hot_streak');
  if (track.gambleWins > 0) incidents.push('gamble_landed');
  if (track.gambleLosses > 0) incidents.push('gamble_missed');
  if (track.gambles >= 3 && track.gambleWins === 0) incidents.push('reckless');
  return incidents;
}

/** Compact HUD readout, e.g. `BLAZING ×9` — short enough for narrow canvases. */
export function riskLabel(track: RiskTrack): string {
  const tier = riskTier(track).toUpperCase();
  return `${tier} ×${track.streak}`;
}
