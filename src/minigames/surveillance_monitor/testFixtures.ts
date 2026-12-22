/** Shared fixtures for the Surveillance Monitor tests (no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`surveillance-monitor-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'surveillance-test',
    archetype: 'surveillance_monitor',
    skin: { id: 'cctv_room_1980s', jobId: 'security_guard', label: 'Security guard', palette: '1980s' },
    intensity,
    difficulty: 0.5,
    year: 1984,
    city: 'london',
    attributes: { analytical: 13, memory: 13, stressTolerance: 13, coordination: 12, resilience: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
