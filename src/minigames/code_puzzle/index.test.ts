import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import codePuzzle, { CODE_PUZZLE_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { analytical: 14, memory: 11, resilience: 13 } });

describe('code puzzle module contract', () => {
  it('exposes the archetype the careers data points at', () => {
    expect(codePuzzle.id).toBe(CODE_PUZZLE_ID);
    expect(codePuzzle.id).toBe('code_puzzle');
    expect(codePuzzle.archetype).toBe('code_puzzle');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof codePuzzle.mount).toBe('function');
    expect(typeof codePuzzle.autoResolve).toBe('function');

    const result = codePuzzle.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
