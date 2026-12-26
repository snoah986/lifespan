/**
 * What each job pays, as a multiple of the country's average weekly earnings that year (content/economics), so pay
 * follows the game's own economy. The present-day figures are set from official pay surveys where one was read; the
 * older years and the first and last rungs are modelled. Sources and confidence: docs/research/PAY.md.
 */
import { byCountry } from '../world/countries';
import type { City, Country } from '../world/historyTypes';
import { careerById } from './careers';

type Rungs = readonly [number, number, number];

/** Full-time pay today: starting, experienced, senior. */
const TODAY: Record<string, Record<Country, Rungs>> = {
  factory_worker: { UK: [0.7, 0.8, 1.05], US: [0.62, 0.74, 1.1], DE: [0.68, 0.82, 1.12] },
  shop_assistant: { UK: [0.66, 0.71, 0.98], US: [0.52, 0.58, 0.82], DE: [0.62, 0.7, 0.96] },
  office_clerk: { UK: [0.67, 0.8, 1.15], US: [0.62, 0.74, 1.15], DE: [0.72, 0.95, 1.25] },
  bus_driver: { UK: [0.8, 0.95, 1.15], US: [0.75, 0.97, 1.22], DE: [0.7, 0.82, 1.02] },
  nurse: { UK: [0.6, 1.11, 1.38], US: [0.55, 1.57, 2.05], DE: [0.34, 0.98, 1.25] },
  teacher: { UK: [0.86, 1.28, 1.65], US: [0.82, 1.09, 1.65], DE: [0.95, 1.28, 1.5] },
  lawyer: { UK: [0.95, 1.5, 3.6], US: [1.45, 2.55, 5.2], DE: [1.05, 1.6, 3.3] },
  doctor: { UK: [1.1, 2.05, 3.3], US: [1.1, 2.4, 4.6], DE: [1.3, 1.75, 2.7] },
  engineer: { UK: [0.9, 1.25, 1.95], US: [1.25, 1.66, 2.7], DE: [1.1, 1.5, 2.2] },
  analyst: { UK: [1.15, 1.85, 3.9], US: [1.35, 1.75, 4.2], DE: [1.15, 1.7, 3.3] },
  programmer: { UK: [0.92, 1.5, 2.3], US: [1.35, 2.2, 3.1], DE: [1.05, 1.42, 2.05] },
  journalist: { UK: [0.72, 1, 1.6], US: [0.72, 1.03, 1.65], DE: [0.8, 1.1, 1.65] },
  producer: { UK: [0.66, 1.25, 2.4], US: [0.62, 1.49, 2.9], DE: [0.65, 1.2, 2.2] },
  athlete: { UK: [0.6, 2, 6], US: [0.6, 2, 6], DE: [0.6, 2, 6] },
  coach: { UK: [0.66, 0.85, 1.45], US: [0.58, 0.78, 1.45], DE: [0.62, 0.82, 1.35] },
  electrician: { UK: [0.5, 1.04, 1.38], US: [0.68, 1.03, 1.55], DE: [0.32, 0.9, 1.2] },
  mechanic: { UK: [0.48, 0.92, 1.25], US: [0.55, 0.82, 1.2], DE: [0.3, 0.88, 1.2] },
  estate_agent: { UK: [0.66, 0.9, 1.45], US: [0.62, 0.98, 1.5], DE: [0.7, 1, 1.55] },
};

/** Against today, how well a job paid in 1950 and in 1977: factory and office work slid, nursing rose. Modelled. */
const THEN: Record<string, readonly [number, number]> = {
  factory_worker: [1.25, 1.3], shop_assistant: [1.05, 1], office_clerk: [1.3, 1.2], bus_driver: [1.12, 1.12],
  nurse: [0.75, 0.85], teacher: [1.05, 1], lawyer: [1.35, 1.1], doctor: [1.25, 1], engineer: [1.35, 1.15],
  analyst: [1.05, 0.9], programmer: [1, 1], journalist: [1.3, 1.25], producer: [1.15, 1.1], athlete: [0.6, 0.8],
  coach: [1, 1], electrician: [1.15, 1.15], mechanic: [1.15, 1.15], estate_agent: [1.1, 1.05],
};
/** American nurses were paid far less than a factory hand until the 1980s. */
const THEN_IN: Partial<Record<Country, Record<string, readonly [number, number]>>> = { US: { nurse: [0.55, 0.7] } };

/** Big-city pay against the country's average. Modelled. */
const CITY_PAY: Record<City, readonly [then: number, now: number]> = { london: [1.06, 1.14], new_york: [1.06, 1.15], berlin: [1, 0.98] };

const between = (points: readonly (readonly [number, number])[], year: number): number => {
  const after = points.findIndex(([y]) => y >= year);
  if (after === 0) return points[0]![1];
  if (after < 0) return points.at(-1)![1];
  const [y0, v0] = points[after - 1]!;
  const [y1, v1] = points[after]!;
  return v0 + ((v1 - v0) * (year - y0)) / (y1 - y0);
};

/** An adult's weekly pay for a job, as a multiple of average earnings in that country and year. */
export function payShare(careerId: string, level: 0 | 1 | 2, at: { country: Country; city?: City; year: number }): number {
  const c = careerById(careerId);
  const now = TODAY[careerId]?.[at.country]?.[level] ?? (c?.wage[level] ?? 1) * byCountry(at.country, { UK: 1, US: c?.abroad?.[0] ?? 1, DE: c?.abroad?.[1] ?? 1 });
  const [a, b] = THEN_IN[at.country]?.[careerId] ?? THEN[careerId] ?? [1, 1];
  const local = at.city ? CITY_PAY[at.city] : undefined;
  return now * between([[1950, a], [1977, b], [2010, 1]], at.year) * (local ? between([[1960, local[0]], [2000, local[1]]], at.year) : 1);
}

/**
 * What a public office pays, on the same scale. MPs, members of Congress and the Bundestag, the President, the Prime
 * Minister, the Mayor and Governor of New York and the City Council are set from published salaries; the rest modelled.
 * A London councillor or a Berlin district member has an allowance, not a wage.
 */
const OFFICE_PAY: Record<string, number> = {
  uk_councillor: 0.33, uk_mp: 2.45, uk_minister: 3.2, uk_defence: 4, uk_home: 4, uk_treasury: 4, uk_foreign: 4, uk_pm: 4.25,
  us_council: 2.45, us_state_rep: 2.3, us_mayor: 4.3, us_congress: 2.9, us_senator: 2.9, us_governor: 4.1, us_defence: 4, us_attorney: 4, us_treasury: 4, us_state_dept: 4, us_president: 6.6,
  de_bvv: 0.2, de_mda: 1.7, de_mdb: 2.8, de_state_secretary: 3.8, de_governing_mayor: 4.4, de_defence: 5, de_interior: 5, de_finance: 5, de_foreign: 5, de_chancellor: 6.5,
};
export const officeShare = (officeId: string): number => OFFICE_PAY[officeId] ?? 1;
/** An office that is a working week, not evenings: it cannot be held beside an ordinary job. */
export const officeIsJob = (officeId: string | undefined): boolean => Boolean(officeId) && officeShare(officeId!) >= 1;
