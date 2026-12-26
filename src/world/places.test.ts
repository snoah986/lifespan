import { describe, expect, it } from 'vitest';
import { PLACE_KINDS } from '../contracts/city';
import { neighbourhoodsOf } from './countries';
import { COORDS, districtPlan, kilometresBetween } from './places';

describe('the plan of a district', () => {
  const all = (['london', 'new_york', 'berlin'] as const).flatMap((city) => Object.values(neighbourhoodsOf(city)).flat().map((d) => ({ city, d })));

  it('has every kind of door once, on a pavement and never inside a building or in the road', () => {
    for (const { city, d } of all) {
      const plan = districtPlan(city, d);
      expect(plan.places.map((p) => p.kind).sort(), d).toEqual([...PLACE_KINDS].sort());
      for (const p of plan.places) {
        const inside = plan.buildings.some((b) => Math.abs(p.door.x - b.x) < b.w / 2 && Math.abs(p.door.z - b.z) < b.d / 2);
        const inRoad = plan.roads.some((r) => (r.along === 'x' ? Math.abs(p.door.z - r.z) : Math.abs(p.door.x - r.x)) < plan.roadWidth / 2);
        expect({ d, k: p.kind, inside, inRoad }).toEqual({ d, k: p.kind, inside: false, inRoad: false });
      }
    }
  });

  it('keeps buildings out of the road and off the grass', () => {
    for (const { city, d } of all) {
      const plan = districtPlan(city, d);
      for (const b of plan.buildings) {
        const bad = plan.roads.some((r) => (r.along === 'x' ? Math.abs(b.z - r.z) - b.d / 2 : Math.abs(b.x - r.x) - b.w / 2) < plan.roadWidth / 2)
          || plan.greens.some((g) => Math.abs(b.x - g.x) < (b.w + g.w) / 2 && Math.abs(b.z - g.z) < (b.d + g.d) / 2);
        expect(bad, `${d} ${b.x} ${b.z}`).toBe(false);
      }
    }
  });

  it('is the same plan every time, and different next door', () => {
    expect(districtPlan('london', 'Brixton')).toBe(districtPlan('london', 'Brixton'));
    expect(districtPlan('london', 'Brixton').roads).not.toEqual(districtPlan('london', 'Hackney').roads);
  });

  it('measures real distances', () => {
    for (const { city, d } of all) expect(COORDS[city][d], `${city} ${d}`).toBeDefined();
    expect(kilometresBetween('london', 'Brixton', 'Camberwell')).toBeGreaterThan(1);
    expect(kilometresBetween('london', 'Brixton', 'Camberwell')).toBeLessThan(4);
    expect(kilometresBetween('london', 'Croydon', 'Tottenham')).toBeGreaterThan(20);
  });
});
