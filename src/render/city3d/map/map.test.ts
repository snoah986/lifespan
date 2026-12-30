import { describe, expect, it } from 'vitest';
import { bake, type OsmElement } from '../../../../tools/map/osm';
import { CHUNK, squareAt, squareKey, squaresNear, toLatLon, toMetres, type MapSquare } from '../../../world/map/chunk';
import { COORDS } from '../../../world/places';
import { landmarksIn } from '../../../world/map/landmarks';
import type { Look } from '../look';
import { Color, Group, Mesh, MeshLambertMaterial, type BufferGeometry } from 'three';
import { LANDMARKS } from '../../../world/map/landmarks';
import { addLandmarks } from './landmarks';
import { distantMesh, squareMeshes } from './square';
import { Streamer } from './stream';
import { bowl } from './stadium';

const look = { road: '#555555', pavement: '#aaaaaa', grass: '#66aa55', line: '#ffffff', glass: '#334455', lit: '#ffdd88', lamps: false, doors: ['#224455'], leaves: ['#558844'], trunk: '#664433', walls: ['#aa5544'], trims: ['#eeeeee'], roofs: ['#555566'], signs: ['#223344'], kerb: '#999999', cars: ['#112233'] } as unknown as Look;
const at = (x: number, z: number) => { const [lat, lon] = toLatLon('london', x, z); return { lat, lon }; };
const ring = (x: number, z: number, w: number, d: number) => [at(x, z), at(x + w, z), at(x + w, z + d), at(x, z + d), at(x, z)];
const ways: OsmElement[] = [
  { type: 'way', id: 1, tags: { highway: 'primary', name: 'Test Road' }, geometry: [at(-20, 100), at(CHUNK * 2 + 20, 110)] },
  { type: 'way', id: 2, tags: { building: 'house' }, geometry: ring(40, 60, 8, 11) },
  { type: 'way', id: 3, tags: { building: 'retail', shop: 'x', name: 'A Real Shop', start_date: '1998', 'building:levels': '3' }, geometry: ring(240, 60, 16, 12) },
  { type: 'way', id: 4, tags: { leisure: 'park' }, geometry: ring(150, 150, 300, 60) },
];
const baked = bake('london', ways, { x0: 0, x1: CHUNK * 2, z0: 0, z1: CHUNK });

describe('the real map', () => {
  it('goes to metres and back', () => { const [lat, lon] = toLatLon('london', -10500, -5400); const m = toMetres('london', lat, lon); expect(m.x).toBeCloseTo(-10500, 3); expect(m.z).toBeCloseTo(-5400, 3); });
  it('cuts a road and a park at the edge of a square so the halves meet, and never cuts a building', () => {
    const [a, b] = [baked.get('0_0')!, baked.get('1_0')!];
    expect(a.roads[0]!.p.slice(-2)[0]).toBe(CHUNK * 10); expect(b.roads[0]!.p[0]).toBe(0); expect(a.roads[0]!.p.at(-1)).toBe(b.roads[0]!.p[1]);
    expect(a.ground).toHaveLength(1); expect(b.ground).toHaveLength(1); expect(a.buildings).toHaveLength(2); expect(b.buildings).toHaveLength(0);
  });
  it('leaves the arch to the landmarks', () => { expect(bake('london', [{ ...ways[1]!, id: 27784957 }], { x0: 0, x1: CHUNK, z0: 0, z1: CHUNK }).get('0_0')!.buildings).toEqual([]); });
  it('keeps street names and never a business name', () => { const text = JSON.stringify([...baked.values()]); expect(text).toContain('Test Road'); expect(text).not.toContain('Real Shop'); });
  it('faces every wall outwards and every roof up, and leaves out what was not built yet', () => {
    const s = baked.get('0_0')!; const now = squareMeshes(s, look, 2020); const then = squareMeshes(s, look, 1955);
    expect(then.near.getAttribute('position').count).toBeLessThan(now.near.getAttribute('position').count); expect(now.far.getAttribute('position').count).toBeLessThan(now.near.getAttribute('position').count);
    const only: MapSquare = { ...s, roads: [], ground: [], buildings: [s.buildings[0]!] }; const g = squareMeshes(only, look, 2020).near; const p = g.getAttribute('position'); const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) { expect(Number.isFinite(n.getX(i))).toBe(true); expect(n.getY(i)).toBeGreaterThan(-0.01); if (Math.abs(n.getY(i)) < 0.01 && p.getY(i) < 5) expect((p.getX(i) - 44) * n.getX(i) + (p.getZ(i) - 65.5) * n.getZ(i)).toBeGreaterThan(0); }
  });
  it('holds a handful of squares however far you go, and lets go of the rest', async () => {
    const asked: string[] = []; const s = new Streamer(look, 2020, async (k) => { asked.push(k); return { ...baked.get('0_0')!, x: 0, z: 0 }; }, new MeshLambertMaterial()); let most = 0; let megabytes = 0;
    for (let x = 0; x < 6000; x += 20) { s.at(x, 125); await Promise.resolve(); await Promise.resolve(); most = Math.max(most, s.cost().squares); megabytes = Math.max(megabytes, s.cost().megabytes); }
    expect(asked.length).toBeGreaterThan(80); expect(new Set(asked).size).toBe(asked.length); expect(most).toBeLessThan(26); s.dispose(); expect(s.cost().squares).toBe(0); expect(megabytes).toBeGreaterThan(0);
    expect(squaresNear(125, 125, 340)[0]).toMatchObject({ i: 0, j: 0, away: 0 }); expect(squareKey(-42, 3)).toBe('-42_3');
  });
  it('has the towers in 1966 and the arch in 2012, and adds each landmark in the year it opened', () => {
    expect(landmarksIn('london', 1966).map((l) => l.id)).toEqual(['wembley_towers', 'big_ben', 'tower_bridge', 'st_pauls', 'bt_tower', 'battersea_power']);
    expect(landmarksIn('london', 2012).map((l) => l.id)).toEqual(['wembley_arch', 'wembley_stadium', 'big_ben', 'london_eye', 'tower_bridge', 'st_pauls', 'the_shard', 'gherkin', 'bt_tower', 'battersea_power', 'canary_wharf']);
    expect(landmarksIn('london', 1985).map((l) => l.id)).not.toContain('canary_wharf');
    expect(landmarksIn('london', 1991).map((l) => l.id)).toContain('canary_wharf');
  });
  it('builds every landmark as one solid mesh with a real source and the right height', () => {
    const built = addLandmarks(new Group(), 'london', 2012);
    expect(built.map((m) => m.name)).toEqual(landmarksIn('london', 2012).map((l) => l.id));
    const early = addLandmarks(new Group(), 'london', 1966);
    for (const mesh of [...built, ...early.filter((m) => m.name === 'wembley_towers')]) {
      expect(LANDMARKS.some((l) => l.id === mesh.name), mesh.name).toBe(true);
      expect(mesh).toBeInstanceOf(Mesh); const g = mesh.geometry; g.computeBoundingBox(); const b = g.boundingBox!;
      expect(g.getAttribute('position').count, mesh.name).toBeGreaterThan(30);
      const data = LANDMARKS.find((l) => l.id === mesh.name)!;
      expect(data.source, mesh.name).toMatch(/^https:\/\/|OpenStreetMap/);
      expect(data.at[0], mesh.name).toBeGreaterThan(51.3); expect(data.at[0], mesh.name).toBeLessThan(51.75);
      expect(data.at[1], mesh.name).toBeGreaterThan(-0.55); expect(data.at[1], mesh.name).toBeLessThan(0.35);
      expect(b.min.y, mesh.name).toBeGreaterThan(-2); expect(b.max.y, mesh.name).toBeGreaterThan(15);
      expect(b.max.y, mesh.name).toBeLessThanOrEqual(data.height * 1.12 + 4); expect(b.max.y, mesh.name).toBeGreaterThanOrEqual(data.height * 0.72);
      const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { expect(Number.isFinite(p.getX(i)) && Number.isFinite(p.getY(i)) && Number.isFinite(p.getZ(i)), mesh.name).toBe(true); }
      expect(mesh.name === 'wembley_stadium' || mesh.name === 'wembley_arch' || mesh.name === 'wembley_towers' || Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z) > 12, mesh.name).toBe(true);
    }
  });
  it('keeps the 2021 Wembley arch above and wider than the stadium roof', () => {
    const built = addLandmarks(new Group(), 'london', 2021);
    const arch = built.find((m) => m.name === 'wembley_arch')!; const stadiumMesh = built.find((m) => m.name === 'wembley_stadium')!;
    arch.geometry.computeBoundingBox(); stadiumMesh.geometry.computeBoundingBox();
    const a = arch.geometry.boundingBox!; const s = stadiumMesh.geometry.boundingBox!;
    expect(a.max.x - a.min.x).toBeGreaterThan(300);
    expect(a.max.y).toBeGreaterThan(130);
    expect(a.max.z - a.min.z).toBeGreaterThan(45); // the real arch leans north rather than standing as a flat hoop
    expect(a.max.y).toBeGreaterThan(s.max.y * 2);
    expect(built.some((m) => m.name === 'wembley_towers')).toBe(false);
  });
  it('puts named shops on a high road and none on a back street', () => {
    const on = (name: string) => squareMeshes(bake('london', [{ ...ways[0]!, tags: { highway: 'primary', name } }, { type: 'way', id: 9, tags: { building: 'yes', 'building:levels': '2' }, geometry: ring(60, 86, 18, 10) }], { x0: 0, x1: CHUNK, z0: 0, z1: CHUNK }).get('0_0')!, look, 2020).boards;
    expect(on('High Road')?.getAttribute('position').count).toBeGreaterThan(6); expect(on('Test Road')).toBeUndefined();
  });
  it('puts a street name plate on a wall beside the road, without the route number', () => {
    const bounds = { x0: 0, x1: CHUNK, z0: 0, z1: CHUNK };
    const road: OsmElement = { ...ways[0]!, tags: { highway: 'primary', name: 'High Street (B455)' } };
    const house: OsmElement = { type: 'way', id: 9, tags: { building: 'yes', 'building:levels': '2' }, geometry: ring(60, 82, 18, 10) };
    const parts = squareMeshes(bake('london', [road, house], bounds).get('0_0')!, look, 2020);
    expect(parts.plates).toBeDefined(); expect(parts.plates!.names).toContain('High Street'); expect(parts.plates!.names.join(' ')).not.toContain('B455');
    expect(parts.plates!.geom.getAttribute('position').count).toBeGreaterThan(5);
    const bare = squareMeshes(bake('london', [{ ...road, tags: { highway: 'primary' } }, house], bounds).get('0_0')!, look, 2020);
    expect(bare.plates).toBeUndefined();
  });
  it('paints a zebra crossing on a main road at a side turning, and none on a road with no turning', () => {
    const bounds = { x0: 0, x1: CHUNK * 2, z0: 0, z1: CHUNK };
    const side: OsmElement = { type: 'way', id: 12, tags: { highway: 'residential', name: 'Side Street' }, geometry: [at(CHUNK - 40, 100), at(CHUNK - 40, 190)] };
    const white = (squares: Map<string, MapSquare>) => {
      const g = squareMeshes(squares.get('0_0')!, look, 2020).near; const [p, n, c] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('color')];
      let up = 0;
      for (let i = 0; i < p.count; i += 3) if (n.getY(i) > 0.9 && c.getX(i) > 0.95 && c.getY(i) > 0.95 && c.getZ(i) > 0.95) up++;
      return up;
    };
    const alone = white(bake('london', [ways[0]!], bounds));
    const joined = white(bake('london', [ways[0]!, side], bounds));
    expect(joined).toBeGreaterThan(alone + 8);
  });
  it('wears main roads with wheel tracks and ironwork, and leaves footpaths plain', () => {
    const bounds = { x0: 0, x1: CHUNK, z0: 0, z1: CHUNK };
    const flatAt = (square: MapSquare, y: number): number => {
      const g = squareMeshes(square, look, 2020).near; const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')]; let count = 0;
      for (let i = 0; i < p.count; i += 3) if (n.getY(i) > 0.9 && Math.abs(p.getY(i) - y) < 0.0004 && Math.abs(p.getY(i + 1) - y) < 0.0004 && Math.abs(p.getY(i + 2) - y) < 0.0004) count++;
      return count;
    };
    const main = bake('london', [ways[0]!], bounds).get('0_0')!;
    expect(flatAt(main, 0.135)).toBeGreaterThan(10);
    expect(flatAt(main, 0.147)).toBeGreaterThan(0);
    expect(flatAt(main, 0.149)).toBeGreaterThan(0);
    const footpath: OsmElement = { type: 'way', id: 21, tags: { highway: 'footway', name: 'Path' }, geometry: [at(20, 40), at(220, 40)] };
    const path = bake('london', [footpath], bounds).get('0_0')!;
    expect(path.roads).toHaveLength(1);
    expect(flatAt(path, 0.135)).toBe(0);
    expect(flatAt(path, 0.149)).toBe(0);
  });
  it('draws a square far off for a fraction of what it costs up close, facing the right way', () => {
    const s = baked.get('0_0')!; const g = distantMesh(s, look, 2020); expect(g.getAttribute('position').count).toBeLessThan(squareMeshes(s, look, 2020).near.getAttribute('position').count / 10);
    const only = distantMesh({ ...s, roads: [], ground: [], buildings: [s.buildings[0]!] }, look, 2020); const p = only.getAttribute('position'); const n = only.getAttribute('normal');
    for (let i = 0; i < p.count; i++) if (Math.abs(n.getY(i)) < 0.01) expect((p.getX(i) - 44) * n.getX(i) + (p.getZ(i) - 65.5) * n.getZ(i)).toBeGreaterThan(0); else expect(n.getY(i)).toBeGreaterThan(0);
  });
  it('gives the stadium walls that face out, all the way round', () => {
    const l = landmarksIn('london', 2012).find((x) => x.outline)!; const g = bowl(l.outline!, l.height); const p = g.getAttribute('position'); const n = g.getAttribute('normal'); let wrong = 0;
    for (let i = 0; i < p.count; i++) { expect(Number.isFinite(p.getX(i))).toBe(true); if (p.getY(i) > 9 && p.getY(i) < 27 && Math.hypot(p.getX(i), p.getZ(i)) > 125 && p.getX(i) * n.getX(i) + p.getZ(i) * n.getZ(i) < 0) wrong++; } expect(wrong).toBe(0);
  });
  it('gives the north stadium approach glazed entrance bays and visible roof ribs', () => {
    const l = landmarksIn('london', 2021).find((x) => x.id === 'wembley_stadium')!; const g = bowl(l.outline!, l.height);
    const p = g.getAttribute('position'); const c = g.getAttribute('color'); const north = Math.min(...l.outline!.filter((_, i) => i % 2).map((z) => z!)); let redEntry = 0; let roofRib = 0;
    const fascia = new Color('#b42e36');
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i); const z = p.getZ(i);
      if (y > 5.8 && y < 6.6 && z < north + 40 && Math.abs(c.getX(i) - fascia.r) < 0.01 && Math.abs(c.getY(i) - fascia.g) < 0.01 && Math.abs(c.getZ(i) - fascia.b) < 0.01) redEntry++;
      if (y > l.height - 9 && y < l.height - 1 && Math.hypot(p.getX(i), z) > 90) roofRib++;
    }
    expect(redEntry).toBeGreaterThan(0);
    expect(roofRib).toBeGreaterThan(0);
  });
  it('gives Ealing and Finchley their own street finishes on the same map', () => {
    const inDistrict = (district: string, elements: OsmElement[]): MapSquare => {
      const [lat, lon] = COORDS.london[district]!; const m = toMetres('london', lat, lon); const [i, j] = squareAt(m.x, m.z);
      return { ...bake('london', elements, { x0: 0, x1: CHUNK, z0: 0, z1: CHUNK }).get('0_0')!, x: i, z: j };
    };
    const count = (g: BufferGeometry, colour: string, y?: number): number => {
      const p = g.getAttribute('position'); const c = g.getAttribute('color'); const want = new Color(colour); let n = 0;
      for (let i = 0; i < p.count; i++) if ((y === undefined || Math.abs(p.getY(i) - y) < 0.0006) && Math.abs(c.getX(i) - want.r) < 0.004 && Math.abs(c.getY(i) - want.g) < 0.004 && Math.abs(c.getZ(i) - want.b) < 0.004) n++;
      return n;
    };
    const bounds = { x0: 0, x1: CHUNK, z0: 0, z1: CHUNK };
    const avenue: OsmElement = { type: 'way', id: 24, tags: { highway: 'residential', name: 'Sylvan Avenue' }, geometry: [at(-20, 120), at(CHUNK * 2 + 20, 120)] };
    const footpath: OsmElement = { type: 'way', id: 22, tags: { highway: 'footway' }, geometry: [at(20, 20), at(200, 20)] };
    const houses: OsmElement = { type: 'way', id: 23, tags: { building: 'house', 'building:levels': '2' }, geometry: ring(30, 86, 36, 10) };
    const ealing = squareMeshes(inDistrict('Ealing', [avenue, footpath, houses]), look, 2021).near;
    const shared = squareMeshes(bake('london', [avenue, footpath, houses], bounds).get('0_0')!, look, 2021).near;
    expect(count(ealing, '#c2b59b', 0.08)).toBeGreaterThan(2);
    expect(count(shared, '#aaaaaa', 0.08)).toBeGreaterThan(2);
    expect(count(ealing, '#e6e1d5', 0)).toBeGreaterThan(0);
    expect(count(shared, '#e6e1d5', 0)).toBe(0);
    const finchley = squareMeshes(inDistrict('Finchley', [avenue, houses]), look, 2021).near;
    const plain = squareMeshes(bake('london', [avenue, houses], bounds).get('0_0')!, look, 2021).near;
    expect(count(finchley, look.grass, 0.094)).toBeGreaterThan(10);
    expect(count(plain, look.grass, 0.094)).toBe(0);
    expect(count(finchley, '#3f5229')).toBeGreaterThan(count(plain, '#3f5229'));
  });
});
