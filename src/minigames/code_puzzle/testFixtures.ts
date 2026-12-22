/** Shared fixtures for the Code Puzzle tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`code-puzzle-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'code-test',
    archetype: 'code_puzzle',
    skin: { id: 'punch_room_1950s', jobId: 'key_punch_operator', label: 'Card punch operator', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1958,
    city: 'london',
    attributes: { analytical: 13, memory: 12, resilience: 12, mathAptitude: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
