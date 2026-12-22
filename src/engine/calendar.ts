import { byRegion, type Region } from '../world/countries';
/**
 * In-game calendar. A date is a whole number of days since 1900-01-01 (day 0). Pure and deterministic — uses the
 * proleptic Gregorian calendar via Date.UTC only for conversion, never the real clock.
 */

export type Day = number;

const MS_PER_DAY = 86_400_000;
const EPOCH = Date.UTC(1900, 0, 1);

export interface Ymd {
  year: number;
  month: number; // 1–12
  day: number; // 1–31
}

export function dayFromYmd(year: number, month = 1, day = 1): Day {
  return Math.round((Date.UTC(year, month - 1, day) - EPOCH) / MS_PER_DAY);
}

export function ymdFromDay(d: Day): Ymd {
  const dt = new Date(EPOCH + d * MS_PER_DAY);
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

/** Parse "YYYY", "YYYY-MM" or "YYYY-MM-DD" (missing parts = first of month/year). */
export function dayFromIso(iso: string): Day {
  const [y, m, d] = iso.split('-').map(Number);
  return dayFromYmd(y!, m ?? 1, d ?? 1);
}

export function isoFromDay(d: Day): string {
  const { year, month, day } = ymdFromDay(d);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function yearOfDay(d: Day): number {
  return ymdFromDay(d).year;
}

/** Fractional year, e.g. 1969.55 — for interpolation. */
export function fractionalYear(d: Day): number {
  const { year } = ymdFromDay(d);
  const start = dayFromYmd(year);
  const end = dayFromYmd(year + 1);
  return year + (d - start) / (end - start);
}

/** Whole years between two dates (age). */
export function yearsBetween(from: Day, to: Day): number {
  const a = ymdFromDay(from);
  const b = ymdFromDay(to);
  let years = b.year - a.year;
  if (b.month < a.month || (b.month === a.month && b.day < a.day)) years--;
  return years;
}

export function addYears(d: Day, years: number): Day {
  const { year, month, day } = ymdFromDay(d);
  // 29 Feb → 28 Feb in non-leap years
  const target = dayFromYmd(year + years, month, day);
  return ymdFromDay(target).month === month ? target : dayFromYmd(year + years, month + 1, 1) - 1;
}

/** Calendar month arithmetic: the same day of the month, clamped to the month's last day, no drift. */
export function addMonths(d: Day, months: number): Day {
  const { year, month, day } = ymdFromDay(d);
  const total = (year * 12 + (month - 1)) + months;
  const ty = Math.floor(total / 12);
  const tm = ((total % 12) + 12) % 12 + 1;
  const last = dayFromYmd(ty, tm + 1, 1) - 1;
  return Math.min(dayFromYmd(ty, tm, day), last);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "20 July 1969" (UK) or "July 20, 1969" (US). */
export function formatDate(d: Day, region: Region = 'uk'): string {
  const { year, month, day } = ymdFromDay(d);
  const m = MONTHS[month - 1]!;
  return byRegion(region, { us: `${m} ${day}, ${year}`, uk: `${day} ${m} ${year}`, de: `${day} ${m} ${year}` });
}

export function monthName(month: number): string {
  return MONTHS[month - 1]!;
}

/** Season (northern hemisphere) for the street view. */
export function seasonOf(d: Day): 'winter' | 'spring' | 'summer' | 'autumn' {
  const { month } = ymdFromDay(d);
  if (month === 12 || month <= 2) return 'winter';
  if (month <= 5) return 'spring';
  if (month <= 8) return 'summer';
  return 'autumn';
}

/** A school term, in days (three a year). */
export const TERM_DAYS = 121.75;
