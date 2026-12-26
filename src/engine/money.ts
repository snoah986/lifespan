/**
 * Money — exact integer arithmetic for every era (DECISIONS.md #63).
 *
 * GBP is stored in 1/4800ths of a pound, so every British coin from 1945 onward is a whole number:
 *
 *   farthing (¼d, until 1960)   5      old penny (1d)   20     shilling (1s = 12d)   240
 *   old halfpenny (½d)          10     new halfpenny    24     new penny (1p)         48      £1   4800
 *
 * USD is stored in cents.
 *
 * DEM is the German mark lineage — Reichsmark → Deutsche Mark → euro — stored in 1/100,000 pfennig, so both the
 * pfennig (100,000) and the euro cent (195,583, at the fixed rate DM 1.95583 = €1) are whole numbers. The stored
 * amount never changes at a changeover; only the display does, the way GBP spans Decimal Day:
 *
 *   before 24 Jun 1948  "RM 12.50"   Reichsmark (West Berlin got the Deutsche Mark on 24 June 1948, three days after
 *                                    the western zones; the Ostmark also circulated there until 20 March 1949)
 *   24 Jun 1948 – 2001  "DM 12.50"   (the euro was book money from 1 Jan 1999, but marks stayed the cash)
 *   from 1 Jan 2002     "€6.39"      euro cash
 *
 * Current payments (wages, rents, prices) converted 1:1 in the 1948 reform, so a 1:1 display switch is faithful for
 * them; the cut to savings (about 100 RM → 6.50 DM) is a one-off event, not a unit change.
 *
 * All values are bigint, so dynasty fortunes, national budgets and centuries of simulated
 * inflation can never overflow or drift. Never convert money to a float except for display ratios.
 */
import { dayFromIso, type Day } from './calendar';
import type { MoneyAmount } from '../world/historyTypes';

export type Currency = 'GBP' | 'USD' | 'DEM' | 'FRF' | 'JPY' | 'CNY' | 'CAD' | 'AUD' | 'ITL' | 'ESP' | 'BRL' | 'INR' | 'NGN';

export interface Money {
  readonly currency: Currency;
  /** GBP: 1/4800 £. USD: cents. DEM: 1/100,000 pfennig. */
  readonly units: bigint;
}

export const GBP = {
  POUND: 4800n,
  SHILLING: 240n,
  OLD_PENNY: 20n,
  OLD_HALFPENNY: 10n,
  FARTHING: 5n,
  NEW_PENNY: 48n,
  NEW_HALFPENNY: 24n,
} as const;

export const USD = { DOLLAR: 100n, CENT: 1n } as const;

export const DEM = {
  MARK: 10_000_000n,
  PFENNIG: 100_000n,
  /** DM 1.95583 = €1 (irrevocable rate fixed 31 Dec 1998, effective 1 Jan 1999). */
  EURO: 19_558_300n,
  EURO_CENT: 195_583n,
} as const;

/** Base units in one major unit of each currency: pound, dollar, mark (the euro is `DEM.EURO`; see `majorUnitOn`). */
export const UNITS_PER_MAJOR: Readonly<Record<Currency, bigint>> = {
  GBP: GBP.POUND, USD: USD.DOLLAR, DEM: DEM.MARK,
  FRF: 100_000_000n, JPY: 1n, CNY: 100n, CAD: 100n, AUD: 12_000n,
  ITL: 10_000n, ESP: 100_000n, BRL: 275_000_000_000_000_000n, INR: 100n, NGN: 240n,
};

/** The Deutsche Mark reaches West Berlin (24 June 1948; the western zones had it from 21 June). */
export const DM_DAY_WEST_BERLIN: Day = dayFromIso('1948-06-24');
/** The euro becomes book money at DM 1.95583 (1 Jan 1999). */
export const EURO_BOOK_DAY: Day = dayFromIso('1999-01-01');
/** Euro notes and coins; the mark stops being legal tender the same day (1 Jan 2002). */
export const EURO_CASH_DAY: Day = dayFromIso('2002-01-01');

/** Base units in one major unit of the money people actually handled on a date (DEM: mark until 2001, then euro). */
export function majorUnitOn(currency: Currency, date: Day): bigint {
  if (currency === 'DEM' && date >= EURO_CASH_DAY) return DEM.EURO;
  if (currency === 'FRF') {
    if (date >= dayFromIso('2002-01-01')) return 655_957_000n;
    if (date < dayFromIso('1960-01-01')) return 1_000_000n;
  }
  if (currency === 'ITL' && date >= dayFromIso('2002-01-01')) return 19_362_700n;
  if (currency === 'ESP' && date >= dayFromIso('2002-01-01')) return 16_638_600n;
  if (currency === 'BRL') {
    if (date < dayFromIso('1967-02-13')) return 100n;
    if (date < dayFromIso('1986-02-28')) return 100_000n;
    if (date < dayFromIso('1989-01-16')) return 100_000_000n;
    if (date < dayFromIso('1990-03-16')) return 100_000_000_000n;
    if (date < dayFromIso('1993-08-01')) return 100_000_000_000n;
    if (date < dayFromIso('1994-07-01')) return 100_000_000_000_000n;
  }
  if (currency === 'AUD' && date < dayFromIso('1966-02-14')) return 24_000n;
  if (currency === 'NGN' && date < dayFromIso('1973-01-01')) return 480n;
  return UNITS_PER_MAJOR[currency];
}

/** Key dates for British coinage. */
export const DECIMAL_DAY: Day = dayFromIso('1971-02-15');
/** Farthing demonetised 1 Jan 1961. */
export const FARTHING_WITHDRAWN: Day = dayFromIso('1961-01-01');
/** Old halfpenny demonetised 1 Aug 1969 (last legal tender 31 Jul 1969). */
export const OLD_HALFPENNY_WITHDRAWN: Day = dayFromIso('1969-08-01');
/** New halfpenny demonetised 1 Jan 1985. */
export const NEW_HALFPENNY_WITHDRAWN: Day = dayFromIso('1985-01-01');

// ---------------------------------------------------------------------------------------------------------------------
// Construction

export function money(currency: Currency, units: bigint): Money {
  return { currency, units };
}

export const zero = (currency: Currency): Money => money(currency, 0n);

export function pounds(n: number | bigint): Money {
  return money('GBP', toBig(n) * GBP.POUND);
}

export function dollars(n: number | bigint): Money {
  return money('USD', toBig(n) * USD.DOLLAR);
}

/** £sd → Money. Pence may be fractional in quarters (e.g. 4.5 for 4½d). */
export function lsd(l: number, s = 0, d = 0): Money {
  const quarters = Math.round(d * 4);
  if (Math.abs(d * 4 - quarters) > 1e-9) throw new RangeError(`pence must be in quarters (farthings), got ${d}`);
  return money('GBP', toBig(l) * GBP.POUND + toBig(s) * GBP.SHILLING + BigInt(quarters) * GBP.FARTHING);
}

export function oldPence(n: number | bigint): Money {
  return money('GBP', toBig(n) * GBP.OLD_PENNY);
}

export function newPence(n: number | bigint): Money {
  return money('GBP', toBig(n) * GBP.NEW_PENNY);
}

export function cents(n: number | bigint): Money {
  return money('USD', toBig(n));
}

/** Pfennig or Reichspfennig → DEM. */
export function pfennig(n: number | bigint): Money {
  return money('DEM', toBig(n) * DEM.PFENNIG);
}

/** Euro cents (German) → DEM. */
export function euroCents(n: number | bigint): Money {
  return money('DEM', toBig(n) * DEM.EURO_CENT);
}

/** Content MoneyAmount → exact Money. */
export function fromContent(m: Pick<MoneyAmount, 'amount' | 'unit'>): Money {
  switch (m.unit) {
    case 'old_pence':
      return oldPence(m.amount);
    case 'pence':
      return newPence(m.amount);
    case 'cents':
      return cents(m.amount);
    case 'reichspfennig':
    case 'pfennig':
      return pfennig(m.amount);
    case 'euro_cents':
      return euroCents(m.amount);
    case 'old_franc': return money('FRF', toBig(m.amount) * 1_000_000n);
    case 'franc_centime': return money('FRF', toBig(m.amount) * 1_000_000n);
    case 'fr_euro_cents': return money('FRF', toBig(m.amount) * 6_559_570n);
    case 'yen': return money('JPY', toBig(m.amount));
    case 'yuan_fen': return money('CNY', toBig(m.amount));
    case 'canadian_cents': return money('CAD', toBig(m.amount));
    case 'australian_cents': return money('AUD', toBig(m.amount) * 120n);
    case 'australian_old_pence': return money('AUD', toBig(m.amount) * 100n);
    case 'lira_centesimo': return money('ITL', toBig(m.amount) * 100n);
    case 'it_euro_cents': return money('ITL', toBig(m.amount) * 193_627n);
    case 'peseta_centimo': return money('ESP', toBig(m.amount) * 1_000n);
    case 'es_euro_cents': return money('ESP', toBig(m.amount) * 166_386n);
    case 'cruzeiro_whole': return money('BRL', toBig(m.amount) * 100_000n);
    case 'cruzeiro_old_centavo': return money('BRL', toBig(m.amount));
    case 'cruzeiro_pre67_whole': return money('BRL', toBig(m.amount) * 100n);
    case 'cruzeiro_novo_centavo': return money('BRL', toBig(m.amount) * 1_000n);
    case 'cruzeiro_centavo': return money('BRL', toBig(m.amount) * 1_000n);
    case 'cruzado_centavo': return money('BRL', toBig(m.amount) * 1_000_000n);
    case 'cruzado_novo_centavo': return money('BRL', toBig(m.amount) * 1_000_000_000n);
    case 'cruzeiro_1990_centavo': return money('BRL', toBig(m.amount) * 1_000_000_000n);
    case 'cruzeiro_real_centavo': return money('BRL', toBig(m.amount) * 1_000_000_000_000n);
    case 'real_centavo': return money('BRL', toBig(m.amount) * 2_750_000_000_000_000n);
    case 'rupee_paise': return money('INR', toBig(m.amount));
    case 'naira_kobo': return money('NGN', toBig(m.amount) * 2n);
    case 'nigerian_old_pence': return money('NGN', toBig(m.amount) * 2n);
  }
}

function toBig(n: number | bigint): bigint {
  if (typeof n === 'bigint') return n;
  if (!Number.isSafeInteger(n)) throw new RangeError(`expected a safe integer, got ${n}`);
  return BigInt(n);
}

// ---------------------------------------------------------------------------------------------------------------------
// Arithmetic

function same(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new TypeError(`currency mismatch: ${a.currency} vs ${b.currency}`);
}

export function add(a: Money, b: Money): Money {
  same(a, b);
  return money(a.currency, a.units + b.units);
}

export function sub(a: Money, b: Money): Money {
  same(a, b);
  return money(a.currency, a.units - b.units);
}

export function neg(a: Money): Money {
  return money(a.currency, -a.units);
}

export function sum(currency: Currency, items: readonly Money[]): Money {
  return items.reduce((acc, m) => add(acc, m), zero(currency));
}

export function compare(a: Money, b: Money): -1 | 0 | 1 {
  same(a, b);
  return a.units < b.units ? -1 : a.units > b.units ? 1 : 0;
}

export const isNegative = (a: Money): boolean => a.units < 0n;
export const isZero = (a: Money): boolean => a.units === 0n;
export const max = (a: Money, b: Money): Money => (compare(a, b) >= 0 ? a : b);
export const min = (a: Money, b: Money): Money => (compare(a, b) <= 0 ? a : b);

export type RoundingMode = 'half_even' | 'half_up' | 'down' | 'up';

/** Integer division with explicit rounding. `down`/`up` are toward −∞/+∞. */
export function divRound(n: bigint, d: bigint, mode: RoundingMode = 'half_even'): bigint {
  if (d === 0n) throw new RangeError('division by zero');
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  let q = n / d; // truncates toward zero
  let r = n % d;
  if (r < 0n) {
    // make floor division
    q -= 1n;
    r += d;
  }
  if (r === 0n) return q;
  switch (mode) {
    case 'down':
      return q;
    case 'up':
      return q + 1n;
    case 'half_up':
      return 2n * r >= d ? q + 1n : q;
    case 'half_even': {
      const twice = 2n * r;
      if (twice > d) return q + 1n;
      if (twice < d) return q;
      return q % 2n === 0n ? q : q + 1n;
    }
  }
}

/** Multiply by numerator/denominator with rounding to the base unit. */
export function scale(a: Money, numerator: bigint, denominator: bigint, mode: RoundingMode = 'half_even'): Money {
  return money(a.currency, divRound(a.units * numerator, denominator, mode));
}

/** Multiply by a float factor (e.g. an inflation ratio). Precision: 1e-9. */
export function multiply(a: Money, factor: number, mode: RoundingMode = 'half_even'): Money {
  if (!Number.isFinite(factor)) throw new RangeError(`invalid factor ${factor}`);
  const PREC = 1_000_000_000n;
  return scale(a, BigInt(Math.round(factor * 1e9)), PREC, mode);
}

/** Percentage in basis points (1% = 100 bp). */
export function basisPoints(a: Money, bp: number | bigint, mode: RoundingMode = 'half_even'): Money {
  return scale(a, toBig(bp), 10_000n, mode);
}

/** Ratio a/b as a float, for display and probabilities only. */
export function ratio(a: Money, b: Money): number {
  same(a, b);
  if (b.units === 0n) return a.units === 0n ? 0 : a.units > 0n ? Infinity : -Infinity;
  return Number((a.units * 1_000_000n) / b.units) / 1_000_000;
}

/**
 * Major units as a float — display and charts only, never storage. Pounds, dollars, or for DEM marks (euros when a
 * date on or after 1 Jan 2002 is given).
 */
export function toMajor(a: Money, date?: Day): number {
  const per = date === undefined ? UNITS_PER_MAJOR[a.currency] : majorUnitOn(a.currency, date);
  return Number(a.units) / Number(per);
}

/** Whole major units, truncated toward zero (pounds, dollars, marks or euros on that date). */
export function wholeMajor(a: Money, date?: Day): bigint {
  return a.units / (date === undefined ? UNITS_PER_MAJOR[a.currency] : majorUnitOn(a.currency, date));
}

/** Money from a whole or fractional count of major units on a date (e.g. a typed amount). Rounded to the base unit. */
export function fromMajor(currency: Currency, amount: number, date?: Day): Money {
  const per = date === undefined ? UNITS_PER_MAJOR[currency] : majorUnitOn(currency, date);
  return money(currency, BigInt(Math.round(amount * Number(per))));
}

/** The symbol of the money in use on a date: £, $, RM, DM or €. */
export function currencySymbol(currency: Currency, date: Day): string {
  if (currency === 'GBP') return '£';
  if (currency === 'USD') return '$';
  if (currency === 'DEM') return date < DM_DAY_WEST_BERLIN ? 'RM' : date < EURO_CASH_DAY ? 'DM' : '€';
  if (currency === 'BRL') {
    if (date < dayFromIso('1967-02-13')) return 'Cr$';
    if (date < dayFromIso('1970-05-15')) return 'NCr$';
    if (date < dayFromIso('1986-02-28')) return 'Cr$';
    if (date < dayFromIso('1989-01-16')) return 'Cz$';
    if (date < dayFromIso('1990-03-16')) return 'NCz$';
    if (date < dayFromIso('1993-08-01')) return 'Cr$';
    if (date < dayFromIso('1994-07-01')) return 'CR$';
    return 'R$';
  }
  if ((currency === 'FRF' || currency === 'ITL' || currency === 'ESP') && date >= dayFromIso('2002-01-01')) return '€';
  switch (currency) {
    case 'FRF': return 'F'; case 'JPY': return '¥'; case 'CNY': return 'CN¥'; case 'CAD': return 'C$';
    case 'AUD': return date < dayFromIso('1966-02-14') ? '£A' : 'A$'; case 'ITL': return 'L'; case 'ESP': return '₧';
    case 'INR': return date < dayFromIso('2010-07-15') ? 'Rs' : '₹'; case 'NGN': return date < dayFromIso('1973-01-01') ? '£N' : '₦';
  }
  throw new Error(`Missing currency symbol for ${currency}`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Coinage and rounding

/** The smallest coin in circulation on a date (the step prices and change are rounded to). */
export function smallestCoin(currency: Currency, date: Day): bigint {
  if (currency === 'USD') return USD.CENT;
  if (currency === 'DEM') return date < EURO_CASH_DAY ? DEM.PFENNIG : DEM.EURO_CENT;
  if (currency === 'JPY') return 1n;
  if (currency === 'FRF') return date < dayFromIso('1960-01-01') ? 10_000n : date < dayFromIso('2002-01-01') ? 1_000_000n : 6_559_570n;
  if (currency === 'ITL') return date < dayFromIso('2002-01-01') ? 10_000n : 193_627n;
  if (currency === 'ESP') return date < dayFromIso('2002-01-01') ? 100_000n : 166_386n;
  if (currency === 'CNY' || currency === 'CAD' || currency === 'INR') return 1n;
  if (currency === 'AUD') return date < dayFromIso('1966-02-14') ? 100n : 120n;
  if (currency === 'NGN') return 2n;
  if (currency === 'BRL') {
    const centavosAbsent = date >= dayFromIso('1984-08-16') && date < dayFromIso('1986-02-28');
    const per = majorUnitOn(currency, date);
    return centavosAbsent ? per : per / 100n;
  }
  if (currency === 'GBP') {
    if (date < FARTHING_WITHDRAWN) return GBP.FARTHING;
    if (date < OLD_HALFPENNY_WITHDRAWN) return GBP.OLD_HALFPENNY;
    if (date < DECIMAL_DAY) return GBP.OLD_PENNY;
    if (date < NEW_HALFPENNY_WITHDRAWN) return GBP.NEW_HALFPENNY;
    return GBP.NEW_PENNY;
  }
  throw new Error(`Missing coin schedule for ${currency}`);
}

/**
 * Round to a payable amount on that date. Uses banker's rounding (half to even), which reproduces the official
 * Decimal Day conversion table exactly (1d→½p, 3d→1p, 9d→4p, 10d→4p…).
 */
export function roundToCoin(a: Money, date: Day, mode: RoundingMode = 'half_even'): Money {
  const step = smallestCoin(a.currency, date);
  return money(a.currency, divRound(a.units, step, mode) * step);
}

/** Convert an old-money amount to new money at `date` (default Decimal Day), rounded to that day’s smallest coin. */
export function decimalise(a: Money, date: Day = DECIMAL_DAY): Money {
  if (a.currency !== 'GBP') return a;
  return roundToCoin(a, date);
}

// ---------------------------------------------------------------------------------------------------------------------
// Formatting

export type MoneyStyle = 'standard' | 'compact';

export interface FormatOptions {
  /** In-game date: decides £sd vs decimal and which coins exist. */
  date: Day;
  /** standard: "£3 2s 6d", "£3.62". compact: "17/6", "£12.5k", "$1.2m" (dashboards). */
  style?: MoneyStyle;
}

const FRACTION: Record<string, string> = { '0': '', '1': '¼', '2': '½', '3': '¾' };

function groupThousands(n: bigint): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatLsd(units: bigint, date: Day, style: MoneyStyle): string {
  // Sums of a pound or more show whole pence: "£599 12s 5d", never a trailing farthing or halfpenny.
  const coin = units >= GBP.POUND ? GBP.OLD_PENNY : smallestCoin('GBP', date);
  const rounded = divRound(units, coin) * coin;
  const l = rounded / GBP.POUND;
  let rem = rounded % GBP.POUND;
  const s = rem / GBP.SHILLING;
  rem %= GBP.SHILLING;
  const d = rem / GBP.OLD_PENNY;
  const f = (rem % GBP.OLD_PENNY) / GBP.FARTHING;
  const pence = `${d === 0n && f !== 0n ? '' : d}${FRACTION[f.toString()]}`;

  if (style === 'compact' && l === 0n && s > 0n) return `${s}/${d === 0n && f === 0n ? '-' : pence}`;
  if (style === 'compact' && l >= 1000n) return compactMajor('£', rounded, GBP.POUND);

  const parts: string[] = [];
  if (l > 0n) parts.push(`£${groupThousands(l)}`);
  if (s > 0n) parts.push(`${s}s`);
  if (d > 0n || f > 0n) parts.push(`${pence}d`);
  return parts.length ? parts.join(' ') : '£0';
}

/** Australian and Nigerian pre-decimal pounds: both had 20 shillings and 240 pence to the pound. */
function formatOldColonialPounds(symbol: string, units: bigint, date: Day, currency: 'AUD' | 'NGN', style: MoneyStyle): string {
  const per = majorUnitOn(currency, date);
  const penny = smallestCoin(currency, date);
  const rounded = divRound(units, penny) * penny;
  const pounds = rounded / per;
  const pence = (rounded % per) / penny;
  const shillings = pence / 12n;
  const remainder = pence % 12n;
  if (style === 'compact' && pounds >= 1000n) return compactMajor(symbol, rounded, per);
  const parts: string[] = [];
  if (pounds > 0n) parts.push(`${symbol}${groupThousands(pounds)}`);
  if (shillings > 0n) parts.push(`${shillings}s`);
  if (remainder > 0n) parts.push(`${remainder}d`);
  return parts.length ? parts.join(' ') : `${symbol}0`;
}

function formatDecimal(symbol: string, units: bigint, per: bigint, minor: bigint, date: Day, currency: Currency, style: MoneyStyle): string {
  // Sums of a pound or more show whole pence ("£599.60", never "£599.60½"); the halfpenny only prices small change.
  const step = units >= per ? minor : smallestCoin(currency, date);
  const rounded = divRound(units, step) * step;
  if (style === 'compact' && rounded >= per * 1000n) return compactMajor(symbol, rounded, per);
  const major = rounded / per;
  const minorUnits = rounded % per;
  const whole = minorUnits / minor;
  const half = minorUnits % minor !== 0n; // only possible for GBP new halfpenny
  const frac = half ? '½' : '';
  if (major === 0n && currency === 'GBP') return `${whole}${frac}p`;
  if (minorUnits === 0n) return `${symbol}${groupThousands(major)}`;
  return `${symbol}${groupThousands(major)}.${whole.toString().padStart(2, '0')}${frac}`;
}

function compactMajor(symbol: string, units: bigint, per: bigint): string {
  const major = Number(units) / Number(per);
  const [div, suffix] = major >= 1e9 ? [1e9, 'bn'] : major >= 1e6 ? [1e6, 'm'] : [1e3, 'k'];
  const v = major / div;
  return `${symbol}${v >= 100 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, '')}${suffix}`;
}

/** RM / DM / € display. Small change below one mark reads "50 pf" (or "50 Rpf"); euros read "€0.50". */
function formatMark(units: bigint, date: Day, style: MoneyStyle): string {
  const symbol = currencySymbol('DEM', date);
  if (symbol === '€') return formatDecimal('€', units, DEM.EURO, DEM.EURO_CENT, date, 'DEM', style);
  const rounded = divRound(units, DEM.PFENNIG) * DEM.PFENNIG;
  if (rounded > 0n && rounded < DEM.MARK) return `${rounded / DEM.PFENNIG} ${symbol === 'RM' ? 'Rpf' : 'pf'}`;
  return formatDecimal(`${symbol} `, units, DEM.MARK, DEM.PFENNIG, date, 'DEM', style);
}

/** Era-correct display: £sd before Decimal Day, decimal £ after, $ for USD, RM / DM / € for the German mark lineage. Negative amounts get a leading "−". */
export function formatMoney(a: Money, opts: FormatOptions): string {
  const style = opts.style ?? 'standard';
  const negative = a.units < 0n;
  const units = negative ? -a.units : a.units;
  let out: string;
  if (a.currency === 'USD') {
    out = formatDecimal('$', units, USD.DOLLAR, USD.CENT, opts.date, 'USD', style);
  } else if (a.currency === 'DEM') {
    out = formatMark(units, opts.date, style);
  } else if (a.currency === 'GBP' && opts.date < DECIMAL_DAY) {
    out = formatLsd(units, opts.date, style);
  } else if (a.currency === 'AUD' && opts.date < dayFromIso('1966-02-14')) {
    out = formatOldColonialPounds('£A', units, opts.date, 'AUD', style);
  } else if (a.currency === 'NGN' && opts.date < dayFromIso('1973-01-01')) {
    out = formatOldColonialPounds('£N', units, opts.date, 'NGN', style);
  } else {
    const minor = a.currency === 'GBP' ? GBP.NEW_PENNY : smallestCoin(a.currency, opts.date);
    out = formatDecimal(currencySymbol(a.currency, opts.date), units, majorUnitOn(a.currency, opts.date), minor, opts.date, a.currency, style);
  }
  return negative ? `−${out}` : out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Serialisation (saves, IPC): bigint → decimal string

export interface MoneyJson {
  currency: Currency;
  units: string;
}

export const moneyToJson = (a: Money): MoneyJson => ({ currency: a.currency, units: a.units.toString() });
export const moneyFromJson = (j: MoneyJson): Money => money(j.currency, BigInt(j.units));
