import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve } from './autoResolve';
import { VENUE_IDS, occasion, seeded } from './testFixtures';

describe('the job done off screen', () => {
  it.each(VENUE_IDS.map((v) => [v] as const))('%s', (v) => {
    const r = autoResolve(occasion(v), seeded(v)); expect(MinigameResultSchema.safeParse(r).success).toBe(true); expect(r.autoResolved).toBe(true); expect(r.attributeGains).toEqual({}); expect(r.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(autoResolve(occasion(v), seeded(v))).toEqual(r); expect(r.metrics).toHaveProperty('loot'); expect(r.metrics).toHaveProperty('noise');
  });
  it('rewards ability', () => {
    const mean = (n: number): number => { let sum = 0; for (let i = 0; i < 40; i++) sum += autoResolve(occasion('house', { attributes: { coordination: n, analytical: n, courage: n } }), seeded(i)).score; return sum / 40; };
    expect(mean(18)).toBeGreaterThan(mean(4) + 0.1);
  });
});
