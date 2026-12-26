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
import { currencyOfCountry } from './countries';
import type { Currency } from '../engine/money';

export const ID_RE = /^[a-z][a-z0-9_]*$/;
export const IdSchema = z.string().regex(ID_RE, 'ids are lower_snake_case, e.g. moon_landing_1969');

export const COUNTRIES = ['UK', 'US', 'DE', 'FR', 'JP', 'CN', 'CA', 'AU', 'IT', 'ES', 'BR', 'IN', 'NG'] as const;
export type CountryCode = (typeof COUNTRIES)[number];
/** Countries with complete runtime worlds. New codes stay content-only until their depth pack is finished. */
export type Country = 'UK' | 'US' | 'DE';
export const CountryCodeSchema = z.enum(COUNTRIES);
export const CountrySchema = z.enum(['UK', 'US', 'DE']);

export const CITIES = ['london', 'new_york', 'berlin', 'paris', 'tokyo', 'beijing', 'toronto', 'sydney', 'rome', 'madrid', 'sao_paulo', 'mumbai', 'lagos'] as const;
export type CityCode = (typeof CITIES)[number];
/** Cities with complete runtime worlds. New codes stay content-only until their depth pack is finished. */
export type City = 'london' | 'new_york' | 'berlin';
export const CityCodeSchema = z.enum(CITIES);
export const CitySchema = z.enum(['london', 'new_york', 'berlin']);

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

/**
 * Content money units. GBP: `old_pence` before Decimal Day, `pence` after. USD: `cents`. German mark lineage (DEM):
 * `reichspfennig` before the Deutsche Mark reached West Berlin (24 Jun 1948), `pfennig` from then to the end of 2001,
 * `euro_cents` from 1 Jan 1999 (book money; cash from 2002). When a second euro country arrives, `euro_cents` must
 * resolve by the pack's country — today it means German euros.
 */
export const MONEY_UNITS = [
  'old_pence', 'pence', 'cents', 'reichspfennig', 'pfennig', 'euro_cents',
  'franc_centime', 'old_franc', 'fr_euro_cents', 'yen', 'yuan_fen', 'canadian_cents',
  'australian_cents', 'australian_old_pence', 'lira_centesimo', 'it_euro_cents',
  'peseta_centimo', 'es_euro_cents', 'cruzeiro_old_centavo', 'cruzeiro_pre67_whole', 'cruzeiro_novo_centavo',
  'cruzeiro_centavo', 'cruzeiro_whole',
  'cruzado_centavo', 'cruzado_novo_centavo', 'cruzeiro_1990_centavo', 'cruzeiro_real_centavo', 'real_centavo',
  'rupee_paise', 'naira_kobo', 'nigerian_old_pence',
] as const;
export type MoneyUnit = (typeof MONEY_UNITS)[number];

export function currencyOfUnit(unit: MoneyUnit): Currency {
  switch (unit) {
    case 'cents':
      return 'USD';
    case 'old_pence':
    case 'pence':
      return 'GBP';
    case 'reichspfennig':
    case 'pfennig':
    case 'euro_cents':
      return 'DEM';
    case 'franc_centime': case 'old_franc': case 'fr_euro_cents': return 'FRF';
    case 'yen': return 'JPY';
    case 'yuan_fen': return 'CNY';
    case 'canadian_cents': return 'CAD';
    case 'australian_cents': case 'australian_old_pence': return 'AUD';
    case 'lira_centesimo': case 'it_euro_cents': return 'ITL';
    case 'peseta_centimo': case 'es_euro_cents': return 'ESP';
    case 'cruzeiro_old_centavo': case 'cruzeiro_pre67_whole': case 'cruzeiro_novo_centavo': case 'cruzeiro_centavo': case 'cruzeiro_whole':
    case 'cruzado_centavo': case 'cruzado_novo_centavo': case 'cruzeiro_1990_centavo': case 'cruzeiro_real_centavo': case 'real_centavo': return 'BRL';
    case 'rupee_paise': return 'INR';
    case 'naira_kobo': case 'nigerian_old_pence': return 'NGN';
  }
}

const DM_DAY_WEST_BERLIN_ISO = '1948-06-24';
const EURO_BOOK_YEAR = 1999;
const LAST_MARK_YEAR = 2001;

function markUnitDateError(unit: MoneyUnit, year: number, date?: string): string | null {
  const exact = date !== undefined && date.length === 10;
  if (unit === 'reichspfennig') {
    if (exact ? date >= DM_DAY_WEST_BERLIN_ISO : year > 1948) return `reichspfennig used ${exact ? `on ${date}` : `in ${year}`}, after the Deutsche Mark (${DM_DAY_WEST_BERLIN_ISO}) — use pfennig`;
    return null;
  }
  if (unit === 'pfennig') {
    if (exact ? date < DM_DAY_WEST_BERLIN_ISO : year < 1948) return `pfennig used ${exact ? `on ${date}` : `in ${year}`}, before the Deutsche Mark (${DM_DAY_WEST_BERLIN_ISO}) — use reichspfennig`;
    if (year > LAST_MARK_YEAR) return `pfennig used in ${year}, after euro cash (2002-01-01) — use euro_cents`;
    return null;
  }
  if (unit === 'euro_cents' && year < EURO_BOOK_YEAR) return `euro_cents used in ${year}, before the euro (1999-01-01)`;
  return null;
}

function countryUnitDateError(unit: MoneyUnit, year: number): string | null {
  if (unit === 'old_franc' && year >= 1960) return 'old_franc used after the 1960 new-franc reform';
  if (unit === 'franc_centime' && year < 1960) return 'franc_centime used before the 1960 new-franc reform';
  if ((unit === 'fr_euro_cents' || unit === 'it_euro_cents' || unit === 'es_euro_cents') && year < 1999) return 'euro cents used before euro book money began';
  if (unit === 'australian_old_pence' && year >= 1966) return 'Australian old pence used after decimalisation';
  if (unit === 'australian_cents' && year < 1966) return 'Australian cents used before decimalisation';
  if (unit === 'naira_kobo' && year < 1973) return 'naira kobo used before the Nigerian pound was replaced';
  if (unit === 'nigerian_old_pence' && year >= 1973) return 'Nigerian old pence used after the naira replaced the pound';
  if (unit === 'cruzeiro_old_centavo' && year >= 1965) return 'centavos of the first cruzeiro were withdrawn in December 1964';
  if (unit === 'cruzeiro_pre67_whole' && (year < 1964 || year >= 1967)) return 'whole old cruzeiros without centavos were used from December 1964 until February 1967';
  if (unit === 'cruzeiro_novo_centavo' && (year < 1967 || year >= 1970)) return 'the cruzeiro novo was used from 1967 through 1969';
  if (unit === 'cruzeiro_centavo' && (year < 1970 || year >= 1984)) return 'cruzeiro centavos were used from 1970 through 1983';
  if (unit === 'cruzeiro_whole' && (year < 1984 || year >= 1986)) return 'whole cruzeiros without centavos were used from August 1984 through February 1986';
  if (unit === 'cruzado_centavo' && (year < 1986 || year >= 1989)) return 'the cruzado was used from 1986 through 1988';
  if (unit === 'cruzado_novo_centavo' && year !== 1989) return 'the cruzado novo was used during 1989';
  if (unit === 'cruzeiro_1990_centavo' && (year < 1990 || year >= 1993)) return 'this cruzeiro was used from March 1990 through July 1993';
  if (unit === 'cruzeiro_real_centavo' && (year < 1993 || year >= 1994)) return 'the cruzeiro real was used from August 1993 through June 1994';
  if (unit === 'real_centavo' && year < 1994) return 'the real replaced the cruzeiro real on 1 July 1994';
  return null;
}

/**
 * Check that a GBP unit matches the date (old pence before Decimal Day, new pence from it).
 * Returns an error message or null. 1971 with only a year given accepts either unit.
 */
export function moneyUnitDateError(unit: MoneyUnit, year: number, date?: string): string | null {
  if (unit === 'cents') return null;
  const countryError = countryUnitDateError(unit, year);
  if (countryError) return countryError;
  if (currencyOfUnit(unit) === 'DEM') return markUnitDateError(unit, year, date);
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
    countries: z.array(CountryCodeSchema).min(1),
    cities: z.array(CityCodeSchema).optional(),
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
  /** Basis points of Deutsche Mark per USD (e.g. 42000 = DM 4.20 per $1), through 1998. */
  dem_per_usd: 'rate',
  /** Basis points of USD per euro (e.g. 11000 = $1.10 per €1), from 1999. */
  usd_per_eur: 'rate',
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
    country: CountryCodeSchema,
    city: CityCodeSchema.optional(),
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
        if (currencyOfUnit(moneyUnit) !== currencyOfCountry(p.country)) {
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
  'de_federal',
  'berlin',
  'fr_national', 'paris', 'jp_national', 'tokyo', 'cn_national', 'beijing',
  'ca_federal', 'ontario', 'toronto', 'au_federal', 'new_south_wales', 'sydney',
  'it_national', 'rome', 'es_national', 'madrid', 'br_federal', 'sao_paulo',
  'in_national', 'maharashtra', 'mumbai', 'ng_national', 'lagos',
] as const;

export const LawSchema = z
  .strictObject({
    id: IdSchema,
    country: CountryCodeSchema,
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

export const OFFICES = [
  'uk_prime_minister', 'us_president', 'nyc_mayor', 'london_mayor', 'glc_leader', 'de_chancellor', 'berlin_mayor',
  'fr_president', 'fr_prime_minister', 'paris_mayor', 'jp_emperor', 'jp_prime_minister', 'tokyo_governor',
  'cn_president', 'cn_premier', 'beijing_mayor', 'ca_governor_general', 'ca_prime_minister', 'toronto_mayor',
  'au_governor_general', 'au_prime_minister', 'sydney_lord_mayor', 'it_president', 'it_prime_minister', 'rome_mayor',
  'es_king', 'es_prime_minister', 'madrid_mayor', 'br_president', 'sao_paulo_mayor', 'in_president', 'in_prime_minister',
  'mumbai_mayor', 'ng_president', 'ng_prime_minister', 'lagos_governor',
] as const;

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

// ---------------------------------------------------------------------------------------------------------------------
// Historical education, sports, justice and media systems. These are structured data for simulation systems.

const PercentBpSchema = z.int().min(0).max(10_000);
const CareerTrackIdSchema = z.enum(['factory_worker', 'shop_assistant', 'office_clerk', 'bus_driver', 'nurse', 'teacher']);

export const EducationPackSchema = z.strictObject({
  kind: z.literal('education'),
  id: IdSchema,
  country: CountryCodeSchema,
  systemName: z.string().min(3),
  stages: z.array(z.strictObject({
    id: IdSchema,
    label: z.string().min(2),
    age: z.strictObject({ min: z.int().min(0).max(30), max: z.int().min(0).max(40) }),
    from: HistoricalDateSchema.optional(),
    to: HistoricalDateSchema.optional(),
    credentials: z.array(IdSchema),
    note: z.string().optional(),
    ...sourced,
  })).min(3),
  finance: z.array(z.strictObject({
    year: z.int().min(1945).max(2200),
    tuitionFee: MoneyAmountSchema,
    tuitionLoanShareBp: PercentBpSchema,
    maintenanceGrantShareBp: PercentBpSchema,
    maintenanceLoanShareBp: PercentBpSchema,
    aidPrograms: z.array(IdSchema),
    note: z.string().optional(),
    ...sourced,
  })).min(2),
  courses: z.array(z.strictObject({
    id: IdSchema,
    title: z.string().min(3),
    degreeCredential: IdSchema,
    durationYears: z.number().min(1).max(12),
    entryThresholds: z.array(z.strictObject({
      fromYear: z.int().min(1945).max(2200),
      toYear: z.int().min(1945).max(2200).optional(),
      minimumIntelligence: z.int().min(0).max(100),
      minimumSchoolCertificatePasses: z.int().min(0).max(12).optional(),
      minimumOLevelPasses: z.int().min(0).max(12).optional(),
      minimumGCSEPasses: z.int().min(0).max(12).optional(),
      minimumALevelPoints: z.int().min(0).max(200).optional(),
      minimumGpaHundredths: z.int().min(0).max(400).optional(),
      note: z.string().optional(),
    })).min(1),
    careerMultipliers: z.array(z.strictObject({ career: CareerTrackIdSchema, multiplier: z.number().min(0.25).max(3) })).min(1),
    note: z.string().optional(),
    ...sourced,
  })).optional(),
}).superRefine((pack, ctx) => {
  for (let i = 1; i < pack.finance.length; i++) if (pack.finance[i]!.year <= pack.finance[i - 1]!.year) {
    ctx.addIssue({ code: 'custom', path: ['finance', i, 'year'], message: 'finance years must be in strictly increasing order' });
  }
  pack.finance.forEach((point, i) => {
    if (point.tuitionFee.year !== point.year) ctx.addIssue({ code: 'custom', path: ['finance', i, 'tuitionFee', 'year'], message: 'tuitionFee year must match finance year' });
  });
  for (const [courseIndex, course] of (pack.courses ?? []).entries()) {
    for (const [i, threshold] of course.entryThresholds.entries()) {
      if (threshold.toYear !== undefined && threshold.toYear < threshold.fromYear) ctx.addIssue({ code: 'custom', path: ['courses', courseIndex, 'entryThresholds', i, 'toYear'], message: 'toYear is before fromYear' });
      if (i > 0 && threshold.fromYear <= course.entryThresholds[i - 1]!.fromYear) ctx.addIssue({ code: 'custom', path: ['courses', courseIndex, 'entryThresholds', i, 'fromYear'], message: 'course threshold years must be strictly increasing' });
    }
  }
});
export type EducationPack = z.infer<typeof EducationPackSchema>;

export const QualificationPackSchema = z.strictObject({
  kind: z.literal('qualifications'),
  id: IdSchema,
  country: CountryCodeSchema,
  mappings: z.array(z.strictObject({
    credential: IdSchema,
    label: z.string().min(2),
    level: z.enum(['school', 'post16', 'trade', 'undergraduate', 'professional']),
    careers: z.array(CareerTrackIdSchema).min(1),
    validFrom: HistoricalDateSchema.optional(),
    validTo: HistoricalDateSchema.optional(),
    note: z.string().optional(),
    ...sourced,
  })).min(1),
});
export type QualificationPack = z.infer<typeof QualificationPackSchema>;

export const SportsPathwayPackSchema = z.strictObject({
  kind: z.literal('sports_pathways'),
  id: IdSchema,
  country: CountryCodeSchema,
  sports: z.array(z.strictObject({
    id: IdSchema,
    name: z.string().min(2),
    stages: z.array(z.strictObject({
      id: IdSchema,
      label: z.string().min(2),
      age: z.strictObject({ min: z.int().min(4).max(40), max: z.int().min(4).max(45) }),
      entryThreshold: z.int().min(0).max(100),
      attribute: z.enum(['fitness', 'strength', 'stamina', 'coordination', 'assertiveness', 'resilience']),
      scholarshipOrTrial: z.boolean(),
      injuryRiskBp: PercentBpSchema,
      burnoutRiskBp: PercentBpSchema,
      progression: z.enum(['school_team', 'club', 'academy', 'varsity', 'draft', 'professional_contract', 'national_team']),
    })).min(2),
    proMechanism: z.enum(['club_contract', 'academy_contract', 'college_draft', 'professional_trial']),
    proContractThreshold: z.int().min(0).max(100),
    note: z.string().optional(),
    ...sourced,
  })).min(1),
});
export type SportsPathwayPack = z.infer<typeof SportsPathwayPackSchema>;

export const JusticePackSchema = z.strictObject({
  kind: z.literal('justice'),
  id: IdSchema,
  systems: z.array(z.strictObject({
    id: IdSchema,
    country: CountryCodeSchema,
    jurisdiction: z.enum(['national', 'england_wales', 'scotland', 'us_federal', 'new_york_state']),
    from: HistoricalDateSchema,
    to: HistoricalDateSchema.optional(),
    name: z.string().min(3),
    rule: z.enum(['custody_safeguards', 'sentencing', 'capital_punishment', 'record_spending', 'rehabilitation', 'mandatory_minimum', 'repeat_offender', 'record_sealing', 'employment_screening']),
    effects: z.strictObject({
      warningAndCounselBp: PercentBpSchema.optional(),
      sentencingSeverityBp: z.int().min(0).max(30_000).optional(),
      mandatoryMinimumMonths: z.int().min(0).optional(),
      recordSpentAfterMonths: z.int().min(0).optional(),
      recordSealingAvailable: z.boolean().optional(),
      employmentBarrierBp: PercentBpSchema.optional(),
      rehabilitationAccessBp: PercentBpSchema.optional(),
    }),
    note: z.string().optional(),
    ...sourced,
  })).min(1),
});
export type JusticePack = z.infer<typeof JusticePackSchema>;

export const MediaRulesPackSchema = z.strictObject({
  kind: z.literal('media_rules'),
  id: IdSchema,
  regimes: z.array(z.strictObject({
    id: IdSchema,
    country: CountryCodeSchema,
    from: HistoricalDateSchema,
    to: HistoricalDateSchema.optional(),
    medium: z.enum(['radio', 'television', 'music', 'cable', 'internet', 'social_media', 'press', 'advertising']),
    regime: z.string().min(3),
    effects: z.strictObject({
      audienceReachBp: z.int().min(0).max(50_000),
      royaltyOpportunityBp: z.int().min(0).max(50_000),
      pressHeatBp: z.int().min(0).max(50_000),
      defamationRiskBp: PercentBpSchema,
      disclosureRequired: z.boolean(),
      licenseRequired: z.boolean(),
    }),
    note: z.string().optional(),
    ...sourced,
  })).min(1),
  /** Dated event hooks for future history-card systems; stored here so they do not perturb unrelated live timelines. */
  timelineHooks: z.array(z.strictObject({
    id: IdSchema,
    date: HistoricalDateSchema,
    title: z.string().min(3),
    regimeId: IdSchema.optional(),
    lawId: IdSchema.optional(),
    note: z.string().optional(),
    ...sourced,
  })).min(1),
});
export type MediaRulesPack = z.infer<typeof MediaRulesPackSchema>;

/** Cross-Atlantic consequences of a player-diverged history anchor. */
export const WorldRulesPackSchema = z.strictObject({
  kind: z.literal('world_rules'),
  id: IdSchema,
  anchorRipples: z.array(z.strictObject({
    id: IdSchema,
    triggerAnchors: z.array(IdSchema).min(1),
    fromYear: z.int().min(1945).max(2200),
    toYear: z.int().min(1945).max(2200).optional(),
    effect: z.strictObject({
      incomeTaxBp: z.int().min(-5000).max(5000).optional(),
      wageBp: z.int().min(-5000).max(5000).optional(),
      employmentAccessBp: z.int().min(-5000).max(5000).optional(),
      housingCostBp: z.int().min(-5000).max(5000).optional(),
      housingAccessBp: z.int().min(-5000).max(5000).optional(),
      unrestBp: z.int().min(-5000).max(5000).optional(),
      turnLawsOn: z.array(IdSchema).default([]),
      turnLawsOff: z.array(IdSchema).default([]),
    }),
    headline: z.string().min(8),
    ...sourced,
  }).superRefine((r, ctx) => {
    if (r.toYear !== undefined && r.toYear < r.fromYear) ctx.addIssue({ code: 'custom', path: ['toYear'], message: 'toYear is before fromYear' });
  })).default([]),
  jobMarkets: z.array(z.strictObject({
    country: CountryCodeSchema,
    career: CareerTrackIdSchema,
    sector: z.enum(['manufacturing', 'retail', 'transport', 'healthcare', 'education', 'administration']),
    eras: z.array(z.strictObject({
      fromYear: z.int().min(1945).max(2200),
      toYear: z.int().min(1945).max(2200).optional(),
      tiers: z.strictObject({
        entry: z.strictObject({ salaryMultiplier: z.number().min(0.1).max(20), minimumExperienceYears: z.int().min(0).max(60), minimumQualificationLevel: z.int().min(0).max(3) }),
        mid: z.strictObject({ salaryMultiplier: z.number().min(0.1).max(20), minimumExperienceYears: z.int().min(0).max(60), minimumQualificationLevel: z.int().min(0).max(3) }),
        senior: z.strictObject({ salaryMultiplier: z.number().min(0.1).max(20), minimumExperienceYears: z.int().min(0).max(60), minimumQualificationLevel: z.int().min(0).max(3) }),
        executiveSpecialist: z.strictObject({ salaryMultiplier: z.number().min(0.1).max(20), minimumExperienceYears: z.int().min(0).max(60), minimumQualificationLevel: z.int().min(0).max(3) }),
      }),
      vetting: z.strictObject({ recordCheck: z.enum(['none', 'basic', 'enhanced', 'licensed_profession']), unspentRecordBarrierBp: PercentBpSchema, spentRecordBarrierBp: PercentBpSchema, reviewRequired: z.boolean() }),
      note: z.string().optional(),
    })).min(1),
  })).optional(),
});
export type WorldRulesPack = z.infer<typeof WorldRulesPackSchema>;

export const MigrationRulesPackSchema = z.strictObject({
  kind: z.literal('migration_rules'),
  id: IdSchema,
  rules: z.array(z.strictObject({
    id: IdSchema,
    destination: CountryCodeSchema,
    fromYear: z.int().min(1945).max(2200),
    toYear: z.int().min(1945).max(2200).optional(),
    routes: z.array(z.enum(['student', 'work', 'family', 'exceptional_ability'])).min(1),
    minimumAge: z.int().min(0).max(100),
    sponsorRequired: z.boolean(),
    familyRouteRequiresMarriage: z.boolean(),
    exceptionalAbilityThreshold: z.int().min(0).max(100),
    yearsToPermanentResidence: z.int().min(0).max(30),
    yearsToCitizenship: z.int().min(1).max(30),
    dualCitizenship: z.boolean(),
    convictionBarMonths: z.int().min(0).max(1200),
    note: z.string(),
    ...sourced,
  }).superRefine((r, ctx) => {
    if (r.toYear !== undefined && r.toYear < r.fromYear) ctx.addIssue({ code: 'custom', path: ['toYear'], message: 'toYear is before fromYear' });
  })).min(1),
  credentialEquivalences: z.array(z.strictObject({
    sourceCountry: CountryCodeSchema,
    destination: CountryCodeSchema,
    credential: IdSchema,
    career: CareerTrackIdSchema,
    fromYear: z.int().min(1945).max(2200),
    credentialLevel: z.enum(['school', 'post16', 'trade', 'undergraduate', 'professional']),
    accepted: z.boolean(),
    localExamRequired: z.boolean(),
    ...sourced,
  })),
});
export type MigrationRulesPack = z.infer<typeof MigrationRulesPackSchema>;
