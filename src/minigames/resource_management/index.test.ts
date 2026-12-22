import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import resourceManagement, { RESOURCE_MANAGEMENT_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { analytical: 14, mathAptitude: 13, resilience: 12 } });

describe('resource management module contract', () => {
  it('exposes the resource_management archetype', () => {
    expect(resourceManagement.id).toBe(RESOURCE_MANAGEMENT_ID);
    expect(resourceManagement.id).toBe('resource_management');
    expect(resourceManagement.archetype).toBe('resource_management');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof resourceManagement.mount).toBe('function');
    expect(typeof resourceManagement.autoResolve).toBe('function');

    const result = resourceManagement.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
