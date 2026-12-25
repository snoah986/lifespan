import { describe, expect, it } from 'vitest';
import { play } from '../harness/standard';
import { MinigameResultSchema } from '../types';
import heistOps, { HEIST_OPS_ID } from './index';
import { VENUE_IDS, occasion, seeded } from './testFixtures';

describe('break-in module entry', () => {
  it('registers the module and archetype', () => {
    expect(heistOps.id).toBe(HEIST_OPS_ID); expect(heistOps.id).toBe('heist_ops'); expect(heistOps.archetype).toBe('heist_ops');
    expect(MinigameResultSchema.safeParse(heistOps.autoResolve(occasion('house'), seeded(1))).success).toBe(true);
  });
  // Every place, moved round the towns and the decades: it draws, it ends, it says little, and its words are words.
  it.each(VENUE_IDS.map((v, i) => [v, (['london', 'new_york', 'berlin'] as const)[i % 3]!, [1950, 1974, 1996, 2022][i % 4]!] as const))('%s in %s, %i', async (venue, city, year) => {
    const r = await play(heistOps, occasion(venue, { city, year, targetDurationSec: 20 }), venue.length % 2 ? 'sensible' : 'masher', `${city}-${year}`);
    expect(r.error).toBeUndefined(); expect(MinigameResultSchema.safeParse(r.result).success).toBe(true); expect(r.elements).toBe(0); expect(r.badWords).toEqual([]); expect(r.hiddenShown).toBe(false); expect(Math.max(...r.words)).toBeLessThanOrEqual(30); expect(r.endedAtMs).toBeLessThan(20_000 * 1.1 + 1600);
    const m = r.result!; expect(m.incidents.includes('spotted_by_witness')).toBe(m.metrics.seen! > 0); expect(m.metrics).toHaveProperty('loot'); expect(m.metrics).toHaveProperty('noise');
  }, 60_000);
});
