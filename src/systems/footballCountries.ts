/**
 * How football differs from country to country: the one place that knows. Everything else looks a rule up by country,
 * so a new country is a new row here (and its clubs and divisions), not a new branch in the engine.
 *
 * Pure.
 */
import type { Country } from '../world/historyTypes';
import type { SportPack } from '../contracts/sport';
import type { Ladder, PointsRule } from './footballTypes';

type Competition = SportPack['competitions'][number];
/** [from year, value], earliest first. */
type ByYear<T> = readonly (readonly [number, T])[];

/** The Bosman ruling, 15 December 1995, reached clubs under European law. */
const BOSMAN: readonly [number, number, number] = [1995, 12, 15];

export interface FootballRules {
  /** First season of organised women's divisions. */
  womenFrom: number;
  points: ByYear<PointsRule>;
  /** How good an average men's side is, by division, on the 1–20 skill scale. */
  men: (comp: Competition) => number;
  /** How many men's clubs swap between a division and the one below it, by tier; empty where leagues are closed. */
  menMoves: readonly ByYear<number>[];
  /** The same for every other tier, and for every women's division. */
  otherMoves: number;
  /** Divisions swap clubs, and the lowest takes new ones from outside. */
  open: boolean;
  localGround: string;
  localWomen: string;
  /** National cup: clubs in the top `entry[1]` divisions come in at round `entry[0]`; first year by ladder. */
  cupEntry: readonly [number, number];
  cupFrom: Readonly<Record<Ladder, number>>;
  /** Contracts end on this [month, day]. */
  contractEnd: readonly [number, number];
  agentsFrom: number;
  /** No club paid more than the maximum wage before this year. */
  maximumWageUntil: number;
  /** Clubs could simply keep a player whose contract was up before this year. */
  retainedUntil: number;
  /** Until this date a club could ask a fee for a player out of contract. */
  feeAfterContractUntil?: readonly [number, number, number];
  /** Division a new manager with no name can expect to start in. */
  managerStart: number;
  /** Goal average, not goal difference, settled ties before this season. */
  goalAverageUntil: number;
}

const NEVER = 9999;

export const FOOTBALL_RULES: Readonly<Record<Country, FootballRules>> = {
  UK: {
    womenFrom: 1971,
    points: [[0, 'two'], [1981, 'three']],
    men: (c) => [16.6, 15.3, 14.2, 13.3, 12.2, 11][c.tier - 1] ?? 10.5,
    menMoves: [[[0, 2], [1973, 3]], [[0, 1], [1958, 2], [1973, 3]], [[0, 0], [1958, 4]], [[0, 0], [1986, 1], [2002, 2]]],
    otherMoves: 2,
    open: true,
    localGround: 'Recreation Ground',
    localWomen: 'Ladies',
    cupEntry: [2, 2],
    cupFrom: { men: 0, women: 0 },
    contractEnd: [6, 30],
    agentsFrom: 1975,
    maximumWageUntil: 1961,
    retainedUntil: 1963,
    feeAfterContractUntil: BOSMAN,
    managerStart: 4.4,
    goalAverageUntil: 1976,
  },
  US: {
    womenFrom: 1972,
    points: [[0, 'two'], [1968, 'six_bonus'], [1985, 'three']],
    men: (c) => (c.level === 'professional' ? 15 - (c.tier - 1) * 1.6 : c.level === 'semi_pro' ? 12.2 : 10.8),
    menMoves: [],
    otherMoves: 0,
    open: false,
    localGround: 'Park Field',
    localWomen: 'Women',
    cupEntry: [1, 1],
    cupFrom: { men: 0, women: NEVER },
    contractEnd: [11, 30],
    agentsFrom: 1970,
    maximumWageUntil: 0,
    retainedUntil: 0,
    managerStart: 2.6,
    goalAverageUntil: 0,
  },
  DE: {
    womenFrom: 1971,
    points: [[0, 'two'], [1995, 'three']],
    men: (c) => (c.id === 'de_m1_oberliga' ? 14 : c.id === 'de_m2_amateurliga' ? 11.4 : ([16.6, 15.2, 13.6, 11.8][c.tier - 1] ?? 11) - (c.level === 'amateur' ? 1.2 : 0)),
    menMoves: [[[0, 2], [1974, 3]], [[0, 2], [1963, 3]]],
    otherMoves: 2,
    open: true,
    localGround: 'Sportplatz',
    localWomen: 'Frauen',
    cupEntry: [0, 0],
    cupFrom: { men: 1952, women: 1980 },
    contractEnd: [6, 30],
    agentsFrom: 1975,
    maximumWageUntil: 0,
    retainedUntil: 0,
    feeAfterContractUntil: BOSMAN,
    managerStart: 2.6,
    goalAverageUntil: 1969,
  },
};

/** The value in force in a year. */
export const inYear = <T>(steps: ByYear<T>, year: number): T => (steps.filter(([from]) => from <= year).at(-1) ?? steps[0]!)[1];
