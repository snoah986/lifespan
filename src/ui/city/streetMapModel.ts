/**
 * What the full street map knows and what it is honest about. Pure data: known places come from the existing district
 * plans, streets only from baked tiles, and a place is only walkable when its door exists on the current street.
 */
import type { CityPlace, PlaceKind } from '../../contracts/city';
import { COORDS, districtPlan } from '../../world/places';
import { CHUNK, squareAt, toMetres } from '../../world/map/chunk';

export type PlaceCategory = 'all' | 'home' | 'work' | 'shops' | 'services' | 'leisure';
export const PLACE_CATEGORIES: readonly { id: PlaceCategory; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'home', label: 'Home' }, { id: 'work', label: 'Work & school' },
  { id: 'shops', label: 'Shops' }, { id: 'services', label: 'Health & police' }, { id: 'leisure', label: 'Leisure' },
];

const CATEGORY: Record<PlaceKind, PlaceCategory> = {
  home: 'home', work: 'work', school: 'work', shop: 'shops', cafe: 'shops', garage: 'shops',
  hospital: 'services', police: 'services', station: 'services',
  pub: 'leisure', park: 'leisure', library: 'leisure', youth_club: 'leisure', allotment: 'leisure', pitch: 'leisure',
};
export const categoryOf = (kind: PlaceKind): PlaceCategory => CATEGORY[kind];

export interface DirectoryEntry { district: string; place: CityPlace }

/** Every known place in London, from the same district plans the game uses for its journeys and doors. */
export function directoryFor(districts: readonly string[] = Object.keys(COORDS.london)): DirectoryEntry[] {
  return districts.flatMap((district) => districtPlan('london', district).places.map((place) => ({ district, place })));
}

/** The current district first, then the rest by name. */
export function sortDirectory(entries: readonly DirectoryEntry[], currentDistrict: string): DirectoryEntry[] {
  return [...entries].sort((a, b) => (a.district === b.district ? 0 : b.district === currentDistrict ? 1 : a.district === currentDistrict ? -1 : a.district.localeCompare(b.district)));
}

/** Search matches any known place, including ones whose map dot is too far away to draw. */
export function filterDirectory(entries: readonly DirectoryEntry[], query: string, category: PlaceCategory): DirectoryEntry[] {
  const q = query.trim().toLowerCase();
  return entries.filter((e) => (category === 'all' || categoryOf(e.place.kind) === category)
    && (!q || `${e.place.name} ${e.district} ${e.place.kind.replace(/_/g, ' ')}`.toLowerCase().includes(q)));
}

export interface PlaceAccess {
  /** True only when the player can walk to its real door on the current street. */
  walkable: boolean;
  /** Plain status for the card: walkable, closed, or which gap stops it. */
  label: string;
}

/** Whether a known place can be reached on foot right now. Never claims a link that is not in the loaded street. */
export function accessFor(entry: DirectoryEntry, currentDistrict: string, liveDoorIds: ReadonlySet<string>, shut: Readonly<Record<string, string>>): PlaceAccess {
  const { place, district } = entry;
  if (district !== currentDistrict) return { walkable: false, label: 'Not on this street — no travel from this map yet' };
  if (place.shut) return { walkable: false, label: `Closed: ${place.shut}` };
  if (shut[place.id]) return { walkable: false, label: `Closed: ${shut[place.id]}` };
  if (!liveDoorIds.has(place.id)) return { walkable: false, label: 'This place is not mapped yet' };
  return { walkable: true, label: 'Walkable on this street' };
}

export const MAP_HALF = 800;

/** Where the fixed-size map frame sits so the player stays inside it, even past the district centre. */
export function viewCentre(x: number, z: number, half = MAP_HALF, margin = 120): { x: number; z: number } {
  const shift = (v: number): number => (v > half - margin ? v - (half - margin) : v < -(half - margin) ? v + (half - margin) : 0);
  return { x: shift(x), z: shift(z) };
}

export interface CoverageTile { key: string; mapped: boolean; /** Local metres from the district centre, matching the street scene. */ x: number; z: number }

/** Street squares in the map frame, marked with whether a real tile is baked for each. */
export function coverageInView(district: string, baked: ReadonlySet<string>, view: { x: number; z: number } = { x: 0, z: 0 }, half = MAP_HALF): CoverageTile[] {
  const at = COORDS.london[district];
  if (!at) return [];
  const m = toMetres('london', at[0], at[1]);
  const [i0, j0] = squareAt(view.x - half + m.x, view.z - half + m.z);
  const [i1, j1] = squareAt(view.x + half + m.x, view.z + half + m.z);
  const tiles: CoverageTile[] = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const key = `${i}_${j}`;
    tiles.push({ key, mapped: baked.has(key), x: (i + 0.5) * CHUNK - m.x, z: (j + 0.5) * CHUNK - m.z });
  }
  return tiles;
}

export function tileSummary(tiles: readonly CoverageTile[]): { mapped: number; total: number } {
  return { mapped: tiles.filter((t) => t.mapped).length, total: tiles.length };
}
