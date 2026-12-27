import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import { awardStreak } from '../shared/risk';
import {
  advanceMarket,
  availableTradeActions,
  buildMarketResult,
  createMarketConfig,
  createMarketState,
  diligenceVerdict,
  executeTrade,
  netWorth,
  positionFor,
  quote,
  selectedAsset,
  selectedAction,
  shortFor,
  summarizeMarket,
} from './logic';
import { resolveMarketSkin } from './skins';
import { createMarketWaveState, marketWaveScore } from './wave';
import { sampleInput, seeded } from './testFixtures';

function stateFor(overrides: Parameters<typeof sampleInput>[0] = {}) {
  const input = sampleInput(overrides);
  const skin = resolveMarketSkin(input);
  return { input, skin, state: createMarketState(input, skin, seeded(`state-${JSON.stringify(overrides)}`)) };
}

function run(state: ReturnType<typeof stateFor>['state'], ms: number, seed = 'run') {
  const rng = seeded(seed);
  for (let elapsed = 0; elapsed < ms; elapsed += 100) advanceMarket(state, 100, rng);
}

describe('market terminal logic', () => {
  it('creates a deterministic opening book', () => {
    const input = sampleInput();
    const skin = resolveMarketSkin(input);
    const first = createMarketState(input, skin, seeded('opening'));
    const second = createMarketState(input, skin, seeded('opening'));
    expect(second).toEqual(first);
    expect(first.assets).toHaveLength(3);
    expect(first.cash).toBe(skin.startingCash);
    expect(first.startNetWorth).toBe(skin.startingCash);
    expect(first.assets[0]!.candles.length).toBeGreaterThan(0);
  });

  it('advances prices, candles and news deterministically', () => {
    const input = sampleInput({ targetDurationSec: 75 });
    const skin = resolveMarketSkin(input);
    const first = createMarketState(input, skin, seeded('tick'));
    const second = createMarketState(input, skin, seeded('tick'));
    const rngA = seeded('tick-run');
    const rngB = seeded('tick-run');
    for (let index = 0; index < 120; index++) {
      advanceMarket(first, 100, rngA);
      advanceMarket(second, 100, rngB);
    }
    expect(second.assets.map((asset) => asset.price)).toEqual(first.assets.map((asset) => asset.price));
    expect(second.news).toEqual(first.news);
    expect(first.assets[0]!.candles.length).toBeGreaterThan(1);
    expect(first.news.length).toBeGreaterThan(0);
    expect(first.elapsedMs).toBe(12_000);
  });

  it('pays the ask and charges spread, fees and size slippage', () => {
    const { state } = stateFor();
    const asset = selectedAsset(state);
    const before = quote(asset);
    const cashBefore = state.cash;
    const result = executeTrade(state, 'buy_max');
    const position = positionFor(state, asset.spec.id);
    expect(result.ok).toBe(true);
    expect(position).toBeDefined();
    expect(position!.units).toBeGreaterThan(0);
    expect(position!.avgPrice).toBeGreaterThan(before.ask);
    expect(state.cash).toBeLessThan(cashBefore);
    expect(state.feesPaid).toBeGreaterThan(0);
    expect(state.slippagePaid).toBeGreaterThan(0);
    expect(netWorth(state)).toBeLessThan(state.startNetWorth);
  });

  it('supports half closes and a full short/cover cycle', () => {
    const { state } = stateFor();
    expect(executeTrade(state, 'buy_50').ok).toBe(true);
    const asset = selectedAsset(state);
    const units = positionFor(state, asset.spec.id)!.units;
    expect(executeTrade(state, 'sell_half').ok).toBe(true);
    expect(positionFor(state, asset.spec.id)!.units).toBeLessThan(units);
    expect(executeTrade(state, 'close').ok).toBe(true);
    expect(positionFor(state, asset.spec.id)).toBeUndefined();

    expect(availableTradeActions(state)).toContain('open_short');
    expect(executeTrade(state, 'open_short').ok).toBe(true);
    expect(shortFor(state, asset.spec.id)).toBeDefined();
    expect(executeTrade(state, 'cover_half').ok).toBe(true);
    expect(executeTrade(state, 'cover_all').ok).toBe(true);
    expect(shortFor(state, asset.spec.id)).toBeUndefined();
  });

  it('lets a venture buyer take control and use diligence', () => {
    const { state } = stateFor({
      skin: { id: 'venture_deal_2010s', jobId: 'private_equity_scout', label: 'Private equity', palette: '2010s' },
    });
    const asset = selectedAsset(state);
    expect(executeTrade(state, 'buy_max').ok).toBe(true);
    expect(positionFor(state, asset.spec.id)!.units).toBeGreaterThanOrEqual(51);
    expect(state.flags.controlStake).toBe(true);
    expect(state.incidents).toContain('control_stake');
    expect(executeTrade(state, 'diligence').ok).toBe(true);
    expect(state.diligence[asset.spec.id]).toBe(true);
    expect(state.analyses).toBe(1);
  });

  it('scales the clock, news, volatility and fees with inputs', () => {
    const skin = resolveMarketSkin(sampleInput());
    const minimal = createMarketConfig(sampleInput({ intensity: 'minimal', difficulty: 0, targetDurationSec: 30 }), skin);
    const intense = createMarketConfig(sampleInput({ intensity: 'intense', difficulty: 1, targetDurationSec: 150 }), skin);
    expect(minimal.sessionSeconds).toBe(30);
    expect(intense.sessionSeconds).toBe(150);
    expect(minimal.volatilityScale).toBeLessThan(intense.volatilityScale);
    expect(minimal.newsIntervalMs).toBeGreaterThan(intense.newsIntervalMs);
    expect(minimal.candleMs).toBeGreaterThan(intense.candleMs);
    expect(minimal.feeScale).toBeLessThan(intense.feeScale);
    expect(minimal.dividendIntervalMs).toBeLessThan(intense.dividendIntervalMs);
  });

  it('values venture stakes from revenue, debt and partner trust', () => {
    const { state } = stateFor({
      skin: { id: 'venture_deal_2010s', jobId: 'private_equity_scout', label: 'Private equity', palette: '2010s' },
    });
    const asset = selectedAsset(state);
    expect(asset.spec.venture).toBeDefined();
    expect(asset.fairValue).toBeGreaterThan(0);
    expect(asset.fairValue).not.toBe(asset.spec.basePrice);
    const verdict = diligenceVerdict(asset);
    expect(verdict.fair).toBe(asset.fairValue);
    expect(['UNDERVALUED', 'FAIR', 'OVERPRICED']).toContain(verdict.label);
    expect(asset.spec.venture?.clue.length).toBeGreaterThan(10);
  });

  it('accrues memecoin pool, hype and bonding progress, then graduates', () => {
    const { state } = stateFor({
      skin: { id: 'memecoin_desk_2020s', jobId: 'degen_trader', label: 'Degen', palette: '2020s' },
    });
    const asset = selectedAsset(state);
    const pool = asset.poolLiquidity;
    const bonding = asset.bondingProgress;
    run(state, 5_000, 'bonding');
    expect(asset.poolLiquidity).not.toBe(pool);
    expect(asset.bondingProgress).toBeGreaterThan(bonding);
    expect(asset.hype).toBeGreaterThanOrEqual(0);
    expect(asset.hype).toBeLessThanOrEqual(1);
    asset.bondingProgress = 99.99;
    run(state, 1_000, 'graduation');
    expect(state.flags.graduated).toBe(true);
    expect(state.incidents).toContain('pool_graduation');
  });

  it('pays dividends to a held equity position', () => {
    const { state } = stateFor({ targetDurationSec: 75 });
    expect(executeTrade(state, 'buy_max').ok).toBe(true);
    run(state, 23_000, 'dividend');
    expect(state.dividends).toBeGreaterThan(0);
    expect(state.incidents).toContain('dividend_collected');
  });

  it('ends at the target duration with a valid result', () => {
    const { state, input } = stateFor({ targetDurationSec: 20 });
    run(state, 21_000, 'close');
    expect(state.finished).toBe(true);
    expect(state.reason).toBe('timeout');
    const summary = summarizeMarket(state);
    expect(summary.score).toBeGreaterThanOrEqual(0);
    expect(summary.score).toBeLessThanOrEqual(1);
    const result = buildMarketResult(state, input, 20_000, false);
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.metrics.netWorth).toBeGreaterThanOrEqual(0);
    expect(result.incidents).toContain('closing_bell');
  });

  it('rejects orders that do not fit the current ticket', () => {
    const { state } = stateFor({ skin: { id: 'venture_deal_2010s', jobId: 'owner', label: 'Owner', palette: '2010s' } });
    expect(executeTrade(state, 'open_short').ok).toBe(false);
    expect(executeTrade(state, 'close').ok).toBe(false);
    expect(selectedAction(state)).toBe('buy_25');
  });

  it('seeds the primary asset from the world business and market context', () => {
    const input = sampleInput({
      skin: { id: 'venture_deal_2010s', jobId: 'private_equity_scout', label: 'Private equity', palette: '2010s' },
      context: {
        companyName: 'Harbour & Finch',
        ticker: 'HFN',
        sector: 'Banking',
        valuation: 2_400_000,
        revenue: 900_000,
        debt: 600_000,
        partnerTrust: 31,
        dueDiligence: ['a soft quarter was booked as a one-off'],
        regime: 'credit crunch: forced sellers',
      },
    });
    const state = createMarketState(input, resolveMarketSkin(input), seeded('context-seed'));
    const asset = state.assets[state.seed.primaryIndex]!;
    expect(state.seed.primaryIndex).toBe(0);
    expect(asset.spec.name).toBe('Harbour & Finch');
    expect(asset.spec.symbol).toBe('HFN');
    expect(asset.spec.basePrice).toBeCloseTo(24_000, 5);
    expect(asset.spec.venture?.revenue).toBe(900_000);
    expect(asset.spec.venture?.debt).toBe(600_000);
    expect(asset.spec.venture?.partnerTrust).toBeCloseTo(0.31, 5);
    expect(asset.spec.venture?.clue).toContain('soft quarter');
    expect(state.seed.leveragePct).toBe(25);
    expect(state.seed.partnerTrust).toBe(31);
    expect(state.seed.clues).toHaveLength(1);
    expect(state.seed.regime).toBe('bear');
    expect(state.seed.sector).toBe('finance');
    expect(state.regime).toBe('bear');
    expect(state.news[0]?.headline).toContain('diligence');
    expect(state.status).toContain('Harbour & Finch');
    expect(createMarketState(input, resolveMarketSkin(input), seeded('context-seed'))).toEqual(state);
  });

  it('maps a company valuation onto a playable share price', () => {
    const input = sampleInput({
      context: { companyName: 'Cobalt Grid', ticker: 'CBL', sector: 'tech', valuation: 186_000_000, regime: 'dot-com boom' },
    });
    const state = createMarketState(input, resolveMarketSkin(input), seeded('equity-context'));
    const primary = state.assets[state.seed.primaryIndex]!;
    expect(primary.spec.symbol).toBe('CBL');
    expect(primary.spec.name).toBe('Cobalt Grid');
    expect(primary.spec.basePrice).toBeLessThanOrEqual(900);
    expect(primary.spec.basePrice).toBeGreaterThan(0);
    expect(state.seed.regime).toBe('bubble');
    expect(state.regime).toBe('bull');
  });

  it('scales opening volatility with the market regime', () => {
    const skin = resolveMarketSkin(sampleInput());
    const config = (regime: string) =>
      createMarketConfig(sampleInput({ context: { marketRegime: regime } }), skin);
    expect(config('volatile').volatilityScale).toBeGreaterThan(config('stagnant').volatilityScale);
    expect(config('bubble').volatilityScale).toBeGreaterThan(config('bull').volatilityScale);
    expect(config('bear').volatilityScale).toBeGreaterThan(config('stagnant').volatilityScale);
  });

  it('reports stake, payout, valuation and regime metrics in the result', () => {
    const input = sampleInput({
      skin: { id: 'venture_deal_2010s', jobId: 'private_equity_scout', label: 'Private equity', palette: '2010s' },
      context: {
        companyName: 'Harbour & Finch',
        ticker: 'HFN',
        valuation: 2_400_000,
        revenue: 900_000,
        debt: 1_800_000,
        partnerTrust: 20,
        dueDiligence: ['heavy leverage against the valuation', 'the partner keeps a second set of books'],
        regime: 'volatile',
      },
    });
    const state = createMarketState(input, resolveMarketSkin(input), seeded('metrics'));
    expect(executeTrade(state, 'buy_max').ok).toBe(true);
    run(state, 21_000, 'metrics');
    const summary = summarizeMarket(state);
    expect(summary.metrics.stakePct).toBeGreaterThan(0);
    expect(summary.metrics.stakeValue).toBeGreaterThan(0);
    expect(summary.metrics.valuation).toBeGreaterThan(0);
    expect(summary.metrics.leveragePct).toBe(75);
    expect(summary.metrics.partnerTrust).toBe(20);
    expect(summary.metrics.clueCount).toBe(2);
    expect(summary.metrics.regime).toBe(2);
    expect(summary.metrics.regimeVolatility).toBe(1.5);
    const closingNetWorth = summary.metrics.netWorth ?? 0;
    expect(closingNetWorth).toBeGreaterThan(0);
    expect(summary.metrics.payout).toBeCloseTo(closingNetWorth - state.startNetWorth, 0);
    expect(summary.incidents).toContain('regime_volatile');
    expect(summary.incidents).toContain('diligence_flags');
    expect(summary.incidents).toContain('over_leveraged');
    const built = buildMarketResult(state, input, 21_000, false);
    expect(built.metrics.valuation).toBe(summary.metrics.valuation);
    expect(built.metrics.regime).toBe(2);
    expect(built.metrics.stakePct).toBe(summary.metrics.stakePct);
  });

  it('presses a bet with a cooldown and reports the risk loop in the result', () => {
    const input = sampleInput();
    const state = createMarketState(input, resolveMarketSkin(input), seeded('press'));
    const before = state.cash;
    expect(executeTrade(state, 'gamble').ok).toBe(true);
    expect(state.risk.gambles).toBe(1);
    expect(state.risk.gambleWins + state.risk.gambleLosses).toBe(1);
    expect(state.cash).not.toBe(before);
    expect(state.lastGambleMs).toBe(state.elapsedMs);
    expect(executeTrade(state, 'gamble').ok).toBe(false);
    expect(state.risk.gambles).toBe(1);

    run(state, 2_500, 'press');
    expect(executeTrade(state, 'gamble').ok).toBe(true);
    expect(state.risk.gambles).toBe(2);

    const summary = summarizeMarket(state);
    expect(summary.metrics.gambles).toBe(2);
    expect(summary.metrics.gambleWins).toBe(state.risk.gambleWins);
    expect(summary.metrics.bestStreak).toBeGreaterThanOrEqual(summary.metrics.streak ?? 0);
    expect(summary.metrics.tier).toBeGreaterThanOrEqual(0);
    expect(summary.incidents.some((id) => id === 'gamble_landed' || id === 'gamble_missed')).toBe(true);
    expect(() => MinigameResultSchema.parse(buildMarketResult(state, input, 5_000, false))).not.toThrow();
  });

  it('settles a landed bet as profit and a missed call as a lost stake', () => {
    const input = sampleInput();
    const winRng = { next: () => 0 } as unknown as RandomStream;
    const winState = createMarketState(input, resolveMarketSkin(input), seeded('win'));
    const winCash = winState.cash;
    expect(executeTrade(winState, 'gamble', winRng).ok).toBe(true);
    expect(winState.risk.gambleWins).toBe(1);
    expect(winState.risk.streak).toBeGreaterThan(0);
    expect(winState.cash).toBeGreaterThan(winCash);

    const lossRng = { next: () => 0.99 } as unknown as RandomStream;
    const lossState = createMarketState(input, resolveMarketSkin(input), seeded('loss'));
    awardStreak(lossState.risk, 1);
    awardStreak(lossState.risk, 1);
    const lossCash = lossState.cash;
    expect(executeTrade(lossState, 'gamble', lossRng).ok).toBe(true);
    expect(lossState.risk.gambleLosses).toBe(1);
    expect(lossState.risk.streak).toBe(0);
    expect(lossState.cash).toBeLessThan(lossCash);
    expect(lossState.cash).toBeGreaterThan(lossCash * 0.7);
    expect(summarizeMarket(lossState).incidents).toContain('gamble_missed');
  });

  it('keeps the gamble out of reach without cash', () => {
    const input = sampleInput();
    const state = createMarketState(input, resolveMarketSkin(input), seeded('broke'));
    state.cash = 10;
    const result = executeTrade(state, 'gamble');
    expect(result.ok).toBe(false);
    expect(state.risk.gambles).toBe(0);
  });
});

describe('wave market scoring', () => {
  it('keeps watching below the reward line and rewards a real, well-timed position', () => {
    const { input, skin } = stateFor();
    const idle = createMarketWaveState(input, skin, seeded('wave-idle'));
    expect(marketWaveScore(idle)).toBeLessThan(0.35);

    const traded = createMarketWaveState(input, skin, seeded('wave-traded'));
    traded.entries = 1;
    traded.topExits = 1;
    traded.cash = traded.startCash * 1.08;
    expect(marketWaveScore(traded)).toBeGreaterThan(marketWaveScore(idle) + 0.3);
  });
});
