/** The whole game on a stand-in page: every place opens, plays, says little and finishes. */
import { describe, expect, it } from 'vitest';
import { play } from '../harness/standard';
import { MinigameResultSchema } from '../types';
import livePerformance from './index';
import { PLACE_IDS, occasion } from './testFixtures';

describe('live performance module', () => {
  it('registers the module and archetype', () => {
    expect(livePerformance.id).toBe('live_performance');
    expect(livePerformance.archetype).toBe('live_performance');
    expect(typeof livePerformance.mount).toBe('function');
    expect(typeof livePerformance.autoResolve).toBe('function');
  });

  it.each(PLACE_IDS)('%s plays through on one canvas, in few words, and reports a valid result', async (place) => {
    const p = await play(livePerformance, occasion(place, { targetDurationSec: 35, city: 'berlin' }), 'practised', 'index');
    expect(p.error).toBeUndefined(); expect(p.elements).toBe(0); expect(p.warned).toBe(true); expect(p.hiddenShown).toBe(false); expect(p.badWords).toEqual([]);
    expect(p.words.length).toBeGreaterThan(10); expect(Math.max(...p.words)).toBeLessThanOrEqual(30);
    expect(MinigameResultSchema.safeParse(p.result).success).toBe(true); expect(p.result!.metrics.finale).toBe(1); expect(p.result!.incidents).not.toContain('walkout'); expect(p.endedAtMs).toBeLessThan(35_000 * 1.1 + 1600);
  }, 60_000);

  it.each(['club', 'sofa', 'football'] as const)('%s empties if nobody does anything, and says so', async (place) => {
    const p = await play(livePerformance, occasion(place), 'idle', 'index'); expect(p.result!.score).toBeLessThan(0.35); expect(p.result!.metrics.finale).toBe(0); expect(p.result!.incidents).toContain('walkout');
  }, 60_000);
});
