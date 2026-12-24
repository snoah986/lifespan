/** The life table: how likely anybody is to die at an age in a year, and of what. No people here, only numbers. */

/** Era multiplier on adult mortality: 1.5 in 1945 → 1.0 by 2000 → 0.85 by 2040. */
export function eraFactor(year: number): number {
  if (year <= 1945) return 1.5;
  if (year <= 2000) return 1.5 - ((year - 1945) / 55) * 0.5;
  return Math.max(0.85, 1 - ((year - 2000) / 40) * 0.15);
}

/** Annual probability of death at an age, before personal modifiers. */
export function baseAnnualMortality(age: number, year: number): number {
  if (age < 1) return year < 1960 ? 0.025 : year < 1990 ? 0.012 : 0.005;
  if (age < 15) return 0.0004;
  const gompertz = 0.00004 * Math.exp(0.092 * age);
  return Math.min(0.6, gompertz * eraFactor(year));
}

/** Causes are written as the words after "died": "of cancer", "in a road accident". */
const CAUSES: { cause: string; minAge: number; weight: (age: number, year: number) => number }[] = [
  { cause: 'of heart disease', minAge: 30, weight: (a, y) => (a > 45 ? 3 : 0.5) * (y < 1990 ? 1.4 : 0.9) },
  { cause: 'of cancer', minAge: 25, weight: (a) => (a > 50 ? 3 : 1) },
  { cause: 'after a stroke', minAge: 40, weight: (a) => (a > 65 ? 2 : 0.6) },
  { cause: 'of pneumonia', minAge: 0, weight: (a, y) => (a > 75 ? 1.5 : 0.3) + (y < 1960 ? 0.5 : 0) },
  { cause: 'with dementia', minAge: 70, weight: (a) => (a > 80 ? 2 : 0.5) },
  { cause: 'in a road accident', minAge: 5, weight: (a) => (a < 30 ? 1.5 : 0.3) },
  { cause: 'after a fall at home', minAge: 0, weight: () => 0.3 },
  { cause: 'of complications after an illness', minAge: 0, weight: (a) => (a < 5 ? 3 : 0.4) },
];

export interface CauseWeight { item: string; weight: number }
/** What people of an age die of, before anything is known about the person. */
export const causesAt = (age: number, year: number): CauseWeight[] =>
  CAUSES.filter((c) => age >= c.minAge).map((c) => ({ item: c.cause, weight: c.weight(age, year) }));
