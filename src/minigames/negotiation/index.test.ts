import { describe, expect, it } from 'vitest';
import { play } from '../harness/standard';
import { MinigameResultSchema } from '../types';
import negotiation, { NEGOTIATION_ID } from './index';
import { PLACE_IDS } from './skins';
import { occasion } from './testFixtures';

describe('negotiation module entry', () => {
  it('registers the module and archetype', () => { expect(negotiation.id).toBe(NEGOTIATION_ID); expect(negotiation.id).toBe('negotiation'); expect(negotiation.archetype).toBe('negotiation'); });
  // Every place, in some town and time: it draws, it ends, it says little, and its words are words.
  it.each(PLACE_IDS.flatMap((p, i) => (['london', 'new_york', 'berlin'] as const).map((city, k) => [p, city, [1950, 1974, 1996, 2022][(i + k) % 4]!] as const)))('%s in %s, %i', async (place, city, year) => {
    const r = await play(negotiation, occasion(place, { city, year, targetDurationSec: 30 }), city === 'berlin' ? 'masher' : 'sensible', `${city}-${year}`);
    expect(r.error).toBeUndefined(); expect(MinigameResultSchema.safeParse(r.result).success).toBe(true); expect(r.elements).toBe(0); expect(r.badWords).toEqual([]); expect(r.hiddenShown).toBe(false); expect(Math.max(...r.words.slice(14))).toBeLessThanOrEqual(30); expect(r.endedAtMs).toBeLessThan(30_000 * 1.1 + 1600);
    expect(r.result!.incidents.includes('deal_collapsed')).toBe(r.result!.metrics.dealShare === 0);
  });
});
