/**
 * What each part of London is built of. Not a survey: the broad difference anybody would notice between a stucco
 * terrace in Kensington, yellow stock brick in Hackney and a pebble-dashed semi in Wembley. Colours are weathered.
 * Each London district gets its own data profile from the registry; the sector styles remain the fallback.
 */
import { CHUNK } from '../../../world/map/chunk';
import { patchAt, type SectorId } from '../../../world/map/sectors';
import type { Surface } from './surface';
import type { DistrictProfile, FacadePattern } from './districts/types';
import { profileForDistrict } from './districts';
import { ROOF_COLOURS, SHOPFRONT_BLIND_SHARE, TRIMS, WALL_SHADES } from './districts/catalogue';

export interface Character {
  /** Outside walls of houses and shops, and how common each is. */
  walls: readonly (readonly [Surface, readonly string[], number])[];
  /** Flat-fronted town terraces with railings, out of ten; the rest have bay windows and a front garden. */
  terrace: number;
  /** Share of houses that put out a bay window, from 0 to 1. */
  bays: number;
  /** The dominant facade treatment: stucco picks pale upper storeys, panel picks plainer ones. */
  facade: FacadePattern;
  /** Roof colours for this district. */
  roofs: readonly string[];
  /** Trim and painted woodwork colours for this district. */
  trims: readonly string[];
  /** How much greenery the streets carry; 1 is the base. */
  green: number;
  /** How much street furniture the streets carry; 1 is the base. */
  props: number;
  /** Share of shopfronts that put a blind or awning out over the pavement. */
  blinds: number;
  /** Colour of the pavement slabs and paths, when the district sets its own. */
  paving?: string;
  /** Colour of the kerb stones, when the district sets its own. */
  kerb?: string;
  /** Share of front gardens bounded by a hedge, when the district sets its own. */
  hedges?: number;
  /** Grass verge between kerb and pavement on home streets, in metres. */
  verge?: number;
  /** Multiplier for street and garden trees. */
  trees?: number;
  /** Finish on the bay windows of a house. */
  bay?: 'wall' | 'stucco';
}

const RED = ['#8d6454', '#95695a', '#7f5a4e', '#9d7462']; const STOCK = ['#a8987a', '#9c8d70', '#b3a486', '#8f8168'];
const STUCCO = ['#ded9cc', '#e6e2d8', '#d5cfc0', '#e9e4d6']; const DASH = ['#c2b9a6', '#cfc7b6', '#b5ac99', '#c9bda4'];
const FALLBACK_ROOFS = ROOF_COLOURS.mixed; const FALLBACK_TRIM = TRIMS['inner-brick'];

const STUCCO_TOWN: Character = { walls: [['render', STUCCO, 5], ['stock', STOCK, 2], ['brick', RED, 3]], terrace: 9, bays: 0.75, facade: 'mixed', roofs: FALLBACK_ROOFS, trims: FALLBACK_TRIM, green: 1, props: 1, blinds: SHOPFRONT_BLIND_SHARE.mixed };
const STOCK_TOWN: Character = { walls: [['stock', STOCK, 6], ['brick', RED, 3], ['render', STUCCO, 1]], terrace: 6, bays: 0.75, facade: 'mixed', roofs: FALLBACK_ROOFS, trims: FALLBACK_TRIM, green: 1, props: 1, blinds: SHOPFRONT_BLIND_SHARE.mixed };
const VILLAGE: Character = { walls: [['stock', STOCK, 4], ['brick', RED, 3], ['render', STUCCO, 3]], terrace: 5, bays: 0.75, facade: 'mixed', roofs: FALLBACK_ROOFS, trims: FALLBACK_TRIM, green: 1, props: 1, blinds: SHOPFRONT_BLIND_SHARE.mixed };
const SUBURB: Character = { walls: [['brick', RED, 5], ['render', DASH, 3], ['stock', STOCK, 2]], terrace: 0, bays: 0.75, facade: 'mixed', roofs: FALLBACK_ROOFS, trims: FALLBACK_TRIM, green: 1, props: 1, blinds: SHOPFRONT_BLIND_SHARE.mixed };
const SECTOR: Record<SectorId, Character> = { central: STUCCO_TOWN, east: STOCK_TOWN, inner_south: STOCK_TOWN, north: SUBURB, west: SUBURB, outer_south: SUBURB };
const DISTRICT: Record<string, Character> = { Hampstead: VILLAGE, Highgate: VILLAGE, Blackheath: VILLAGE, Richmond: VILLAGE, Dulwich: VILLAGE, Barnes: VILLAGE };

/** Turns a data-only district profile into the materials the square renderer uses. */
export function characterFromProfile(profile: DistrictProfile): Character {
  return {
    walls: profile.walls.map((w) => [w.surface as Surface, WALL_SHADES[w.shade], w.weight] as const),
    terrace: profile.terrace,
    bays: profile.bays,
    facade: profile.facade,
    roofs: ROOF_COLOURS[profile.roof],
    trims: TRIMS[profile.palette],
    green: profile.green,
    props: profile.props,
    blinds: SHOPFRONT_BLIND_SHARE[profile.shops],
    ...(profile.street?.paving ? { paving: profile.street.paving } : {}),
    ...(profile.street?.kerb ? { kerb: profile.street.kerb } : {}),
    ...(profile.street?.hedges !== undefined ? { hedges: profile.street.hedges } : {}),
    ...(profile.street?.verge !== undefined ? { verge: profile.street.verge } : {}),
    ...(profile.street?.trees !== undefined ? { trees: profile.street.trees } : {}),
    ...(profile.street?.bay ? { bay: profile.street.bay } : {}),
  };
}

export function characterOf(i: number, j: number): Character {
  const p = patchAt((i + 0.5) * CHUNK, (j + 0.5) * CHUNK);
  if (!p) return SUBURB;
  const profile = p.district ? profileForDistrict(p.district) : undefined;
  return profile ? characterFromProfile(profile) : (p.district && DISTRICT[p.district]) || SECTOR[p.sector];
}
export function wallOf(c: Character, seed: number): readonly [Surface, string] {
  let n = (seed >>> 5) % c.walls.reduce((a, w) => a + w[2], 0);
  for (const [s, colours, share] of c.walls) { if (n < share) return [s, colours[(seed >>> 11) % colours.length]!]; n -= share; }
  return [c.walls[0]![0], c.walls[0]![1][0]!];
}
