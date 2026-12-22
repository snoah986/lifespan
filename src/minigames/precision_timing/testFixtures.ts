/** Shared fixtures for the Precision Timing tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`precision-timing-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'precision-test',
    archetype: 'precision_timing',
    skin: { id: 'surgery_theatre_1950s', jobId: 'surgeon', label: 'Surgeon', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1954,
    city: 'london',
    attributes: { coordination: 13, analytical: 13, stressTolerance: 13, resilience: 13, mathAptitude: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
