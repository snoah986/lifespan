/** Shared fixtures for the Route Optimiser tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`route-optimiser-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'route-test',
    archetype: 'route_optimiser',
    skin: { id: 'london_bus_1950s', jobId: 'bus_driver', label: 'Bus driver', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1955,
    city: 'london',
    attributes: { coordination: 13, stressTolerance: 12, memory: 12, charisma: 12, analytical: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
