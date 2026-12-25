import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import { autoResolve } from './autoResolve';
import { PLACE_IDS } from './skins';
import { occasion, seeded } from './testFixtures';

describe('settling it without you', () => {
  it.each(PLACE_IDS)('%s: valid, repeatable and never better than playing', (place) => {
    const input = occasion(place, { attributes: { charisma: 20, assertiveness: 20, empathy: 20 }, mastery: 20, difficulty: 0 }); const a = autoResolve(input, seeded('x')); expect(a).toEqual(autoResolve(input, seeded('x'))); expect(MinigameResultSchema.safeParse(a).success).toBe(true); expect(a.score).toBeLessThanOrEqual(0.7); expect(a.autoResolved).toBe(true); expect(a.metrics).toHaveProperty('dealShare'); expect(a.metrics).toHaveProperty('rounds');
    expect(a.incidents.includes('deal_collapsed')).toBe(a.metrics.dealShare === 0);
  });
});
