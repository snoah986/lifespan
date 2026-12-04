/**
 * Market Terminal — stat-based auto-resolve.
 *
 * Characters with better analytical and stress-tolerance stats are assumed to size orders
 * sensibly and avoid the worst spread. The shared cap keeps auto-play below a played session.
 */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { readWorldContext } from '../shared/worldContext';
import { REGIME_INDEX, REGIME_VOLATILITY, marketSeed } from './logic';
import { resolveMarketSkin } from './skins';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveMarketSkin(input);
  const seed = marketSeed(readWorldContext(input), skin);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const skill = clamp01((ability - 0.08) / 0.62);
  const noise = (rng.next() - 0.5) * 7;
  const returnPct = Math.max(-85, Math.min(85, (skill - 0.45) * 34 + noise - input.difficulty * 8));
  const startingCash = skin.startingCash;
  const fees = startingCash * (0.0009 + input.difficulty * 0.0012 + (1 - skill) * 0.0015);
  const drawdown = Math.max(0, 6 + (1 - skill) * 26 + input.difficulty * 8 + (rng.next() - 0.5) * 4);
  const netWorth = Math.max(0, startingCash * (1 + returnPct / 100) - fees);
  // Trust helps, leverage and a wild regime hurt.
  const contextBias =
    (seed.partnerTrust / 100 - 0.5) * 0.06 -
    Math.min(0.6, seed.leveragePct / 100) * 0.1 -
    (REGIME_VOLATILITY[seed.regime] - 1) * 0.06;
  const score = Math.min(
    AUTO_RESOLVE_SCORE_CAP,
    clamp01(
      0.5 +
        (returnPct / 100) * 1.1 +
        (skill - 0.5) * 0.12 -
        (fees / startingCash) * 8 -
        (drawdown / 100) * 0.1 +
        contextBias,
    ),
  );
  const orders = Math.round(3 + skill * 10 + input.targetDurationSec / 45);
  // Risk-loop parity with the playable book, derived only from the resolved skill.
  const streak = Math.round(skill * 6);
  const gambles = Math.max(0, Math.round(1 + skill * 3));
  const gambleWins = Math.min(gambles, Math.round(gambles * (0.3 + skill * 0.4)));
  const momentum = Math.round(clamp01(skill * 0.8 + 0.1) * 100) / 100;
  const tier = streak >= 7 ? 3 : streak >= 4 ? 2 : streak >= 2 ? 1 : 0;
  const streakIncidents: string[] = [];
  if (tier >= 2) streakIncidents.push('hot_streak');
  if (gambleWins > 0) streakIncidents.push('gamble_landed');

  return capAutoResolve(input, score, {
    masteryGain: Math.round((0.08 + 0.18 * score) * 1000) / 1000,
    metrics: {
      netWorth: Math.round(netWorth * 100) / 100,
      returnPct: Math.round(returnPct * 100) / 100,
      orders,
      fees: Math.round(fees * 100) / 100,
      maxDrawdownPct: Math.round(drawdown * 100) / 100,
      sessionSeconds: input.targetDurationSec,
      positionCount: Math.min(3, Math.max(1, Math.round(1 + skill * 3))),
      rugPulls: skin.id === 'memecoin' && skill < 0.35 ? 1 : 0,
      controlStake: skin.id === 'venture_equity' && skill > 0.78 ? 1 : 0,
      stakePct: skin.id === 'venture_equity' ? Math.round(20 + skill * 45) : 0,
      stakeValue: Math.round(startingCash * 0.3 * (1 + returnPct / 100)),
      payout: Math.round(netWorth - startingCash),
      valuation: Math.round(seed.valuation * (1 + returnPct / 100)),
      leveragePct: seed.leveragePct,
      partnerTrust: seed.partnerTrust,
      clueCount: seed.clues.length,
      regime: REGIME_INDEX[seed.regime],
      regimeVolatility: REGIME_VOLATILITY[seed.regime],
      regimeShifts: 0,
      streak,
      bestStreak: streak,
      momentum,
      tier,
      gambles,
      gambleWins,
      gambleLosses: gambles - gambleWins,
      gambleRate: gambles === 0 ? 0 : Math.round((gambleWins / gambles) * 100) / 100,
    },
    incidents: [
      ...(skin.id === 'memecoin' && skill < 0.35
        ? ['rug_pull']
        : skin.id === 'venture_equity' && skill > 0.78
          ? ['control_stake']
          : []),
      ...streakIncidents,
    ],
  });
}
