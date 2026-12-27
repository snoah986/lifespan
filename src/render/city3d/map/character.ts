/**
 * What each part of London is built of. Not a survey: the broad difference anybody would notice between a stucco
 * terrace in Kensington, yellow stock brick in Hackney and a pebble-dashed semi in Wembley. Colours are weathered.
 */
import { CHUNK } from '../../../world/map/chunk';
import { patchAt, type SectorId } from '../../../world/map/sectors';
import type { Surface } from './surface';

export interface Character {
  /** Outside walls of houses and shops, and how common each is. */
  walls: readonly (readonly [Surface, readonly string[], number])[];
  /** Flat-fronted town terraces with railings, out of ten; the rest have bay windows and a front garden. */
  terrace: number;
}
const RED = ['#8d6454', '#95695a', '#7f5a4e', '#9d7462']; const STOCK = ['#a8987a', '#9c8d70', '#b3a486', '#8f8168'];
const STUCCO = ['#ded9cc', '#e6e2d8', '#d5cfc0', '#e9e4d6']; const DASH = ['#c2b9a6', '#cfc7b6', '#b5ac99', '#c9bda4'];

const STUCCO_TOWN: Character = { walls: [['render', STUCCO, 5], ['stock', STOCK, 2], ['brick', RED, 3]], terrace: 9 };
const STOCK_TOWN: Character = { walls: [['stock', STOCK, 6], ['brick', RED, 3], ['render', STUCCO, 1]], terrace: 6 };
const VILLAGE: Character = { walls: [['stock', STOCK, 4], ['brick', RED, 3], ['render', STUCCO, 3]], terrace: 5 };
const SUBURB: Character = { walls: [['brick', RED, 5], ['render', DASH, 3], ['stock', STOCK, 2]], terrace: 0 };
const SECTOR: Record<SectorId, Character> = { central: STUCCO_TOWN, east: STOCK_TOWN, inner_south: STOCK_TOWN, north: SUBURB, west: SUBURB, outer_south: SUBURB };
const DISTRICT: Record<string, Character> = { Hampstead: VILLAGE, Highgate: VILLAGE, Blackheath: VILLAGE, Richmond: VILLAGE, Dulwich: VILLAGE, Barnes: VILLAGE, Walthamstow: { ...STOCK_TOWN, terrace: 2 }, Tottenham: { ...STOCK_TOWN, terrace: 2 }, Lewisham: { ...STOCK_TOWN, terrace: 3 }, Battersea: { ...STOCK_TOWN, terrace: 4 } };

export function characterOf(i: number, j: number): Character { const p = patchAt((i + 0.5) * CHUNK, (j + 0.5) * CHUNK); return (p?.district && DISTRICT[p.district]) || (p ? SECTOR[p.sector] : SUBURB); }
export function wallOf(c: Character, seed: number): readonly [Surface, string] {
  let n = (seed >>> 5) % c.walls.reduce((a, w) => a + w[2], 0);
  for (const [s, colours, share] of c.walls) { if (n < share) return [s, colours[(seed >>> 11) % colours.length]!]; n -= share; }
  return [c.walls[0]![0], c.walls[0]![1][0]!];
}
