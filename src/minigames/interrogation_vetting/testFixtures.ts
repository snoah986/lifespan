/** Shared fixtures for the Interrogation & Vetting tests (not collected). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`interrogation-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'interrogation-test',
    archetype: 'interrogation_vetting',
    skin: { id: 'police_interview_1950s', jobId: 'solicitor', label: 'Duty solicitor', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1958,
    city: 'london',
    attributes: {
      analytical: 15,
      stressTolerance: 14,
      memory: 13,
      publicSpeaking: 13,
    },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
