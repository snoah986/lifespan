import { describe, expect, it } from 'vitest';
import { dayFromIso } from './calendar';
import { DEM, currencySymbol, euroCents, formatMoney, fromContent, pfennig, roundToCoin, toMajor } from './money';
import { moneyUnitDateError } from '../world/historyTypes';
import { Economy } from '../world/economy';

const on = (iso: string) => dayFromIso(iso);

describe('German mark lineage (DEM)', () => {
  it('stores pfennig and euro cents as whole units at DM 1.95583 = €1', () => {
    expect(DEM.EURO).toBe(195_583n * 100n);
    expect(euroCents(100).units).toBe(pfennig(195).units + 58_300n);
  });

  it('displays RM, DM and € by date without changing the stored amount', () => {
    const twelveFifty = pfennig(1250);
    expect(formatMoney(twelveFifty, { date: on('1948-01-01') })).toBe('RM 12.50');
    expect(formatMoney(twelveFifty, { date: on('1948-06-24') })).toBe('DM 12.50');
    expect(formatMoney(twelveFifty, { date: on('2001-12-31') })).toBe('DM 12.50');
    expect(formatMoney(twelveFifty, { date: on('2002-01-01') })).toBe('€6.39');
    expect(formatMoney(euroCents(250), { date: on('2010-05-01') })).toBe('€2.50');
  });

  it('shows small change in pfennigs', () => {
    expect(formatMoney(pfennig(50), { date: on('1975-01-01') })).toBe('50 pf');
    expect(formatMoney(pfennig(5), { date: on('1946-01-01') })).toBe('5 Rpf');
  });

  it('rounds to the pfennig before 2002 and to the euro cent after', () => {
    const odd = { currency: 'DEM' as const, units: 123_456n };
    expect(roundToCoin(odd, on('1990-01-01')).units).toBe(100_000n);
    expect(roundToCoin(odd, on('2005-01-01')).units).toBe(DEM.EURO_CENT);
  });

  it('reports major units in marks, or euros after 2002 when dated', () => {
    expect(toMajor(euroCents(100))).toBeCloseTo(1.95583, 5);
    expect(toMajor(euroCents(100), on('2003-01-01'))).toBe(1);
    expect(currencySymbol('DEM', on('1960-01-01'))).toBe('DM');
  });

  it('reads content units', () => {
    expect(fromContent({ amount: 10, unit: 'reichspfennig' }).units).toBe(pfennig(10).units);
    expect(fromContent({ amount: 10, unit: 'euro_cents' }).currency).toBe('DEM');
  });

  it('checks content units against the changeover dates', () => {
    expect(moneyUnitDateError('reichspfennig', 1947)).toBeNull();
    expect(moneyUnitDateError('reichspfennig', 1950)).not.toBeNull();
    expect(moneyUnitDateError('reichspfennig', 1948, '1948-06-24')).not.toBeNull();
    expect(moneyUnitDateError('pfennig', 1948, '1948-06-23')).not.toBeNull();
    expect(moneyUnitDateError('pfennig', 2001)).toBeNull();
    expect(moneyUnitDateError('pfennig', 2002)).not.toBeNull();
    expect(moneyUnitDateError('euro_cents', 1999)).toBeNull();
    expect(moneyUnitDateError('euro_cents', 1998)).not.toBeNull();
  });

  it('converts to and from other currencies through the dollar', () => {
    const economy = new Economy([]);
    const fourTwenty = pfennig(420);
    const usd = economy.convert(fourTwenty, 'USD', on('1960-01-01'));
    expect(usd.units).toBe(100n);
    const back = economy.convert(usd, 'DEM', on('1960-01-01'));
    expect(back.units).toBe(fourTwenty.units);
  });
});
