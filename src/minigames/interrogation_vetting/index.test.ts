import { describe, expect, it } from 'vitest';
import { play } from '../harness/standard';
import { MinigameResultSchema } from '../types';
import interrogationVetting, { INTERROGATION_VETTING_ID } from './index';
import { VENUES } from './skins';
import { occasion, seeded } from './testFixtures';

describe('interrogation module entry', () => {
  it('registers the module and archetype', () => {
    expect(interrogationVetting.id).toBe(INTERROGATION_VETTING_ID); expect(interrogationVetting.id).toBe('interrogation_vetting'); expect(interrogationVetting.archetype).toBe('interrogation_vetting');
    expect(MinigameResultSchema.safeParse(interrogationVetting.autoResolve(occasion('sting'), seeded(1))).success).toBe(true);
  });
  // Every room in every town and time: it draws, it ends, it says little, and its words are words.
  it.each(VENUES.flatMap((v, i) => (['london', 'new_york', 'berlin'] as const).map((city, k) => [v, city, [1950, 1974, 1996, 2022][(i + k) % 4]!] as const)))('%s in %s, %i', async (venue, city, year) => {
    const r = await play(interrogationVetting, occasion(venue, { city, year, targetDurationSec: 30 }), k3(venue), `${city}-${year}`);
    expect(r.error).toBeUndefined(); expect(MinigameResultSchema.safeParse(r.result).success).toBe(true); expect(r.elements).toBe(0); expect(r.badWords).toEqual([]); expect(r.hiddenShown).toBe(false); expect(Math.max(...r.words.slice(14))).toBeLessThanOrEqual(30); expect(r.endedAtMs).toBeLessThan(30_000 * 1.1 + 1600);
    const m = r.result!; expect(m.incidents.includes('exposed')).toBe(m.metrics.cleared === 0); if (m.metrics.cleared === 0) expect(m.metrics.contradictions).toBeGreaterThan(0);
  });
});
const k3 = (v: string): 'sensible' | 'masher' => (v.length % 2 ? 'sensible' : 'masher');
