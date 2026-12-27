import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { neighbourhoodsOf } from '../countries';
import { districtPlan } from '../places';
import { CHUNK, toMetres, type MapSquare } from './chunk';
import { netOf, route } from './net';
import { realPlaces } from './places';
import { BARRIERS, SECTORS, SECTOR_IDS, hasStreets, isOpen, middleOf, patchAt, sectorOf, wayThrough } from './sectors';

const dir = 'src/world/map/london/';
const squares = readdirSync(dir).map((f) => JSON.parse(readFileSync(dir + f, 'utf8')) as MapSquare);

describe('London in six sectors', () => {
  it('puts every district in exactly one sector', () => {
    const all = Object.values(neighbourhoodsOf('london', 2020)).flat();
    for (const d of all) expect(SECTOR_IDS.filter((s) => SECTORS[s].districts.includes(d)), d).toHaveLength(1);
    expect(SECTOR_IDS.flatMap((s) => SECTORS[s].districts)).toHaveLength(all.length);
  });
  it('can get from anywhere to anywhere through its barriers', () => {
    const all = Object.values(neighbourhoodsOf('london', 2020)).flat();
    for (const a of all) for (const b of all) { const w = wayThrough(a, b); expect(w, `${a} to ${b}`).toBeDefined(); if (sectorOf(a) === sectorOf(b)) expect(w).toHaveLength(0); }
    for (const b of BARRIERS) for (const [i, d] of b.leads.entries()) expect(sectorOf(d), b.id).toBe(b.between[i]);
  });
  it('opens only baked crossings and places each barrier on its named road', () => {
    const net = netOf(squares);
    expect(BARRIERS.filter(isOpen)).toHaveLength(BARRIERS.length);
    for (const b of BARRIERS) {
      const at = toMetres('london', b.at[0], b.at[1]);
      const road = net.nearest(at.x, at.z);
      expect(road?.off, b.id).toBeLessThan(1);
      expect(road?.edge.name, b.id).toContain(b.road);
    }
  });
  it('has actual nearby buildings for all 30 London district door plans', () => {
    const all = Object.values(neighbourhoodsOf('london', 2020)).flat();
    expect(all).toHaveLength(30);
    for (const district of all) {
      expect(hasStreets('london', district), district).toBe(true);
      const mid = middleOf(district)!;
      const nearby = squares.filter((sq) => Math.abs(sq.x * CHUNK - mid.x) <= CHUNK * 2 && Math.abs(sq.z * CHUNK - mid.z) <= CHUNK * 2);
      const plan = districtPlan('london', district);
      expect(realPlaces(plan, nearby).map((p) => p.id), district).toEqual(plan.places.map((p) => p.id));
    }
  });
  it('joins Wembley to Finchley by real roads over the North Circular barrier', () => {
    const net = netOf(squares); const line = route(net, middleOf('Wembley')!, middleOf('Finchley')!);
    const metres = line.reduce((n, p, i) => (i ? n + Math.hypot(p.x - line[i - 1]!.x, p.z - line[i - 1]!.z) : 0), 0);
    expect(metres).toBeGreaterThan(8_000); expect(metres).toBeLessThan(15_000);
    expect(patchAt(line[1]!.x, line[1]!.z)?.sector).toBe('west'); expect(patchAt(line.at(-2)!.x, line.at(-2)!.z)?.sector).toBe('north');
    const b = BARRIERS.find((candidate) => candidate.id === 'a406_staples')!; const at = toMetres('london', b.at[0], b.at[1]);
    expect(isOpen(b)).toBe(true); expect(net.nearest(at.x, at.z)!.off).toBeLessThan(1); expect(net.nearest(at.x, at.z)!.edge.name).toContain('A406');
  });
});
