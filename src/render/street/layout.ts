/**
 * Street view v1 — the scene description for one London terraced street (DESIGN.md §7.2). Pure and deterministic:
 * the same street seed always gives the same street, and each house keeps its identity across the decades (its
 * brick, its quirks, the year it got a satellite dish), so the player watches one street age over a life.
 *
 * Cosmetic only: uses its own seeded streams, never the game's RNG (AGENTS.md invariant 2).
 */
import { createRng, type RandomStream } from '../../engine/rng';
import { eraPalette, mix, seasonLook, type EraPalette, type Season, type SeasonLook, type Weather } from './palette';

export const SCENE_W = 1600;
export const SCENE_H = 420;
export const GROUND_Y = 318; // house fronts meet the pavement
export const KERB_Y = 350;
export const HOUSE_W = 150;
export const WALL_TOP = 128;
export const HOUSE_COUNT = 10;

export type Wealth = 'struggling' | 'getting_by' | 'comfortable' | 'well_off';
export type StreetClass = 'working' | 'middle' | 'upper';

export interface StreetParams {
  /** Stable per save + neighbourhood, so the street never rearranges itself. */
  seed: string;
  neighbourhood: string;
  socialClass: StreetClass;
  year: number;
  season: Season;
  /** Player's household money situation (drives the condition of their own house). */
  wealth: Wealth;
}

export interface HouseSpec {
  index: number;
  x: number;
  style: 'flat' | 'bay' | 'stucco';
  brick: number;
  /** Painted front (gentrified), if any. */
  paint?: number;
  door: number;
  doorLeft: boolean;
  trim: number;
  /** 0 (shabby) … 1 (pristine). */
  condition: number;
  isPlayer: boolean;
  /** Bombed out in the Blitz and not yet rebuilt — a gap with rubble, willowherb and a hoarding. */
  bombSite: boolean;
  upvc: boolean;
  aerial: boolean;
  dish: boolean;
  alarm: boolean;
  bins: number;
  basket: boolean;
  netCurtains: boolean;
  smoke: boolean;
  forSale: boolean;
  scaffold: boolean;
  bike: boolean;
}

export type CarStyle = 'postwar' | 'sixties' | 'seventies' | 'eighties' | 'nineties' | 'modern';

export interface CarSpec {
  x: number;
  colour: number;
  style: CarStyle;
  flip: boolean;
}

export interface TreeSpec {
  x: number;
  size: number;
}

export type SkylineKind = 'dome' | 'spire' | 'gasholder' | 'chimney' | 'tower_block' | 'pyramid_tower' | 'gherkin' | 'shard' | 'crane' | 'office';

export interface SkylineSpec {
  x: number;
  kind: SkylineKind;
  height: number;
  width: number;
}

export interface StreetScene {
  params: StreetParams;
  palette: EraPalette;
  look: SeasonLook;
  weather: Weather;
  streetName: string;
  houses: HouseSpec[];
  cars: CarSpec[];
  trees: TreeSpec[];
  lamps: number[];
  skyline: SkylineSpec[];
  phoneBox: number | undefined;
  postBox: number;
  carStyle: CarStyle;
  /** Chance per second that a car drives past (traffic grows with the decades). */
  traffic: number;
  playerIndex: number;
}

const STREET_NAMES = [
  'Albert Street', 'Clarence Road', 'Alma Terrace', 'Balaclava Road', 'Wellington Row', 'Victoria Grove', 'Stanley Street',
  'Cobden Road', 'Gladstone Street', 'Inkerman Terrace', 'Peel Grove', 'Elm Row', 'Mafeking Road', 'Raglan Street',
];

/** Areas that gentrify from the late 1990s (the real trajectory DESIGN.md §3.1 asks for). */
const GENTRIFYING = new Set(['Hackney', 'Peckham', 'Bermondsey', 'Bethnal Green', 'Brixton', 'Deptford', 'Walthamstow', 'Stepney', 'Camberwell', 'Battersea', 'Walworth']);

export function carStyleFor(year: number): CarStyle {
  if (year < 1959) return 'postwar';
  if (year < 1970) return 'sixties';
  if (year < 1981) return 'seventies';
  if (year < 1992) return 'eighties';
  if (year < 2004) return 'nineties';
  return 'modern';
}

/** Parked cars on the visible stretch: almost none after the war, nose to tail by the 1990s. */
export function parkedCars(year: number): number {
  if (year < 1955) return 1;
  if (year < 1965) return 3;
  if (year < 1980) return 5;
  if (year < 1995) return 7;
  return 8;
}

function weatherFor(rng: RandomStream, season: Season, year: number): Weather {
  const smoggy = year < 1963;
  const table: Record<Season, [Weather, number][]> = {
    winter: [['cloudy', 3], ['rain', 2], ['snow', 2], ['fog', smoggy ? 3 : 1], ['clear', 2]],
    spring: [['clear', 4], ['cloudy', 3], ['rain', 2]],
    summer: [['clear', 6], ['cloudy', 2], ['rain', 1]],
    autumn: [['cloudy', 3], ['rain', 3], ['clear', 2], ['fog', smoggy ? 2 : 1]],
  };
  return rng.weighted(table[season].map(([item, weight]) => ({ item, weight })));
}

function conditionForWealth(w: Wealth): number {
  return { struggling: 0.2, getting_by: 0.5, comfortable: 0.75, well_off: 0.95 }[w];
}

/** A per-house year in [from, to]: when that household adopts something (aerial, dish, uPVC…). */
const adoptYear = (rng: RandomStream, from: number, to: number): number => from + rng.int(0, to - from);

/** House numbers run odd along this side of the street. */
export const houseNumber = (index: number): number => 11 + index * 2;

export function buildStreet(params: StreetParams): StreetScene {
  const { year, season, socialClass } = params;
  const palette = eraPalette(year);
  const streetRng = createRng(params.seed, `street:${params.neighbourhood}`);
  const streetName = streetRng.pick(STREET_NAMES);
  const playerIndex = 4;
  const gentrified = GENTRIFYING.has(params.neighbourhood) ? Math.max(0, Math.min(1, (year - 1997) / 20)) : socialClass === 'upper' ? 1 : 0;
  const baseCondition = { working: 0.45, middle: 0.65, upper: 0.85 }[socialClass];
  // Post-war decline then recovery: worst in the 1970s for working-class streets.
  const eraCondition = socialClass === 'working' ? (year < 1960 ? -0.1 : year < 1985 ? -0.15 : 0) : 0;

  const houses: HouseSpec[] = [];
  for (let i = 0; i < HOUSE_COUNT; i++) {
    // Fixed traits: drawn from a per-house stream in a fixed order, so they never change between renders.
    const h = createRng(params.seed, `house:${params.neighbourhood}:${i}`);
    const brick = h.pick(palette.bricks); // same index every era (per-house stream), so the house keeps its brick
    const style: HouseSpec['style'] = socialClass === 'upper' ? 'stucco' : socialClass === 'middle' ? 'bay' : h.chance(0.15) ? 'bay' : 'flat';
    const bombed = !h.chance(0.9) && i !== playerIndex; // ~1 in 10 houses on a London street was lost
    const rebuiltBy = adoptYear(h, 1950, 1962);
    const aerialFrom = adoptYear(h, 1953, 1966);
    const aerialTo = adoptYear(h, 2008, 2030);
    const dishFrom = adoptYear(h, 1990, 2004);
    const dishTo = adoptYear(h, 2012, 2035);
    const upvcFrom = adoptYear(h, 1980, 2002);
    const alarmFrom = adoptYear(h, 1978, 1995);
    const paintFrom = adoptYear(h, 1998, 2022);
    const binsFrom = adoptYear(h, 1995, 2006);
    const care = h.next(); // how house-proud this household is
    const doorSeed = h.next();
    const paintSeed = h.next();
    const quirk = h.next();
    // Era-dependent choices use a stream keyed by house + decade so a door gets repainted now and then.
    const decade = Math.floor(year / 10);
    const d = createRng(params.seed, `house:${params.neighbourhood}:${i}:${decade}`);
    const door = palette.doors[Math.floor(((doorSeed + d.next()) % 1) * palette.doors.length)]!;

    const isPlayer = i === playerIndex;
    const painted = palette.paints.length > 0 && year >= paintFrom && (gentrified > 0.3 || style === 'stucco') && h.chance(0.5 + gentrified * 0.3);
    const condition = isPlayer
      ? conditionForWealth(params.wealth)
      : Math.max(0.05, Math.min(1, baseCondition + eraCondition + (care - 0.5) * 0.4 + gentrified * 0.25));
    const bombSite = bombed && year < rebuiltBy;

    houses.push({
      index: i,
      x: i * HOUSE_W + (SCENE_W - HOUSE_COUNT * HOUSE_W) / 2,
      style,
      brick: mix(brick, 0x2a2622, palette.soot),
      paint: painted || style === 'stucco' ? palette.paints[Math.floor(paintSeed * Math.max(1, palette.paints.length))] ?? 0xece6d6 : undefined,
      door,
      doorLeft: i % 2 === 0,
      trim: palette.trim,
      condition,
      isPlayer,
      bombSite,
      upvc: year >= upvcFrom && style !== 'stucco' && care < 0.75,
      aerial: year >= aerialFrom && year < aerialTo && !bombSite,
      dish: year >= dishFrom && year < dishTo && care < 0.6 && style !== 'stucco',
      alarm: year >= alarmFrom && care > 0.3,
      bins: year >= binsFrom ? (year >= 2008 ? 2 : 1) : 0,
      basket: condition > 0.85 && quirk > 0.5,
      netCurtains: year < 2000 && quirk < 0.6,
      smoke: season === 'winter' && year < 1975 && quirk > 0.3,
      forSale: !isPlayer && year >= 1960 && d.chance(0.06),
      scaffold: !isPlayer && year >= 2000 && gentrified > 0.3 && d.chance(0.05),
      bike: year >= 2008 && quirk > 0.75,
    });
  }

  // Weather: the same for a given season of a given year.
  const w = createRng(params.seed, `weather:${year}:${season}`);
  const weather = weatherFor(w, season, year);
  const look = seasonLook(season, weather, palette.soot);

  // Parked cars along the kerb.
  const c = createRng(params.seed, `cars:${Math.floor(year / 3)}`);
  const carStyle = carStyleFor(year);
  const cars: CarSpec[] = [];
  const nCars = parkedCars(year);
  const slots = Array.from({ length: 10 }, (_, i) => 60 + i * 152);
  for (let i = 0; i < nCars && slots.length; i++) {
    const x = slots.splice(c.int(0, slots.length - 1), 1)[0]! + c.int(-12, 12);
    cars.push({ x, colour: c.pick(palette.carBodies), style: carStyle, flip: c.chance(0.5) });
  }
  cars.sort((a, b) => a.x - b.x);

  // Street trees: London planes, planted between houses.
  const trees: TreeSpec[] = [];
  for (const x of [230, 830, 1380]) trees.push({ x, size: 1 + Math.min(0.5, Math.max(0, (year - 1945) / 120)) });

  // Distant skyline, by era.
  const skyline: SkylineSpec[] = [];
  const s = createRng(params.seed, 'skyline');
  skyline.push({ x: 180 + s.int(0, 80), kind: 'spire', height: 120, width: 26 });
  skyline.push({ x: 1150 + s.int(-40, 40), kind: 'dome', height: 110, width: 120 });
  if (year < 1985) skyline.push({ x: 520 + s.int(-30, 30), kind: 'gasholder', height: 70, width: 130 });
  if (year < 1970) skyline.push({ x: 860, kind: 'chimney', height: 150, width: 18 });
  if (year >= 1964) skyline.push({ x: 700 + s.int(-30, 30), kind: 'tower_block', height: 150, width: 60 }, { x: 1420, kind: 'tower_block', height: 120, width: 55 });
  if (year >= 1991) skyline.push({ x: 980, kind: 'pyramid_tower', height: 190, width: 46 });
  if (year >= 2004) skyline.push({ x: 1290, kind: 'gherkin', height: 150, width: 40 });
  if (year >= 2012) skyline.push({ x: 380, kind: 'shard', height: 230, width: 56 });
  if (year >= 2000) skyline.push({ x: 1520, kind: 'crane', height: 170, width: 90 });
  if (year >= 1975) skyline.push({ x: 60, kind: 'office', height: 100, width: 70 });

  const traffic = year < 1955 ? 0.02 : year < 1970 ? 0.05 : year < 1990 ? 0.08 : 0.1;

  return {
    params,
    palette,
    look,
    weather,
    streetName,
    houses,
    cars,
    trees,
    lamps: [100, 560, 1060, 1520],
    skyline,
    phoneBox: year >= 1936 && year < 2008 ? 1240 : undefined,
    postBox: 480,
    carStyle,
    traffic,
    playerIndex,
  };
}
