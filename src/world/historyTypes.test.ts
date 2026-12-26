import { describe, expect, it } from 'vitest';
import { CityCodeSchema, CountryCodeSchema, EconomicsPackSchema, HistoricalDateSchema, HistoricalEventSchema, MoneyAmountSchema } from './historyTypes';

const source = [{ title: 'Test dataset', publisher: 'Test' }];

describe('history schemas', () => {
  it('validates dates', () => {
    for (const d of ['1969', '1969-07', '1969-07-20']) expect(HistoricalDateSchema.safeParse(d).success).toBe(true);
    for (const d of ['69', '1969-13', '1969-02-30', '1969/07/20']) expect(HistoricalDateSchema.safeParse(d).success).toBe(false);
  });

  it('enforces Decimal Day money units', () => {
    expect(MoneyAmountSchema.safeParse({ amount: 30, unit: 'old_pence', year: 1960 }).success).toBe(true);
    expect(MoneyAmountSchema.safeParse({ amount: 30, unit: 'pence', year: 1960 }).success).toBe(false);
    expect(MoneyAmountSchema.safeParse({ amount: 30, unit: 'old_pence', year: 1980 }).success).toBe(false);
    expect(MoneyAmountSchema.safeParse({ amount: 30, unit: 'old_pence', year: 1971, date: '1971-02-14' }).success).toBe(true);
    expect(MoneyAmountSchema.safeParse({ amount: 30, unit: 'old_pence', year: 1971, date: '1971-02-15' }).success).toBe(false);
    expect(MoneyAmountSchema.safeParse({ amount: 2.5, unit: 'cents', year: 1990 }).success).toBe(false);
  });

  it('accepts planned country codes in sourced packs and enforces their dated money units', () => {
    expect(CountryCodeSchema.parse('FR')).toBe('FR');
    expect(CityCodeSchema.parse('paris')).toBe('paris');
    const base = {
      kind: 'economics', id: 'fr_pretend_series', country: 'FR', city: 'paris', metric: 'average_weekly_earnings',
      unit: 'franc_centime', points: [{ year: 1965, value: 100, sources: source }],
    };
    expect(EconomicsPackSchema.safeParse(base).success).toBe(true);
    expect(EconomicsPackSchema.safeParse({ ...base, points: [{ year: 1955, value: 100, unit: 'franc_centime', sources: source }] }).success).toBe(false);
    expect(MoneyAmountSchema.safeParse({ amount: 100, unit: 'cruzeiro_old_centavo', year: 1950 }).success).toBe(true);
    expect(MoneyAmountSchema.safeParse({ amount: 100, unit: 'cruzeiro_old_centavo', year: 1970 }).success).toBe(false);
    expect(MoneyAmountSchema.safeParse({ amount: 100, unit: 'cruzeiro_whole', year: 1985 }).success).toBe(true);
  });

  it('requires a source on every historical event', () => {
    const base = {
      id: 'test_event', date: '1970', scope: 'global', countries: ['UK'], category: 'culture',
      title: 'A thing', description: 'It happened.',
    };
    expect(HistoricalEventSchema.safeParse(base).success).toBe(false);
    expect(HistoricalEventSchema.safeParse({ ...base, sources: [] }).success).toBe(false);
    const ok = HistoricalEventSchema.parse({ ...base, sources: source });
    expect(ok.confidence).toBe('medium');
    expect(ok.divergence).toEqual({ mode: 'fixed' });
  });

  it('checks economic series units, order and currency', () => {
    const series = {
      kind: 'economics', id: 'uk_pint', country: 'UK', metric: 'price_pint_of_beer', unit: 'old_pence',
      points: [
        { year: 1960, value: 18, sources: source },
        { year: 1975, value: 30, unit: 'pence', sources: source },
      ],
    };
    expect(EconomicsPackSchema.safeParse(series).success).toBe(true);
    expect(EconomicsPackSchema.safeParse({ ...series, points: [...series.points].reverse() }).success).toBe(false);
    expect(EconomicsPackSchema.safeParse({ ...series, unit: 'cents' }).success).toBe(false);
    expect(EconomicsPackSchema.safeParse({ ...series, metric: 'bank_rate' }).success).toBe(false);
  });
});
