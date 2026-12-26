/**
 * London in six loadable pieces. Only one is ever in memory. You change pieces on an A-road or a Thames crossing, behind
 * a loading screen; every other street at the edge is closed. Pure: positions, names and who joins to whom.
 */
import { byCity } from '../countries';
import type { City } from '../historyTypes';
import { toMetres } from './chunk';
import { COORDS } from '../places';

export type SectorId = 'west' | 'north' | 'east' | 'central' | 'inner_south' | 'outer_south';
export interface Sector { id: SectorId; name: string; districts: readonly string[] }
export const SECTORS: Record<SectorId, Sector> = {
  west: { id: 'west', name: 'West London', districts: ['Wembley', 'Ealing'] },
  north: { id: 'north', name: 'North London', districts: ['Finchley', 'Hampstead', 'Highgate', 'Wood Green', 'Tottenham'] },
  east: { id: 'east', name: 'East London', districts: ['Walthamstow', 'Hackney', 'Bethnal Green', 'Stepney', 'Poplar'] },
  central: { id: 'central', name: 'Central and Inner West', districts: ['Kensington', 'Chelsea'] },
  inner_south: { id: 'inner_south', name: 'Inner South London', districts: ['Battersea', 'Brixton', 'Walworth', 'Camberwell', 'Peckham', 'Bermondsey', 'Deptford'] },
  outer_south: { id: 'outer_south', name: 'Outer South London', districts: ['Barnes', 'Richmond', 'Streatham', 'Dulwich', 'Croydon', 'Catford', 'Lewisham', 'Blackheath', 'Eltham'] },
};
export const SECTOR_IDS = Object.keys(SECTORS) as SectorId[];
export const sectorOf = (district: string): SectorId | undefined => SECTOR_IDS.find((id) => SECTORS[id].districts.includes(district));

/** A way out of one sector and into another. `heading` is the compass bearing going from the first to the second. */
export interface Barrier { id: string; road: string; name: string; between: readonly [SectorId, SectorId]; at: readonly [number, number]; heading: number; /** The first place you come to on each side. */ leads: readonly [string, string] }
export const BARRIERS: readonly Barrier[] = [
  { id: 'a406_staples', road: 'A406', name: 'North Circular Road', between: ['west', 'north'], at: [51.56887, -0.24096], heading: 54, leads: ['Wembley', 'Finchley'] },
  { id: 'a40_westway', road: 'A40', name: 'Westway', between: ['west', 'central'], at: [51.5163, -0.231], heading: 95, leads: ['Ealing', 'Kensington'] },
  { id: 'a4_hammersmith', road: 'A4', name: 'Great West Road', between: ['west', 'central'], at: [51.4906, -0.2395], heading: 90, leads: ['Ealing', 'Chelsea'] },
  { id: 'a205_kew', road: 'A205', name: 'Kew Bridge', between: ['west', 'outer_south'], at: [51.4868, -0.2875], heading: 185, leads: ['Ealing', 'Richmond'] },
  { id: 'a41_finchley', road: 'A41', name: 'Finchley Road', between: ['north', 'central'], at: [51.5345, -0.1665], heading: 165, leads: ['Hampstead', 'Kensington'] },
  { id: 'a406_lea', road: 'A406', name: 'North Circular Road, Lea Valley', between: ['north', 'east'], at: [51.6128, -0.0405], heading: 95, leads: ['Tottenham', 'Walthamstow'] },
  { id: 'a3211_thames', road: 'A3211', name: 'Upper Thames Street', between: ['central', 'east'], at: [51.5108, -0.098], heading: 95, leads: ['Chelsea', 'Stepney'] },
  { id: 'a3220_battersea', road: 'A3220', name: 'Battersea Bridge', between: ['central', 'inner_south'], at: [51.4811, -0.1727], heading: 170, leads: ['Chelsea', 'Battersea'] },
  { id: 'a306_hammersmith', road: 'A306', name: 'Hammersmith Bridge', between: ['central', 'outer_south'], at: [51.4882, -0.2306], heading: 200, leads: ['Kensington', 'Barnes'] },
  { id: 'a100_tower', road: 'A100', name: 'Tower Bridge', between: ['east', 'inner_south'], at: [51.5055, -0.0754], heading: 175, leads: ['Stepney', 'Bermondsey'] },
  { id: 'a102_blackwall', road: 'A102', name: 'Blackwall Tunnel', between: ['east', 'outer_south'], at: [51.5035, 0.002], heading: 160, leads: ['Poplar', 'Blackheath'] },
  { id: 'a23_brixton', road: 'A23', name: 'Brixton Hill', between: ['inner_south', 'outer_south'], at: [51.4478, -0.1235], heading: 195, leads: ['Brixton', 'Streatham'] },
  { id: 'a20_lewisham', road: 'A20', name: 'Lewisham Way', between: ['inner_south', 'outer_south'], at: [51.4685, -0.0245], heading: 130, leads: ['Deptford', 'Lewisham'] },
];

/** The circles of London that have been baked, and the sector each is in. A spot belongs to whichever middle is nearest. */
const EXISTING_PATCHES: readonly { sector: SectorId; at: readonly [number, number]; reach: number; name: string; district?: string }[] = [
  { sector: 'west', at: [51.5545, -0.283], reach: 1000, name: 'Wembley', district: 'Wembley' },
  { sector: 'west', at: [51.5355, -0.293], reach: 1100, name: 'Hanger Lane' },
  { sector: 'west', at: [51.561, -0.254], reach: 1100, name: 'Neasden' },
  { sector: 'north', at: [51.575, -0.226], reach: 1100, name: 'Staples Corner' },
  { sector: 'north', at: [51.587, -0.201], reach: 1100, name: 'Henlys Corner' },
  { sector: 'north', at: [51.6, -0.19], reach: 1000, name: 'Finchley', district: 'Finchley' },
];
const COVERED: ReadonlySet<string> = new Set(EXISTING_PATCHES.flatMap((p) => p.district ? [p.district] : []));
/** The playable patch for each named district follows the same coordinates as its life and home data. */
const DISTRICT_PATCHES = Object.entries(COORDS.london)
  .filter(([district]) => !COVERED.has(district))
  .flatMap(([district, at]): { sector: SectorId; at: readonly [number, number]; reach: number; name: string; district: string }[] => {
    const sector = sectorOf(district);
    return sector ? [{ sector, at, reach: district === 'Chelsea' ? 300 : 800, name: district, district }] : [];
  });
export const STREETS: readonly { sector: SectorId; at: readonly [number, number]; reach: number; name: string; district?: string }[] = [...EXISTING_PATCHES, ...DISTRICT_PATCHES];
const MID = STREETS.map((s) => ({ ...s, ...toMetres('london', s.at[0], s.at[1]) }));
/** The baked patch a spot falls in, and nothing where no streets have been baked. */
export function patchAt(x: number, z: number): (typeof MID)[number] | undefined {
  let best: (typeof MID)[number] | undefined; let far = Infinity;
  for (const m of MID) { const d = Math.hypot(m.x - x, m.z - z); if (d < far && Math.max(Math.abs(m.x - x), Math.abs(m.z - z)) <= m.reach + 120) { far = d; best = m; } }
  return best;
}
/** Can you walk about in it yet? The rest of the map still has its pages, and says so. */
export const hasStreets = (city: City, district: string): boolean => byCity(city, { london: STREETS, new_york: [], berlin: [] }).some((s) => s.district === district);
export const isOpen = (b: Barrier): boolean => b.between.every((s) => STREETS.some((p) => p.sector === s)) && b.leads.every((d) => hasStreets('london', d));
export const middleOf = (district: string): { x: number; z: number } | undefined => MID.find((m) => m.district === district);
export const otherSide = (b: Barrier, from: SectorId): SectorId => (b.between[0] === from ? b.between[1] : b.between[0]);
export const leadsTo = (b: Barrier, into: SectorId): string => b.leads[b.between[1] === into ? 1 : 0]!;

/** The barriers to go through to get from one district to another: fewest first, and none inside one sector. */
export function wayThrough(from: string, to: string): Barrier[] | undefined {
  const [a, b] = [sectorOf(from), sectorOf(to)]; if (!a || !b) return undefined; if (a === b) return [];
  const came = new Map<SectorId, Barrier[]>([[a, []]]); const queue: SectorId[] = [a];
  while (queue.length) {
    const s = queue.shift()!;
    // Between two ways the same length, the one that comes out nearest to where you are going.
    for (const w of [...BARRIERS].filter((x) => x.between.includes(s)).sort((p, q) => Number(q.leads.includes(to)) - Number(p.leads.includes(to)) || Number(q.leads.includes(from)) - Number(p.leads.includes(from)))) { const n = otherSide(w, s); if (!came.has(n)) { came.set(n, [...came.get(s)!, w]); queue.push(n); } }
  }
  return came.get(b);
}
