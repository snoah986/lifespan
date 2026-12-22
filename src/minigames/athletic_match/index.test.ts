import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import athleticMatch, { ATHLETIC_MATCH_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { coordination: 14, stamina: 13, fitness: 13 } });

describe('athletic match module contract', () => {
  it('exposes the archetype', () => {
    expect(athleticMatch.id).toBe(ATHLETIC_MATCH_ID);
    expect(athleticMatch.id).toBe('athletic_match');
    expect(athleticMatch.archetype).toBe('athletic_match');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof athleticMatch.mount).toBe('function');
    expect(typeof athleticMatch.autoResolve).toBe('function');
    const result = athleticMatch.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
