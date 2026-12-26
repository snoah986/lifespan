/**
 * Draws src/data/countryShapes.ts from Natural Earth's admin-1 map (public domain, naturalearthdata.com).
 * Run in an empty folder: npm i topojson-server@3.0.1 topojson-client@3.1.0 topojson-simplify@3.0.3, put
 * ne_10m_admin_1_states_provinces.geojson beside it, then: node countryShapes.cjs <geojson> <out.ts>
 */
const fs = require('fs');
const { createRequire } = require('module');
const need = createRequire(process.cwd() + '/');
const { topology } = need('topojson-server'); const { merge, neighbors } = need('topojson-client'); const { presimplify, simplify } = need('topojson-simplify');
const [, , from, to] = process.argv;
const all = JSON.parse(fs.readFileSync(from, 'utf8')).features;
const US = { northeast: 'Pennsylvania,New York,Vermont,New Hampshire,Maine,New Jersey,Connecticut,Rhode Island,Massachusetts', lakes: 'Ohio,Michigan,Indiana,Illinois,Wisconsin', south: 'Virginia,West Virginia,North Carolina,South Carolina,Georgia,Alabama,Mississippi,Tennessee,Kentucky,Arkansas,Louisiana,District of Columbia,Maryland,Delaware', florida: 'Florida', plains: 'North Dakota,South Dakota,Nebraska,Kansas,Iowa,Missouri,Minnesota', texas: 'Texas,Oklahoma', mountains: 'Montana,Idaho,Wyoming,Colorado,Utah,Nevada,Arizona,New Mexico', california: 'California', northwest: 'Washington,Oregon' };
const DE = { north: 'Schleswig-Holstein,Hamburg,Niedersachsen,Bremen', ruhr: 'Nordrhein-Westfalen', rhine: 'Hessen,Rheinland-Pfalz,Saarland', south_west: 'Baden-Württemberg', bavaria: 'Bayern', berlin: 'Berlin', north_east: 'Brandenburg,Mecklenburg-Vorpommern', saxony: 'Sachsen,Sachsen-Anhalt,Thüringen' };
const EN = { 'North West': 'north_west', 'North East': 'north', 'Yorkshire and the Humber': 'north', 'East Midlands': 'midlands', 'West Midlands': 'midlands', East: 'east', 'Greater London': 'london', 'South East': 'south_east', 'South West': 'south_west' };
const by = (table, name) => Object.keys(table).find((k) => table[k].split(',').includes(name));
const regionOf = {
  UK: (p) => (p.adm0_a3 !== 'GBR' ? undefined : p.geonunit === 'Scotland' ? (p.name === 'Shetland Islands' ? undefined : 'scotland') : p.geonunit === 'Wales' ? 'wales' : p.geonunit === 'Northern Ireland' ? 'ulster' : EN[p.region]),
  US: (p) => (p.adm0_a3 === 'USA' ? by(US, p.name) : undefined),
  DE: (p) => (p.adm0_a3 === 'DEU' ? by(DE, p.name) : undefined),
};
const rad = Math.PI / 180;
const flat = (mid) => ([lon, lat]) => [lon * Math.cos(mid * rad), -lat];
function albers([lon, lat]) { const [a, b, o, c] = [29.5 * rad, 45.5 * rad, 37.5 * rad, -96 * rad]; const n = (Math.sin(a) + Math.sin(b)) / 2; const C = Math.cos(a) ** 2 + 2 * n * Math.sin(a); const r = (t) => Math.sqrt(C - 2 * n * Math.sin(t)) / n; const t = n * (lon * rad - c); return [r(lat * rad) * Math.sin(t) / rad, -(r(o) - r(lat * rad) * Math.cos(t)) / rad]; }
const project = { UK: flat(54.5), US: albers, DE: flat(51) };
const keep = { UK: 0.0022, US: 0.02, DE: 0.0022 }; const islet = { UK: 0.012, US: 0.1, DE: 0.02 };
const area = (r) => Math.abs(r.reduce((n, p, i) => { const q = r[(i + 1) % r.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
let out = '/**\n * The regions of each country a leader runs, drawn from Natural Earth (public domain). Made by tools/shapes; do not edit by hand.\n * `at` is where the name goes; `next` is who shares a border.\n */\nimport type { Country } from \'../world/historyTypes\';\n\nexport interface RegionShape { id: string; d: string; at: readonly [number, number]; next: readonly string[] }\nexport interface CountryShape { width: number; height: number; regions: readonly RegionShape[] }\nexport const COUNTRY_SHAPES: Readonly<Record<Country, CountryShape>> = {\n';
for (const c of ['UK', 'US', 'DE']) {
  const map = (x) => (typeof x[0] === 'number' ? project[c](x) : x.map(map));
  const feats = all.flatMap((f) => { const id = regionOf[c](f.properties); return id ? [{ type: 'Feature', properties: { id }, geometry: { type: f.geometry.type, coordinates: map(f.geometry.coordinates) } }] : []; });
  const topo = simplify(presimplify(topology({ m: { type: 'FeatureCollection', features: feats } }, 1e5)), keep[c]);
  const geos = topo.objects.m.geometries; const near = neighbors(geos); const ids = [...new Set(geos.map((g) => g.properties.id))];
  const shapes = ids.map((id) => ({ id, polys: merge(topo, geos.filter((g) => g.properties.id === id)).coordinates.map((p) => p[0]).filter((r) => area(r) > islet[c]).sort((a, b) => area(b) - area(a)), next: [...new Set(geos.flatMap((g, i) => (g.properties.id === id ? near[i].map((j) => geos[j].properties.id) : [])))].filter((n) => n !== id).sort() }));
  const pts = shapes.flatMap((s) => s.polys.flat()); const [x0, x1, y0, y1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
  const k = Math.min(1000 / (x1 - x0), 1000 / (y1 - y0)); const xy = (p) => [Math.round((p[0] - x0) * k * 10) / 10, Math.round((p[1] - y0) * k * 10) / 10];
  out += `  ${c}: { width: ${Math.round((x1 - x0) * k)}, height: ${Math.round((y1 - y0) * k)}, regions: [\n`;
  for (const s of shapes) {
    const big = s.polys[0].map(xy); let a = 0, cx = 0, cy = 0; big.forEach((p, i) => { const q = big[(i + 1) % big.length]; const f = p[0] * q[1] - q[0] * p[1]; a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f; });
    out += `    { id: '${s.id}', at: [${Math.round(cx / (3 * a))}, ${Math.round(cy / (3 * a))}], next: ${JSON.stringify(s.next).replace(/"/g, "'")}, d: '${s.polys.map((r) => 'M' + r.slice(0, -1).map((p) => xy(p).join(',')).join('L') + 'Z').join('')}' },\n`;
  }
  out += '  ] },\n';
}
fs.writeFileSync(to, out + '};\n');
