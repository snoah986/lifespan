import { describe, expect, it } from 'vitest';
import { dayFromIso } from '../engine/calendar';
import { formatMoney, money, pounds, toMajor } from '../engine/money';
import { loadContentDir } from '../content/loader';
import { Economy } from './economy';

const economy = new Economy(loadContentDir('content').economics);
const d = dayFromIso;

describe('Economy (UK data from content/economics)', () => {
  it('interpolates average earnings between data points and formats them in the right era', () => {
    const pack = loadContentDir('content').economics.find((p) => p.country === 'UK' && p.metric === 'average_weekly_earnings')!;
    const point = (y: number) => pack.points.find((p) => p.year === y)!.value / 240; // old pence → £ (pre-1971)
    // Data points sit mid-year, so 1 July lands on the point itself.
    expect(toMajor(economy.averageWeeklyEarnings('UK', d('1960-07-01')))).toBeCloseTo(point(1960), 1);
    const between = toMajor(economy.averageWeeklyEarnings('UK', d('1962-01-01')));
    expect(between).toBeGreaterThan(point(1961));
    expect(between).toBeLessThan(point(1962));
    expect(formatMoney(pounds(14), { date: d('1960-07-01') })).toBe('£14');
  });

  it('inflates prices between eras and projects into the future', () => {
    const pack = loadContentDir('content').economics.find((p) => p.country === 'UK' && p.metric === 'consumer_price_index')!;
    const cpi = (y: number) => pack.points.find((p) => p.year === y)!.value;
    const now = toMajor(economy.inflate(pounds(1), d('1950-07-01'), d('2023-07-01')));
    expect(now).toBeCloseTo(cpi(2023) / cpi(1950), 1);
    // Past the last data point prices are projected at 2.5% a year.
    const last = Math.max(...pack.points.map((p) => p.year));
    const future = toMajor(economy.inflate(pounds(100), d(`${last}-07-01`), d(`${last + 10}-07-01`)));
    expect(future).toBeCloseTo(100 * 1.025 ** 10, 0);
  });

  it('has US price indexing for 1945–1946 births and fills wage-series gaps through 2026', () => {
    const packs = loadContentDir('content').economics;
    const usCpi = packs.find((p) => p.country === 'US' && p.metric === 'consumer_price_index')!;
    const usWages = packs.find((p) => p.country === 'US' && p.metric === 'average_weekly_earnings')!;
    expect(usCpi.points.find((p) => p.year === 1945)?.value).toBe(17_992);
    expect(usCpi.points.find((p) => p.year === 1946)?.value).toBe(19_517);
    expect(economy.priceIndex('US', d('1945-07-01'))).toBeGreaterThan(0);
    expect(economy.priceIndex('US', d('1946-07-01'))).toBeGreaterThan(0);
    expect(usWages.points[0]?.year).toBe(1945);
    expect(usWages.points.at(-1)?.year).toBe(2026);
    for (let i = 1; i < usWages.points.length; i++) {
      expect(usWages.points[i]!.year - usWages.points[i - 1]!.year).toBeLessThanOrEqual(5);
    }
  });

  it('is identity for currencies without data', () => {
    expect(new Economy([]).inflate({ currency: 'USD', units: 100n }, d('1950'), d('2000'))).toEqual({ currency: 'USD', units: 100n });
  });

  it('uses the historical exchange series when converting currencies', () => {
    expect(economy.convert(pounds(1), 'USD', d('2000-07-01'))).toEqual(money('USD', 155n));
    expect(economy.convert(money('USD', 155n), 'GBP', d('2000-07-01'))).toEqual(pounds(1));
  });

  it('loads city rent and house-price curves across the postwar decades', () => {
    const local = new Economy(loadContentDir('content').economics);
    for (const [city, country] of [['london', 'UK'], ['new_york', 'US']] as const) {
      for (const year of [1945, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020, 2025, 2026]) {
        expect(local.weeklyRent(country, d(`${year}-07-01`), city)?.units).toBeGreaterThan(0n);
        expect(local.averageHousePrice(country, d(`${year}-07-01`), city)?.units).toBeGreaterThan(0n);
      }
    }
    expect(local.weeklyRent('UK', d('2025-07-01'), 'london')?.units).toBeGreaterThan(local.weeklyRent('UK', d('1950-07-01'), 'london')!.units);
  });
});
