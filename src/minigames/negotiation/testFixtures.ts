/** Shared fixtures for the Negotiation tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`negotiation-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'negotiation-test',
    archetype: 'negotiation',
    skin: { id: 'classroom_1950s', jobId: 'teacher', label: 'Teacher', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1955,
    city: 'london',
    attributes: { charisma: 13, empathy: 12, publicSpeaking: 13, intelligence: 12, stressTolerance: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
