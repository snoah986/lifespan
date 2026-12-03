/**
 * Historical data schemas: timeline events, economic series (wages, prices, rents, rates), laws and office holders.
 *
 * Every historical fact carries `sources` (at least one) and a `confidence` (DECISIONS.md #56). Packs without them are
 * rejected by the content validator. Gemini is told to use confidence "low" rather than invent precision.
 *
 * Money in content is integer minor units in the currency AS USED THAT YEAR:
 *   - UK before Decimal Day (15 Feb 1971): `old_pence` (240 to the pound; 12d = 1s, 20s = £1)
 *   - UK from Decimal Day:                 `pence` (100 to the pound)
 *   - US:                                  `cents`
 */
import { z } from 'zod';
import { ConditionSchema } from '../engine/conditionTypes';
import { TextTemplateSchema } from '../writing/types';

export const ID_RE = /^[a-z][a-z0-9_]*$/;
export const IdSchema = z.string().regex(ID_RE, 'ids are lower_snake_case, e.g. moon_landing_1969');

export const COUNTRIES = ['UK', 'US'] as const;
export type Country = (typeof COUNTRIES)[number];
export const CountrySchema = z.enum(COUNTRIES);

export const CITIES = ['london', 'new_york'] as const;
export type City = (typeof CITIES)[number];
export const CitySchema = z.enum(CITIES);

/** Decimal Day — the UK switched from £sd to decimal currency. */
export const DECIMAL_DAY = '1971-02-15';

// ---------------------------------------------------------------------------------------------------------------------
// Dates, sources, confidence

const DATE_RE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

/** "1969", "1969-07" or "1969-07-20". */
export const HistoricalDateSchema = z.string().superRefine((s, ctx) => {
  const m = DATE_RE.exec(s);
  if (!m) {
    ctx.addIssue({ code: 'custom', message: `invalid date "${s}" (use YYYY, YYYY-MM or YYYY-MM-DD)` });
    return;
  }
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : 1;
  const day = m[3] ? Number(m[3]) : 1;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (year < 1900 || year > 2200 || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    ctx.addIssue({ code: 'custom', message: `date "${s}" does not exist or is out of range (1900–2200)` });
  }
});
export type HistoricalDate = z.infer<typeof HistoricalDateSchema>;

export function yearOf(date: HistoricalDate): number {
  return Number(date.slice(0, 4));
}

/** A citation. Required on every historical fact. */
export const SourceSchema = z.strictObject({
  /** Publication, dataset or page title, e.g. "Consumer price inflation since 1750". */
  title: z.string().min(3),
  /** Organisation or author, e.g. "Office for National Statistics", "BBC On This Day". */
  publisher: z.string().min(2).optional(),
  /** Year the source was published. */
  year: z.int().min(1800).max(2100).optional(),
  url: z.url().optional(),
  note: z.string().optional(),
});
export type Source = z.infer<typeof SourceSchema>;

export const ConfidenceSchema = z.enum(['high', 'medium', 'low']);
export type Confidence = z.infer<typeof ConfidenceSchema>;

const sourced = {
  sources: z.array(SourceSchema).min(1, 'every historical fact needs at least one source'),
  confidence: ConfidenceSchema.default('medium'),
};

// ---------------------------------------------------------------------------------------------------------------------
// Money

export const MONEY_UNITS = ['old_pence', 'pence', 'cents'] as const;
export type MoneyUnit = (typeof MONEY_UNITS)[number];

export function currencyOfUnit(unit: MoneyUnit): 'GBP' | 'USD' {
  return unit === 'cents' ? 'USD' : 'GBP';
}

/**
 * Check that a GBP unit matches the date (old pence before Decimal Day, new pence from it).
 * Returns an error message or null. 1971 with only a year given accepts either unit.
 */
export function moneyUnitDateError(unit: MoneyUnit, year: number, date?: string): string | null {
  if (unit === 'cents') return null;
  if (date !== undefined && date.length === 10) {
    const preDecimal = date < DECIMAL_DAY;
    if (unit === 'old_pence' && !preDecimal) return `old_pence used on ${date}, after Decimal Day (${DECIMAL_DAY})`;
    if (unit === 'pence' && preDecimal) return `pence used on ${date}, before Decimal Day (${DECIMAL_DAY}) — use old_pence`;
    return null;
  }
  if (unit === 'old_pence' && year > 1971) return `old_pence used in ${year}, after Decimal Day (${DECIMAL_DAY})`;
  if (unit === 'pence' && year < 1971) return `pence used in ${year}, before Decimal Day (${DECIMAL_DAY}) — use old_pence`;
  return null;
}

/** An amount of money at a point in history, in that year's minor units. */
export const MoneyAmountSchema = z
  .strictObject({
    amount: z.int().nonnegative(),
    unit: z.enum(MONEY_UNITS),
    year: z.int().min(1900).max(2200),
    /** Exact date if it matters (only needed around Decimal Day). */
    date: HistoricalDateSchema.optional(),
  })
  .superRefine((m, ctx) => {
    const err = moneyUnitDateError(m.unit, m.year, m.date);
    if (err) ctx.addIssue({ code: 'custom', message: err, path: ['unit'] });
  });
export type MoneyAmount = z.infer<typeof MoneyAmountSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// "Real until you diverge" (DESIGN.md §3.3)

export const DivergenceSchema = z.discriminatedUnion('mode', [
  /** Always happens (global events: moon landing, 9/11, 2008 crash…). */
  z.strictObject({ mode: z.literal('fixed') }),
  /**
   * Happens unless the player has broken the named anchor (e.g. `uk_pm_1979` once the player wins the 1979
   * election). `breaksIf` lets content describe extra world-state conditions that cancel it.
   */
  z.strictObject({
    mode: z.literal('conditional'),
    anchor: IdSchema,
    breaksIf: ConditionSchema.optional(),
  }),
]);
export type Divergence = z.infer<typeof DivergenceSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Timeline events

export const HISTORY_CATEGORIES = [
  'politics',
  'economy',
  'war',
  'conflict',
  'disaster',
  'health',
  'culture',
  'sport',
  'science',
  'technology',
  'law',
  'social',
] as const;

const LifeStatDeltasSchema = z.strictObject({
  health: z.int().min(-50).max(50).optional(),
  happiness: z.int().min(-50).max(50).optional(),
  stress: z.int().min(-50).max(50).optional(),
});

/** Macro-economic nudges applied to the world simulation (all optional). */
const MacroEffectsSchema = z.strictObject({
  /** One-off move in equity markets, percent (e.g. -22 for Black Monday). */
  equityMarketPct: z.number().min(-100).max(500).optional(),
  /** Change in unemployment rate, basis points. */
  unemploymentDeltaBp: z.int().optional(),
  /** Change in annual inflation, basis points. */
  inflationDeltaBp: z.int().optional(),
  /** New central-bank rate, basis points. */
  interestRateBp: z.int().min(0).optional(),
});

export const HistoricalEventSchema = z
  .strictObject({
    id: IdSchema,
    date: HistoricalDateSchema,
    endDate: HistoricalDateSchema.optional(),
    /** global = news everywhere; national = one country; city = London or New York only. */
    scope: z.enum(['global', 'national', 'city']),
    countries: z.array(CountrySchema).min(1),
    cities: z.array(CitySchema).optional(),
    category: z.enum(HISTORY_CATEGORIES),
    title: TextTemplateSchema,
    /** Newspaper/broadcast headline. */
    headline: TextTemplateSchema.optional(),
    /** How the character experiences it — written in the house voice. */
    description: TextTemplateSchema,
    /** Who notices it (default all ages). */
    ageRange: z.strictObject({ min: z.int().min(0), max: z.int().max(130) }).optional(),
    playerEffects: LifeStatDeltasSchema.optional(),
    macro: MacroEffectsSchema.optional(),
    divergence: DivergenceSchema.default({ mode: 'fixed' }),
    ...sourced,
  })
  .superRefine((e, ctx) => {
    if (e.scope === 'city' && (!e.cities || e.cities.length === 0)) {
      ctx.addIssue({ code: 'custom', message: 'scope "city" requires a cities list', path: ['cities'] });
    }
    if (e.endDate !== undefined && e.endDate < e.date) {
      ctx.addIssue({ code: 'custom', message: 'endDate is before date', path: ['endDate'] });
    }
  });
export type HistoricalEvent = z.infer<typeof HistoricalEventSchema>;

export const TimelinePackSchema = z.strictObject({
  kind: z.literal('timeline'),
  id: IdSchema,
  description: z.string().optional(),
  events: z.array(HistoricalEventSchema).min(1),
});
export type TimelinePack = z.infer<typeof TimelinePackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Economic series

export const ECONOMIC_METRICS = {
  average_weekly_earnings: 'money',
  occupation_weekly_wage: 'money',
  weekly_rent: 'money',
  average_house_price: 'money',
  price_pint_of_beer: 'money',
  price_loaf_of_bread: 'money',
  price_pint_of_milk: 'money',
  price_bus_fare: 'money',
  price_cinema_ticket: 'money',
  consumer_price_index: 'index',
  bank_rate: 'rate',
  unemployment_rate: 'rate',
  /** Basis points of USD per GBP (e.g. 12500 = $1.25 per £1). */
  usd_per_gbp: 'rate',
} as const;
export type EconomicMetric = keyof typeof ECONOMIC_METRICS;
export const EconomicMetricSchema = z.enum(Object.keys(ECONOMIC_METRICS) as [EconomicMetric, ...EconomicMetric[]]);

/** money → minor units; rate → basis points (1% = 100); index → index × 1000 (so 100.0 = 100000). */
export const SERIES_UNITS = [...MONEY_UNITS, 'basis_points', 'index_x1000'] as const;
export type SeriesUnit = (typeof SERIES_UNITS)[number];

export const EconomicPointSchema = z.strictObject({
  year: z.int().min(1900).max(2200),
  value: z.int().nonnegative(),
  /** Overrides the series unit for this point (needed for UK money series that cross 1971). */
  unit: z.enum(SERIES_UNITS).optional(),
  ...sourced,
});
export type EconomicPoint = z.infer<typeof EconomicPointSchema>;

export const EconomicsPackSchema = z
  .strictObject({
    kind: z.literal('economics'),
    id: IdSchema,
    description: z.string().optional(),
    country: CountrySchema,
    city: CitySchema.optional(),
    metric: EconomicMetricSchema,
    /** For occupation_weekly_wage: which job (matches job ids in career content). */
    occupation: IdSchema.optional(),
    /** Default unit for all points. UK money series must set `unit` per point across 1971 or use the right default. */
    unit: z.enum(SERIES_UNITS),
    points: z.array(EconomicPointSchema).min(1),
  })
  .superRefine((p, ctx) => {
    const kind = ECONOMIC_METRICS[p.metric];
    if (p.metric === 'occupation_weekly_wage' && !p.occupation) {
      ctx.addIssue({ code: 'custom', message: 'occupation_weekly_wage needs an occupation id', path: ['occupation'] });
    }
    let prevYear = -Infinity;
    p.points.forEach((pt, i) => {
      const unit = pt.unit ?? p.unit;
      const at = ['points', i];
      if (pt.year <= prevYear) {
        ctx.addIssue({ code: 'custom', message: 'points must be in strictly increasing year order', path: [...at, 'year'] });
      }
      prevYear = pt.year;
      const isMoneyUnit = (MONEY_UNITS as readonly string[]).includes(unit);
      if (kind === 'money' && !isMoneyUnit) {
        ctx.addIssue({ code: 'custom', message: `${p.metric} needs a money unit, got ${unit}`, path: [...at, 'unit'] });
      } else if (kind === 'rate' && unit !== 'basis_points') {
        ctx.addIssue({ code: 'custom', message: `${p.metric} must use basis_points`, path: [...at, 'unit'] });
      } else if (kind === 'index' && unit !== 'index_x1000') {
        ctx.addIssue({ code: 'custom', message: `${p.metric} must use index_x1000`, path: [...at, 'unit'] });
      }
      if (isMoneyUnit) {
        const moneyUnit = unit as MoneyUnit;
        if ((currencyOfUnit(moneyUnit) === 'USD') !== (p.country === 'US')) {
          ctx.addIssue({ code: 'custom', message: `unit ${unit} does not match country ${p.country}`, path: [...at, 'unit'] });
        }
        const err = moneyUnitDateError(moneyUnit, pt.year);
        if (err) ctx.addIssue({ code: 'custom', message: err, path: [...at, 'unit'] });
      }
    });
  });
export type EconomicsPack = z.infer<typeof EconomicsPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Laws

export const JURISDICTIONS = [
  'uk',
  'england_wales',
  'scotland',
  'us_federal',
  'new_york_state',
  'new_york_city',
  'greater_london',
] as const;

export const LawSchema = z
  .strictObject({
    id: IdSchema,
    country: CountrySchema,
    jurisdiction: z.enum(JURISDICTIONS),
    title: z.string().min(3),
    enacted: HistoricalDateSchema,
    /** In force from (if different from enactment). */
    inForce: HistoricalDateSchema.optional(),
    repealed: HistoricalDateSchema.optional(),
    /** Player-facing explanation, house voice. */
    summary: TextTemplateSchema,
    /** Machine tags the simulation reacts to, e.g. decriminalises_homosexuality, equal_pay, smoking_ban_indoors. */
    tags: z.array(IdSchema).min(1),
    divergence: DivergenceSchema.default({ mode: 'fixed' }),
    ...sourced,
  })
  .superRefine((l, ctx) => {
    if (l.repealed !== undefined && l.repealed < l.enacted) {
      ctx.addIssue({ code: 'custom', message: 'repealed is before enacted', path: ['repealed'] });
    }
  });
export type Law = z.infer<typeof LawSchema>;

export const LawsPackSchema = z.strictObject({
  kind: z.literal('laws'),
  id: IdSchema,
  description: z.string().optional(),
  laws: z.array(LawSchema).min(1),
});
export type LawsPack = z.infer<typeof LawsPackSchema>;

// ---------------------------------------------------------------------------------------------------------------------
// Office holders (who is PM / President / Mayor until the player diverges history)

export const OFFICES = ['uk_prime_minister', 'us_president', 'nyc_mayor', 'london_mayor', 'glc_leader'] as const;

export const OfficeHolderSchema = z
  .strictObject({
    name: z.string().min(2),
    party: z.string().min(2),
    from: HistoricalDateSchema,
    to: HistoricalDateSchema.optional(),
    /** Divergence anchor for this term, e.g. uk_pm_1979. Breaking it hands the office to the procedural sim. */
    anchor: IdSchema,
    ...sourced,
  })
  .superRefine((h, ctx) => {
    if (h.to !== undefined && h.to < h.from) ctx.addIssue({ code: 'custom', message: 'to is before from', path: ['to'] });
  });
export type OfficeHolder = z.infer<typeof OfficeHolderSchema>;

export const OfficeHoldersPackSchema = z.strictObject({
  kind: z.literal('office_holders'),
  id: IdSchema,
  description: z.string().optional(),
  office: z.enum(OFFICES),
  holders: z.array(OfficeHolderSchema).min(1),
});
export type OfficeHoldersPack = z.infer<typeof OfficeHoldersPackSchema>;
