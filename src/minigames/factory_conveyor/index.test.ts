import { describe, expect, it } from 'vitest';
import factoryConveyor, { FACTORY_CONVEYOR_ID } from './index';
import { MinigameResultSchema, type MinigameInput } from '../types';
import { sampleInput, seeded } from './testFixtures';

const sample: MinigameInput = sampleInput({
  skin: { id: 'conveyor_factory_1960s', jobId: 'factory_worker', label: 'Line operative', palette: '1960s' },
  attributes: { coordination: 14, stamina: 13, stressTolerance: 9 },
});

describe('module contract', () => {
  it('exposes the assigned id and archetype', () => {
    expect(factoryConveyor.id).toBe('factory_conveyor');
    expect(FACTORY_CONVEYOR_ID).toBe('factory_conveyor');
    expect(factoryConveyor.archetype).toBe('conveyor_rhythm');
  });

  it('implements the module surface (lifecycle lives on the handle mount returns)', () => {
    expect(typeof factoryConveyor.mount).toBe('function');
    expect(typeof factoryConveyor.autoResolve).toBe('function');
  });

  it('autoResolve returns a schema-valid result and never beats the cap', () => {
    const result = factoryConveyor.autoResolve(sample, seeded(19));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeLessThanOrEqual(0.7);
    expect(result.autoResolved).toBe(true);
    expect(result.sessionId).toBe(sample.sessionId);
  });
});
