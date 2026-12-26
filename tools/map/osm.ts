/** OpenStreetMap's answer, turned into our squares. No names of shops or businesses are kept: only streets are named. */
import { CHUNK, squareAt, squareKey, toMetres, type Line, type MapBuilding, type MapGround, type MapSquare, type RoadClass } from '../../src/world/map/chunk';
import type { City } from '../../src/world/historyTypes';
import { area, cutLine, cutRing, middle, simplify, simplifyRing, type Box, type P } from './shape';

interface Point { lat: number; lon: number }
export interface OsmElement { type: 'way' | 'relation' | 'node'; id: number; tags?: Record<string, string>; geometry?: (Point | null)[]; members?: { type: string; role: string; geometry?: (Point | null)[] }[] }

/** [class, metres across when nobody has measured it] */
const ROADS: Readonly<Record<string, readonly [RoadClass, number]>> = {
  motorway: ['trunk', 11], trunk: ['trunk', 10], primary: ['main', 10], secondary: ['main', 9], tertiary: ['street', 8], unclassified: ['street', 7], residential: ['street', 7], living_street: ['lane', 5.5],
  motorway_link: ['trunk', 6], trunk_link: ['trunk', 6], primary_link: ['main', 6], secondary_link: ['main', 6], tertiary_link: ['street', 5.5], service: ['lane', 4], pedestrian: ['path', 5], footway: ['path', 2], path: ['path', 2],
};
/**
 * What the map gets wrong for us, by its own ids. The arch is mapped as a building 134 m tall, and is drawn by
 * render/city3d/map/landmarks.ts instead; today's stadium opened in 2007.
 */
const SKIP = new Set([27784957]);
const BUILT: Readonly<Record<number, number>> = { 912489: 2007 };
/** Places rebuilt all at once, where nobody has dated the buildings one by one: anything tall there is no older than this. */
const REBUILT: readonly { city: City; at: readonly [number, number]; metres: number; taller: number; from: number; source: string }[] = [
  { city: 'london', at: [51.5585, -0.2817], metres: 800, taller: 17, from: 2008, source: 'https://en.wikipedia.org/wiki/Wembley_Park' },
];
const num = (s: string | undefined): number | undefined => { const n = Number.parseFloat(s ?? ''); return Number.isFinite(n) && n > 0 ? n : undefined; };

export function heightOf(tags: Record<string, string>, size: number): number {
  const levels = num(tags['building:levels']);
  const told = num(tags.height) ?? (levels ? levels * 3 : undefined);
  if (told) return Math.min(told, 320);
  if (/^(garage|garages|shed|kiosk|roof|carport|service)$/.test(tags.building ?? '')) return 2.6;
  if (/^(apartments|office|hotel|hospital)$/.test(tags.building ?? '')) return 15;
  return size < 25 ? 2.6 : size > 1500 ? 10 : size > 400 ? 8 : 5.6;
}
const kindOf = (tags: Record<string, string>, size: number): MapBuilding['k'] =>
  tags.building === 'stadium' ? 'stadium' : tags.shop || /^(retail|commercial|supermarket|pub)$/.test(tags.building ?? '') || /^(cafe|pub|restaurant|fast_food|bank|pharmacy)$/.test(tags.amenity ?? '') ? 'shop' : size > 400 || /^(apartments|office|hotel|hospital|industrial|warehouse)$/.test(tags.building ?? '') ? 'big' : 'home';
function groundOf(t: Record<string, string>): MapGround['k'] | undefined {
  if (t.natural === 'water' || t.waterway === 'riverbank') return 'water';
  if (/^(park|pitch|garden|golf_course|playground|recreation_ground)$/.test(t.leisure ?? '') || /^(grass|cemetery|recreation_ground|allotments|village_green|forest|meadow)$/.test(t.landuse ?? '') || /^(wood|scrub|grassland)$/.test(t.natural ?? '')) return 'grass';
  if (t.landuse === 'railway') return 'rail';
  if (t.landuse === 'residential') return 'garden';
  return t.amenity === 'parking' || /^(retail|commercial|industrial|construction)$/.test(t.landuse ?? '') ? 'paved' : undefined;
}
/** Joins the pieces of an outline end to end. */
function rings(parts: P[][]): P[][] {
  const left = parts.filter((p) => p.length > 1).map((p) => [...p]); const out: P[][] = [];
  const same = (a: P, b: P): boolean => Math.abs(a[0] - b[0]) < 0.05 && Math.abs(a[1] - b[1]) < 0.05;
  while (left.length) {
    const run = left.shift()!;
    for (let found = true; found && !same(run[0]!, run.at(-1)!);) { found = false; for (let i = 0; i < left.length; i++) { const p = left[i]!; if (same(p[0]!, run.at(-1)!)) run.push(...p.slice(1)); else if (same(p.at(-1)!, run.at(-1)!)) run.push(...[...p].reverse().slice(1)); else continue; left.splice(i, 1); found = true; break; } }
    if (run.length > 3 && same(run[0]!, run.at(-1)!)) out.push(run.slice(0, -1));
  }
  return out;
}

export function bake(city: City, elements: readonly OsmElement[], within: Box): Map<string, MapSquare> {
  const out = new Map<string, MapSquare>();
  const [a, b] = [squareAt(within.x0, within.z0), squareAt(within.x1 - 0.01, within.z1 - 0.01)];
  for (let i = a[0]; i <= b[0]; i++) for (let j = a[1]; j <= b[1]; j++) out.set(squareKey(i, j), { v: 1, x: i, z: j, roads: [], buildings: [], ground: [] });
  const flat = (p: readonly P[], s: MapSquare): Line => p.flatMap(([x, z]) => [Math.round((x - s.x * CHUNK) * 10), Math.round((z - s.z * CHUNK) * 10)]);
  const box = (s: MapSquare): Box => ({ x0: s.x * CHUNK, x1: (s.x + 1) * CHUNK, z0: s.z * CHUNK, z1: (s.z + 1) * CHUNK });
  const metres = (g: readonly (Point | null)[] | undefined): P[] => (g ?? []).flatMap((q) => { if (!q) return []; const m = toMetres(city, q.lat, q.lon); return [[m.x, m.z] as const]; });
  const touching = (p: readonly P[]): MapSquare[] => {
    const [lo, hi] = [squareAt(Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1]))), squareAt(Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1])))]; const got: MapSquare[] = [];
    for (let i = Math.max(lo[0], a[0]); i <= Math.min(hi[0], b[0]); i++) for (let j = Math.max(lo[1], a[1]); j <= Math.min(hi[1], b[1]); j++) got.push(out.get(squareKey(i, j))!);
    return got;
  };
  for (const e of [...elements].sort((p, q) => p.id - q.id)) {
    const t = e.tags ?? {}; if (SKIP.has(e.id)) continue;
    if (t.tunnel && t.tunnel !== 'no' && t.tunnel !== 'building_passage') continue;
    const road = e.type === 'way' ? ROADS[t.highway ?? ''] : undefined;
    if (road && t.area !== 'yes') {
      const line = metres(e.geometry); if (line.length < 2) continue;
      const one = t.oneway === 'yes' || t.oneway === '1' || t.junction === 'roundabout' || t.highway === 'motorway'; const lanes = num(t.lanes);
      const w = num(t.width) ?? (lanes ? Math.max(road[1] * (one ? 0.6 : 1), lanes * 3.2) : road[1] * (one && !t.highway!.endsWith('_link') ? 0.7 : 1));
      for (const s of touching(line)) for (const part of cutLine(line, box(s))) s.roads.push({ c: road[0], w: Math.round(w * 10), p: flat(simplify(part, 0.35), s), ...(t.name ? { n: t.name } : {}), ...(t.ref && t.highway !== 'service' ? { ref: t.ref.split(';')[0]! } : {}), ...(one ? { one: 1 as const } : {}), ...(t.bridge && t.bridge !== 'no' ? { bridge: 1 as const } : {}) });
      continue;
    }
    const outlines = e.type === 'relation' ? rings((e.members ?? []).filter((m) => m.role === 'outer').map((m) => metres(m.geometry))) : rings([metres(e.geometry)]);
    for (const ring of outlines) {
      const size = Math.abs(area(ring));
      if (t.building && t.building !== 'no') {
        if (size < 9) continue;
        let p = simplifyRing(ring, size > 400 ? 0.8 : 0.45); if (area(p) < 0) p = p.reverse();
        const m = middle(p); const s = out.get(squareKey(...squareAt(m[0], m[1]))); const h = heightOf(t, size);
        const zone = REBUILT.find((r) => { const c = toMetres(city, r.at[0], r.at[1]); return r.city === city && h > r.taller && Math.hypot(c.x - m[0], c.z - m[1]) < r.metres; });
        const from = num(/\d{4}/.exec(t.start_date ?? '')?.[0]) ?? BUILT[e.id] ?? zone?.from;
        if (s) s.buildings.push({ p: flat(p, s), h: Math.round(h * 10), k: kindOf(t, size), ...(from ? { from } : {}) });
      } else { const k = groundOf(t); if (k) for (const s of touching(ring)) { let p = simplifyRing(cutRing(ring, box(s)), 0.8); if (p.length < 3 || Math.abs(area(p)) < 25) continue; if (area(p) < 0) p = p.reverse(); s.ground.push({ k, p: flat(p, s) }); } }
    }
  }
  // A stand or a roof drawn as a building of its own inside a stadium is part of the stadium, which is already there.
  const grounds = elements.filter((e) => e.tags?.building === 'stadium' && !SKIP.has(e.id)).flatMap((e) => (e.type === 'relation' ? rings((e.members ?? []).filter((m) => m.role === 'outer').map((m) => metres(m.geometry))) : rings([metres(e.geometry)])));
  for (const s of out.values()) s.buildings = s.buildings.filter((b) => { if (b.k === 'stadium') return true; const p: P[] = []; for (let i = 0; i < b.p.length; i += 2) p.push([s.x * CHUNK + b.p[i]! / 10, s.z * CHUNK + b.p[i + 1]! / 10]); const m = middle(p); return !grounds.some((g) => isIn(g, m)); });
  return out;
}
const isIn = (p: readonly P[], [x, z]: P): boolean => { let on = false; p.forEach((a, i) => { const b = p[(i + 1) % p.length]!; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) on = !on; }); return on; };
