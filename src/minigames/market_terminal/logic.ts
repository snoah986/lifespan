/**
 * Market Terminal — pure seeded market simulation.
 *
 * The host feeds real frames; this module owns prices, candles, news, spreads and execution.
 * Everything here is deterministic for a given `RandomStream`, and no DOM or clock is touched.
 */
import type { RandomStream } from '../../engine/rng';
import {
  INTENSITIES,
  MinigameResultSchema,
  gradeForScore,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import {
  readWorldContext,
  type WorldContext,
  type WorldMarketRegime,
} from '../shared/worldContext';
import {
  awardStreak,
  breakStreak,
  createRiskTrack,
  decayMomentum,
  resolveGamble,
  riskIncidents,
  riskMetrics,
  type RiskTrack,
} from '../shared/risk';
import { resolveMarketSkin, type MarketAssetSpec, type MarketSkin } from './skins';

export const MARKET_TERMINAL_ID = 'market_terminal';
export const MAX_MARKET_STEP_MS = 200;
export const DILIGENCE_COST = 2_500;
export const GAMBLE_COOLDOWN_MS = 2_000;

/**
 * Deterministic stand-in used only when a headless caller presses a bet with no stream; the
 * real session always passes its seeded stream, so replays stay identical.
 */
function fallbackStream(state: MarketState): RandomStream {
  let seed = (state.elapsedMs + state.orders * 7_919 + state.risk.streak * 104_729 + 12_345) % 2_147_483_647;
  const next = (): number => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  return { name: 'market-gamble', next } as unknown as RandomStream;
}
const MAX_CANDLES = 64;
const EPSILON = 1e-9;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 1);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export type MarketRegime = 'bull' | 'bear' | 'sideways';
export type MarketEnding = 'timeout' | 'ruin';

/** Volatility multiplier applied to the configured scale for each world regime. */
export const REGIME_VOLATILITY: Readonly<Record<WorldMarketRegime, number>> = {
  bull: 0.92,
  bear: 1.2,
  volatile: 1.5,
  bubble: 1.35,
  stagnant: 0.72,
};

/** Stable numeric code for the regime, so the result payload stays `Record<string, number>`. */
export const REGIME_INDEX: Readonly<Record<WorldMarketRegime, number>> = {
  bull: 0,
  bear: 1,
  volatile: 2,
  bubble: 3,
  stagnant: 4,
};

/** The five world regimes collapse onto the three simulation regimes. */
export function toInternalRegime(regime: WorldMarketRegime): MarketRegime {
  if (regime === 'bull' || regime === 'bubble') return 'bull';
  if (regime === 'bear') return 'bear';
  return 'sideways';
}

/** The business/market facts a session is seeded with, resolved from the shared world context. */
export interface MarketContextSeed {
  readonly companyName: string;
  readonly ticker: string;
  readonly sector: string;
  readonly valuation: number;
  readonly revenue: number;
  readonly debt: number;
  /** 0–100 partner trust, as the world reports it. */
  readonly partnerTrust: number;
  /** Debt as a percentage of valuation. */
  readonly leveragePct: number;
  readonly clues: readonly string[];
  readonly regime: WorldMarketRegime;
  /** Index of the asset the context describes. */
  readonly primaryIndex: number;
}

export function marketSeed(context: WorldContext, skin: MarketSkin): MarketContextSeed {
  const named = skin.assets.findIndex(
    (asset) =>
      asset.symbol.toUpperCase() === context.ticker ||
      asset.name.toLowerCase() === context.companyName.toLowerCase(),
  );
  return {
    companyName: context.companyName,
    ticker: context.ticker,
    sector: context.sector,
    valuation: context.valuation,
    revenue: context.revenue,
    debt: context.debt,
    partnerTrust: context.partnerTrust,
    leveragePct: Math.round((context.debt / Math.max(1, context.valuation)) * 1000) / 10,
    clues: context.dueDiligenceClues,
    regime: context.marketRegime,
    primaryIndex: Math.max(0, named),
  };
}

/** Rewrite the primary asset so the world's company, price and books become the opening market. */
function seedSpec(spec: MarketAssetSpec, seed: MarketContextSeed, primary: boolean): MarketAssetSpec {
  if (!primary) return spec;
  const symbol = seed.ticker.length >= 2 ? seed.ticker.slice(0, 6) : spec.symbol;
  const name = seed.companyName.length > 0 ? seed.companyName : spec.name;
  if (spec.assetClass === 'venture') {
    const profile = spec.venture;
    return {
      ...spec,
      symbol,
      name,
      basePrice: Math.max(1, seed.valuation / 100),
      volatility: spec.volatility * (1 + clamp(seed.leveragePct / 100, 0, 0.6)),
      venture: profile
        ? {
            ...profile,
            revenue: seed.revenue,
            debt: seed.debt,
            partnerTrust: seed.partnerTrust / 100,
            clue: seed.clues[0] ?? profile.clue,
          }
        : profile,
    };
  }
  if (spec.assetClass === 'memecoin') {
    return { ...spec, symbol, name, basePrice: seed.valuation > 0 ? seed.valuation : spec.basePrice };
  }
  // A company valuation is not a share price: map it onto a playable per-share band.
  const sharePrice = seed.valuation > 0 ? clamp(seed.valuation / 1_000_000, 0.5, 900) : spec.basePrice;
  return { ...spec, symbol, name, basePrice: sharePrice };
}
export type TradeAction =
  | 'buy_25'
  | 'buy_50'
  | 'buy_max'
  | 'sell_half'
  | 'close'
  | 'open_short'
  | 'cover_half'
  | 'cover_all'
  | 'gamble'
  | 'diligence';

export interface MarketConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly candleMs: number;
  readonly newsIntervalMs: number;
  readonly regimeIntervalMs: number;
  readonly dividendIntervalMs: number;
  readonly volatilityScale: number;
  readonly feeScale: number;
  readonly startingCash: number;
}

export interface MarketCandle {
  readonly t: number;
  readonly open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketAssetState {
  readonly spec: MarketAssetSpec;
  price: number;
  /** Slow business value used by venture diligence and mean reversion. */
  fairValue: number;
  newsBias: number;
  candles: MarketCandle[];
  /** Memecoin pool depth and bonding-curve state. */
  poolLiquidity: number;
  hype: number;
  bondingProgress: number;
  graduated: boolean;
}

export interface MarketPosition {
  units: number;
  avgPrice: number;
  cost: number;
  openedAtMs: number;
}

export interface MarketShort {
  units: number;
  entryPrice: number;
  proceeds: number;
  openedAtMs: number;
}

export interface MarketNews {
  readonly id: number;
  readonly atMs: number;
  readonly headline: string;
  readonly impact: number;
  readonly assetId: string | null;
  readonly kind: string;
}

export interface MarketFlags {
  rugPull: boolean;
  controlStake: boolean;
  dividendCollected: boolean;
  marginCall: boolean;
  graduated: boolean;
}

export interface MarketState {
  readonly skin: MarketSkin;
  readonly config: MarketConfig;
  readonly context: WorldContext;
  readonly seed: MarketContextSeed;
  readonly assets: MarketAssetState[];
  readonly positions: Record<string, MarketPosition>;
  readonly shorts: Record<string, MarketShort>;
  readonly diligence: Record<string, boolean>;
  readonly news: MarketNews[];
  readonly flags: MarketFlags;
  readonly incidents: string[];
  cash: number;
  readonly startNetWorth: number;
  elapsedMs: number;
  selectedIndex: number;
  selectedAction: number;
  regime: MarketRegime;
  regimeShifts: number;
  regimeTimerMs: number;
  newsTimerMs: number;
  dividendTimerMs: number;
  nextNewsId: number;
  risk: RiskTrack;
  /** Elapsed time of the last pressed bet, so the desk cannot be spammed. */
  lastGambleMs: number;
  orders: number;
  analyses: number;
  feesPaid: number;
  slippagePaid: number;
  realizedPnl: number;
  dividends: number;
  peakNetWorth: number;
  maxDrawdownPct: number;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  reason: MarketEnding | null;
}

export interface MarketQuote {
  readonly bid: number;
  readonly ask: number;
  readonly mid: number;
}

export interface MarketTick {
  readonly finished: boolean;
  readonly reason: MarketEnding | null;
}

const PACING: Readonly<
  Record<Intensity, { volatility: number; news: number; fee: number; candle: number }>
> = {
  minimal: { volatility: 0.85, news: 1.15, fee: 0.85, candle: 1.1 },
  standard: { volatility: 1, news: 1, fee: 1, candle: 1 },
  intense: { volatility: 1.18, news: 0.8, fee: 1.18, candle: 0.85 },
};

export function createMarketConfig(input: MinigameInput, skin: MarketSkin): MarketConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = PACING[intensity];
  const sessionSeconds = Math.round(clamp(input.targetDurationSec, 20, 300));
  const regime = readWorldContext(input).marketRegime;

  return {
    difficulty,
    intensity,
    sessionSeconds,
    candleMs: Math.round(clamp((2200 - difficulty * 500) * pacing.candle, 900, 3200)),
    newsIntervalMs: Math.round(clamp((10000 - difficulty * 3000) * pacing.news, 3800, 17000)),
    regimeIntervalMs: Math.round(clamp(19000 - difficulty * 5000, 8000, 26000)),
    dividendIntervalMs: Math.round(clamp((sessionSeconds * 1000) / 3, 5000, 22000)),
    volatilityScale: round3(pacing.volatility * (0.85 + difficulty * 0.35) * REGIME_VOLATILITY[regime]),
    feeScale: round3(pacing.fee * (0.9 + difficulty * 0.25)),
    startingCash: skin.startingCash,
  };
}

export function ventureFairValue(spec: MarketAssetSpec): number {
  const profile = spec.venture;
  if (!profile) return spec.basePrice;
  const debtDrag = clamp(profile.debt / Math.max(1, profile.revenue * 6), 0, 0.35);
  const trust = 0.82 + profile.partnerTrust * 0.28;
  return (profile.revenue * profile.revenueMultiple / 100) * (0.88 + spec.quality * 0.2) * (1 - debtDrag) * trust;
}

export function createMarketState(
  input: MinigameInput,
  skin: MarketSkin,
  rng: RandomStream,
): MarketState {
  const config = createMarketConfig(input, skin);
  const context = readWorldContext(input);
  const seed = marketSeed(context, skin);
  const specs = skin.assets.map((spec, index) => seedSpec(spec, seed, index === seed.primaryIndex));
  const assets = specs.map((spec) => ({
    spec,
    price: spec.basePrice,
    fairValue: spec.assetClass === 'venture' ? ventureFairValue(spec) : spec.basePrice,
    newsBias: 0,
    poolLiquidity: spec.memecoin?.poolLiquidity ?? spec.liquidity,
    hype: spec.assetClass === 'memecoin' ? 0.5 : 0,
    bondingProgress: spec.memecoin?.bondingProgress ?? 0,
    graduated: false,
    candles: [
      {
        t: 0,
        open: spec.basePrice,
        high: spec.basePrice,
        low: spec.basePrice,
        close: spec.basePrice,
        volume: 1,
      },
    ],
  }));

  const state: MarketState = {
    skin,
    config,
    context,
    seed,
    assets,
    positions: {},
    shorts: {},
    diligence: {},
    news: [],
    flags: { rugPull: false, controlStake: false, dividendCollected: false, marginCall: false, graduated: false },
    incidents: [],
    cash: config.startingCash,
    startNetWorth: config.startingCash,
    elapsedMs: 0,
    selectedIndex: 0,
    selectedAction: 0,
    regime: toInternalRegime(seed.regime),
    regimeShifts: 0,
    regimeTimerMs: config.regimeIntervalMs,
    newsTimerMs: config.newsIntervalMs * 0.65,
    dividendTimerMs: config.dividendIntervalMs,
    nextNewsId: 1,
    risk: createRiskTrack(),
    lastGambleMs: -10_000,
    orders: 0,
    analyses: 0,
    feesPaid: 0,
    slippagePaid: 0,
    realizedPnl: 0,
    dividends: 0,
    peakNetWorth: config.startingCash,
    maxDrawdownPct: 0,
    status: `${skin.role} online. ${seed.companyName} · ${seed.regime.toUpperCase()} market.${seed.clues.length ? ` ${seed.clues.length} diligence flags on file.` : ''}`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
  };

  if (seed.clues.length > 0) {
    pushNews(
      state,
      `${seed.companyName}: ${seed.clues.length} diligence flag${seed.clues.length === 1 ? '' : 's'} on file`,
      0,
      assets[seed.primaryIndex]?.spec.id ?? null,
      'diligence',
    );
  }

  // Seed the opening book with a little movement so the first frame has a chart.
  advanceMarket(state, config.candleMs, rng);
  state.elapsedMs = 0;
  for (const asset of state.assets) {
    asset.candles = [
      {
        t: 0,
        open: asset.price,
        high: asset.price,
        low: asset.price,
        close: asset.price,
        volume: 1,
      },
    ];
  }
  return state;
}

export function selectedAsset(state: MarketState): MarketAssetState {
  return state.assets[state.selectedIndex] ?? state.assets[0]!;
}

export function quote(asset: MarketAssetState): MarketQuote {
  const halfSpread = asset.price * (asset.spec.spreadBps / 20_000);
  return {
    bid: Math.max(0.0001, asset.price - halfSpread),
    ask: asset.price + halfSpread,
    mid: asset.price,
  };
}

export function positionFor(state: MarketState, assetId: string): MarketPosition | undefined {
  return state.positions[assetId];
}

export function shortFor(state: MarketState, assetId: string): MarketShort | undefined {
  return state.shorts[assetId];
}

export function netWorth(state: MarketState): number {
  let value = state.cash;
  for (const asset of state.assets) {
    value += (state.positions[asset.spec.id]?.units ?? 0) * asset.price;
    value -= (state.shorts[asset.spec.id]?.units ?? 0) * asset.price;
  }
  return value;
}

export function positionValue(state: MarketState, assetId: string): number {
  const asset = state.assets.find((candidate) => candidate.spec.id === assetId);
  return asset ? (state.positions[assetId]?.units ?? 0) * asset.price : 0;
}

export function tradeActionLabel(action: TradeAction): string {
  switch (action) {
    case 'buy_25':
      return 'BUY 25%';
    case 'buy_50':
      return 'BUY 50%';
    case 'buy_max':
      return 'BUY MAX';
    case 'sell_half':
      return 'SELL 50%';
    case 'close':
      return 'CLOSE';
    case 'open_short':
      return 'SHORT / HEDGE';
    case 'cover_half':
      return 'COVER 50%';
    case 'cover_all':
      return 'COVER ALL';
    case 'diligence':
      return 'DILIGENCE';
    case 'gamble':
      return 'PRESS THE BET';
  }
}

export function availableTradeActions(state: MarketState): TradeAction[] {
  const asset = selectedAsset(state);
  const short = shortFor(state, asset.spec.id);
  if (short && short.units > EPSILON) return ['cover_half', 'cover_all', 'gamble'];
  const actions: TradeAction[] = ['buy_25', 'buy_50', 'buy_max'];
  const position = positionFor(state, asset.spec.id);
  if (position && position.units > EPSILON) actions.push('sell_half', 'close');
  else if (state.skin.canShort) actions.push('open_short');
  if (asset.spec.assetClass === 'venture') actions.push('diligence');
  actions.push('gamble');
  return actions;
}

export function selectedAction(state: MarketState): TradeAction {
  const actions = availableTradeActions(state);
  const index = clamp(state.selectedAction, 0, actions.length - 1);
  return actions[index] ?? actions[0]!;
}

function adjustActionIndex(state: MarketState): void {
  const actions = availableTradeActions(state);
  state.selectedAction = clamp(state.selectedAction, 0, actions.length - 1);
}

function slippageRate(spec: MarketAssetSpec, notional: number, difficulty: number): number {
  const depth = Math.max(1, spec.liquidity);
  return clamp((notional / depth) * (0.55 + difficulty * 0.8), 0, 0.045);
}

function transactionFee(spec: MarketAssetSpec, notional: number, config: MarketConfig): number {
  return notional * (spec.feeBps / 10_000) * config.feeScale;
}

export interface TradeOutcome {
  readonly ok: boolean;
  readonly action: TradeAction;
  readonly message: string;
}

function reject(state: MarketState, action: TradeAction, message: string): TradeOutcome {
  state.status = message;
  state.lastOutcome = 'bad';
  return { ok: false, action, message };
}

/**
 * Execute one order against the selected asset. Buying pays the ask plus fees and size-dependent
 * slippage; selling hits the bid. Venture stakes are whole percentage points.
 */
export function executeTrade(
  state: MarketState,
  action: TradeAction = selectedAction(state),
  rng?: RandomStream,
): TradeOutcome {
  if (state.finished) return reject(state, action, 'The session is closed.');
  const asset = selectedAsset(state);
  const spec = asset.spec;
  const price = quote(asset);
  const position = state.positions[spec.id];
  const short = state.shorts[spec.id];

  if (!availableTradeActions(state).includes(action)) {
    return reject(state, action, 'That order is not available for this position.');
  }

  if (action === 'diligence') {
    if (state.diligence[spec.id]) return reject(state, action, `${spec.name} is already on file.`);
    if (state.cash < DILIGENCE_COST) return reject(state, action, 'Not enough cash for diligence.');
    state.cash -= DILIGENCE_COST;
    state.analyses += 1;
    state.diligence[spec.id] = true;
    const verdict = diligenceVerdict(asset);
    state.status = `${spec.name}: fair value ${verdict.fair.toFixed(0)} vs ask ${price.ask.toFixed(0)} — ${verdict.label}.`;
    state.lastOutcome = verdict.ratio >= 1 ? 'good' : 'bad';
    return { ok: true, action, message: state.status };
  }

  if (action === 'gamble') {
    const stake = Math.min(state.cash * 0.25, Math.max(250, netWorth(state) * 0.12));
    if (state.cash < 250) return reject(state, action, 'Not enough cash to press a bet.');
    if (state.elapsedMs - state.lastGambleMs < GAMBLE_COOLDOWN_MS) {
      return reject(state, action, 'The desk is still settling the last bet.');
    }
    const regimeEdge =
      state.seed.regime === 'bull' ? 0.04 : state.seed.regime === 'bear' ? -0.03 : state.seed.regime === 'volatile' ? -0.05 : 0;
    const base = clamp(
      0.46 +
        regimeEdge +
        (state.regime === 'bull' ? 0.03 : state.regime === 'bear' ? -0.03 : 0) +
        (state.flags.marginCall ? -0.04 : 0),
      0.24,
      0.62,
    );
    const outcome = resolveGamble(state.risk, rng ?? fallbackStream(state), base, {
      floor: 0.2,
      ceiling: 0.72,
    });
    state.lastGambleMs = state.elapsedMs;
    state.orders += 1;
    if (outcome.win) {
      const profit = round2(stake * 0.9 * outcome.multiplier);
      state.cash += profit;
      state.status = `The tape came in: +$${profit.toFixed(0)} on a ${Math.round(outcome.chance * 100)}% call.`;
      state.lastOutcome = 'good';
    } else {
      const loss = round2(stake);
      state.cash -= loss;
      state.status = `The tape went the other way: -$${loss.toFixed(0)}.`;
      state.lastOutcome = 'bad';
    }
    if (state.cash <= 1) finish(state, 'ruin');
    return { ok: true, action, message: state.status };
  }

  if (action === 'open_short') {
    if (!state.skin.canShort) return reject(state, action, 'This book does not allow shorts.');
    if (position && position.units > EPSILON) return reject(state, action, 'Close the long first.');
    if (short && short.units > EPSILON) return reject(state, action, 'A short is already open.');
    const notional = state.cash * 0.25;
    const units = notional / Math.max(price.bid, 0.0001);
    const proceeds = units * price.bid;
    const fee = transactionFee(spec, proceeds, state.config);
    state.cash += proceeds - fee;
    state.shorts[spec.id] = {
      units,
      entryPrice: price.bid,
      proceeds,
      openedAtMs: state.elapsedMs,
    };
    state.orders += 1;
    state.feesPaid += fee;
    state.status = `Shorted ${units.toFixed(2)} ${spec.symbol} at ${price.bid.toFixed(2)}.`;
    state.lastOutcome = 'good';
    return { ok: true, action, message: state.status };
  }

  if (action === 'cover_half' || action === 'cover_all') {
    if (!short || short.units <= EPSILON) return reject(state, action, 'No short to cover.');
    const units = action === 'cover_half' ? short.units * 0.5 : short.units;
    const notional = units * price.ask;
    const slip = slippageRate(spec, notional, state.config.difficulty);
    const exec = price.ask * (1 + slip);
    const cost = units * exec;
    const fee = transactionFee(spec, cost, state.config);
    if (state.cash < cost + fee) {
      state.flags.marginCall = true;
      breakStreak(state.risk, 1);
      if (!state.incidents.includes('margin_call')) state.incidents.push('margin_call');
      return reject(state, action, 'Not enough cash to cover — margin call.');
    }
    state.cash -= cost + fee;
    state.feesPaid += fee;
    state.slippagePaid += notional * slip;
    const coverPnl = (short.entryPrice - exec) * units - fee;
    state.realizedPnl += coverPnl;
    if (coverPnl > 0) awardStreak(state.risk, 0.5);
    else breakStreak(state.risk, 0.4);
    short.units -= units;
    if (short.units <= EPSILON) delete state.shorts[spec.id];
    state.orders += 1;
    state.status = `Covered ${units.toFixed(2)} ${spec.symbol} at ${exec.toFixed(2)}.`;
    state.lastOutcome = exec < short.entryPrice ? 'good' : 'bad';
    return { ok: true, action, message: state.status };
  }

  if (short && short.units > EPSILON) return reject(state, action, 'Cover the short before buying.');

  if (action === 'sell_half' || action === 'close') {
    if (!position || position.units <= EPSILON) return reject(state, action, 'No position to sell.');
    let units = action === 'sell_half' ? position.units * 0.5 : position.units;
    if (spec.assetClass === 'venture') units = Math.max(1, Math.floor(units));
    units = Math.min(units, position.units);
    if (units <= 0) return reject(state, action, 'No whole stake to sell.');
    const notional = units * price.bid;
    const slip = slippageRate(spec, notional, state.config.difficulty);
    const exec = price.bid * (1 - slip);
    const proceeds = units * exec;
    const fee = transactionFee(spec, proceeds, state.config);
    state.cash += proceeds - fee;
    state.feesPaid += fee;
    state.slippagePaid += notional * slip;
    const salePnl = (exec - position.avgPrice) * units - fee;
    state.realizedPnl += salePnl;
    if (salePnl > 0) awardStreak(state.risk, 0.6);
    else breakStreak(state.risk, 0.5);
    position.units -= units;
    if (position.units <= EPSILON) delete state.positions[spec.id];
    state.orders += 1;
    state.status = `Sold ${units.toFixed(2)} ${spec.symbol} at ${exec.toFixed(2)}.`;
    state.lastOutcome = exec >= position.avgPrice ? 'good' : 'bad';
    return { ok: true, action, message: state.status };
  }

  const fraction = action === 'buy_25' ? 0.25 : action === 'buy_50' ? 0.5 : 0.95;
  const budget = state.cash * fraction;
  if (budget < 1) return reject(state, action, 'Not enough cash for a meaningful order.');
  const estimate = budget / (1 + (spec.feeBps / 10_000) * state.config.feeScale);
  const estimatedSlip = slippageRate(spec, estimate, state.config.difficulty);
  const unitCost = price.ask * (1 + estimatedSlip);
  let units = estimate / unitCost;
  if (spec.assetClass === 'venture') units = Math.floor(units);
  if (units <= 0) return reject(state, action, 'Not enough cash for one stake point.');

  let notional = units * price.ask;
  let slip = slippageRate(spec, notional, state.config.difficulty);
  let exec = price.ask * (1 + slip);
  let total = units * exec + transactionFee(spec, units * exec, state.config);
  if (total > state.cash) {
    units *= state.cash / total;
    if (spec.assetClass === 'venture') units = Math.floor(units);
    if (units <= 0) return reject(state, action, 'Not enough cash after fees.');
    notional = units * price.ask;
    slip = slippageRate(spec, notional, state.config.difficulty);
    exec = price.ask * (1 + slip);
    total = units * exec + transactionFee(spec, units * exec, state.config);
  }
  const fee = transactionFee(spec, units * exec, state.config);
  state.cash -= total;
  const previous = state.positions[spec.id];
  const previousUnits = previous?.units ?? 0;
  const previousCost = previous?.cost ?? 0;
  const newUnits = previousUnits + units;
  state.positions[spec.id] = {
    units: newUnits,
    avgPrice: newUnits > 0 ? (previousUnits * (previous?.avgPrice ?? 0) + units * exec) / newUnits : exec,
    cost: previousCost + total,
    openedAtMs: previous?.openedAtMs ?? state.elapsedMs,
  };
  state.orders += 1;
  state.feesPaid += fee;
  state.slippagePaid += notional * slip;
  if (spec.assetClass === 'venture' && newUnits >= 51) {
    state.flags.controlStake = true;
    if (!state.incidents.includes('control_stake')) state.incidents.push('control_stake');
  }
  state.status = `Bought ${units.toFixed(2)} ${spec.symbol} at ${exec.toFixed(2)} (${(slip * 100).toFixed(2)}% slip).`;
  state.lastOutcome = 'good';
  return { ok: true, action, message: state.status };
}

export interface DiligenceVerdict {
  ratio: number;
  fair: number;
  label: 'UNDERVALUED' | 'FAIR' | 'OVERPRICED';
}

export function diligenceVerdict(asset: MarketAssetState): DiligenceVerdict {
  const ask = quote(asset).ask;
  const ratio = asset.fairValue / Math.max(ask, 0.0001);
  return {
    ratio,
    fair: asset.fairValue,
    label: ratio > 1.12 ? 'UNDERVALUED' : ratio < 0.9 ? 'OVERPRICED' : 'FAIR',
  };
}

function gaussian(rng: RandomStream): number {
  const u1 = Math.max(1e-9, rng.next());
  const u2 = rng.next();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function pickRegime(skin: MarketSkin, rng: RandomStream): MarketRegime {
  const weights =
    skin.id === 'memecoin'
      ? [
          { item: 'bull' as const, weight: 0.48 },
          { item: 'bear' as const, weight: 0.34 },
          { item: 'sideways' as const, weight: 0.18 },
        ]
      : skin.id === 'venture_equity'
        ? [
            { item: 'bull' as const, weight: 0.5 },
            { item: 'bear' as const, weight: 0.2 },
            { item: 'sideways' as const, weight: 0.3 },
          ]
        : [
            { item: 'bull' as const, weight: 0.36 },
            { item: 'bear' as const, weight: 0.32 },
            { item: 'sideways' as const, weight: 0.32 },
          ];
  return rng.weighted(weights);
}

function addCandle(asset: MarketAssetState, elapsedMs: number, candleMs: number): void {
  const bucket = Math.floor(elapsedMs / candleMs);
  const last = asset.candles[asset.candles.length - 1];
  if (!last || last.t !== bucket) {
    asset.candles.push({
      t: bucket,
      open: last?.close ?? asset.price,
      high: asset.price,
      low: asset.price,
      close: asset.price,
      volume: 1,
    });
    while (asset.candles.length > MAX_CANDLES) asset.candles.shift();
    return;
  }
  last.high = Math.max(last.high, asset.price);
  last.low = Math.min(last.low, asset.price);
  last.close = asset.price;
  last.volume += 1;
}

function pushNews(state: MarketState, headline: string, impact: number, assetId: string | null, kind: string): void {
  state.news.unshift({
    id: state.nextNewsId++,
    atMs: state.elapsedMs,
    headline,
    impact,
    assetId,
    kind,
  });
  if (state.news.length > 6) state.news.length = 6;
}

function generateNews(state: MarketState, rng: RandomStream): void {
  const template = rng.pick(state.skin.news);
  const asset = template.scope === 'asset' ? rng.pick(state.assets) : null;
  const strength = 0.7 + rng.next() * 0.6;
  const impact = template.impact * strength;
  const name = asset?.spec.name ?? 'the book';
  const symbol = asset?.spec.symbol ?? 'BOOK';
  const headline = template.headline.replace(/\{name\}/g, name).replace(/\{symbol\}/g, symbol);

  if (asset) {
    asset.price = Math.max(0.0001, asset.price * (1 + impact));
    asset.newsBias += impact * 0.65;
    if (asset.spec.assetClass === 'venture') asset.fairValue *= 1 + impact * 0.9;
    if (asset.spec.assetClass === 'memecoin') {
      asset.hype = clamp01(asset.hype + impact * 0.8);
      if (template.kind === 'rug_pull') {
        asset.poolLiquidity *= 0.2;
        asset.bondingProgress *= 0.4;
      } else if (impact > 0) {
        asset.poolLiquidity *= 1 + impact * 0.8;
      }
    }
  } else {
    for (const each of state.assets) {
      each.price = Math.max(0.0001, each.price * (1 + impact * 0.7));
      each.newsBias += impact * 0.4;
    }
  }

  pushNews(state, headline, impact, asset?.spec.id ?? null, template.kind);
  state.status = headline;
  state.lastOutcome = impact >= 0 ? 'good' : 'bad';

  if (template.kind === 'rug_pull') {
    state.flags.rugPull = true;
    if (!state.incidents.includes('rug_pull')) state.incidents.push('rug_pull');
  }
  if (template.kind === 'margin_call' && !state.incidents.includes('margin_call')) {
    state.incidents.push('margin_call');
  }
  state.newsTimerMs = state.config.newsIntervalMs * (0.78 + rng.next() * 0.48);
}

function payDividends(state: MarketState): void {
  let paid = 0;
  for (const asset of state.assets) {
    const position = state.positions[asset.spec.id];
    if (!position || position.units <= EPSILON || asset.spec.dividendYield <= 0) continue;
    const payout = position.units * asset.price * (asset.spec.dividendYield / 4);
    if (payout <= 0) continue;
    state.cash += payout;
    paid += payout;
  }
  if (paid > 0) {
    state.dividends += paid;
    state.flags.dividendCollected = true;
    if (!state.incidents.includes('dividend_collected')) state.incidents.push('dividend_collected');
    state.status = `Dividend paid: ${paid.toFixed(2)}.`;
    state.lastOutcome = 'good';
  }
  state.dividendTimerMs = state.config.dividendIntervalMs;
}

function finish(state: MarketState, reason: MarketEnding): void {
  state.finished = true;
  state.reason = reason;
  if (reason === 'ruin') {
    state.status = 'The book is gone. Margin called out.';
    state.lastOutcome = 'bad';
  } else {
    state.status = 'Closing bell. The book is marked to market.';
  }
}

/** Advance the clock. `rng` is consumed in a fixed order, so replays are identical. */
export function advanceMarket(state: MarketState, deltaMs: number, rng: RandomStream): MarketTick {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_MARKET_STEP_MS);
  if (step <= 0) return { finished: false, reason: null };
  state.elapsedMs += step;
  decayMomentum(state.risk, 0.008);

  state.regimeTimerMs -= step;
  if (state.regimeTimerMs <= 0) {
    state.regime = pickRegime(state.skin, rng);
    state.regimeShifts += 1;
    state.regimeTimerMs = state.config.regimeIntervalMs * (0.8 + rng.next() * 0.5);
    state.status = `Regime shift: ${state.regime.toUpperCase()}.`;
  }

  const minutes = step / 60_000;
  const sqrtMinutes = Math.sqrt(minutes);
  const regimeDrift = state.regime === 'bull' ? 0.0032 : state.regime === 'bear' ? -0.0036 : 0;
  for (const asset of state.assets) {
    const spec = asset.spec;
    const isVenture = spec.assetClass === 'venture';
    // Leverage makes every candle a little louder.
    const vol = spec.volatility * state.config.volatilityScale * (1 + state.seed.leveragePct / 400);
    const drift = spec.drift + regimeDrift * (isVenture ? 0.18 : 1) + asset.newsBias;
    const shock = vol * sqrtMinutes * gaussian(rng);
    let next = asset.price * Math.exp(drift * minutes + shock);
    if (isVenture) next += (asset.fairValue - next) * Math.min(0.25, minutes * 0.02);
    asset.price = Math.max(0.0001, next);
    asset.newsBias *= Math.exp(-minutes * 1.8);

    if (spec.assetClass === 'memecoin') {
      const seconds = step / 1000;
      const momentum = asset.price / Math.max(0.0001, spec.basePrice) - 1;
      const targetHype = clamp01(0.5 + momentum * 0.35);
      asset.hype = clamp01(asset.hype + (targetHype - asset.hype) * seconds * 0.16 + (rng.next() - 0.5) * 0.08);
      asset.bondingProgress = clamp(
        asset.bondingProgress + (0.25 + Math.max(0, momentum) * 1.5 + asset.hype * 0.35) * seconds * 0.35,
        0,
        100,
      );
      asset.poolLiquidity = Math.max(1_000, asset.poolLiquidity * (1 + (rng.next() - 0.5) * 0.002));
      if (asset.bondingProgress >= 100 && !asset.graduated) {
        asset.graduated = true;
        state.flags.graduated = true;
        if (!state.incidents.includes('pool_graduation')) state.incidents.push('pool_graduation');
        asset.price *= 1.12;
        asset.hype = 1;
        state.status = `${spec.symbol} graduated its bonding curve — liquidity locked.`;
        state.lastOutcome = 'good';
      }
    }
    addCandle(asset, state.elapsedMs, state.config.candleMs);
  }

  state.newsTimerMs -= step;
  if (state.newsTimerMs <= 0) generateNews(state, rng);

  state.dividendTimerMs -= step;
  if (state.dividendTimerMs <= 0) payDividends(state);

  const net = netWorth(state);
  state.peakNetWorth = Math.max(state.peakNetWorth, net);
  if (state.peakNetWorth > 0) {
    state.maxDrawdownPct = Math.max(state.maxDrawdownPct, ((state.peakNetWorth - net) / state.peakNetWorth) * 100);
  }
  if (net <= state.startNetWorth * 0.05) {
    finish(state, 'ruin');
    return { finished: true, reason: state.reason };
  }
  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    finish(state, 'timeout');
    return { finished: true, reason: state.reason };
  }
  return { finished: false, reason: null };
}

export function selectAsset(state: MarketState, delta: number): number {
  const count = state.assets.length;
  state.selectedIndex = (state.selectedIndex + delta + count * 4) % count;
  state.selectedAction = 0;
  return state.selectedIndex;
}

export function selectAction(state: MarketState, delta: number): number {
  const actions = availableTradeActions(state);
  state.selectedAction = (state.selectedAction + delta + actions.length * 4) % actions.length;
  return state.selectedAction;
}

export function setSpeedLabel(state: MarketState): string {
  return `${state.config.intensity.toUpperCase()} · ${state.config.sessionSeconds}s`;
}

/** Return on the opening book, as a percentage. */
export function returnPct(state: MarketState): number {
  return ((netWorth(state) - state.startNetWorth) / Math.max(1, state.startNetWorth)) * 100;
}

export function marketScore(state: MarketState): number {
  const pnlPct = returnPct(state) / 100;
  const returnScore = clamp01(0.5 + pnlPct * 2);
  const riskScore = clamp01(1 - state.maxDrawdownPct / 35);
  const costRatio = (state.feesPaid + state.slippagePaid) / Math.max(1, state.startNetWorth);
  const discipline = clamp01(1 - costRatio * 30);
  const activity = clamp01(state.orders / 2);
  const controlBonus = state.flags.controlStake ? 0.05 : 0;
  const graduationBonus = state.flags.graduated ? 0.04 : 0;
  return clamp01(0.5 * returnScore + 0.2 * riskScore + 0.15 * discipline + 0.1 * activity + controlBonus + graduationBonus);
}

export interface MarketSummary {
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

/** Stake and valuation readout for the result payload and the terminal HUD. */
export interface MarketStakeSummary {
  /** Whole percentage points held in the context company (0 outside venture books). */
  stakePct: number;
  /** Mark-to-market value of that stake. */
  stakeValue: number;
  /** Cash gained or lost against the starting book. */
  payout: number;
  /** Context valuation marked by the session return. */
  valuation: number;
}

export function stakeSummary(state: MarketState): MarketStakeSummary {
  const primary = state.assets[state.seed.primaryIndex] ?? state.assets[0];
  const position = primary ? state.positions[primary.spec.id] : undefined;
  const venture = primary?.spec.assetClass === 'venture';
  return {
    stakePct: venture ? Math.round(position?.units ?? 0) : 0,
    stakeValue: primary ? round2((position?.units ?? 0) * primary.price) : 0,
    payout: round2(netWorth(state) - state.startNetWorth),
    valuation: round2(Math.max(0, state.seed.valuation * (1 + returnPct(state) / 100))),
  };
}

export function summarizeMarket(state: MarketState): MarketSummary {
  const score = round3(marketScore(state));
  const incidents = [...state.incidents];
  if (state.reason === 'ruin' && !incidents.includes('ruined')) incidents.push('ruined');
  if (state.reason === 'timeout' && !incidents.includes('closing_bell')) incidents.push('closing_bell');
  if (!incidents.includes(`regime_${state.seed.regime}`)) incidents.push(`regime_${state.seed.regime}`);
  for (const incident of riskIncidents(state.risk)) {
    if (!incidents.includes(incident)) incidents.push(incident);
  }
  if (state.seed.clues.length > 0 && !incidents.includes('diligence_flags')) incidents.push('diligence_flags');
  if (state.seed.leveragePct >= 60 && !incidents.includes('over_leveraged')) incidents.push('over_leveraged');
  const stake = stakeSummary(state);

  const memecoins = state.assets.filter((asset) => asset.spec.assetClass === 'memecoin');
  return {
    score,
    metrics: {
      netWorth: round2(netWorth(state)),
      returnPct: round2(returnPct(state)),
      cash: round2(state.cash),
      orders: state.orders,
      analyses: state.analyses,
      fees: round2(state.feesPaid),
      slippage: round2(state.slippagePaid),
      realizedPnl: round2(state.realizedPnl),
      dividends: round2(state.dividends),
      maxDrawdownPct: round2(state.maxDrawdownPct),
      peakNetWorth: round2(state.peakNetWorth),
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
      sessionSeconds: state.config.sessionSeconds,
      positionCount: Object.keys(state.positions).length,
      shortCount: Object.keys(state.shorts).length,
      rugPulls: state.flags.rugPull ? 1 : 0,
      controlStake: state.flags.controlStake ? 1 : 0,
      graduated: state.flags.graduated ? 1 : 0,
      poolLiquidity: round2(memecoins.reduce((sum, asset) => sum + asset.poolLiquidity, 0)),
      bondingProgress: round2(Math.max(0, ...memecoins.map((asset) => asset.bondingProgress))),
      hype: round2(memecoins.length ? memecoins.reduce((sum, asset) => sum + asset.hype, 0) / memecoins.length : 0),
      heldToClose: state.reason === 'timeout' ? 1 : 0,
      stakePct: stake.stakePct,
      stakeValue: stake.stakeValue,
      payout: stake.payout,
      valuation: stake.valuation,
      leveragePct: state.seed.leveragePct,
      partnerTrust: state.seed.partnerTrust,
      clueCount: state.seed.clues.length,
      regime: REGIME_INDEX[state.seed.regime],
      regimeVolatility: REGIME_VOLATILITY[state.seed.regime],
      regimeShifts: state.regimeShifts,
      ...riskMetrics(state.risk),
    },
    incidents,
    masteryGain: round3(clamp01(0.1 + 0.25 * score)),
  };
}

export function buildMarketResult(
  state: MarketState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeMarket(state);
  const gains: Partial<Record<string, number>> = {};
  if (!autoResolved) {
    for (const attribute of state.skin.attributes) gains[attribute] = round3(0.05 + 0.3 * summary.score);
  }
  return MinigameResultSchema.parse({
    sessionId: input.sessionId,
    archetype: input.archetype,
    score: summary.score,
    grade: gradeForScore(summary.score),
    completed: true,
    autoResolved,
    durationMs: Math.max(0, Math.round(durationMs)),
    attributeGains: gains as MinigameResult['attributeGains'],
    masteryGain: summary.masteryGain,
    metrics: summary.metrics,
    incidents: summary.incidents,
  });
}

/** Resolve a skin and create a playable state in one call (used by previews/tests). */
export function createSessionState(
  input: MinigameInput,
  rng: RandomStream,
): { skin: MarketSkin; state: MarketState } {
  const skin = resolveMarketSkin(input);
  return { skin, state: createMarketState(input, skin, rng) };
}
