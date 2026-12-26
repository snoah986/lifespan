/** Rebuild the small playable-plan street-name list from the checked-in OpenStreetMap squares. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { COORDS } from '../../src/world/places';
import { toMetres, type MapSquare } from '../../src/world/map/chunk';

const squares = readdirSync('src/world/map/london')
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(`src/world/map/london/${f}`, 'utf8')) as MapSquare);

const closestTo = (sq: MapSquare, line: readonly number[], x: number, z: number): number => {
  let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const ax = sq.x * 250 + line[i]! / 10; const az = sq.z * 250 + line[i + 1]! / 10;
    const bx = sq.x * 250 + line[i + 2]! / 10; const bz = sq.z * 250 + line[i + 3]! / 10;
    const dx = bx - ax; const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
};

const data: Record<string, string[]> = {};
for (const [district, [lat, lon]] of Object.entries(COORDS.london)) {
  const at = toMetres('london', lat, lon); const distance = new Map<string, number>();
  for (const sq of squares) for (const road of sq.roads) {
    const name = road.n?.trim();
    if (!name || !road.p.length) continue;
    const d = closestTo(sq, road.p, at.x, at.z);
    if (d < 1_200) distance.set(name, Math.min(distance.get(name) ?? Infinity, d));
  }
  data[district] = [...distance].sort(([a, da], [b, db]) => da - db || a.localeCompare(b)).slice(0, 14).map(([name]) => name);
  if (data[district]!.length < 10) throw new Error(`${district} has only ${data[district]!.length} named OSM streets within 1.2 km`);
}

writeFileSync('src/world/map/londonRoadNames.ts', `/** Nearby street names copied from the checked-in OpenStreetMap map squares (ODbL; see src/world/map/README.md). */\nexport const LONDON_DISTRICT_ROAD_NAMES: Readonly<Record<string, readonly string[]>> = ${JSON.stringify(data, null, 2)};\n`);
console.log(`Wrote named streets for ${Object.keys(data).length} London districts.`);
