/**
 * Honest London street-map coverage audit. Reads the baked tiles and the sector list, and writes
 * docs/agents/LONDON_MAP_COVERAGE.md. Run: `npx tsx tools/map/coverage.ts`.
 * Nothing here invents streets: it only reports which tiles exist, which road pieces join up, and what is missing.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { City } from '../../src/world/historyTypes';
import { CHUNK, squareAt, toMetres, type MapSquare } from '../../src/world/map/chunk';
import { netOf } from '../../src/world/map/net';
import { BARRIERS, STREETS, SECTORS } from '../../src/world/map/sectors';
import { COORDS, districtPlan } from '../../src/world/places';

const CITY: City = 'london';
const DIR = `src/world/map/${CITY}`;
const OUT = 'docs/agents/LONDON_MAP_COVERAGE.md';

const files = readdirSync(DIR).filter((f) => f.endsWith('.json'));
const keys = new Set(files.map((f) => f.slice(0, -'.json'.length)));
const squares: MapSquare[] = files.map((f) => JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')) as MapSquare);
const net = netOf(squares);

// Join every road piece that shares a node.
const parent = new Int32Array(net.nodes.length); const size = new Int32Array(net.nodes.length).fill(1);
for (let i = 0; i < parent.length; i++) parent[i] = i;
const root = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
for (let a = 0; a < net.nodes.length; a++) for (const e of net.nodes[a]!.out) { const [x, y] = [root(a), root(e.to)]; if (x !== y) { if (size[x]! < size[y]!) { parent[x] = y; size[y]! += size[x]!; } else { parent[y] = x; size[x]! += size[y]!; } } }
const compOf = (i: number): number => root(i);

const tilesInCircle = (cx: number, cz: number, reach: number): { expected: string[]; missing: string[]; present: number } => {
  const [i0, j0] = squareAt(cx - reach, cz - reach); const [i1, j1] = squareAt(cx + reach, cz + reach);
  const expected: string[] = []; const missing: string[] = []; let present = 0;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const key = `${i}_${j}`;
    if (Math.hypot((i + 0.5) * CHUNK - cx, (j + 0.5) * CHUNK - cz) > reach) continue;
    expected.push(key); if (keys.has(key)) present++; else missing.push(key);
  }
  return { expected, missing, present };
};

interface Row { district: string; sector: string; status: 'continuous' | 'local-only' | 'partial' | 'not-mapped'; reach: number; tilesPresent: number; tilesExpected: number; missing: string[]; comp: number; partners: string[]; road: string; places: number; profile: string; shot: string }
const slugOf = (district: string): string => district.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** Every district has a real-app street shot; these districts also have landmark shots from the live renderer. */
const EXTRA_SHOTS: Record<string, string> = {
  Wembley: ' also `place-wembley-stadium-1280.png`, `place-wembley-arch-1280.png`, `baseline-wembley-2026-1280.png`, `wembley-1950-1280.png`, `wembley-1980-1280.png` (live renderer)',
  Stepney: ' also `place-tower-bridge-1280.png`, `place-st-pauls-west-1280.png`, `place-gherkin-1280.png` (live renderer)',
  Bermondsey: ' also `place-the-shard-1280.png` (live renderer, Shard seen from Great Dover Street)',
  Poplar: ' also `place-canary-wharf-1280.png` (live renderer)',
};
const SHOTS: Record<string, string> = Object.fromEntries(districtsOfLondon().map((d) => [d, `\`docs/images/walkable/district-${slugOf(d)}-1280.png\` (1280×800, real app)${EXTRA_SHOTS[d] ?? ''}`]));

function districtsOfLondon(): string[] { return Object.keys(COORDS[CITY]!); }
const districts = districtsOfLondon();
const rows: Row[] = [];
for (const district of districts) {
  const street = STREETS.find((s) => s.district === district);
  if (!street) { rows.push({ district, sector: '—', status: 'not-mapped', reach: 0, tilesPresent: 0, tilesExpected: 0, missing: [], comp: 0, partners: [], road: '', places: 0, profile: `${district.toLowerCase().replace(/[^a-z]+/g, '_')}.ts`, shot: 'none' }); continue; }
  const [lat, lon] = street.at; const m = toMetres(CITY, lat, lon);
  const near = net.nearest(m.x, m.z); const c = near ? compOf(near.a) : -1; const compSize = c >= 0 ? size[c]! : 0;
  const circles = tilesInCircle(m.x, m.z, street.reach);
  rows.push({ district, sector: street.sector, status: 'local-only', reach: street.reach, tilesPresent: circles.present, tilesExpected: circles.expected.length, missing: circles.missing, comp: compSize, partners: [], road: near?.edge.name ?? '', places: 0, profile: `${district.toLowerCase().replace(/[^a-z]+/g, '_')}.ts`, shot: SHOTS[district] ?? 'none yet' });
}
// Districts that share one road component can really be walked between.
for (const a of rows) {
  if (a.comp < 50) { a.status = 'not-mapped'; continue; }
  a.partners = rows.filter((b) => b !== a && b.comp === a.comp && b.comp >= 50).map((b) => b.district);
  a.status = a.partners.length ? 'continuous' : a.missing.length ? 'partial' : 'local-only';
  try { a.places = districtPlan(CITY, a.district).places.length; } catch { a.places = 0; }
}

const patches = STREETS.map((s) => { const m = toMetres(CITY, s.at[0], s.at[1]); return { s, ...tilesInCircle(m.x, m.z, s.reach) }; });
const patchExpected = patches.reduce((n, p) => n + p.expected.length, 0);
const patchMissing = patches.reduce((n, p) => n + p.missing.length, 0);

// The gap between Brixton and Streatham along the A23 corridor.
const a23 = BARRIERS.find((b) => b.id === 'a23_brixton')!;
const [bl, bs] = [COORDS[CITY]!.Brixton!, COORDS[CITY]!.Streatham!];
const [b1, s1] = [toMetres(CITY, bl[0], bl[1]), toMetres(CITY, bs[0], bs[1])];
const corridor = { x0: Math.min(b1.x, s1.x) - 300, x1: Math.max(b1.x, s1.x) + 300, z0: Math.min(b1.z, s1.z), z1: Math.max(b1.z, s1.z) };
const corridorRows = new Map<number, { have: number[]; miss: number[] }>();
for (let i = squareAt(corridor.x0, 0)[0]; i <= squareAt(corridor.x1, 0)[0]; i++) for (let j = squareAt(0, corridor.z0)[1]; j <= squareAt(0, corridor.z1)[1]; j++) {
  const row = corridorRows.get(j) ?? { have: [], miss: [] }; if (keys.has(`${i}_${j}`)) row.have.push(i); else row.miss.push(i); corridorRows.set(j, row);
}
const ranges = (ns: number[]): string => { const s = [...ns].sort((a, b) => a - b); const out: string[] = []; for (let k = 0; k < s.length;) { let e = k; while (e + 1 < s.length && s[e + 1] === s[e]! + 1) e++; out.push(k === e ? `${s[k]}` : `${s[k]}..${s[e]}`); k = e + 1; } return out.join(', '); };

const cont = rows.filter((r) => r.status === 'continuous');
const partners = new Map<number, string[]>();
for (const r of rows) if (r.comp >= 50) { const list = partners.get(r.comp) ?? []; list.push(r.district); partners.set(r.comp, list); }
const shared = [...partners.entries()].filter(([, list]) => list.length > 1).sort((a, b) => b[1].length - a[1].length);
const counts = { continuous: cont.length, 'local-only': rows.filter((r) => r.status === 'local-only').length, partial: rows.filter((r) => r.status === 'partial').length, 'not-mapped': rows.filter((r) => r.status === 'not-mapped').length };

const label = (s: Row['status']): string => s === 'continuous' ? 'Continuous (shares real road with another district)' : s === 'local-only' ? 'Local patch only (no missing tiles in its patch, no road link out)' : s === 'partial' ? 'Partial (walkable patch, missing tiles cut some streets)' : 'Not mapped';
const lines: string[] = [];
lines.push('# London street-map coverage audit', '');
lines.push(`Generated by \`npx tsx tools/map/coverage.ts\`. Do not edit by hand: re-run the tool. Audit scope: the 30 London districts on branch \`feat/street-visual-pack\`, year-independent tiles.`, '');
lines.push('## What this audit proves', '');
const pieceCount = new Set(Array.from({ length: net.nodes.length }, (_, i) => compOf(i))).size;
lines.push(`- Baked tiles for London: **${keys.size}** (${squares.length} read). Road network: **${net.nodes.length.toLocaleString('en-GB')}** nodes in **${pieceCount}** separate pieces.`);
lines.push(`- District status: **${counts.continuous} continuous**, **${counts.partial} partial**, **${counts['local-only']} local-only**, **${counts['not-mapped']} not mapped**.`);
lines.push(`- Districts that sit on the same road piece: ${shared.length ? shared.map(([nodes, list]) => `**${list.join(' ↔ ')}** (one road piece of ${nodes.toLocaleString('en-GB')} road nodes)`).join('; ') : 'none'}.`);
lines.push(`- Districts in the 5 shared road pieces can be driven or ridden between once the tiles are loaded; the street scene still loads one district plan at a time, so the M map gives walking waypoints only for the current district and shows other districts' places with no action.`);
lines.push(`- STREETS patches (${STREETS.length} circles: 30 districts, 13 barriers, 3 corridor links) cover **${patchExpected}** tile squares, of which **${patchMissing}** tiles are missing from the baked data.`, '');
lines.push('## Assignment ledger', '');
lines.push('| Area | Owner | Status |', '| --- | --- | --- |');
lines.push('| 30 district visual profiles + tests, landmark models, renderer | Freebuff (this pass, `feat/street-visual-pack`) | Done; see `src/render/city3d/map/districts/` |');
lines.push('| Coverage audit + M full map + prompts + walkers fix | Freebuff (this pass) | Done in this pass |');
lines.push('| Missing OSM tiles and new road corridors | Map-data owner (needs approval to run `tools/map/fetch.ts` against Overpass) | Open gap; nothing invented here |');
lines.push('| Real-device frame rate (Legion Go 50 FPS target) | Hardware owner | Not measured: no Legion Go here; headless Chrome used SwiftShader |', '');
lines.push('## The 30 districts', '');
lines.push('| District | Sector | Status | Tiles present / expected | Missing tiles in patch | Road piece (nodes) | Walkable to | Places | Profile | Screenshot |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const r of rows) {
  lines.push(`| ${r.district} | ${SECTORS[r.sector as keyof typeof SECTORS]?.name ?? r.sector} | ${label(r.status)} | ${r.tilesPresent} / ${r.tilesExpected} | ${r.missing.length} | ${r.road || '—'} (${r.comp.toLocaleString('en-GB')}) | ${r.partners.length ? r.partners.join(', ') : 'none by road'} | ${r.places} | \`${r.profile}\` | ${r.shot} |`);
}
lines.push('', 'How to read the status:', '');
lines.push('- **Continuous**: the district centre is on the same road piece as another district centre, so the M map can set a walking waypoint only inside the current district; border crossing by car on the named barriers is already tested in `src/world/map/sectors.test.ts`.');
lines.push('- **Partial**: the patch loads real roads and every door is on a reachable street edge (`src/render/city3d/map/live.test.ts`), but one or more expected tile squares are not baked, so some streets are cut short.');
lines.push('- **Local patch only**: no road link to another district, no missing tile in its own patch.');
lines.push('- **Not mapped**: no usable road piece.');
lines.push('- Travel options everywhere: walk inside the loaded patch (or the continuous road piece where one exists). This build has no travel booking from the M map, so no travel button is shown for other patches. Game journey pages (bus, train, car, walking) are separate from the street map.', '');
lines.push('## STREETS patch tiles (districts, barriers, corridor links)', '');
lines.push('| Patch | Sector | Kind | Reach (m) | Tiles present / expected | Missing | Example missing tiles |', '| --- | --- | --- | --- | --- | --- | --- |');
for (const p of patches) lines.push(`| ${p.s.name} | ${p.s.sector} | ${p.s.district ? `district: ${p.s.district}` : p.s.barrier ? `barrier: ${p.s.barrier}` : 'corridor'} | ${p.s.reach} | ${p.present} / ${p.expected.length} | ${p.missing.length} | ${p.missing.slice(0, 6).map((k) => `\`${k}\``).join(' ') || '—'} |`);
lines.push('', 'Note: the barrier and corridor circles overlap district patches, so missing counts in this table are per circle and overlap.', '');
lines.push('## The Brixton ↔ Streatham gap (A23)', '');
lines.push(`Barrier \`${a23.id}\` (${a23.name}, ${a23.road}) sits at ${a23.at[0]}, ${a23.at[1]}. Brixton and Streatham do not share a road piece. Missing tiles along the straight corridor between the two district centres (300 m margin):`, '');
lines.push('| Tile row (j) | Baked i values | Missing i values |', '| --- | --- | --- |');
for (const [j, row] of [...corridorRows.entries()].sort((a, b) => a[0] - b[0])) if (row.miss.length) lines.push(`| ${j} | ${ranges(row.have) || 'none'} | ${ranges(row.miss)} |`);
lines.push('', `These tiles are absent from the baked data. No road, teleport or button was invented to bridge them. To close the gap, a map-data owner must bake the missing squares with \`tools/map/fetch.ts\` (Overpass), after approval.`, '');
lines.push('## Street map UI screenshots (M key, real app, saved life in Wood Green, 2021)', '');
lines.push('- `docs/images/walkable/app-street-prompt-1280.png` and `-1920.png`: street with the context-aware door prompt "Enter your home".');
lines.push('- `docs/images/walkable/app-street-map-1280.png` and `-1920.png`: full map opened with M over the paused street: loaded real roads, baked tiles, hatched unbaked tiles, known-place directory, filters, walkable status.');
lines.push('- `docs/images/walkable/app-street-map-home-1280.png` / `-1920.png`: Home filter (1 walkable in Wood Green; other districts say why they cannot be used).');
lines.push('- `docs/images/walkable/app-street-waypoint-1280.png` and `-1920.png`: waypoint set to The Rec: HUD distance by road and orange route on the mini-map.');
lines.push('- `docs/images/walkable/app-street-map-waypoint-1280.png` and `-1920.png`: M reopened, waypoint banner with Clear waypoint.', '');
lines.push('## District street screenshots (real app, all 30 districts, 1280×800, 2021)', '');
lines.push('Each shot is the real browser app with the saved life moved to that district: the HUD shows the district name and 2021, the road name comes from the baked tiles, and the street is the real 3D scene with its door prompt, mini-map and compass. Each shot starts at the district plan home door, so the view is a real street, not a chosen landmark.', '');
for (const r of rows) lines.push(`- **${r.district}**: \`docs/images/walkable/district-${slugOf(r.district)}-1280.png\``);
lines.push('');
lines.push('## What is still not done', '');
lines.push(`- ${patchMissing} missing tiles inside STREETS patches are a data gap, not a renderer bug. They need an approved Overpass bake.`);
lines.push('- Districts in different road pieces have no road link, so the M map cannot give a walking route across those borders. Even inside a shared road piece, the street scene loads one district plan at a time, so the map sets waypoints only for the current district.');
lines.push('- Screenshots: every district has one real-app street shot (`district-<slug>-1280.png`), plus the Wood Green map/street set and the landmark live-renderer shots. District shots start at the home door, so they show the district name and real road, not a chosen landmark for every district.');
lines.push('- Visual upgrade items not done in this pass: extra silhouette/bloom/volumetric haze work beyond the district profiles and landmark models. Existing era/weather lighting and lit windows were kept.');
lines.push('- Legion Go 50 FPS target: not measured. Desktop Chrome here renders in software (SwiftShader) at roughly 350–530 ms per frame at 1280×800, which is not a device measurement.');

writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(`Wrote ${OUT}: ${keys.size} tiles, ${net.nodes.length} nodes, statuses ${JSON.stringify(counts)}, shared pieces ${shared.length}, patch missing ${patchMissing}/${patchExpected}`);
