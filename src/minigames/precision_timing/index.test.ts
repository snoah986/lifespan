import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import precisionTiming, { PRECISION_TIMING_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { coordination: 14, analytical: 12, stressTolerance: 13 } });

describe('precision timing module contract', () => {
  it('exposes the precision_timing archetype', () => {
    expect(precisionTiming.id).toBe(PRECISION_TIMING_ID);
    expect(precisionTiming.id).toBe('precision_timing');
    expect(precisionTiming.archetype).toBe('precision_timing');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof precisionTiming.mount).toBe('function');
    expect(typeof precisionTiming.autoResolve).toBe('function');

    const result = precisionTiming.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
