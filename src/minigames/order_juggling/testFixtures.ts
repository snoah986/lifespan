/** Shared fixtures for the Order Juggling tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`order-juggling-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'shift-test',
    archetype: 'order_juggling',
    skin: { id: 'shop_counter_1980s', jobId: 'shop_assistant', label: 'Shop assistant', palette: '1980s' },
    intensity,
    difficulty: 0.5,
    year: 1984,
    city: 'london',
    attributes: { charisma: 13, memory: 12, stamina: 12, coordination: 12, empathy: 12, stressTolerance: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
