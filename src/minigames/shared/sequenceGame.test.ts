import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine/rng';
import { MinigameInputSchema } from '../types';
import { makeSequenceGame } from './sequenceGame';

const cases = [
  ['order_juggling', ['memory', 'coordination', 'stressTolerance']],
  ['evidence_builder', ['analytical', 'memory', 'mathAptitude']],
  ['route_optimiser', ['coordination', 'stressTolerance', 'memory']],
  ['negotiation', ['charisma', 'empathy', 'publicSpeaking']],
] as const;

describe('shared shift modules', () => {
  it.each(cases)('%s has deterministic auto-resolve below the play-yourself cap', (archetype, attributes) => {
    const module = makeSequenceGame(archetype, archetype, attributes, 'Practice prompt', ['A', 'B', 'C']);
    const input = MinigameInputSchema.parse({ sessionId: 'shift-1', archetype, skin: { id: 'test_skin', jobId: 'test_job', label: 'Test floor', palette: 'plain' }, intensity: 'standard', difficulty: 0.2, year: 1980, city: 'london', attributes: { memory: 12 } });
    const a = module.autoResolve(input, createRng('sequence-test', 'minigame'));
    const b = module.autoResolve(input, createRng('sequence-test', 'minigame'));
    expect(a).toEqual(b);
    expect(a.autoResolved).toBe(true);
    expect(a.score).toBeLessThanOrEqual(0.7);
  });
});
