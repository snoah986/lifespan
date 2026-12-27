/** Shared by the Break-In tests (not collected): an occasion for every place. */
import { createRng, type RandomStream } from '../../engine/rng';
import { MinigameInputSchema, type MinigameInput } from '../types';
import { VENUE_IDS, type VenueId } from './skins';

export const seeded = (seed: number | string): RandomStream => createRng(`heist-test-${seed}`, 'minigame');
/** What the engine would send: the action, the skin and its seconds. */
export const ACTIONS: Readonly<Record<VenueId, readonly [action: string | null, skin: string, seconds: number]>> = {
  shop: ['crime_op_shoplift', 'crime_street_hustle_shop', 60], market: ['crime_join', 'crime_street_hustle_drop', 75], mugging: ['crime_op_mugging', 'crime_street_hustle_shop', 60], house: ['crime_op_burglary', 'crime_syndicate_heist_burglary', 90],
  jeweller: ['crime_job', 'crime_street_hustle_job', 90], vault: ['crime_op_heist', 'crime_syndicate_heist', 150], warehouse: ['crime_operation', 'crime_syndicate_heist', 120], club: ['crime_op_syndicate', 'crime_syndicate_heist_table', 120], robbery: ['crime_op_armed_robbery', 'crime_syndicate_heist_robbery', 120],
  prison: ['prison_escape', 'crime_syndicate_heist', 120], laundry: [null, 'yard_contraband', 75], counting: ['crime_launder', 'crime_turf_launder_books', 75], insurance: ['crime_op_fraud', 'crime_turf_launder_fraud', 90], arches: ['crime_op_fence', 'crime_turf_launder_fence', 60], garage: ['crime_op_car_theft', 'crime_street_hustle_getaway', 75],
  docks: ['crime_op_smuggling', 'crime_street_hustle_smuggling', 120], sidings: ['crime_op_supply_line', 'crime_street_hustle_smuggling', 120], corner: ['crime_op_deal', 'crime_street_hustle_corner', 75], flat: [null, 'detective_case', 75],
};
export { VENUE_IDS };
export function occasion(venue: VenueId, over: Partial<MinigameInput> = {}): MinigameInput {
  const [action, skin, seconds] = ACTIONS[venue]; const year = over.year ?? 1974;
  return { ...MinigameInputSchema.parse({
    sessionId: `heist-${venue}`, archetype: 'heist_ops', skin: { id: `${skin}_${Math.floor(year / 10) * 10}s`, jobId: 'path_crime', label: 'The job', palette: `${Math.floor(year / 10) * 10}s` }, intensity: 'standard', difficulty: 0.5, year, city: 'london',
    attributes: { coordination: 13, courage: 13, analytical: 13, stressTolerance: 13 }, mastery: 6, targetDurationSec: seconds, params: action ? { pathAction: action } : {},
  }), ...over };
}

// ---------------------------------------------------------------------------------------------------------------------
// Playing with no screen at all: quick enough to try every place many times over.
import { createBot, type Bot } from '../kit';
import { createJob, scoreOf, type Report } from './logic';
import { openPlay } from './open';
import type { Playing } from './sims';

export type Who = 'idle' | 'masher' | 'sensible' | 'practised' | 'confirm' | 'up' | 'down' | 'left' | 'right' | 'alt' | 'tab_next' | 'tab_prev';
export function player(who: Who, seed: string): Bot {
  if (who === 'idle' || who === 'masher' || who === 'sensible') return createBot(who, { seed });
  if (who === 'practised') return createBot('sensible', { seed, reactionMinMs: 160, reactionMaxMs: 240, errorRate: 0.05 });
  return createBot('one_button', { seed, action: who } as never);
}
export function drive(input: MinigameInput, who: Who, seed: string, look?: (p: Playing) => void): { report: Report; score: number; play: Playing } {
  const job = createJob(input); const play = openPlay(job, seeded(seed)); const bot = player(who, seed); const held = new Set<string>(); let now = 0;
  while (!play.over && now < job.seconds * 2000) {
    const pressed = new Set<string>(); const released = new Set<string>();
    for (const m of bot.poll(now, play.observe(now))) { if (m.pressed && !held.has(m.action)) { held.add(m.action); pressed.add(m.action); } else if (!m.pressed) { held.delete(m.action); released.add(m.action); } }
    let mx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0); let my = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0); if (mx && my) { mx *= Math.SQRT1_2; my *= Math.SQRT1_2; }
    for (let i = 0; i < 4; i++) play.step({ mx, my, use: i === 0 && pressed.has('confirm'), alt: i === 0 && pressed.has('alt'), whistle: i === 0 && pressed.has('tab_next'), swap: i === 0 && pressed.has('tab_prev'), done: i === 0 && released.has('confirm') }, 1000 / 120);
    now += 1000 / 30; look?.(play);
  }
  const report = play.report(); return { report, score: scoreOf(report), play };
}
