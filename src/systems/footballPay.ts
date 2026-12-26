/**
 * What football pays, and whether it is the player's living. Wages come from the football contract and nowhere else;
 * systems/finance.ts adds them to the weekly income, where they are taxed and spent like any other pay.
 *
 * Pure, and imports no other football module, so finance, the week and the job market can all read it.
 */
import { yearOfDay } from '../engine/calendar';
import { compare, money, multiply, sub, type Money } from '../engine/money';
import type { GameState } from '../engine/state';
import type { SportContract } from '../contracts/sport';
import type { Country } from '../world/historyTypes';

/** Weekly wage of an ordinary first-team player as a multiple of average earnings, by year. */
const SCALE: Record<string, readonly [number, number][]> = {
  // England: the maximum wage (£20 by 1958) until 1961, then slow growth, then television. docs/research/PAY.md.
  uk1: [[1945, 1.8], [1960, 1.5], [1964, 2.5], [1969, 3.9], [1985, 3.9], [1992, 7], [2000, 25], [2010, 51], [2020, 95], [2026, 98]],
  uk2: [[1945, 1.5], [1960, 1.3], [1975, 1.6], [1992, 3], [2000, 7], [2010, 12], [2020, 18]],
  uk3: [[1945, 1.2], [1975, 1.2], [1992, 1.4], [2005, 2.2], [2020, 3.2]],
  uk4: [[1958, 1.05], [1992, 1.1], [2005, 1.5], [2020, 2]],
  de1: [[1963, 1.6], [1975, 3], [1990, 5], [2000, 18], [2010, 30], [2020, 40], [2026, 42]],
  de2: [[1974, 1.4], [1990, 2], [2005, 4], [2020, 7]],
  de3: [[2008, 1.4], [2020, 2.2]],
  us1: [[1968, 1], [1978, 1.6], [1984, 1.5], [1990, 0.9], [1996, 1.8], [2010, 3], [2020, 6.5], [2025, 10.7]],
  us2: [[1995, 0.7], [2010, 0.8], [2020, 0.95]],
  ukw1: [[2018, 0.85], [2022, 1.5], [2030, 2.4]],
  dew1: [[2016, 0.95], [2022, 1.2], [2030, 1.8]],
  usw1: [[2001, 0.95], [2009, 0.8], [2013, 0.6], [2021, 0.9], [2024, 1.4], [2030, 2.2]],
};

/** How far above an ordinary first-teamer the best are paid: twice as much when clubs were poor, eight times now. */
export const starCap = (year: number): number => year < 1992 ? 2.4 : year < 2000 ? 4 : year < 2010 ? 5.5 : 8;

/** Full-time wage as a multiple of average earnings. */
export function wageShare(country: Country, ladder: 'men' | 'women', tier: number, year: number): number {
  const points = SCALE[`${country.toLowerCase()}${ladder === 'women' ? 'w' : ''}${tier}`];
  if (!points) return 0.9;
  const after = points.findIndex(([y]) => y >= year);
  if (after === 0) return points[0]![1];
  if (after < 0) return points.at(-1)![1];
  const [y0, v0] = points[after - 1]!;
  const [y1, v1] = points[after]!;
  return v0 + ((v1 - v0) * (year - y0)) / (y1 - y0);
}

/** The football contract in force: as a player, or later as a coach or manager. */
export function footballContract(s: GameState): SportContract | undefined {
  const f = s.player.football;
  if (!f) return undefined;
  if (!f.stopped) return f.me?.contract;
  return f.after?.manager?.contract;
}

/** Wage a week before tax, after the agent's cut. Nothing from a cell. */
export function footballWage(s: GameState): Money {
  const c = footballContract(s);
  const none = money(s.player.money.currency, 0n);
  if (!c || s.ended || s.player.paths.crime.busy === 'prison' || c.weeklyWage.currency !== none.currency) return none;
  const f = s.player.football!;
  const cut = f.stopped ? 0 : f.me?.agent?.cutBp ?? 0;
  return cut ? sub(c.weeklyWage, multiply(c.weeklyWage, cut / 10_000)) : c.weeklyWage;
}

/** Football is the player's day job: a full-time playing contract, or a post on the bench. */
export function footballIsLiving(s: GameState): boolean {
  const f = s.player.football;
  if (!f) return false;
  if (f.stopped) return Boolean(f.after?.manager?.contract);
  return Boolean(f.me?.fullTime && f.me.contract);
}

/** What football makes the player, in one line for the pages that show a job. */
export function footballJob(s: GameState): { title: string; club: string; until: number } | undefined {
  const f = s.player.football;
  const c = footballContract(s);
  if (!f || !c) return undefined;
  const until = yearOfDay(c.untilDay);
  if (f.stopped) return { title: f.after?.manager?.role === 'manager' ? 'Football manager' : 'Youth team coach', club: Object.values(s.footballWorld ?? {}).map((w) => w?.clubs[c.clubId]?.name).find(Boolean) ?? f.club, until };
  if (c.weeklyWage.units <= 0n || f.tier < 2 || f.tier === 3) return undefined;
  return { title: f.me?.fullTime ? 'Professional footballer' : 'Part-time footballer', club: f.club, until };
}

/** Why an ordinary job is not on the table (undefined = it is). */
export function footballBarsJobs(s: GameState): string | undefined {
  if (!footballIsLiving(s)) return undefined;
  return s.player.football?.stopped ? 'You run a football club. That is the job.' : 'You are under contract to a football club. Football is the job until that ends.';
}

/** Football leads the Work page: it is the living, or it pays more than the job does. */
export function footballLeads(s: GameState, jobWage: Money): boolean {
  if (footballIsLiving(s)) return true;
  const wage = footballWage(s);
  return wage.units > 0n && (jobWage.units === 0n || compare(wage, jobWage) > 0) && s.player.birthDay + 16 * 365 < s.day;
}

/** The same answer for screens, which read what the last tick decided. */
export const footballIsMain = (s: GameState): boolean => footballIsLiving(s) || Boolean(!s.player.football?.stopped && s.player.football?.me?.isMainCareer && footballContract(s));

/** How the season is going, 0–1, for the paths that used to read a job's performance. */
export function footballForm(s: GameState): number | undefined {
  const f = s.player.football;
  return f && !f.stopped && f.me?.contract && f.tier >= 2 ? Math.max(0, Math.min(1, f.form / 100)) : undefined;
}

/** Standing in the game on the same 0–3 scale as a job's rung, for the life's yearly record. */
export function footballLevel(s: GameState): number {
  const f = s.player.football;
  if (!f || !footballContract(s) || !footballJob(s)) return 0;
  if (f.stopped) return f.after?.manager?.role === 'manager' ? 3 : 2;
  return f.me?.fullTime ? 3 : 1;
}

/** Form in whatever sport pays: the football season, or the athlete job in another sport. */
export function athleteForm(s: GameState): number | undefined {
  return footballForm(s) ?? (s.player.job?.careerId === 'athlete' ? s.player.job.performance : undefined);
}

/** Fame reaches the pitch: a good or bad week in public moves form. */
export function nudgeAthlete(s: GameState, d: number): void {
  if (footballForm(s) !== undefined) s.player.football!.form = Math.max(0, Math.min(100, s.player.football!.form + d * 100));
  else if (s.player.job?.careerId === 'athlete') s.player.job.performance = Math.max(0, Math.min(1, s.player.job.performance + d));
}

/** The "athlete" job is for other sports. For somebody whose sport is football, the way in is a named club. */
export function athleteJobIsFootball(s: GameState): boolean {
  const sports = Object.entries(s.player.schooling?.sports ?? {}).filter(([, r]) => r.level >= 4);
  return Boolean(s.player.football) && !sports.some(([id]) => id !== 'football');
}
