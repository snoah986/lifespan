/**
 * Shared test fixtures: a valid contract input and the engine's own seeded stream.
 * Not a test file itself (no `.test.`), so vitest doesn't collect it; never imported by the game.
 */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type Intensity, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS: Readonly<Record<Intensity, number>> = { minimal: 30, standard: 75, intense: 150 };

export function seeded(seed: number): RandomStream {
  return createRng(`factory-conveyor-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  // Validate the baseline; overrides are applied after, so tests can probe out-of-range values.
  const base = MinigameInputSchema.parse({
    sessionId: 'shift-test',
    archetype: 'conveyor_rhythm',
    skin: { id: 'conveyor_factory_1970s', jobId: 'factory_worker', label: 'Line operative', palette: '1970s' },
    intensity,
    difficulty: 0.5,
    year: 1975,
    city: 'london',
    attributes: { coordination: 12, stamina: 12, stressTolerance: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
