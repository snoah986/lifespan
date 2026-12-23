/** Shared fixtures for the Athletic Match (match play) tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

/** Every session length the design book lists. */
export const ALL_LENGTHS = [30, 35, 60, 75, 90, 105, 120, 150] as const;

export const SPORT_IDS = ['athletics', 'boxing', 'rugby_union', 'basketball', 'handball'] as const;
export type TestSportId = (typeof SPORT_IDS)[number];

export function seeded(seed: number | string): RandomStream {
  return createRng(`match-play-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'match-test',
    archetype: 'athletic_match',
    skin: { id: 'sprint_track_1950s', jobId: 'athlete', label: 'Sprinter', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1954,
    city: 'london',
    attributes: { fitness: 13, stamina: 13, coordination: 13, resilience: 13, strength: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}

/** A sample input with `params.sportId` (and optional event/form) set. */
export function sportInput(sportId: TestSportId | undefined, overrides: Partial<MinigameInput> = {}): MinigameInput {
  const params: Record<string, unknown> = { ...(overrides.params ?? {}) };
  if (sportId !== undefined) params.sportId = sportId;
  if (sportId === 'athletics' && params.event === undefined) params.event = '100m';
  if (overrides.params?.form === undefined && params.form === undefined) params.form = 60;
  return sampleInput({ ...overrides, params });
}

/** The skin id the catalogue uses for a sport, so tests mount every kind of skin. */
export const SKIN_FOR_SPORT: Record<TestSportId, { id: string; jobId: string; label: string; palette: string }> = {
  athletics: { id: 'sprint_track_1950s', jobId: 'athlete', label: 'Sprinter', palette: '1950s' },
  boxing: { id: 'boxing_ring_1960s', jobId: 'boxer', label: 'Boxer', palette: '1960s' },
  rugby_union: { id: 'sprint_meet_2000s', jobId: 'athlete', label: 'Track sprinter', palette: '2000s' },
  basketball: { id: 'sprint_meet_2000s', jobId: 'athlete', label: 'Track sprinter', palette: '2000s' },
  handball: { id: 'sprint_meet_2000s', jobId: 'athlete', label: 'Track sprinter', palette: '2000s' },
};
