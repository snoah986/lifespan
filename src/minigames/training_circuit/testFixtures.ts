/** Shared fixtures for the Training Circuit tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`training-circuit-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'circuit-test',
    archetype: 'training_circuit',
    skin: { id: 'pre_season_1980s', jobId: 'athlete', label: 'Pre-season training', palette: '1980s' },
    intensity,
    difficulty: 0.5,
    year: 1984,
    city: 'london',
    attributes: { fitness: 13, stamina: 13, coordination: 13, resilience: 13, empathy: 12, publicSpeaking: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
