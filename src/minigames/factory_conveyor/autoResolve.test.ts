import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema, gradeForScore, type MinigameInput } from '../types';
import { autoResolve } from './autoResolve';
import { createConveyorConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';
import type { RandomStream } from '../../engine/rng';

function input(overrides: Partial<MinigameInput> = {}): MinigameInput {
  return sampleInput({
    skin: { id: 'conveyor_factory_1990s', jobId: 'factory_worker', label: 'Line operative', palette: '1990s' },
    ...overrides,
  });
}

describe('autoResolve', () => {
  it('is deterministic for the same seeded rng', () => {
    const a = autoResolve(input(), seeded(42));
    const b = autoResolve(input(), seeded(42));
    expect(a).toEqual(b);
  });

  it('consumes the rng the same way every time', () => {
    let calls = 0;
    const counting = (seed: number): RandomStream => {
      const inner = seeded(seed);
      return {
        ...inner,
        next: () => {
          calls += 1;
          return inner.next();
        },
      };
    };
    autoResolve(input(), counting(7));
    const first = calls;
    calls = 0;
    autoResolve(input(), counting(7));
    expect(calls).toBe(first);
  });

  it('never beats a real player, even with perfect stats and an easy shift', () => {
    const result = autoResolve(
      input({
        difficulty: 0,
        intensity: 'minimal',
        attributes: { coordination: 20, stamina: 20, stressTolerance: 20 },
      }),
      seeded(5),
    );
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(result.score).toBeCloseTo(AUTO_RESOLVE_SCORE_CAP, 5);
  });

  it('caps across difficulty and stat combinations', () => {
    for (const difficulty of [0, 0.25, 0.5, 0.75, 1]) {
      for (const value of [1, 5, 10, 15, 20]) {
        const result = autoResolve(
          input({
            difficulty,
            attributes: { coordination: value, stamina: value, stressTolerance: value },
          }),
          seeded(1000 + value),
        );
        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
      }
    }
  });

  it('scores better stats above worse stats', () => {
    const low = autoResolve(
      input({ attributes: { coordination: 3, stamina: 3, stressTolerance: 3 } }),
      seeded(9),
    );
    const high = autoResolve(
      input({ attributes: { coordination: 18, stamina: 18, stressTolerance: 18 } }),
      seeded(9),
    );
    expect(high.score).toBeGreaterThan(low.score);
  });

  it('produces a schema-valid, non-auto-played result', () => {
    const sample = input({ intensity: 'intense', difficulty: 0.8 });
    const result = autoResolve(sample, seeded(77));

    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.sessionId).toBe(sample.sessionId);
    expect(result.archetype).toBe('conveyor_rhythm');
    expect(result.completed).toBe(true);
    expect(result.grade).toBe(gradeForScore(result.score));
    expect(result.masteryGain).toBeGreaterThanOrEqual(0.2);
    expect(result.masteryGain).toBeLessThanOrEqual(0.6);
    expect(createConveyorConfig(sample).sessionSeconds).toBe(150);
    expect(result.metrics.itemsSorted).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(result.metrics.itemsSorted)).toBe(true);
    expect(Number.isInteger(result.metrics.mistakes)).toBe(true);
    expect(result.metrics.accuracy).toBeGreaterThanOrEqual(0);
    expect(result.metrics.accuracy).toBeLessThanOrEqual(1);
  });

  it('keeps a sloppy character well below the cap', () => {
    const result = autoResolve(
      input({ difficulty: 1, attributes: { coordination: 2, stamina: 2, stressTolerance: 2 } }),
      seeded(31),
    );
    expect(result.score).toBeLessThan(0.35);
  });
});
