/** Shared fixtures for the Crisis Control tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`crisis-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'crisis-test',
    archetype: 'crisis_control',
    skin: { id: 'crime_1950s', jobId: 'gangster', label: 'Gangster', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1955,
    city: 'london',
    attributes: {
      coordination: 14,
      stressTolerance: 13,
      charisma: 12,
      analytical: 12,
      resilience: 12,
    },
    mastery: 3,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
