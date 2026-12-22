import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import sourceVerification, { SOURCE_VERIFICATION_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { analytical: 14, memory: 12, stressTolerance: 13 } });

describe('source verification module contract', () => {
  it('exposes the source_verification archetype', () => {
    expect(sourceVerification.id).toBe(SOURCE_VERIFICATION_ID);
    expect(sourceVerification.id).toBe('source_verification');
    expect(sourceVerification.archetype).toBe('source_verification');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof sourceVerification.mount).toBe('function');
    expect(typeof sourceVerification.autoResolve).toBe('function');

    const result = sourceVerification.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
