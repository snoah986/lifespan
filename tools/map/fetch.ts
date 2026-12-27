/**
 * Bakes one area of the real map: `npx tsx tools/map/fetch.ts london 51.5560 -0.2796 750` (city, centre, metres each way).
 * A file name after that keeps the raw answer, and is read instead of asking again when it is there.
 * Run by a developer, never by the game. Data © OpenStreetMap contributors, ODbL: see src/world/map/README.md.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CHUNK, squareAt, toLatLon, toMetres } from '../../src/world/map/chunk';
import type { City } from '../../src/world/historyTypes';
import { bake, type OsmElement } from './osm';

const [city, lat, lon, reach, saved] = process.argv.slice(2) as [City, string, string, string, string?];
const m = toMetres(city, Number(lat), Number(lon)); const r = Number(reach);
const [a, b] = [squareAt(m.x - r, m.z - r), squareAt(m.x + r, m.z + r)];
const box = { x0: a[0] * CHUNK, x1: (b[0] + 1) * CHUNK, z0: a[1] * CHUNK, z1: (b[1] + 1) * CHUNK };
const [n, w] = toLatLon(city, box.x0, box.z0); const [s, e] = toLatLon(city, box.x1, box.z1);
const q = `[out:json][timeout:90][bbox:${s},${w},${n},${e}];(way[highway];way[building];relation[building][type=multipolygon];way[leisure];relation[leisure][type=multipolygon];way[landuse];way[natural];relation[natural=water];way[amenity=parking];);out geom;`;
let text: string;
if (saved && existsSync(saved)) text = readFileSync(saved, 'utf8');
else {
  let answer: Response | undefined;
  // Public map servers are volunteer infrastructure. Wait before retrying and make one request at a time.
  const hosts = ['overpass-api.de', 'overpass.private.coffee', 'overpass.kumi.systems'];
  for (let i = 0; i < hosts.length; i++) {
    answer = await fetch(`https://${hosts[i]}/api/interpreter`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'street-map-baker/1.0' }, body: new URLSearchParams({ data: q }) }).catch(() => undefined);
    if (answer?.ok) break;
    if (i + 1 < hosts.length) await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
  if (!answer?.ok) throw new Error(`OpenStreetMap answered ${answer?.status ?? 'nothing'}`);
  if (saved) mkdirSync(dirname(saved), { recursive: true });
  text = await answer.text();
  if (saved) writeFileSync(saved, text);
}
const squares = bake(city, (JSON.parse(text) as { elements: OsmElement[] }).elements, box);
const dir = `src/world/map/${city}`; mkdirSync(dir, { recursive: true }); let size = 0;
for (const [key, sq] of squares) { const body = JSON.stringify(sq); size += body.length; writeFileSync(`${dir}/${key}.json`, `${body}\n`); }
console.log(`${squares.size} squares, ${[...squares.values()].reduce((x, y) => x + y.buildings.length, 0)} buildings, ${Math.round(size / 1024)} KB`);
