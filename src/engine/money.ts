/**
 * Money — exact integer arithmetic for every era (DECISIONS.md #63).
 *
 * GBP is stored in 1/4800ths of a pound, so every British coin from 1945 onward is a whole number:
 *
 *   farthing (¼d, until 1960)   5      old penny (1d)   20     shilling (1s = 12d)   240
 *   old halfpenny (½d)          10     new halfpenny    24     new penny (1p)         48      £1   4800
 *
 * USD is stored in cents. All values are bigint, so dynasty fortunes, national budgets and centuries of simulated
 * inflation can never overflow or drift. Never convert money to a float except for display ratios.
 */
import { dayFromIso, type Day } from './calendar';
import type { MoneyAmount } from '../world/historyTypes';

export type Currency = 'GBP' | 'USD';

export interface Money {
  readonly currency: Currency;
  /** GBP: 1/4800 £. USD: cents. */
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
/** Base units in one major unit (pound, dollar) of each currency. */
export const UNITS_PER_MAJOR: Readonly<Record<Currency, bigint>> = { GBP: GBP.POUND, USD: USD.DOLLAR };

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

/** Content MoneyAmount (old_pence / pence / cents) → exact Money. */
export function fromContent(m: Pick<MoneyAmount, 'amount' | 'unit'>): Money {
  switch (m.unit) {
    case 'old_pence':
      return oldPence(m.amount);
    case 'pence':
      return newPence(m.amount);
    case 'cents':
      return cents(m.amount);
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

/** Major units as a float (pounds/dollars) — display and charts only, never storage. */
export function toMajor(a: Money): number {
  const per = a.currency === 'GBP' ? GBP.POUND : USD.DOLLAR;
  return Number(a.units) / Number(per);
}

// ---------------------------------------------------------------------------------------------------------------------
// Coinage and rounding

/** The smallest coin in circulation on a date (the step prices and change are rounded to). */
export function smallestCoin(currency: Currency, date: Day): bigint {
  if (currency === 'USD') return USD.CENT;
  if (date < FARTHING_WITHDRAWN) return GBP.FARTHING;
  if (date < OLD_HALFPENNY_WITHDRAWN) return GBP.OLD_HALFPENNY;
  if (date < DECIMAL_DAY) return GBP.OLD_PENNY;
  if (date < NEW_HALFPENNY_WITHDRAWN) return GBP.NEW_HALFPENNY;
  return GBP.NEW_PENNY;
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

/** Era-correct display: £sd before Decimal Day, decimal £ after, $ for USD. Negative amounts get a leading "−". */
export function formatMoney(a: Money, opts: FormatOptions): string {
  const style = opts.style ?? 'standard';
  const negative = a.units < 0n;
  const units = negative ? -a.units : a.units;
  let out: string;
  if (a.currency === 'USD') {
    out = formatDecimal('$', units, USD.DOLLAR, USD.CENT, opts.date, 'USD', style);
  } else if (opts.date < DECIMAL_DAY) {
    out = formatLsd(units, opts.date, style);
  } else {
    out = formatDecimal('£', units, GBP.POUND, GBP.NEW_PENNY, opts.date, 'GBP', style);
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
