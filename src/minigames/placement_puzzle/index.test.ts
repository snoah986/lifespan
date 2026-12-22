import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import placementPuzzle, { PLACEMENT_PUZZLE_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { coordination: 14, resilience: 13, analytical: 12 } });

describe('placement puzzle module contract', () => {
  it('exposes the placement_puzzle archetype', () => {
    expect(placementPuzzle.id).toBe(PLACEMENT_PUZZLE_ID);
    expect(placementPuzzle.id).toBe('placement_puzzle');
    expect(placementPuzzle.archetype).toBe('placement_puzzle');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof placementPuzzle.mount).toBe('function');
    expect(typeof placementPuzzle.autoResolve).toBe('function');

    const result = placementPuzzle.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
