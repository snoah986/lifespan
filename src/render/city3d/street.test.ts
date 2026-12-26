import { describe, expect, it } from 'vitest';
import type { SceneBrief } from '../../contracts/city';
import { districtPlan, placeIn } from '../../world/places';
import { lookFor } from './look';
import { house, clearOfDoors } from './street';

describe('houses', () => {
  for (const [city, district] of [['london', 'Hackney'], ['new_york', 'Astoria'], ['berlin', 'Kreuzberg']] as const) it(`every house in ${district} has real walls, as tall as a house`, () => {
    const plan = districtPlan(city, district);
    for (const year of [1950, 1985, 2040]) {
      const brief: SceneBrief = { id: 't', kind: 'stroll', plan, year, weather: 'clear', season: 'summer', wear: 0.3, shut: {}, hour: 21, mode: 'walk', traffic: 0.4, crowds: 0.4, from: placeIn(plan, 'home').door, neighbours: [], marks: 0, me: { age: 30, longHair: false } };
      for (const b of plan.buildings) {
        let top = 0;
        for (const g of house(b, 1, brief, lookFor(brief), plan.places.find((p) => p.id === b.placeId))) {
          g.computeBoundingBox();
          const y = g.boundingBox!.max.y;
          expect(Number.isFinite(y) && Number.isFinite(g.boundingBox!.min.x), `${b.seed} ${year}`).toBe(true);
          top = Math.max(top, y);
        }
        expect(top).toBeGreaterThan(4);
      }
    }
  });
});

describe('street furniture', () => {
  it('never stands in front of a door', () => {
    for (const [city, district] of [['london', 'Hackney'], ['london', 'Brixton'], ['new_york', 'Harlem'], ['berlin', 'Mitte']] as const) {
      const plan = districtPlan(city, district);
      for (const p of plan.places) {
        // Two people wide, straight in front of the door, always free.
        expect(clearOfDoors({ x0: p.door.x - 0.2, x1: p.door.x + 0.2, z0: p.door.z - 0.2, z1: p.door.z + 0.2 }, plan)).toBe(false);
        expect(clearOfDoors({ x0: p.door.x + 60, x1: p.door.x + 60.4, z0: 9_000, z1: 9_001 }, plan)).toBe(true);
      }
    }
  });
});
