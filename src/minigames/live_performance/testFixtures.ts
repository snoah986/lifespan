/** Shared fixtures for the Live Performance tests (not collected). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`live-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'live-test',
    archetype: 'live_performance',
    skin: { id: 'concert_tour_1980s', jobId: 'musician', label: 'Headliner', palette: '1980s' },
    intensity,
    difficulty: 0.5,
    year: 1986,
    city: 'london',
    attributes: {
      charisma: 15,
      coordination: 13,
      stamina: 14,
      stressTolerance: 13,
    },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
