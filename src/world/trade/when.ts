import { ymdFromDay, type Day } from '../../engine/calendar';
/** Months counted from year nought, so January is always a multiple of twelve. */
export function monthOf(day: Day): number { const { year, month } = ymdFromDay(day); return year * 12 + month - 1; }
