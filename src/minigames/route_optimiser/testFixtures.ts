/** Shared fixtures for the Route Optimiser tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`route-optimiser-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'route-test',
    archetype: 'route_optimiser',
    skin: { id: 'london_bus_1950s', jobId: 'bus_driver', label: 'Bus driver', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1955,
    city: 'london',
    attributes: { coordination: 13, stressTolerance: 12, memory: 12, charisma: 12, analytical: 12 },
    mastery: 0,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}

/** One skin id for each of the nine jobs, as the careers data and the paths would send it. */
export const JOBS: Readonly<Record<string, Partial<MinigameInput>>> = Object.fromEntries((
  [
    ['bus', 'london_bus_1950s', 'bus_driver', 1955, 'london'], ['taxi', 'taxi_rank_1950s', 'taxi_driver', 1955, 'new_york'], ['courier', 'courier_run_1950s', 'courier', 1985, 'london'],
    ['emergency', 'ambulance_control_1950s', 'paramedic', 1965, 'london'], ['freight', 'freight_yard_1950s', 'lorry_driver', 1955, 'berlin'], ['school_sports', 'school_sports_day_1960s', 'sports_coach', 1965, 'london'],
    ['getaway', 'getaway_run_1970s', 'getaway_driver', 1975, 'london'], ['smuggling', 'smuggling_run_1980s', 'smuggler', 1985, 'london'], ['tour', 'tour_run_2000s', 'musician', 2005, 'new_york'],
  ] as const
).map(([skin, id, jobId, year, city]) => [skin, { skin: { id, jobId, label: skin, palette: '1950s' }, year, city, mastery: 6 }]));
