/** Shared fixtures for the Node Logic tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`node-logic-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'board-test',
    archetype: 'node_logic',
    skin: {
      id: 'mill_maintenance_1980s',
      jobId: 'maintenance_electrician',
      label: 'Maintenance electrician',
      palette: '1980s',
    },
    intensity,
    difficulty: 0.5,
    year: 1984,
    city: 'london',
    attributes: { analytical: 13, coordination: 13, resilience: 13, stressTolerance: 13, memory: 13, stamina: 13 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
