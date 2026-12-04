import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import routeOptimiser, { ROUTE_OPTIMISER_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({
  attributes: { coordination: 14, stressTolerance: 12, memory: 13, charisma: 12 },
});

describe('route optimiser module contract', () => {
  it('exposes the archetype the careers data points at', () => {
    expect(routeOptimiser.id).toBe(ROUTE_OPTIMISER_ID);
    expect(routeOptimiser.id).toBe('route_optimiser');
    expect(routeOptimiser.archetype).toBe('route_optimiser');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof routeOptimiser.mount).toBe('function');
    expect(typeof routeOptimiser.autoResolve).toBe('function');

    const result = routeOptimiser.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
