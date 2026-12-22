/** Shared fixtures for the Resource Management tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`resource-management-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'resource-test',
    archetype: 'resource_management',
    skin: { id: 'corner_shop_1950s', jobId: 'shopkeeper', label: 'Shopkeeper', palette: '1950s' },
    intensity,
    difficulty: 0.45,
    year: 1954,
    city: 'london',
    attributes: { analytical: 13, mathAptitude: 13, resilience: 13, coordination: 13, stressTolerance: 13 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
