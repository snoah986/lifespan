/** Shared fixtures for the Market Terminal tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`market-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'market-test',
    archetype: 'resource_management',
    skin: { id: 'equities_desk_1980s', jobId: 'equity_trader', label: 'Equity desk', palette: '1980s' },
    intensity,
    difficulty: 0.5,
    year: 1987,
    city: 'london',
    attributes: { analytical: 14, stressTolerance: 13, memory: 12, charisma: 11 },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
