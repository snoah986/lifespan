import { describe, expect, it } from 'vitest';
import factoryConveyor, { FACTORY_CONVEYOR_ID } from './index';
import { MinigameResultSchema, type MinigameInput } from '../types';

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sample: MinigameInput = {
  archetype: 'conveyor_rhythm',
  difficulty: 0.5,
  intensity: 'standard',
  skin: { palette: '1960s', region: 'uk' },
  visibleStats: { coordination: 14, stamina: 13, stressTolerance: 9 },
};

describe('module contract', () => {
  it('exposes the assigned id and archetype', () => {
    expect(factoryConveyor.id).toBe('factory_conveyor');
    expect(FACTORY_CONVEYOR_ID).toBe('factory_conveyor');
    expect(factoryConveyor.archetype).toBe('conveyor_rhythm');
  });

  it('implements the whole surface the host needs', () => {
    expect(typeof factoryConveyor.mount).toBe('function');
    expect(typeof factoryConveyor.autoResolve).toBe('function');
    expect(typeof factoryConveyor.pause).toBe('function');
    expect(typeof factoryConveyor.resume).toBe('function');
    expect(typeof factoryConveyor.resize).toBe('function');
    expect(typeof factoryConveyor.destroy).toBe('function');
  });

  it('autoResolve returns a schema-valid result and never beats the cap', () => {
    const result = factoryConveyor.autoResolve(sample, seeded(19));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeLessThanOrEqual(0.7);
    expect(result.minigameId).toBe('factory_conveyor');
  });
});
