/**
 * Economy lookups built from `economics` content packs: price index, average earnings, any money series, with
 * log-linear interpolation between data points and projection beyond the last point (the simulated future).
 * Pure; money stays exact except where a series is interpolated (then rounded to the base unit).
 */
import { fractionalYear, type Day } from '../engine/calendar';
import { DEM, EURO_BOOK_DAY, GBP, USD, divRound, fromContent, money, type Currency, type Money } from '../engine/money';
import { countryOfCurrency, currencyOfCountry } from './countries';
import { MONEY_UNITS, type Country, type EconomicMetric, type EconomicsPack, type MoneyUnit } from './historyTypes';

export interface EconomyOptions {
  /** Annual price inflation used after the last data point (and by the future simulation until it takes over). */
  futureInflation: number;
  /** Annual nominal wage growth after the last data point. */
  futureWageGrowth: number;
}

const DEFAULTS: EconomyOptions = { futureInflation: 0.025, futureWageGrowth: 0.03 };

interface Point {
  year: number; // mid-year of the data point
  value: number; // money base units, basis points, or index ×1000
}

export const currencyOf = (country: Country): Currency => currencyOfCountry(country);

function key(country: string, metric: EconomicMetric, occupation?: string, city?: string): string {
  return `${country}:${city ?? ''}:${metric}:${occupation ?? ''}`;
}

export class Economy {
  private readonly series = new Map<string, Point[]>();
  private readonly citySeries = new Map<string, Point[]>();
  private readonly opts: EconomyOptions;

  constructor(packs: readonly EconomicsPack[], opts: Partial<EconomyOptions> = {}) {
    this.opts = { ...DEFAULTS, ...opts };
    for (const pack of packs) {
      const pts: Point[] = pack.points.map((p) => {
        const unit = p.unit ?? pack.unit;
        const isMoney = (MONEY_UNITS as readonly string[]).includes(unit);
        const value = isMoney ? Number(fromContent({ amount: p.value, unit: unit as MoneyUnit }).units) : p.value;
        return { year: p.year + 0.5, value };
      });
      const target = pack.city === undefined ? this.series : this.citySeries;
      target.set(key(pack.country, pack.metric, pack.occupation, pack.city), pts);
    }
  }

  has(country: Country, metric: EconomicMetric, occupation?: string): boolean {
    return this.series.has(key(country, metric, occupation));
  }

  /** Raw interpolated value (base units / bp / index×1000) at a fractional year, or undefined if no data. */
  private valueAt(k: string, fy: number, growth: number, source: ReadonlyMap<string, Point[]> = this.series): number | undefined {
    const pts = source.get(k);
    if (!pts || pts.length === 0) return undefined;
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    if (fy <= first.year) {
      if (pts.length === 1) return first.value;
      // Extrapolate backwards using the first segment's growth rate.
      const second = pts[1]!;
      const rate = Math.log(second.value / first.value) / (second.year - first.year);
      return first.value * Math.exp(rate * (fy - first.year));
    }
    if (fy >= last.year) return last.value * Math.pow(1 + growth, fy - last.year);
    for (let i = 1; i < pts.length; i++) {
      const b = pts[i]!;
      if (fy <= b.year) {
        const a = pts[i - 1]!;
        const t = (fy - a.year) / (b.year - a.year);
        if (a.value <= 0 || b.value <= 0) return a.value + (b.value - a.value) * t;
        return Math.exp(Math.log(a.value) + (Math.log(b.value) - Math.log(a.value)) * t);
      }
    }
    return last.value;
  }

  /** Price index at a date (arbitrary base). Undefined without CPI data. */
  priceIndex(country: Country, date: Day): number | undefined {
    return this.valueAt(key(country, 'consumer_price_index'), fractionalYear(date), this.opts.futureInflation);
  }

  /** Inflate (or deflate) an amount from one date to another using the price index. Identity without data. */
  inflate(m: Money, from: Day, to: Day, country: Country = countryOfCurrency(m.currency)): Money {
    const a = this.priceIndex(country, from);
    const b = this.priceIndex(country, to);
    if (a === undefined || b === undefined || a <= 0) return m;
    const factor = b / a;
    return money(m.currency, BigInt(Math.round(Number(m.units) * factor)));
  }

  /** Any money series at a date. */
  moneySeries(country: Country, metric: EconomicMetric, date: Day, occupation?: string, city?: string): Money | undefined {
    const growth = metric.endsWith('earnings') || metric.endsWith('wage') ? this.opts.futureWageGrowth : this.opts.futureInflation;
    const v = (city === undefined ? undefined : this.valueAt(key(country, metric, occupation, city), fractionalYear(date), growth, this.citySeries))
      ?? this.valueAt(key(country, metric, occupation), fractionalYear(date), growth);
    return v === undefined ? undefined : money(currencyOf(country), BigInt(Math.round(v)));
  }

  /** City-specific weekly rent, falling back to the national series if the city has no local data. */
  weeklyRent(country: Country, date: Day, city?: string): Money | undefined {
    return this.moneySeries(country, 'weekly_rent', date, undefined, city);
  }

  /** City-specific average home value, falling back to the national series if the city has no local data. */
  averageHousePrice(country: Country, date: Day, city?: string): Money | undefined {
    return this.moneySeries(country, 'average_house_price', date, undefined, city);
  }

  /** Average weekly earnings — the yardstick for "weeks of income" effects and job wages. */
  averageWeeklyEarnings(country: Country, date: Day): Money {
    const v = this.moneySeries(country, 'average_weekly_earnings', date);
    if (v) return v;
    throw new Error(`no average_weekly_earnings data for ${country} — add an economics pack to content/`);
  }

  /** Rate series (basis points) at a date. */
  rateBp(country: Country, metric: 'bank_rate' | 'unemployment_rate' | 'usd_per_gbp' | 'dem_per_usd' | 'usd_per_eur', date: Day): number | undefined {
    const v = this.valueAt(key(country, metric), fractionalYear(date), 0);
    return v === undefined ? undefined : Math.round(v);
  }

  /**
   * US cents per base unit of a currency on a date, as a fraction [numerator, denominator]. GBP uses the UK
   * `usd_per_gbp` series; DEM uses `dem_per_usd` through 1998 and `usd_per_eur` from 1999 (both under country DE).
   * The fallbacks are only for missing packs: $1.20/£, the Bretton Woods DM 4.20/$ and $1.10/€.
   */
  private usdCentsPerUnit(currency: Currency, date: Day): readonly [bigint, bigint] {
    switch (currency) {
      case 'USD':
        return [1n, 1n];
      case 'GBP': {
        const usdPerGbpBp = BigInt(this.rateBp('UK', 'usd_per_gbp', date) ?? 12_000);
        return [usdPerGbpBp * USD.DOLLAR, GBP.POUND * 10_000n];
      }
      case 'DEM': {
        if (date >= EURO_BOOK_DAY) {
          const usdPerEurBp = BigInt(this.rateBp('DE', 'usd_per_eur', date) ?? 11_000);
          return [usdPerEurBp * USD.DOLLAR, DEM.EURO * 10_000n];
        }
        const demPerUsdBp = BigInt(this.rateBp('DE', 'dem_per_usd', date) ?? 42_000);
        return [USD.DOLLAR * 10_000n, DEM.MARK * demPerUsdBp];
      }
      default:
        throw new Error(`No dated exchange-rate series is loaded for ${currency}`);
    }
  }

  /** Convert between currencies through the US dollar, at the historical rates for the date. */
  convert(amount: Money, currency: Currency, date: Day): Money {
    if (amount.currency === currency) return amount;
    const [aNum, aDen] = this.usdCentsPerUnit(amount.currency, date);
    const [bNum, bDen] = this.usdCentsPerUnit(currency, date);
    return money(currency, divRound(amount.units * aNum * bDen, aDen * bNum));
  }
}
