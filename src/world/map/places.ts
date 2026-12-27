/** Stable doors for the real London map. The generated street plan remains the fallback outside baked districts. */
import type { CityPlace, DistrictPlan } from '../../contracts/city';
import { byCity } from '../countries';
import { CHUNK, type MapBuilding, type MapSquare } from './chunk';
import { middleOf } from './sectors';

export interface RealPlace extends CityPlace { wall: { x: number; z: number }; facing: number }
const hash = (s: string): number => { let n = 2166136261; for (const c of s) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return n >>> 0; };
const points = (b: MapBuilding, sq: MapSquare): { x: number; z: number }[] => Array.from({ length: b.p.length / 2 }, (_, i) => ({ x: sq.x * CHUNK + b.p[i * 2]! / 10, z: sq.z * CHUNK + b.p[i * 2 + 1]! / 10 }));
const centre = (p: readonly { x: number; z: number }[]): { x: number; z: number } => p.reduce((a, q) => ({ x: a.x + q.x / p.length, z: a.z + q.z / p.length }), { x: 0, z: 0 });

/** Assigns each existing place id to a nearby standing building; stable for every save and render. */
export function realPlaces(plan: DistrictPlan, squares: readonly MapSquare[]): RealPlace[] {
  if (!byCity(plan.city, { london: true })) return [];
  const mid = middleOf(plan.district); if (!mid) return [];
  const buildings = squares.flatMap((sq) => sq.buildings.filter((b) => b.k !== 'stadium').map((b) => ({ p: points(b, sq), b }))).filter((x) => x.p.length >= 3).map((x) => ({ ...x, c: centre(x.p) }));
  if (!buildings.length) return [];
  const used = new Set<string>();
  return plan.places.map((place, index) => {
    const ordered = buildings.map((b) => ({ b, key: `${Math.round(b.c.x)}:${Math.round(b.c.z)}`,
      score: Math.hypot(b.c.x - mid.x, b.c.z - mid.z) + ((hash(place.id) % (buildings.length + 1)) / (buildings.length + 1)) * 90 + (used.has(`${Math.round(b.c.x)}:${Math.round(b.c.z)}`) ? 120 : 0),
    })).sort((a, b) => a.score - b.score || a.key.localeCompare(b.key));
    const chosen = ordered[(index + hash(place.id) % Math.min(3, ordered.length)) % ordered.length]!.b; used.add(`${Math.round(chosen.c.x)}:${Math.round(chosen.c.z)}`);
    let wall = { x: chosen.c.x, z: chosen.c.z }; let facing = 0; let best = Infinity;
    for (let i = 0; i < chosen.p.length; i++) { const a = chosen.p[i]!, b = chosen.p[(i + 1) % chosen.p.length]!; const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }; for (const sq of squares) for (const road of sq.roads) for (let j = 0; j + 3 < road.p.length; j += 2) { const rx = sq.x * CHUNK + road.p[j]! / 10, rz = sq.z * CHUNK + road.p[j + 1]! / 10; const d = Math.hypot(rx - m.x, rz - m.z); if (d < best) { best = d; wall = m; facing = Math.atan2(m.z - chosen.c.z, m.x - chosen.c.x); } } }
    return { ...place, door: { x: wall.x, z: wall.z }, wall, facing };
  });
}
