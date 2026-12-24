import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateShift } from './autoResolve';
import { computeScore, createRushConfig } from './logic';
import { sampleInput, seeded, venueInput } from './testFixtures';
import { VENUE_IDS } from './venues';

describe('a shift nobody played', () => {
  it('is valid, capped, free of attribute gains and the same every time', () => {
    for (const id of VENUE_IDS) {
      const input = venueInput(id); const a = autoResolve(input, seeded(id));
      expect(() => MinigameResultSchema.parse(a)).not.toThrow();
      expect(a).toEqual(autoResolve(input, seeded(id)));
      expect(a).toMatchObject({ autoResolved: true, durationMs: 0, attributeGains: {}, incidents: [] });
      expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    }
  });
  it('goes better for somebody better', () => {
    const config = createRushConfig(sampleInput());
    const scores = [0, 0.25, 0.5, 0.75, 1].map((a) => computeScore(simulateShift(a, config), config));
    expect([...scores].sort((a, b) => a - b)).toEqual(scores);
    expect(scores[4]! - scores[0]!).toBeGreaterThan(0.4);
  });
});
