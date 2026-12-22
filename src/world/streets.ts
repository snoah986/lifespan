/**
 * The street layer's clock: brings the player's city up to the current year and month (districts, then crews), and
 * keeps count of where the player has lived. Called once a step from the time loop (engine/game.ts).
 *
 * Only the city the player lives in is run. A city they left keeps its people and crews exactly as they were and
 * catches up when they come back.
 */
import { yearOfDay, ymdFromDay, type Day } from '../engine/calendar';
import { playerAge, type Sim } from '../engine/sim';
import type { LoadedContent } from '../content/parse';
import type { CrimeWorldState } from '../contracts/crime';
import type { City } from './historyTypes';
import { cityEconomyOf } from '../systems/economy';
import { refreshCells, seedCity, tickCrews } from './crews';
import { areasFor, lastSourcedYear, type AdvanceContext } from './areas';
import { districtKey, newStreetState, type StreetState } from './streetState';

const monthIndex = (day: Day): number => {
  const { year, month } = ymdFromDay(day);
  return year * 12 + month - 1;
};

/** Before this age the streets are the parents' problem; roots count from birth, "grew up here" until sixteen. */
const GREW_UP_UNTIL = 16;

/** Which districts touch which, from the turf cells. */
const NEAR = new WeakMap<object, Map<string, string[]>>();
export function districtsNextTo(content: Pick<LoadedContent, 'turfCells'>, city: City, district: string): string[] {
  let map = NEAR.get(content.turfCells);
  if (!map) {
    map = new Map();
    for (const pack of content.turfCells) {
      const districtOf = new Map(pack.cells.map((c) => [c.id, c.district]));
      for (const c of pack.cells) {
        const key = districtKey(pack.city, c.district);
        const list = map.get(key) ?? [];
        for (const n of c.neighbours) {
          const d = districtOf.get(n);
          if (d && d !== c.district && !list.includes(d)) list.push(d);
        }
        map.set(key, list);
      }
    }
    NEAR.set(content.turfCells, map);
  }
  return map.get(districtKey(city, district)) ?? [];
}

export function hasStreetContent(content: LoadedContent, city: City): boolean {
  return lastSourcedYear(content, city) > 0 && content.turfCells.some((p) => p.city === city);
}

function advanceContext(sim: Sim, city: City, world: CrimeWorldState): AdvanceContext {
  const contested = new Map<string, number>();
  const cells = sim.content.turfCells.find((p) => p.city === city)?.cells ?? [];
  const total = new Map<string, number>();
  for (const c of cells) {
    total.set(c.district, (total.get(c.district) ?? 0) + 1);
    if (world.cells.find((x) => x.cellId === c.id)?.contested) contested.set(c.district, (contested.get(c.district) ?? 0) + 1);
  }
  const policy = sim.state.policyModifiers;
  return {
    content: sim.content, seed: sim.state.seed, city, economy: cityEconomyOf(sim, city),
    welfareBp: policy.welfareBp ?? 0, policeBp: policy.policeHeatBp ?? 0,
    neighbours: (d) => districtsNextTo(sim.content, city, d),
    contested: (d) => (contested.get(d) ?? 0) / (total.get(d) ?? 1),
  };
}

/** The crew the player runs with now, if any. */
export const currentTie = (st: StreetState | undefined) => st?.ties.find((t) => t.leftDay === undefined);

/** Most years of crew life replayed when a player returns to a city they left. */
const CATCH_UP = 12;

function moveToYear(sim: Sim, world: CrimeWorldState, st: StreetState, city: City, year: number): void {
  const last = st.cityYear[city];
  world.areas = areasFor(advanceContext(sim, city, world), year, world.areas);
  // What the player did to a place fades: half of it is gone in about four years.
  for (const [key, p] of Object.entries(st.push)) {
    p.violence = Math.trunc(p.violence * 0.84);
    p.youth = Math.trunc(p.youth * 0.84);
    if (!p.violence && !p.youth) delete st.push[key];
  }
  st.city = city;
  st.year = year;
  seedCity(sim, city, year);
  if (last !== undefined) for (let y = Math.max(last + 1, year - CATCH_UP + 1); y <= year; y++) tickCrews(sim, city, y, currentTie(st)?.crewId);
  else refreshCells(sim, city);
  st.cityYear[city] = year;
}

/** The street layer for this life, created on first use (new lives and saves from before it alike). */
export function ensureStreets(sim: Sim): { world: CrimeWorldState; st: StreetState } | undefined {
  const s = sim.state;
  if (!hasStreetContent(sim.content, s.city)) return undefined;
  const year = yearOfDay(s.day);
  s.crimeWorld ??= { areas: [], cells: [], crews: [] };
  if (!s.streets) {
    s.streets = newStreetState(s.city, year, monthIndex(s.day));
    // An older save has no record of where the player lived: credit the present address with their childhood or, for
    // an adult, a few years. It is the only place the save can vouch for.
    const age = playerAge(sim);
    const key = districtKey(s.city, s.player.neighbourhood);
    s.streets.lived[key] = Math.round(Math.min(age, GREW_UP_UNTIL) * 365.25);
    s.streets.grewUp.push(key);
    moveToYear(sim, s.crimeWorld, s.streets, s.city, year);
  } else if (s.streets.city !== s.city) {
    s.crimeWorld.areas = [];
    moveToYear(sim, s.crimeWorld, s.streets, s.city, year);
  }
  return { world: s.crimeWorld, st: s.streets };
}

/** Bring the streets up to today. `stepDays` is what just passed. */
export function tickStreets(sim: Sim, stepDays: number): void {
  const s = sim.state;
  const layer = ensureStreets(sim);
  if (!layer) return;
  const { world, st } = layer;
  const key = districtKey(s.city, s.player.neighbourhood);
  st.lived[key] = (st.lived[key] ?? 0) + stepDays;
  if (playerAge(sim) < GREW_UP_UNTIL && !st.grewUp.includes(key)) st.grewUp.push(key);
  const year = yearOfDay(s.day);
  if (st.year !== year) moveToYear(sim, world, st, s.city, year);
  st.month = monthIndex(s.day);
}

/** Mark a district by something the player did; it fades over the following years. */
export function pushArea(sim: Sim, district: string, change: { violence?: number; youth?: number }): void {
  const layer = ensureStreets(sim);
  if (!layer) return;
  const key = districtKey(sim.state.city, district);
  const p = (layer.st.push[key] ??= { violence: 0, youth: 0 });
  p.violence = Math.max(-1_500, Math.min(1_500, p.violence + (change.violence ?? 0)));
  p.youth = Math.max(-1_500, Math.min(1_500, p.youth + (change.youth ?? 0)));
}
