import { describe, expect, it } from 'vitest';
import { steady } from './shapes';
import { Traffic, type Thing } from './traffic';

const town = (seed: number, count = 12, keep: 1 | -1 = -1): Traffic => new Traffic({ xs: [-120, -60, 0, 60, 120], zs: [-110, -50, 10, 70, 120], roadWidth: 8, keep, roll: steady(seed), count, lights: true, clear: [] });
const NONE: Thing[] = [];

describe('other drivers', () => {
  it('never drive through each other, and never all stop for good', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const t = town(seed, 16, seed % 2 ? 1 : -1);
      const gone = t.drivers.map(() => 0);
      let touching = 0; let looks = 0;
      for (let s = 0; s < 180; s += 1 / 30) {
        t.step(1 / 30, NONE);
        t.drivers.forEach((d, i) => { gone[i]! += d.v / 30; });
        for (const a of t.drivers) for (const b of t.drivers) if (a !== b) { looks++; if (Math.hypot(a.x - b.x, a.z - b.z) < 1.9) touching++; }
      }
      expect(touching / looks, `seed ${seed}`).toBeLessThan(0.0004);
      for (const g of gone) expect(g, `seed ${seed}`).toBeGreaterThan(220);
    }
  });
  it('do not go through a red light', () => {
    const t = town(9);
    let through = 0; let ran = 0;
    const was = new Map(t.drivers.map((d) => [d, d.at]));
    for (let s = 0; s < 200; s += 1 / 30) {
      const node = new Map(t.drivers.map((d) => [d, { at: d.at, node: d.node, dir: d.dir }]));
      t.step(1 / 30, NONE);
      for (const d of t.drivers) { const b = node.get(d)!; if (b.at === 1 && d.at === 2 && t.lit(b.node)) { through++; if (t.light(b.node, b.dir) === 'red') ran++; } was.set(d, d.at); }
    }
    expect(through).toBeGreaterThan(20);
    expect(ran / through).toBeLessThan(0.04);
  });
  it('stop for somebody standing in the road, however long it takes', () => {
    const t = town(4, 1); const d = t.drivers[0]!;
    d.x = d.pts[0]![0]; d.z = d.pts[0]![1]; d.v = 11;
    const who: Thing = { x: d.x + d.dir[0] * 24, z: d.z + d.dir[1] * 24, vx: 0, vz: 0, r: 0.4, person: true };
    let closest = 99;
    for (let s = 0; s < 25; s += 1 / 30) { t.step(1 / 30, [who]); closest = Math.min(closest, Math.hypot(d.x - who.x, d.z - who.z)); }
    expect(d.v).toBeLessThan(0.1); expect(closest).toBeGreaterThan(2.3);
  });
  it('go round a car left in the lane', () => {
    const t = town(4, 1); const d = t.drivers[0]!;
    d.x = d.pts[0]![0]; d.z = d.pts[0]![1]; d.v = 8;
    const car: Thing = { x: d.x + d.dir[0] * 18, z: d.z + d.dir[1] * 18, vx: 0, vz: 0, r: 0.9 };
    let closest = 99; const node = d.node;
    for (let s = 0; s < 60 && d.node === node; s += 1 / 30) { t.step(1 / 30, [car]); closest = Math.min(closest, Math.hypot(d.x - car.x, d.z - car.z)); }
    expect(d.node).not.toBe(node); expect(closest).toBeGreaterThan(1.8);
  });
  it('move over and slow down for a siren behind them', () => {
    const t = town(4, 1); const d = t.drivers[0]!;
    d.x = d.pts[0]![0]; d.z = d.pts[0]![1]; d.v = 9;
    for (let s = 0; s < 1.5; s += 1 / 30) t.step(1 / 30, NONE, { x: d.x - d.dir[0] * 20, z: d.z - d.dir[1] * 20, vx: d.dir[0] * 15, vz: d.dir[1] * 15 });
    expect(d.v).toBeLessThan(6); expect(Math.abs(d.over)).toBeGreaterThan(0.4);
  });
});
