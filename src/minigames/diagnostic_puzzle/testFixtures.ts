/** Shared fixtures for the Diagnostic Puzzle tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`diagnostic-puzzle-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'diagnostic-test',
    archetype: 'diagnostic_puzzle',
    skin: { id: 'garage_bay_1950s', jobId: 'mechanic', label: 'Motor mechanic', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1954,
    city: 'london',
    attributes: { analytical: 13, memory: 13, coordination: 13, resilience: 13, empathy: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
