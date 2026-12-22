/** Shared fixtures for the Source Verification tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`source-verification-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'verification-test',
    archetype: 'source_verification',
    skin: { id: 'press_desk_1950s', jobId: 'journalist', label: 'Fact-checker', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1954,
    city: 'london',
    attributes: { analytical: 13, memory: 13, stressTolerance: 13, resilience: 13, mathAptitude: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
