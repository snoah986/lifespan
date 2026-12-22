/** Shared fixtures for the Legal Argument tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`legal-argument-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'legal-test',
    archetype: 'legal_argument',
    skin: { id: 'legal_aid_1970s', jobId: 'solicitor', label: 'Legal aid solicitor', palette: '1970s' },
    intensity,
    difficulty: 0.5,
    year: 1976,
    city: 'london',
    attributes: { analytical: 13, publicSpeaking: 13, languageAptitude: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}
