/**
 * Market Terminal — asset classes and job skins.
 *
 * Three ways to make or lose money: a listed equity book, private business stakes, and a
 * memecoin casino. A skin supplies the assets, vocabulary, palette and newsroom; the simulation
 * rules are identical, so a hospital consultant and a Soho restaurateur face the same spread and
 * slippage maths.
 */
import type { VisibleAttributeId } from '../../engine/attributes';
import type { MinigameInput } from '../types';

export type MarketSkinId = 'equities' | 'venture_equity' | 'memecoin';
export type MarketAssetClass = 'equity' | 'venture' | 'memecoin';

export interface VentureProfile {
  readonly revenue: number;
  readonly debt: number;
  /** 0–1: how far the partner can be trusted with the books. */
  readonly partnerTrust: number;
  readonly revenueMultiple: number;
  readonly clue: string;
}

export interface MemecoinProfile {
  readonly poolLiquidity: number;
  /** 0–1 supply held by the deployer. */
  readonly devHolding: number;
  /** 0–1 supply held by the largest non-dev wallet. */
  readonly whaleHolding: number;
  /** 0–100 progress toward a graduated liquidity pool. */
  readonly bondingProgress: number;
  /** 0–1 per-event rug risk. */
  readonly rugRisk: number;
}

export interface MarketAssetSpec {
  readonly id: string;
  readonly symbol: string;
  readonly name: string;
  readonly assetClass: MarketAssetClass;
  readonly sector: string;
  readonly basePrice: number;
  /** Per-sqrt-minute volatility. */
  readonly volatility: number;
  /** Per-minute drift. */
  readonly drift: number;
  readonly spreadBps: number;
  readonly feeBps: number;
  /** Notional depth before slippage bites, in account currency. */
  readonly liquidity: number;
  readonly dividendYield: number;
  readonly canShort: boolean;
  /** 0–1 business quality; drives venture fair value and diligence. */
  readonly quality: number;
  readonly venture?: VentureProfile;
  readonly memecoin?: MemecoinProfile;
}

export interface MarketPalette {
  readonly bg: string;
  readonly bgDeep: string;
  readonly panel: string;
  readonly panelAlt: string;
  readonly card: string;
  readonly text: string;
  readonly dim: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly good: string;
  readonly bad: string;
  readonly warn: string;
  readonly line: string;
  readonly grid: string;
}

export interface MarketNewsTemplate {
  readonly headline: string;
  readonly impact: number;
  readonly scope: 'market' | 'asset';
  readonly kind: string;
}

export interface MarketSkin {
  readonly id: MarketSkinId;
  readonly venue: string;
  readonly role: string;
  readonly subtitle: string;
  readonly positionNoun: string;
  readonly startingCash: number;
  readonly canShort: boolean;
  readonly attributes: readonly VisibleAttributeId[];
  readonly assets: readonly MarketAssetSpec[];
  readonly news: readonly MarketNewsTemplate[];
  readonly palette: MarketPalette;
}

const EQUITY_PALETTE: MarketPalette = {
  bg: '#0d141b',
  bgDeep: '#080d12',
  panel: '#16222c',
  panelAlt: '#1d2c38',
  card: '#223441',
  text: '#e7f1f2',
  dim: '#8ba2a8',
  accent: '#e0b45a',
  accentSoft: '#f4d58b',
  good: '#5fbd85',
  bad: '#d45f55',
  warn: '#d3a13e',
  line: '#314652',
  grid: '#22333d',
};

const VENTURE_PALETTE: MarketPalette = {
  bg: '#1d1414',
  bgDeep: '#130c0c',
  panel: '#2c1e1d',
  panelAlt: '#392725',
  card: '#45302d',
  text: '#f5e9dc',
  dim: '#b9a394',
  accent: '#d39158',
  accentSoft: '#edba83',
  good: '#77a96f',
  bad: '#c7634f',
  warn: '#d3a13e',
  line: '#563d38',
  grid: '#3d2a27',
};

const MEME_PALETTE: MarketPalette = {
  bg: '#100d1c',
  bgDeep: '#090711',
  panel: '#1d1730',
  panelAlt: '#271e40',
  card: '#30244d',
  text: '#f3ebff',
  dim: '#a89bc2',
  accent: '#c97bff',
  accentSoft: '#e3b6ff',
  good: '#78e08f',
  bad: '#ff6b81',
  warn: '#f5c542',
  line: '#40325f',
  grid: '#2d2347',
};

const EQUITIES: MarketSkin = {
  id: 'equities',
  venue: 'MERIDIAN CAPITAL · LISTED BOOK',
  role: 'equity desk',
  subtitle: 'Blue-chip and index trading with rates, earnings and dividends.',
  positionNoun: 'shares',
  startingCash: 100_000,
  canShort: true,
  attributes: ['analytical', 'stressTolerance', 'memory'],
  assets: [
    {
      id: 'mrd',
      symbol: 'MRD',
      name: 'Meridian 100 ETF',
      assetClass: 'equity',
      sector: 'Index',
      basePrice: 100,
      volatility: 0.018,
      drift: 0.0006,
      spreadBps: 2,
      feeBps: 2,
      liquidity: 2_500_000,
      dividendYield: 0.018,
      canShort: true,
      quality: 0.7,
    },
    {
      id: 'hfn',
      symbol: 'HFN',
      name: 'Harbor & Finch',
      assetClass: 'equity',
      sector: 'Banking',
      basePrice: 42.5,
      volatility: 0.028,
      drift: 0.0004,
      spreadBps: 5,
      feeBps: 3,
      liquidity: 900_000,
      dividendYield: 0.042,
      canShort: true,
      quality: 0.62,
    },
    {
      id: 'cbl',
      symbol: 'CBL',
      name: 'Cobalt Grid',
      assetClass: 'equity',
      sector: 'Technology',
      basePrice: 186,
      volatility: 0.045,
      drift: 0.0008,
      spreadBps: 9,
      feeBps: 4,
      liquidity: 600_000,
      dividendYield: 0,
      canShort: true,
      quality: 0.55,
    },
  ],
  news: [
    { headline: 'Rates held as inflation cools; index futures firm', impact: 0.012, scope: 'market', kind: 'rates_hold' },
    { headline: 'CPI surprise lifts rate-cut hopes', impact: 0.018, scope: 'market', kind: 'cpi_cool' },
    { headline: 'Hot CPI print pushes yields higher', impact: -0.02, scope: 'market', kind: 'cpi_hot' },
    { headline: '{symbol} beats earnings and raises guidance', impact: 0.035, scope: 'asset', kind: 'earnings_beat' },
    { headline: '{symbol} misses on margin, guidance cut', impact: -0.04, scope: 'asset', kind: 'earnings_miss' },
    { headline: 'Broker upgrade lifts {symbol}', impact: 0.018, scope: 'asset', kind: 'upgrade' },
    { headline: 'Short seller note hits {symbol}', impact: -0.026, scope: 'asset', kind: 'short_note' },
  ],
  palette: EQUITY_PALETTE,
};

const VENTURE_EQUITY: MarketSkin = {
  id: 'venture_equity',
  venue: 'SOHO DEAL ROOM · PRIVATE STAKES',
  role: 'private equity scout',
  subtitle: 'Buy minority or controlling stakes in London and New York businesses.',
  positionNoun: 'stake %',
  startingCash: 750_000,
  canShort: false,
  attributes: ['analytical', 'charisma', 'memory'],
  assets: [
    {
      id: 'soho_supper',
      symbol: 'SOHO',
      name: 'Soho Supper Club',
      assetClass: 'venture',
      sector: 'Hospitality',
      basePrice: 12_000,
      volatility: 0.006,
      drift: 0.0002,
      spreadBps: 120,
      feeBps: 180,
      liquidity: 90_000,
      dividendYield: 0,
      canShort: false,
      quality: 0.72,
      venture: {
        revenue: 900_000,
        debt: 180_000,
        partnerTrust: 0.74,
        revenueMultiple: 1.35,
        clue: 'The lease renewal is below market and the partner wants a second site.',
      },
    },
    {
      id: 'brooklyn_bike',
      symbol: 'BBW',
      name: 'Brooklyn Bike Works',
      assetClass: 'venture',
      sector: 'Manufacturing',
      basePrice: 8_500,
      volatility: 0.008,
      drift: 0.0002,
      spreadBps: 160,
      feeBps: 220,
      liquidity: 60_000,
      dividendYield: 0,
      canShort: false,
      quality: 0.6,
      venture: {
        revenue: 1_400_000,
        debt: 320_000,
        partnerTrust: 0.58,
        revenueMultiple: 0.95,
        clue: 'A bike-share contract is up for renewal and the debt carries tight covenants.',
      },
    },
    {
      id: 'camden_roast',
      symbol: 'CDN',
      name: 'Camden Coffee Roasters',
      assetClass: 'venture',
      sector: 'Food & drink',
      basePrice: 6_400,
      volatility: 0.007,
      drift: 0.0003,
      spreadBps: 140,
      feeBps: 200,
      liquidity: 50_000,
      dividendYield: 0,
      canShort: false,
      quality: 0.82,
      venture: {
        revenue: 620_000,
        debt: 60_000,
        partnerTrust: 0.9,
        revenueMultiple: 1.6,
        clue: 'The roastery owns its lease and the partner has a waiting list for wholesale.',
      },
    },
  ],
  news: [
    { headline: '{name} lands a supper-club residency', impact: 0.08, scope: 'asset', kind: 'residency' },
    { headline: '{name} expands to a second site', impact: 0.1, scope: 'asset', kind: 'expansion' },
    { headline: 'Rent review squeezes {name}', impact: -0.07, scope: 'asset', kind: 'rent_review' },
    { headline: '{name} loses its head chef to a rival', impact: -0.05, scope: 'asset', kind: 'key_person' },
    { headline: 'Local press names {name} neighbourhood favourite', impact: 0.045, scope: 'asset', kind: 'press_hit' },
    { headline: 'Supplier costs ease across the quarter', impact: 0.025, scope: 'market', kind: 'costs_ease' },
  ],
  palette: VENTURE_PALETTE,
};

const MEMECOIN: MarketSkin = {
  id: 'memecoin',
  venue: 'GASLAMP EXCHANGE · DEGEN DESK',
  role: 'degen trader',
  subtitle: 'Thin books, fat spreads, influencer pumps and rug risk.',
  positionNoun: 'tokens',
  startingCash: 10_000,
  canShort: true,
  attributes: ['stressTolerance', 'analytical', 'coordination'],
  assets: [
    {
      id: 'moonpup',
      symbol: 'MPUP',
      name: 'MoonPup',
      assetClass: 'memecoin',
      sector: 'Dog coin',
      basePrice: 0.42,
      volatility: 0.16,
      drift: 0.001,
      spreadBps: 80,
      feeBps: 120,
      liquidity: 25_000,
      dividendYield: 0,
      canShort: true,
      quality: 0.2,
      memecoin: {
        poolLiquidity: 25_000,
        devHolding: 0.18,
        whaleHolding: 0.24,
        bondingProgress: 24,
        rugRisk: 0.06,
      },
    },
    {
      id: 'bagholder',
      symbol: 'BAGZ',
      name: 'Bagholder',
      assetClass: 'memecoin',
      sector: 'Community coin',
      basePrice: 0.018,
      volatility: 0.22,
      drift: -0.0004,
      spreadBps: 120,
      feeBps: 150,
      liquidity: 18_000,
      dividendYield: 0,
      canShort: true,
      quality: 0.1,
      memecoin: {
        poolLiquidity: 18_000,
        devHolding: 0.34,
        whaleHolding: 0.21,
        bondingProgress: 9,
        rugRisk: 0.12,
      },
    },
    {
      id: 'gaslamp',
      symbol: 'GASL',
      name: 'Gaslamp',
      assetClass: 'memecoin',
      sector: 'Utility token',
      basePrice: 1.35,
      volatility: 0.14,
      drift: 0.0005,
      spreadBps: 100,
      feeBps: 130,
      liquidity: 22_000,
      dividendYield: 0,
      canShort: true,
      quality: 0.3,
      memecoin: {
        poolLiquidity: 22_000,
        devHolding: 0.12,
        whaleHolding: 0.16,
        bondingProgress: 58,
        rugRisk: 0.04,
      },
    },
  ],
  news: [
    { headline: '{symbol} trends on the timeline', impact: 0.18, scope: 'asset', kind: 'influencer_pump' },
    { headline: 'Whale wallet moves {symbol}', impact: -0.12, scope: 'asset', kind: 'whale_dump' },
    { headline: '{symbol} liquidity pulled in a rug', impact: -0.35, scope: 'asset', kind: 'rug_pull' },
    { headline: '{symbol} listed on a second venue', impact: 0.12, scope: 'asset', kind: 'listing' },
    { headline: 'Dev wallet unlocks for {symbol}', impact: -0.16, scope: 'asset', kind: 'unlock' },
    { headline: 'Risk appetite returns to the casino', impact: 0.08, scope: 'market', kind: 'risk_on' },
  ],
  palette: MEME_PALETTE,
};

export const MARKET_SKINS: Readonly<Record<MarketSkinId, MarketSkin>> = {
  equities: EQUITIES,
  venture_equity: VENTURE_EQUITY,
  memecoin: MEMECOIN,
};

/** Resolve by skin.id first, then jobId; memecoin and private stakes win over the listed-book fallback. */
export function resolveMarketSkin(input: MinigameInput): MarketSkin {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/memecoin|crypto|token|degen|coin|speculat|shitcoin|pump/.test(key)) return MEMECOIN;
  if (/venture|business|stake|private_equity|equity_deal|soho|hospitality|startup|buyout|founder/.test(key)) {
    return VENTURE_EQUITY;
  }
  if (/equit|index|stock|broker|trader|fund|market|finance|bank|analyst/.test(key)) return EQUITIES;
  return EQUITIES;
}

export function assetById(skin: MarketSkin, assetId: string): MarketAssetSpec | undefined {
  return skin.assets.find((asset) => asset.id === assetId);
}
