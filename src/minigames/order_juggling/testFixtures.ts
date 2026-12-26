/** Shared fixtures for the Rush tests (not collected: no `.test.` in the name). */
import { createRng, type RandomStream } from '../../engine/rng';
import { createBot, InputState, type Bot } from '../kit';
import { MinigameInputSchema, type MinigameInput } from '../types';
import { computeScore, createRushConfig } from './logic';
import { Pilot } from './pilot';
import { createSim, step, type RushEvent, type Sim } from './sim';
import type { VenueId } from './venues';

/** Session lengths the engine asks for (src/systems/career.ts). */
export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

/** One skin for every room. */
export const SKIN_FOR: Readonly<Record<VenueId, { id: string; jobId: string; year: number; params?: Record<string, unknown> }>> = {
  shop: { id: 'shop_counter_1970s', jobId: 'shop_assistant', year: 1974 },
  cafe: { id: 'cafe_kitchen_1950s', jobId: 'waitress', year: 1954 },
  pub: { id: 'corner_pub_1980s', jobId: 'barmaid', year: 1984 },
  ward: { id: 'hospital_ward_1960s', jobId: 'nurse', year: 1964 },
  library: { id: 'exam_revision_1950s', jobId: 'student', year: 1955 },
  field: { id: 'sports_day_1960s', jobId: 'sports_coach', year: 1966 },
  backstage: { id: 'world_tour_1980s', jobId: 'tour_manager', year: 1985 },
  studio: { id: 'tv_studio_1970s', jobId: 'producer', year: 1976 },
  creator: { id: 'fame_creator_2020s', jobId: 'path_fame', year: 2022, params: { pathAction: 'fame_upload' } },
  corner: { id: 'crime_street_hustle_corner_1970s', jobId: 'path_crime', year: 1973, params: { pathAction: 'crime_op_deal' } },
};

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

export function venueInput(venue: VenueId, overrides: Partial<MinigameInput> = {}): MinigameInput {
  const s = SKIN_FOR[venue];
  return sampleInput({ skin: { id: s.id, jobId: s.jobId, label: 'Shift', palette: `${Math.floor(s.year / 10) * 10}s` }, year: s.year, params: s.params ?? {}, ...overrides });
}

export type Who = 'idle' | 'masher' | 'careful' | 'practised';
export function botFor(who: Who, seed: string): Bot {
  if (who === 'idle' || who === 'masher') return createBot(who, { seed });
  return createBot('sensible', who === 'careful' ? { seed } : { seed, reactionMinMs: 160, reactionMaxMs: 240, errorRate: 0.05 });
}

/** Play a whole shift with no screen, at the same 30 looks a second the standard uses. */
export function playShift(input: MinigameInput, who: Who | Bot, seed = 'a', onFrame?: (sim: Sim) => void): { sim: Sim; score: number; events: RushEvent[] } {
  const config = createRushConfig(input);
  const sim = createSim(config, seeded(seed));
  const bot = typeof who === 'string' ? botFor(who, seed) : who;
  const pilot = new Pilot();
  const keys = new InputState();
  const events: RushEvent[] = [];
  while (!sim.over) {
    for (const m of bot.poll(sim.ms, pilot.observe(sim))) { if (m.pressed) keys.press(m.action); else keys.release(m.action); }
    for (let i = 0; i < 4 && !sim.over; i++) {
      keys.update(1000 / 120);
      const v = keys.moveVector();
      step(sim, { mx: v.x, my: v.y, press: keys.wasPressed('confirm'), release: keys.wasReleased('confirm'), dash: keys.wasPressed('alt'), drop: keys.wasPressed('back') }, 1000 / 120);
    }
    events.push(...sim.events); sim.events = [];
    onFrame?.(sim);
  }
  return { sim, score: computeScore(sim.tally, config), events };
}
