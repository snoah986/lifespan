/** Shared fixtures for the Courtroom Trial tests (not collected). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`court-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'court-test',
    archetype: 'courtroom_trial',
    skin: { id: 'criminal_trial_1950s', jobId: 'barrister', label: 'Defence counsel', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1958,
    city: 'london',
    attributes: {
      analytical: 15,
      publicSpeaking: 14,
      stressTolerance: 13,
      empathy: 12,
      memory: 12,
    },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
