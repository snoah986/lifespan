import { describe, expect, it } from 'vitest';
import { VEHICLE_KINDS, VEHICLES } from './index';

const YEARS = [1950, 1970, 1985, 2000, 2015, 2040];
/** Longest, tallest and widest each may be, in metres: they share lanes with cars and turn the same corners. */
const ROOM: Record<(typeof VEHICLE_KINDS)[number], [number, number, number]> = { bus: [5.6, 4.2, 2.3], taxi: [4.6, 2, 1.9], police: [4.6, 2, 1.9], ambulance: [5.2, 2.8, 2.1], fire: [5.6, 2.9, 2.3], delivery: [4.8, 2.6, 2], binlorry: [5.6, 3.2, 2.3] };

describe('working vehicles', () => {
  for (const kind of VEHICLE_KINDS) it(`${kind} sits on the road, fits its lane and is light`, () => {
    for (const year of YEARS) for (const style of ['british', 'american', 'german'] as const) {
      const g = VEHICLES[kind]({ year, style });
      g.computeBoundingBox();
      const b = g.boundingBox!;
      const at = `${kind} ${year} ${style}`;
      expect(b.min.y, `${at}: wheels should touch 0`).toBeGreaterThan(-0.03);
      expect(b.min.y, `${at}: wheels should touch 0`).toBeLessThan(0.05);
      expect(b.max.x - b.min.x, `${at}: too long`).toBeLessThanOrEqual(ROOM[kind][0]);
      expect(b.max.y, `${at}: too tall`).toBeLessThanOrEqual(ROOM[kind][1]);
      expect(b.max.z - b.min.z, `${at}: too wide`).toBeLessThanOrEqual(ROOM[kind][2]);
      expect(Math.abs(b.max.x + b.min.x), `${at}: should be centred, nose to tail`).toBeLessThan(0.3);
      expect(g.getAttribute('position').count / 3, `${at}: too many triangles`).toBeLessThanOrEqual(1500);
    }
  });
});
