import { describe, expect, it } from 'vitest';
import { districtPlan } from '../places';
import { realPlaces } from './places';
import type { MapSquare } from './chunk';

const square: MapSquare = {
  v: 1, x: -15, z: -38,
  roads: [{ c: 'street', w: 70, n: 'Test Road', p: [0, 300, 2500, 300] }],
  buildings: [
    { k: 'home', h: 65, p: [100, 500, 220, 500, 220, 700, 100, 700] },
    { k: 'shop', h: 55, p: [500, 500, 620, 500, 620, 700, 500, 700] },
  ],
  ground: [],
};

describe('real London places', () => {
  it('keeps generated place ids and resolves the same walls and doors on each load', () => {
    const plan = districtPlan('london', 'Wembley');
    const a = realPlaces(plan, [square]);
    const b = realPlaces(plan, [square]);
    expect(a.map((p) => p.id)).toEqual(plan.places.map((p) => p.id));
    expect(a.map((p) => [p.door, p.facing])).toEqual(b.map((p) => [p.door, p.facing]));
    expect(a.every((p) => Number.isFinite(p.door.x) && Number.isFinite(p.door.z) && Number.isFinite(p.facing))).toBe(true);
  });

  it('returns no real doors when the district has not been baked', () => {
    expect(realPlaces(districtPlan('london', 'Ealing'), [])).toEqual([]);
  });
});
