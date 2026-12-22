/** Shared fixtures for the Music Composition tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`music-composition-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'music-test',
    archetype: 'music_composition',
    skin: { id: 'dance_hall_1950s', jobId: 'musician', label: 'Dance band arranger', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1955,
    city: 'london',
    attributes: { coordination: 13, memory: 13, charisma: 13, creativity: 13, analytical: 13, resilience: 13 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
