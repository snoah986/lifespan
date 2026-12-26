import { describe, expect, it } from 'vitest';
import { PROP_KINDS, PROPS } from './index';

const YEARS = [1950, 1970, 1985, 2000, 2015, 2040];
const STYLES = ['british', 'american', 'german'] as const;
/** Tallest and widest each may be, in metres. A street has a hundred of them, so they have to fit and be light. */
const ROOM: Record<(typeof PROP_KINDS)[number], [number, number]> = { lamp: [6.6, 2.2], postbox: [1.8, 0.9], bench: [1.2, 2], bin: [1.4, 0.9], phone: [2.8, 1.2], busstop: [3, 3], hydrant: [1.1, 0.8], planter: [1.5, 1.6], newsstand: [2.8, 2.2], stall: [2.8, 2.6], bikerack: [1.2, 2], charger: [2, 0.8], camera: [5.2, 1.2], skip: [1.4, 2.2] };

describe('street props', () => {
  for (const kind of PROP_KINDS) it(`${kind} stands on the ground, fits the pavement and is light`, () => {
    for (const year of YEARS) for (const style of STYLES) for (const lit of [false, true]) {
      const g = PROPS[kind]({ year, style, lit });
      g.computeBoundingBox();
      const b = g.boundingBox!;
      const at = `${kind} ${year} ${style}`;
      expect(b.min.y, `${at}: bottom should touch 0`).toBeGreaterThan(-0.03);
      expect(b.min.y, `${at}: bottom should touch 0`).toBeLessThan(0.05);
      expect(b.max.y, `${at}: too tall`).toBeLessThanOrEqual(ROOM[kind][0]);
      expect(Math.max(b.max.x - b.min.x, b.max.z - b.min.z), `${at}: too wide`).toBeLessThanOrEqual(ROOM[kind][1]);
      expect(g.getAttribute('position').count / 3, `${at}: too many triangles`).toBeLessThanOrEqual(900);
      expect(g.getAttribute('color'), `${at}: every piece needs a colour`).toBeDefined();
    }
  });
});
