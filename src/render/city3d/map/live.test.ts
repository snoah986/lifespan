import { describe, expect, it } from 'vitest';
import { COORDS, districtPlan } from '../../../world/places';
import { liveMapFor } from './live';

describe('playable London street patches', () => {
  it('starts on a real connected road in all 30 districts and puts every place door at a reachable street edge', async () => {
    const districts = Object.keys(COORDS.london);
    expect(districts).toHaveLength(30);
    for (const district of districts) {
      const map = await liveMapFor(districtPlan('london', district), 2026);
      expect(map, `${district} should load a real road patch`).toBeDefined();
      expect(map!.roads.length, `${district} should show local road lines`).toBeGreaterThan(0);
      expect(map!.start, `${district} should have a finite start`).toEqual({ x: expect.any(Number), z: expect.any(Number), angle: expect.any(Number) });
      expect(Number.isFinite(map!.start.x) && Number.isFinite(map!.start.z) && map!.isOnRoad(map!.start.x, map!.start.z), `${district} start should touch a road`).toBe(true);
      const plan = districtPlan('london', district);
      expect(map!.doors.map((door) => door.id).sort(), `${district} should keep every place id`).toEqual(plan.places.map((place) => place.id).sort());
      for (const door of map!.doors) {
        expect(door.id.trim(), `${district} has a blank door id`).not.toBe('');
        expect(door.name.trim(), `${district} has a blank place label`).not.toBe('');
        expect(Number.isFinite(door.x) && Number.isFinite(door.z), `${district} has an invalid door position`).toBe(true);
        const road = map!.nearRoad(door.x, door.z);
        expect(road && road.off <= road.edge.w / 2 + 8, `${district} ${door.name} should be reachable from a road`).toBeTruthy();
        expect(map!.blockedAt(door.x, door.z, 0.5), `${district} ${door.name} marker should be outside building walls`).toBeUndefined();
      }
    }
  }, 30_000);

  it('keeps non-London scenes on their existing renderer', async () => {
    expect(await liveMapFor(districtPlan('berlin', Object.keys(COORDS.berlin)[0]!), 2026)).toBeUndefined();
  });
});
