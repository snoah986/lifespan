import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import diagnosticPuzzle, { DIAGNOSTIC_PUZZLE_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { analytical: 14, memory: 12, coordination: 13 } });

describe('diagnostic puzzle module contract', () => {
  it('exposes the diagnostic_puzzle archetype', () => {
    expect(diagnosticPuzzle.id).toBe(DIAGNOSTIC_PUZZLE_ID);
    expect(diagnosticPuzzle.id).toBe('diagnostic_puzzle');
    expect(diagnosticPuzzle.archetype).toBe('diagnostic_puzzle');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof diagnosticPuzzle.mount).toBe('function');
    expect(typeof diagnosticPuzzle.autoResolve).toBe('function');

    const result = diagnosticPuzzle.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
