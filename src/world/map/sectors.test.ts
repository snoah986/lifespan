import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { neighbourhoodsOf } from '../countries';
import { PLACE_KINDS } from '../../contracts/city';
import { COORDS, districtPlan } from '../places';
import { toMetres, squareAt, squareKey, type MapSquare } from './chunk';
import { netOf, route } from './net';
import { northLondonDrive } from './northLondonDrive';
import { LONDON_DISTRICT_ROAD_NAMES } from './londonRoadNames';
import { BARRIERS, SECTORS, SECTOR_IDS, STREETS, hasStreets, isOpen, middleOf, patchAt, sectorOf, wayThrough } from './sectors';

const dir = 'src/world/map/london/';
const squares = readdirSync(dir).map((f) => JSON.parse(readFileSync(dir + f, 'utf8')) as MapSquare);

describe('London in six sectors', () => {
  it('puts every district in exactly one sector', () => {
    const all = Object.values(neighbourhoodsOf('london', 2020)).flat();
    for (const d of all) expect(SECTOR_IDS.filter((s) => SECTORS[s].districts.includes(d)), d).toHaveLength(1);
    expect(SECTOR_IDS.flatMap((s) => SECTORS[s].districts)).toHaveLength(all.length);
  });
  it('has a named, reachable street patch for all thirty London districts', () => {
    const all = Object.values(neighbourhoodsOf('london', 2020)).flat();
    expect(STREETS.filter((p) => p.district).map((p) => p.district).sort()).toEqual([...all].sort());
    for (const district of all) {
      const at = COORDS.london[district]!;
      const m = toMetres('london', at[0], at[1]);
      expect(hasStreets('london', district), district).toBe(true);
      expect(patchAt(m.x, m.z)?.district, district).toBe(district);
      const plan = districtPlan('london', district);
      expect(plan.roads.every((r) => LONDON_DISTRICT_ROAD_NAMES[district]!.includes(r.name)), `${district} uses local OSM street names`).toBe(true);
      expect(plan.places.map((p) => p.kind).sort(), district).toEqual([...PLACE_KINDS].sort());
      expect(new Set(plan.places.map((p) => p.id)).size, district).toBe(plan.places.length);
      for (const place of plan.places) {
        expect(place.name.trim(), `${district} ${place.kind}`).not.toBe('');
        const closest = Math.min(...plan.roads.map((r) => r.along === 'x'
          ? Math.abs(r.z - place.door.z)
          : Math.abs(r.x - place.door.x)));
        expect(closest, `${district} ${place.kind} door has pavement access`).toBeLessThan(12);
      }
      expect(districtPlan('london', district)).toEqual(plan);
    }
  });
  it('has real OSM road data around the home centre of every district', () => {
    const all = Object.values(neighbourhoodsOf('london', 2020)).flat();
    const byKey = new Map(squares.map((s) => [squareKey(s.x, s.z), s]));
    for (const district of all) {
      const at = COORDS.london[district]!;
      const m = toMetres('london', at[0], at[1]);
      const [x, z] = squareAt(m.x, m.z);
      const local = [] as MapSquare[];
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const square = byKey.get(squareKey(x + dx, z + dz));
        if (square) local.push(square);
      }
      expect(local.some((s) => s.roads.length > 0), district).toBe(true);
      const names = new Set(local.flatMap((s) => s.roads.map((r) => r.n).filter((n): n is string => Boolean(n?.trim()))));
      expect(names.size, `${district} named streets`).toBeGreaterThanOrEqual(3);
      const net = netOf(local);
      expect(net.nodes.length, `${district} street network nodes`).toBeGreaterThan(20);
      const start = net.nearest(m.x, m.z);
      expect(start, `${district} home is near a real street`).toBeDefined();
      const seen = new Set<number>([start!.a]); const queue = [start!.a];
      while (queue.length) for (const edge of net.nodes[queue.shift()!]!.out) if (!seen.has(edge.to)) { seen.add(edge.to); queue.push(edge.to); }
      expect(seen.size, `${district} main street connection`).toBeGreaterThan(20);
    }
  });
  it('can get from anywhere to anywhere through its barriers', () => {
    const all = Object.values(neighbourhoodsOf('london', 2020)).flat();
    for (const a of all) for (const b of all) { const w = wayThrough(a, b); expect(w, `${a} to ${b}`).toBeDefined(); if (sectorOf(a) === sectorOf(b)) expect(w).toHaveLength(0); }
    for (const b of BARRIERS) for (const [i, d] of b.leads.entries()) expect(sectorOf(d), b.id).toBe(b.between[i]);
  });
  it('opens every sector crossing on its named road', () => {
    const net = netOf(squares);
    expect(BARRIERS.filter(isOpen)).toHaveLength(BARRIERS.length);
    for (const b of BARRIERS) {
      const at = toMetres('london', b.at[0], b.at[1]);
      const road = net.nearest(at.x, at.z);
      expect(road?.off, b.id).toBeLessThan(1);
      expect(road?.edge.name, b.id).toContain(b.road);
    }
  });
  it('joins Wembley to Finchley by real roads, over the North Circular barrier', () => {
    const net = netOf(squares); const line = route(net, middleOf('Wembley')!, middleOf('Finchley')!);
    const metres = line.reduce((n, p, i) => (i ? n + Math.hypot(p.x - line[i - 1]!.x, p.z - line[i - 1]!.z) : 0), 0);
    expect(metres).toBeGreaterThan(8_000); expect(metres).toBeLessThan(15_000);
    expect(patchAt(line[1]!.x, line[1]!.z)?.sector).toBe('west'); expect(patchAt(line.at(-2)!.x, line.at(-2)!.z)?.sector).toBe('north');
    const b = BARRIERS.find(isOpen)!; const at = toMetres('london', b.at[0], b.at[1]);
    expect(b.id).toBe('a406_staples'); expect(net.nearest(at.x, at.z)!.off).toBeLessThan(6); expect(net.nearest(at.x, at.z)!.edge.name).toContain('A406');
  });
  it('keeps the five-area North London drive connected in order', () => {
    const drive = northLondonDrive(squares);
    expect(drive.stops.map((s) => s.area)).toEqual(['Wembley', 'Neasden', 'Staples Corner', 'Henlys Corner', 'Finchley']);
    expect(drive.route.length).toBeGreaterThan(100);
    expect(drive.metres).toBeGreaterThan(10_000);
    expect(drive.metres).toBeLessThan(16_000);
    for (const stop of drive.stops) expect(drive.route.some((p) => Math.hypot(p.x - stop.position.x, p.z - stop.position.z) < 80), stop.area).toBe(true);
  });
});
