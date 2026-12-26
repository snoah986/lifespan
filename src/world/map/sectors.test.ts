import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { neighbourhoodsOf } from '../countries';
import { toMetres, type MapSquare } from './chunk';
import { netOf, route } from './net';
import { BARRIERS, SECTORS, SECTOR_IDS, isOpen, middleOf, patchAt, sectorOf, wayThrough } from './sectors';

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
  it('joins Wembley to Finchley by real roads, over the one barrier that is open', () => {
    const net = netOf(squares); const line = route(net, middleOf('Wembley')!, middleOf('Finchley')!);
    const metres = line.reduce((n, p, i) => (i ? n + Math.hypot(p.x - line[i - 1]!.x, p.z - line[i - 1]!.z) : 0), 0);
    expect(metres).toBeGreaterThan(8_000); expect(metres).toBeLessThan(15_000);
    expect(patchAt(line[1]!.x, line[1]!.z)?.sector).toBe('west'); expect(patchAt(line.at(-2)!.x, line.at(-2)!.z)?.sector).toBe('north');
    const b = BARRIERS.find(isOpen)!; const at = toMetres('london', b.at[0], b.at[1]);
    expect(b.id).toBe('a406_staples'); expect(net.nearest(at.x, at.z)!.off).toBeLessThan(6); expect(net.nearest(at.x, at.z)!.edge.name).toContain('A406');
  });
});
