import { describe, expect, it } from 'vitest';
import { dayFromIso } from './calendar';
import {
  add,
  basisPoints,
  cents,
  decimalise,
  divRound,
  dollars,
  formatMoney,
  fromContent,
  GBP,
  lsd,
  majorUnitOn,
  moneyFromJson,
  moneyToJson,
  multiply,
  newPence,
  oldPence,
  pounds,
  roundToCoin,
  smallestCoin,
  toMajor,
} from './money';

const d = dayFromIso;

describe('money units', () => {
  it('represents every British coin exactly', () => {
    expect(lsd(0, 0, 0.25).units).toBe(GBP.FARTHING);
    expect(oldPence(240)).toEqual(pounds(1));
    expect(newPence(100)).toEqual(pounds(1));
    expect(lsd(1, 20)).toEqual(pounds(2));
    expect(lsd(0, 0, 4.5).units).toBe(90n);
  });

  it('converts content amounts', () => {
    expect(fromContent({ amount: 30, unit: 'old_pence' })).toEqual(lsd(0, 2, 6));
    expect(fromContent({ amount: 250, unit: 'pence' })).toEqual(newPence(250));
    expect(fromContent({ amount: 199, unit: 'cents' })).toEqual(cents(199));
  });

  it('keeps added country currencies in whole integer units across their monetary changes', () => {
    const oneYen = fromContent({ amount: 1, unit: 'yen' });
    expect(oneYen.units).toBe(1n);
    expect(toMajor(oneYen, d('2020-01-01'))).toBe(1);
    expect(smallestCoin('JPY', d('2020-01-01'))).toBe(1n);

    const oneOldAustralianPound = fromContent({ amount: 240, unit: 'australian_old_pence' });
    expect(toMajor(oneOldAustralianPound, d('1965-12-31'))).toBe(1);
    expect(toMajor(oneOldAustralianPound, d('1966-02-14'))).toBe(2);
    expect(majorUnitOn('AUD', d('1965-12-31'))).toBe(24_000n);

    const oneNigerianPound = fromContent({ amount: 240, unit: 'nigerian_old_pence' });
    expect(toMajor(oneNigerianPound, d('1972-12-31'))).toBe(1);
    expect(toMajor(oneNigerianPound, d('1973-01-01'))).toBe(2);

    const oneNewFrenchFranc = fromContent({ amount: 100, unit: 'franc_centime' });
    expect(toMajor(oneNewFrenchFranc, d('1960-01-01'))).toBe(1);
    const oneEuroCentInFrancs = fromContent({ amount: 1, unit: 'fr_euro_cents' });
    expect(toMajor(oneEuroCentInFrancs, d('2002-01-01'))).toBeCloseTo(0.01, 8);
    expect(formatMoney(oneEuroCentInFrancs, { date: d('2002-01-01') })).toBe('€0.01');

    const onePreReformCruzeiro = fromContent({ amount: 100, unit: 'cruzeiro_old_centavo' });
    expect(toMajor(onePreReformCruzeiro, d('1966-12-31'))).toBe(1);
    const oneCruzeiroReal = fromContent({ amount: 275_000, unit: 'cruzeiro_real_centavo' });
    expect(toMajor(oneCruzeiroReal, d('1994-07-01'))).toBe(1);
    expect(formatMoney(oneCruzeiroReal, { date: d('1994-07-01') })).toBe('R$1');
  });

  it('rejects mixing currencies', () => {
    expect(() => add(pounds(1), dollars(1))).toThrow();
  });

  it('rounds integer division correctly in every mode, including negatives', () => {
    expect(divRound(5n, 2n, 'half_even')).toBe(2n);
    expect(divRound(7n, 2n, 'half_even')).toBe(4n);
    expect(divRound(5n, 2n, 'half_up')).toBe(3n);
    expect(divRound(-5n, 2n, 'half_even')).toBe(-2n);
    expect(divRound(-7n, 2n, 'down')).toBe(-4n);
    expect(divRound(7n, 2n, 'up')).toBe(4n);
  });

  it('scales by basis points and floats without drift', () => {
    expect(basisPoints(pounds(100), 250)).toEqual(lsd(2, 10));
    expect(multiply(pounds(1), 1.5)).toEqual(lsd(1, 10));
  });

  it('serialises bigint safely', () => {
    const big = pounds(123_456_789_012n);
    expect(moneyFromJson(JSON.parse(JSON.stringify(moneyToJson(big))))).toEqual(big);
  });
});

describe('coinage by date', () => {
  it('knows the smallest coin in circulation', () => {
    expect(smallestCoin('GBP', d('1955-06-01'))).toBe(GBP.FARTHING);
    expect(smallestCoin('GBP', d('1965-06-01'))).toBe(GBP.OLD_HALFPENNY);
    expect(smallestCoin('GBP', d('1970-06-01'))).toBe(GBP.OLD_PENNY);
    expect(smallestCoin('GBP', d('1971-02-15'))).toBe(GBP.NEW_HALFPENNY);
    expect(smallestCoin('GBP', d('1990-01-01'))).toBe(GBP.NEW_PENNY);
    expect(smallestCoin('USD', d('1955-01-01'))).toBe(1n);
  });

  it('reproduces the official Decimal Day conversion table', () => {
    const table: [number, number][] = [
      [1, 0.5], [2, 1], [3, 1], [4, 1.5], [5, 2], [6, 2.5],
      [7, 3], [8, 3.5], [9, 4], [10, 4], [11, 4.5], [12, 5],
    ];
    for (const [old, decimal] of table) {
      expect(decimalise(oldPence(old)).units, `${old}d`).toBe(BigInt(decimal * 2) * GBP.NEW_HALFPENNY);
    }
    // A shilling is exactly 5p, a florin 10p, half a crown 12½p.
    expect(decimalise(lsd(0, 1))).toEqual(newPence(5));
    expect(decimalise(lsd(0, 2))).toEqual(newPence(10));
    expect(decimalise(lsd(0, 2, 6)).units).toBe(12n * GBP.NEW_PENNY + GBP.NEW_HALFPENNY);
  });

  it('rounds prices to payable coins', () => {
    const third = { currency: 'GBP' as const, units: GBP.POUND / 3n }; // £0.3333…
    expect(roundToCoin(third, d('1990-01-01'))).toEqual(newPence(33));
  });
});

describe('formatMoney', () => {
  const pre = { date: d('1958-05-01') };
  const lateOld = { date: d('1970-05-01') };
  const halfP = { date: d('1975-01-01') };
  const modern = { date: d('2005-01-01') };

  it('formats pounds, shillings and pence', () => {
    expect(formatMoney(lsd(3, 2, 6), pre)).toBe('£3 2s 6d');
    expect(formatMoney(lsd(0, 2, 6), pre)).toBe('2s 6d');
    expect(formatMoney(lsd(0, 0, 6), pre)).toBe('6d');
    expect(formatMoney(lsd(0, 0, 4.75), pre)).toBe('4¾d');
    expect(formatMoney(lsd(0, 0, 0.5), pre)).toBe('½d');
    expect(formatMoney(lsd(5, 0), pre)).toBe('£5');
    expect(formatMoney(lsd(12_500, 10), pre)).toBe('£12,500 10s');
    expect(formatMoney(lsd(599, 12, 4.5), pre)).toBe('£599 12s 4d');
    expect(formatMoney(lsd(1, 0, 4.75), pre)).toBe('£1 5d');
    expect(formatMoney(pounds(0), pre)).toBe('£0');
  });

  it('uses the shilling-stroke style in compact mode', () => {
    expect(formatMoney(lsd(0, 17, 6), { ...pre, style: 'compact' })).toBe('17/6');
    expect(formatMoney(lsd(0, 17), { ...pre, style: 'compact' })).toBe('17/-');
  });

  it('hides coins that no longer exist', () => {
    // Farthings gone after 1960; halfpennies after July 1969.
    expect(formatMoney(lsd(0, 0, 4.75), lateOld)).toBe('5d');
  });

  it('switches to decimal on Decimal Day, with the new halfpenny until 1984', () => {
    expect(formatMoney(lsd(0, 0, 6), { date: d('1971-02-14') })).toBe('6d');
    expect(formatMoney(lsd(0, 0, 6), { date: d('1971-02-15') })).toBe('2½p');
    expect(formatMoney(newPence(362), halfP)).toBe('£3.62');
    // Sums of a pound or more show whole pence (half to even), never a trailing ½; small change keeps it.
    expect(formatMoney(add(newPence(362), { currency: 'GBP', units: GBP.NEW_HALFPENNY }), halfP)).toBe('£3.62');
    expect(formatMoney(add(newPence(59_960), { currency: 'GBP', units: GBP.NEW_HALFPENNY }), halfP)).toBe('£599.60');
    expect(formatMoney(add(newPence(59_961), { currency: 'GBP', units: GBP.NEW_HALFPENNY }), halfP)).toBe('£599.62');
    expect(formatMoney(add(newPence(362), { currency: 'GBP', units: GBP.NEW_HALFPENNY }), modern)).toBe('£3.62');
    expect(formatMoney(newPence(62), modern)).toBe('62p');
    expect(formatMoney(pounds(250_000), modern)).toBe('£250,000');
  });

  it('formats dollars and compact amounts', () => {
    expect(formatMoney(cents(123_456), modern)).toBe('$1,234.56');
    expect(formatMoney(dollars(40), modern)).toBe('$40');
    expect(formatMoney(dollars(1_250_000), { ...modern, style: 'compact' })).toBe('$1.3m');
    expect(formatMoney(pounds(12_500), { ...modern, style: 'compact' })).toBe('£12.5k');
  });

  it('formats the new whole-unit currencies with their own minor units', () => {
    expect(formatMoney({ currency: 'JPY', units: 1n }, modern)).toBe('¥1');
    expect(formatMoney({ currency: 'CNY', units: 1n }, modern)).toBe('CN¥0.01');
    expect(formatMoney({ currency: 'CAD', units: 1n }, modern)).toBe('C$0.01');
    expect(formatMoney({ currency: 'AUD', units: 120n }, modern)).toBe('A$0.01');
    expect(formatMoney({ currency: 'INR', units: 1n }, { date: d('2015-01-01') })).toBe('₹0.01');
    expect(formatMoney(fromContent({ amount: 1, unit: 'real_centavo' }), modern)).toBe('R$0.01');
  });

  it('marks negatives', () => {
    expect(formatMoney({ currency: 'GBP', units: -pounds(20).units }, modern)).toBe('−£20');
  });
});

describe('Decimal Day conversion (18s 4d)', () => {
  const eighteenAndFour = lsd(0, 18, 4); // 220 old pence

  it('is exact before Decimal Day', () => {
    expect(formatMoney(eighteenAndFour, { date: d('1971-02-14') })).toBe('18s 4d');
  });

  it('converts 220d to 91.666...p, rounded to the halfpenny in circulation', () => {
    // 220 x 100 / 240 = 91.666...p -> 91 1/2p, i.e. 92p to the nearest penny.
    expect(decimalise(eighteenAndFour).units).toBe(183n * GBP.NEW_HALFPENNY);
    expect(decimalise(eighteenAndFour).units).toBe(91n * GBP.NEW_PENNY + GBP.NEW_HALFPENNY);
    expect(formatMoney(eighteenAndFour, { date: d('1971-02-15') })).toBe('91½p');
  });

  it('rounds to the whole penny once the halfpenny is withdrawn', () => {
    expect(formatMoney(decimalise(eighteenAndFour, d('1985-01-01')), { date: d('1985-01-01') })).toBe('92p');
  });
});
