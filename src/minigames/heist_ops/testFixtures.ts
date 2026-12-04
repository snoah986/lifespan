/** Shared fixtures for the Heist Ops tests (not collected). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`heist-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'heist-test',
    archetype: 'heist_ops',
    skin: { id: 'syndicate_heist_1980s', jobId: 'crew_leader', label: 'Crew lead', palette: '1980s' },
    intensity,
    difficulty: 0.5,
    year: 1986,
    city: 'london',
    attributes: {
      coordination: 15,
      analytical: 14,
      stressTolerance: 13,
      charisma: 12,
    },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
    context: {
      caseId: 'CASE-WORLD-0042',
      suspectId: 'suspect_hale',
      witnessIds: ['witness_reed', 'witness_voss'],
      forensicClues: ['cctv clock drift', 'partial fingerprint'],
      stolenAmount: 42000,
      city: 'london',
      year: 1986,
      crew: ['Mara Voss', 'Iris Bell', 'Nico Hale', 'Rook Adeyemi'],
      businesses: ['Harbour Grill', 'Blue Line Car Wash', 'The Lantern Club', 'Kestrel Property'],
    },
  });
  return { ...base, ...overrides };
}
