/** Stable doors for the real London map. The generated street plan remains the fallback outside baked districts. */
import type { CityPlace, DistrictPlan } from '../../contracts/city';
import { byCity } from '../countries';
import { CHUNK, type MapBuilding, type MapSquare } from './chunk';
import { middleOf } from './sectors';

export interface RealPlace extends CityPlace { wall: { x: number; z: number }; facing: number; entrance: 'door' | 'ground' }
const hash = (s: string): number => { let n = 2166136261; for (const c of s) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return n >>> 0; };
const points = (b: MapBuilding, sq: MapSquare): { x: number; z: number }[] => Array.from({ length: b.p.length / 2 }, (_, i) => ({ x: sq.x * CHUNK + b.p[i * 2]! / 10, z: sq.z * CHUNK + b.p[i * 2 + 1]! / 10 }));
const centre = (p: readonly { x: number; z: number }[]): { x: number; z: number } => p.reduce((a, q) => ({ x: a.x + q.x / p.length, z: a.z + q.z / p.length }), { x: 0, z: 0 });
const groundPoints = (g: MapSquare['ground'][number], sq: MapSquare): { x: number; z: number }[] => Array.from({ length: g.p.length / 2 }, (_, i) => ({ x: sq.x * CHUNK + g.p[i * 2]! / 10, z: sq.z * CHUNK + g.p[i * 2 + 1]! / 10 }));
const linePoints = (line: number[], sq: MapSquare): { x: number; z: number }[] => Array.from({ length: line.length / 2 }, (_, i) => ({ x: sq.x * CHUNK + line[i * 2]! / 10, z: sq.z * CHUNK + line[i * 2 + 1]! / 10 }));
const distanceToSegment = (p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }): number => { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t); };
const preferredBuilding = (kind: CityPlace['kind'], category: MapBuilding['k']): boolean => kind === 'home' ? category === 'home' : kind === 'shop' || kind === 'cafe' || kind === 'pub' ? category === 'shop' : category === 'big';

interface RoadSegment { a: { x: number; z: number }; b: { x: number; z: number } }
const ROAD_CELL = 64;
const cell = (x: number, z: number): string => `${Math.floor(x / ROAD_CELL)}:${Math.floor(z / ROAD_CELL)}`;

/** Index street segments once; park edges must not sort every road segment for every vertex. */
function roadIndex(roads: readonly RoadSegment[]): (p: { x: number; z: number }) => { road?: RoadSegment; distance: number } {
  const grid = new Map<string, RoadSegment[]>();
  for (const road of roads) {
    const x0 = Math.floor(Math.min(road.a.x, road.b.x) / ROAD_CELL), x1 = Math.floor(Math.max(road.a.x, road.b.x) / ROAD_CELL);
    const z0 = Math.floor(Math.min(road.a.z, road.b.z) / ROAD_CELL), z1 = Math.floor(Math.max(road.a.z, road.b.z) / ROAD_CELL);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const key = `${x}:${z}`, bucket = grid.get(key) ?? [];
      bucket.push(road); grid.set(key, bucket);
    }
  }
  return (p) => {
    const x = Math.floor(p.x / ROAD_CELL), z = Math.floor(p.z / ROAD_CELL);
    let best: RoadSegment | undefined, far = Infinity;
    const seen = new Set<RoadSegment>();
    // The 3-by-3 cell neighbourhood covers the normal case. Search wider only at parks well away from roads.
    for (let radius = 0; radius <= 5; radius++) {
      for (let dx = -radius; dx <= radius; dx++) for (let dz = -radius; dz <= radius; dz++) {
        if (radius > 0 && Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        for (const segment of grid.get(`${x + dx}:${z + dz}`) ?? []) {
          if (seen.has(segment)) continue;
          seen.add(segment);
          const distance = distanceToSegment(p, segment.a, segment.b);
          if (distance < far) { far = distance; best = segment; }
        }
      }
      // A nearest road can only be confirmed once it is closer than every unsearched cell.
      // Points near a cell edge therefore search farther than points near its centre.
      const outsideDistance = Math.min(
        p.x - (x - radius) * ROAD_CELL,
        (x + radius + 1) * ROAD_CELL - p.x,
        p.z - (z - radius) * ROAD_CELL,
        (z + radius + 1) * ROAD_CELL - p.z,
      );
      if (best && far <= outsideDistance) return { road: best, distance: far };
    }
    // No safe lower bound was found inside the local window; finish the exact search.
    for (const segment of roads) {
      if (seen.has(segment)) continue;
      const distance = distanceToSegment(p, segment.a, segment.b);
      if (distance < far) { far = distance; best = segment; }
    }
    return { road: best, distance: far };
  };
}

/** Assigns indoor places to suitable building fronts and green places to a nearby accessible ground edge. Stable for every save and render. */
export function realPlaces(plan: DistrictPlan, squares: readonly MapSquare[]): RealPlace[] {
  if (!byCity(plan.city, { london: true })) return [];
  const mid = middleOf(plan.district); if (!mid) return [];
  const buildings = squares.flatMap((sq) => sq.buildings.filter((b) => b.k !== 'stadium').map((b) => ({ p: points(b, sq), b }))).filter((x) => x.p.length >= 3).map((x) => ({ ...x, c: centre(x.p) }));
  const roads = squares.flatMap((sq) => sq.roads.flatMap((road) => { const p = linePoints(road.p, sq); return p.slice(1).map((b, i) => ({ a: p[i]!, b })); }));
  const nearestRoad = roadIndex(roads);
  const ground = squares.flatMap((sq) => sq.ground.filter((g) => g.k === 'grass' || g.k === 'garden').map((g) => ({ g, p: groundPoints(g, sq) }))).filter((x) => x.p.length >= 3).map((x) => ({ ...x, c: centre(x.p) }));
  if (!buildings.length && !ground.length) return [];
  const usedBuildings = new Set<string>(), usedGround = new Set<string>();
  return plan.places.map((place, index) => {
    const groundKind = place.kind === 'allotment' ? 'garden' : place.kind === 'park' || place.kind === 'pitch' ? 'grass' : undefined;
    if (groundKind) {
      const areas = ground.filter((x) => x.g.k === groundKind).flatMap((area) => area.p.map((a, i) => {
        const b = area.p[(i + 1) % area.p.length]!, edge = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        const nearest = nearestRoad(edge);
        const key = `${Math.round(area.c.x)}:${Math.round(area.c.z)}`;
        return { area, edge,
          facing: nearest.road ? Math.atan2((nearest.road.a.z + nearest.road.b.z) / 2 - edge.z, (nearest.road.a.x + nearest.road.b.x) / 2 - edge.x) : Math.atan2(edge.z - area.c.z, edge.x - area.c.x),
          key, roadDistance: nearest.distance,
          score: Math.hypot(edge.x - mid.x, edge.z - mid.z) + nearest.distance * 5 + (usedGround.has(key) ? 180 : 0) + (hash(place.id) % 29),
        };
      })).sort((a, b) => a.score - b.score || a.key.localeCompare(b.key));
      const chosen = areas[0];
      if (chosen && chosen.roadDistance < 55) { usedGround.add(chosen.key); const spot = chosen.edge; return { ...place, door: spot, wall: spot, facing: chosen.facing, entrance: 'ground' as const }; }
    }
    const matching = buildings.filter((b) => preferredBuilding(place.kind, b.b.k)); const candidates = matching.length ? matching : buildings;
    if (!candidates.length) { const p = mid; return { ...place, door: p, wall: p, facing: 0, entrance: 'ground' as const }; }
    const ordered = candidates.map((b) => ({ b, key: `${Math.round(b.c.x)}:${Math.round(b.c.z)}`,
      score: Math.hypot(b.c.x - mid.x, b.c.z - mid.z) + ((hash(place.id) % (candidates.length + 1)) / (candidates.length + 1)) * 90 + (usedBuildings.has(`${Math.round(b.c.x)}:${Math.round(b.c.z)}`) ? 120 : 0),
    })).sort((a, b) => a.score - b.score || a.key.localeCompare(b.key));
    const chosen = ordered[(index + hash(place.id) % Math.min(3, ordered.length)) % ordered.length]!.b; usedBuildings.add(`${Math.round(chosen.c.x)}:${Math.round(chosen.c.z)}`);
    let wall = { x: chosen.c.x, z: chosen.c.z }; let facing = 0; let best = Infinity;
    for (let i = 0; i < chosen.p.length; i++) {
      const a = chosen.p[i]!, b = chosen.p[(i + 1) % chosen.p.length]!, m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const nearest = nearestRoad(m);
      if (nearest.road && nearest.distance < best) {
        best = nearest.distance;
        wall = m;
        const road = nearest.road;
        const roadPoint = { x: (road.a.x + road.b.x) / 2, z: (road.a.z + road.b.z) / 2 };
        facing = Math.atan2(roadPoint.z - m.z, roadPoint.x - m.x);
      }
    }
    return { ...place, door: { x: wall.x, z: wall.z }, wall, facing, entrance: 'door' as const };
  });
}
