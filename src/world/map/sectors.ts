/**
 * London in six loadable pieces. Only one is ever in memory. You change pieces on an A-road or a Thames crossing, behind
 * a loading screen; every other street at the edge is closed. Pure: positions, names and who joins to whom.
 */
import type { City } from '../historyTypes';
import { byCity } from '../countries';
import { toMetres } from './chunk';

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
  { id: 'a406_staples', road: 'A406', name: 'North Circular Road', between: ['west', 'north'], at: [51.568872, -0.240962], heading: 54, leads: ['Wembley', 'Finchley'] },
  { id: 'a40_westway', road: 'A40', name: 'Westway', between: ['west', 'central'], at: [51.514849, -0.230708], heading: 95, leads: ['Ealing', 'Kensington'] },
  { id: 'a4_hammersmith', road: 'A4', name: 'Great West Road', between: ['west', 'central'], at: [51.491275, -0.239530], heading: 90, leads: ['Ealing', 'Chelsea'] },
  { id: 'a205_kew', road: 'A205', name: 'Kew Bridge', between: ['west', 'outer_south'], at: [51.486801, -0.287451], heading: 185, leads: ['Ealing', 'Richmond'] },
  { id: 'a41_finchley', road: 'A41', name: 'Finchley Road', between: ['north', 'central'], at: [51.537928, -0.176131], heading: 165, leads: ['Hampstead', 'Kensington'] },
  { id: 'a406_lea', road: 'A406', name: 'North Circular Road, Lea Valley', between: ['north', 'east'], at: [51.612824, -0.040517], heading: 95, leads: ['Tottenham', 'Walthamstow'] },
  { id: 'a3211_thames', road: 'A3211', name: 'Upper Thames Street', between: ['central', 'east'], at: [51.511143, -0.096849], heading: 95, leads: ['Chelsea', 'Stepney'] },
  { id: 'a3220_battersea', road: 'A3220', name: 'Battersea Bridge', between: ['central', 'inner_south'], at: [51.481155, -0.172544], heading: 170, leads: ['Chelsea', 'Battersea'] },
  { id: 'a306_hammersmith', road: 'A306', name: 'Hammersmith Bridge', between: ['central', 'outer_south'], at: [51.487242, -0.231395], heading: 200, leads: ['Kensington', 'Barnes'] },
  { id: 'a100_tower', road: 'A100', name: 'Tower Bridge', between: ['east', 'inner_south'], at: [51.505494, -0.075378], heading: 175, leads: ['Stepney', 'Bermondsey'] },
  { id: 'a102_blackwall', road: 'A102', name: 'Blackwall Tunnel', between: ['east', 'outer_south'], at: [51.500639, 0.001925], heading: 160, leads: ['Poplar', 'Blackheath'] },
  { id: 'a23_brixton', road: 'A23', name: 'Brixton Hill', between: ['inner_south', 'outer_south'], at: [51.447878, -0.124198], heading: 195, leads: ['Brixton', 'Streatham'] },
  { id: 'a20_lewisham', road: 'A20', name: 'Lewisham Way', between: ['inner_south', 'outer_south'], at: [51.468146, -0.024747], heading: 130, leads: ['Deptford', 'Lewisham'] },
];

/** The circles of London that have been baked, and the sector each is in. A spot belongs to whichever middle is nearest. */
export const STREETS: readonly { sector: SectorId; at: readonly [number, number]; reach: number; name: string; district?: string; barrier?: string }[] = [
  { sector: 'west', at: [51.555, -0.296], reach: 1000, name: 'Wembley', district: 'Wembley' },
  { sector: 'west', at: [51.513, -0.305], reach: 1000, name: 'Ealing Broadway', district: 'Ealing' },
  { sector: 'west', at: [51.5355, -0.293], reach: 1100, name: 'Hanger Lane' },
  { sector: 'west', at: [51.561, -0.254], reach: 1100, name: 'Neasden' },
  { sector: 'north', at: [51.575, -0.226], reach: 1100, name: 'Staples Corner', barrier: 'a406_staples' },
  { sector: 'north', at: [51.587, -0.201], reach: 1100, name: 'Henlys Corner' },
  { sector: 'north', at: [51.6, -0.19], reach: 1000, name: 'Finchley', district: 'Finchley' },
  { sector: 'north', at: [51.6, -0.068], reach: 1000, name: 'Tottenham', district: 'Tottenham' },
  { sector: 'north', at: [51.597, -0.11], reach: 1000, name: 'Wood Green', district: 'Wood Green' },
  { sector: 'north', at: [51.556, -0.178], reach: 1000, name: 'Hampstead', district: 'Hampstead' },
  { sector: 'north', at: [51.571, -0.147], reach: 1000, name: 'Highgate', district: 'Highgate' },
  { sector: 'east', at: [51.584, -0.02], reach: 1000, name: 'Walthamstow', district: 'Walthamstow' },
  { sector: 'east', at: [51.545, -0.055], reach: 1000, name: 'Hackney', district: 'Hackney' },
  { sector: 'east', at: [51.527, -0.055], reach: 1000, name: 'Bethnal Green', district: 'Bethnal Green' },
  { sector: 'east', at: [51.517, -0.046], reach: 1000, name: 'Stepney', district: 'Stepney' },
  { sector: 'east', at: [51.508, -0.017], reach: 1000, name: 'Poplar', district: 'Poplar' },
  { sector: 'central', at: [51.499, -0.193], reach: 1000, name: 'Kensington', district: 'Kensington' },
  { sector: 'central', at: [51.487, -0.168], reach: 1000, name: 'Chelsea', district: 'Chelsea' },
  { sector: 'inner_south', at: [51.47, -0.17], reach: 1000, name: 'Battersea', district: 'Battersea' },
  { sector: 'inner_south', at: [51.461, -0.115], reach: 1000, name: 'Brixton', district: 'Brixton' },
  { sector: 'inner_south', at: [51.488, -0.093], reach: 1000, name: 'Walworth', district: 'Walworth' },
  { sector: 'inner_south', at: [51.474, -0.093], reach: 1000, name: 'Camberwell', district: 'Camberwell' },
  { sector: 'inner_south', at: [51.474, -0.069], reach: 1000, name: 'Peckham', district: 'Peckham' },
  { sector: 'inner_south', at: [51.498, -0.064], reach: 1000, name: 'Bermondsey', district: 'Bermondsey' },
  { sector: 'inner_south', at: [51.478, -0.026], reach: 1000, name: 'Deptford', district: 'Deptford' },
  { sector: 'outer_south', at: [51.472, -0.245], reach: 1000, name: 'Barnes', district: 'Barnes' },
  { sector: 'outer_south', at: [51.461, -0.303], reach: 1000, name: 'Richmond', district: 'Richmond' },
  { sector: 'outer_south', at: [51.428, -0.131], reach: 1000, name: 'Streatham', district: 'Streatham' },
  { sector: 'outer_south', at: [51.445, -0.085], reach: 1000, name: 'Dulwich', district: 'Dulwich' },
  { sector: 'outer_south', at: [51.372, -0.1], reach: 1000, name: 'Croydon', district: 'Croydon' },
  { sector: 'outer_south', at: [51.445, -0.02], reach: 1000, name: 'Catford', district: 'Catford' },
  { sector: 'outer_south', at: [51.461, -0.01], reach: 1000, name: 'Lewisham', district: 'Lewisham' },
  { sector: 'outer_south', at: [51.466, 0.009], reach: 1000, name: 'Blackheath', district: 'Blackheath' },
  { sector: 'outer_south', at: [51.451, 0.052], reach: 1000, name: 'Eltham', district: 'Eltham' },
  { sector: 'west', at: [51.5163, -0.231], reach: 700, name: 'A40 Westway', barrier: 'a40_westway' },
  { sector: 'west', at: [51.4906, -0.2395], reach: 700, name: 'A4 Great West Road', barrier: 'a4_hammersmith' },
  { sector: 'west', at: [51.4868, -0.2875], reach: 700, name: 'A205 Kew Bridge', barrier: 'a205_kew' },
  { sector: 'north', at: [51.537928, -0.176131], reach: 700, name: 'A41 Finchley Road', barrier: 'a41_finchley' },
  { sector: 'north', at: [51.6128, -0.0405], reach: 700, name: 'A406 Lea Valley', barrier: 'a406_lea' },
  { sector: 'central', at: [51.5108, -0.098], reach: 700, name: 'A3211 Upper Thames Street', barrier: 'a3211_thames' },
  { sector: 'central', at: [51.4811, -0.1727], reach: 700, name: 'Battersea Bridge', barrier: 'a3220_battersea' },
  { sector: 'central', at: [51.4882, -0.2306], reach: 700, name: 'Hammersmith Bridge', barrier: 'a306_hammersmith' },
  { sector: 'east', at: [51.5055, -0.0754], reach: 700, name: 'Tower Bridge', barrier: 'a100_tower' },
  { sector: 'east', at: [51.5035, 0.002], reach: 700, name: 'Blackwall Tunnel', barrier: 'a102_blackwall' },
  { sector: 'inner_south', at: [51.4478, -0.1235], reach: 700, name: 'A23 Brixton Hill', barrier: 'a23_brixton' },
  { sector: 'inner_south', at: [51.4685, -0.0245], reach: 700, name: 'A20 Lewisham Way', barrier: 'a20_lewisham' },
];
const MID = STREETS.map((s) => ({ ...s, ...toMetres('london', s.at[0], s.at[1]) }));
/** The baked patch a spot falls in, and nothing where no streets have been baked. */
export function patchAt(x: number, z: number): (typeof MID)[number] | undefined {
  let best: (typeof MID)[number] | undefined; let far = Infinity;
  for (const m of MID) { const d = Math.hypot(m.x - x, m.z - z); if (d < far && Math.max(Math.abs(m.x - x), Math.abs(m.z - z)) <= m.reach + 120) { far = d; best = m; } }
  return best;
}
/** Can you walk about in it yet? The rest of the map still has its pages, and says so. */
export const hasStreets = (city: City, district: string): boolean => byCity(city, { london: STREETS.some((s) => s.district === district) });
export const isOpen = (b: Barrier): boolean => b.between.every((s) => STREETS.some((p) => p.sector === s)) && b.leads.every((d) => hasStreets('london', d)) && STREETS.some((p) => p.barrier === b.id);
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
