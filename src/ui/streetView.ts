/**
 * View-model adapter: save state → the street view's `StreetViewProps`.
 *
 * The renderer only ever sees the contract, so everything it needs is derived here. Milestone 1 has
 * no weather, neighbourhood wealth/decay or housing-condition state yet (`systems/finance.ts` prices
 * housing but does not model it), so those values are derived deterministically from the save seed,
 * the calendar and the player. Nothing here reads or advances an engine RNG stream: drawing a street
 * can never shift a gameplay roll (AGENTS.md invariant 2).
 */
import { eraFromYear, type StreetLocation, type StreetNeighbourView, type StreetViewProps, type Weather } from '../contracts/render';
import { seasonOf, yearOfDay, type Day } from '../engine/calendar';
import type { SocialClass } from '../data/london';
import type { City } from '../world/historyTypes';

/** One neighbouring household as the simulation knows it. */
export interface StreetNeighbourCueSource {
  /** Opinion of the player, −100 … 100. */
  readonly relationship: number;
  readonly alive: boolean;
}

export interface StreetSnapshotInput {
  readonly seed: string;
  readonly day: Day;
  readonly socialClass: SocialClass;
  readonly neighbourhood: string;
  /** 0 … 100, as stored on the player. */
  readonly happiness: number;
  /** 0 … 100, as stored on the player. */
  readonly health: number;
  readonly city?: City;
  readonly neighbours?: readonly StreetNeighbourCueSource[];
}

/** Where each class's street sits before the neighbourhood's own character is hashed in. */
const CLASS_WEALTH: Record<SocialClass, number> = { working: 0.34, middle: 0.6, upper: 0.86 };

/**
 * FNV-1a over a string → [0, 1). A local hash, not an RNG: the same street always looks the same,
 * and nothing is consumed from the simulation's streams.
 */
function hash01(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

export function neighbourhoodWealth(input: StreetSnapshotInput): number {
  const base = CLASS_WEALTH[input.socialClass];
  const character = (hash01(`${input.seed}:${input.neighbourhood}:wealth`) - 0.5) * 0.22;
  return clamp01(base + character + (input.happiness - 50) / 500);
}

export function neighbourhoodDecay(input: StreetSnapshotInput): number {
  const year = yearOfDay(input.day);
  // Smog, bomb damage and pre-decimal grime give older streets more wear at the same wealth.
  const grime = year < 1970 ? 0.18 : year < 1990 ? 0.08 : 0;
  const character = (hash01(`${input.seed}:${input.neighbourhood}:decay`) - 0.5) * 0.2;
  return clamp01((1 - neighbourhoodWealth(input)) * 0.62 + grime + character);
}

export function homeCondition(input: StreetSnapshotInput): number {
  const health = clamp01(input.health / 100);
  const cheer = clamp01(input.happiness / 100);
  // Bucket by in-world year so a repainted front door stays repainted for the year.
  const wear = (hash01(`${input.seed}:home:${Math.floor(input.day / 365)}`) - 0.5) * 0.16;
  return clamp01(0.28 + neighbourhoodWealth(input) * 0.45 + health * 0.12 + cheer * 0.1 + wear);
}

/** Cumulative thresholds: snow, rain, overcast (anything above is clear). */
const WEATHER_THRESHOLDS: Record<ReturnType<typeof seasonOf>, readonly [number, number, number]> = {
  winter: [0.16, 0.46, 0.78],
  spring: [0, 0.3, 0.62],
  summer: [0, 0.14, 0.34],
  autumn: [0, 0.32, 0.66],
};

/** Weather for the day: stable all day, varied between days, snow only in winter. */
export function weatherFor(seed: string, day: Day, season: ReturnType<typeof seasonOf> = seasonOf(day)): Weather {
  const roll = hash01(`${seed}:weather:${day}`);
  const [snow, rain, overcast] = WEATHER_THRESHOLDS[season];
  if (roll < snow) return 'snow';
  if (roll < rain) return 'rain';
  if (roll < overcast) return 'overcast';
  return 'clear';
}

/** Two households next door, strongest relationship nearest, curtains as their opinion dictates. */
export function neighbourCues(neighbours: readonly StreetNeighbourCueSource[] = []): StreetNeighbourView[] {
  const live = neighbours.filter((neighbour) => neighbour.alive).sort((a, b) => b.relationship - a.relationship);
  const cue = (index: number, locationId: string): StreetNeighbourView => {
    const neighbour = live[index];
    if (!neighbour) return { locationId, curtains: 'closed', waving: false };
    return {
      locationId,
      curtains: neighbour.relationship > -25 ? 'open' : 'closed',
      waving: neighbour.relationship >= 35,
    };
  };
  return [cue(0, 'neighbour_a'), cue(1, 'neighbour_b')];
}

const SHOPS: readonly { readonly from: number; readonly name: string }[] = [
  { from: 1940, name: 'Adeyemi & Sons' },
  { from: 1970, name: 'Bush Road Grocers' },
  { from: 1990, name: 'Costwise Express' },
  { from: 2030, name: 'QuikMart 24' },
];

function shopNameFor(year: number): string {
  let name = SHOPS[0]!.name;
  for (const shop of SHOPS) if (year >= shop.from) name = shop.name;
  return name;
}

/** The street's locations, in the house voice; the shop keeps up with the era. */
export function streetLocations(year: number): readonly StreetLocation[] {
  return [
    { id: 'park', kind: 'park', name: 'The rec', position: 0.06 },
    { id: 'shop', kind: 'shop', name: shopNameFor(year), position: 0.24 },
    { id: 'home', kind: 'home', name: 'No. 14', position: 0.42 },
    { id: 'neighbour_a', kind: 'neighbour', name: 'No. 12', position: 0.55 },
    { id: 'neighbour_b', kind: 'neighbour', name: 'No. 16', position: 0.68 },
    { id: 'bus_stop', kind: 'bus_stop', name: 'Bus stop', position: 0.8 },
    { id: 'school', kind: 'school', name: 'St Clement’s', position: 0.93 },
  ];
}

export function streetPropsFor(input: StreetSnapshotInput): StreetViewProps {
  const year = yearOfDay(input.day);
  return {
    era: eraFromYear(year),
    season: seasonOf(input.day),
    weather: weatherFor(input.seed, input.day),
    year,
    neighbourhood: {
      name: input.neighbourhood,
      wealth: neighbourhoodWealth(input),
      decay: neighbourhoodDecay(input),
      city: input.city ?? 'london',
    },
    home: { locationId: 'home', condition: homeCondition(input) },
    neighbours: neighbourCues(input.neighbours),
    locations: streetLocations(year),
  };
}
