/** Shared fixtures for the Evidence Builder tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`evidence-builder-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'evidence-test',
    archetype: 'evidence_builder',
    skin: { id: 'office_ledgers_1950s', jobId: 'office_clerk', label: 'Office clerk', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1954,
    city: 'london',
    attributes: { analytical: 13, memory: 12, mathAptitude: 12, languageAptitude: 12, empathy: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
