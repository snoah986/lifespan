import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import evidenceBuilder, { EVIDENCE_BUILDER_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({
  attributes: { analytical: 14, memory: 11, languageAptitude: 13, mathAptitude: 12 },
});

describe('evidence builder module contract', () => {
  it('exposes the archetype the careers data points at', () => {
    expect(evidenceBuilder.id).toBe(EVIDENCE_BUILDER_ID);
    expect(evidenceBuilder.id).toBe('evidence_builder');
    expect(evidenceBuilder.archetype).toBe('evidence_builder');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof evidenceBuilder.mount).toBe('function');
    expect(typeof evidenceBuilder.autoResolve).toBe('function');

    const result = evidenceBuilder.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
