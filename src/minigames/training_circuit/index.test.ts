import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import trainingCircuit, { TRAINING_CIRCUIT_ID } from './index';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { fitness: 14, stamina: 13, coordination: 12 } });

describe('training circuit module contract', () => {
  it('exposes the archetype the careers data points at', () => {
    expect(trainingCircuit.id).toBe(TRAINING_CIRCUIT_ID);
    expect(trainingCircuit.id).toBe('training_circuit');
    expect(trainingCircuit.archetype).toBe('training_circuit');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof trainingCircuit.mount).toBe('function');
    expect(typeof trainingCircuit.autoResolve).toBe('function');

    const result = trainingCircuit.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
