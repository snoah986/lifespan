/** Shared fixtures for the Show's tests: bookings the engine really makes, and people to play them. */
import { createRng, type RandomStream } from '../../engine/rng';
import { createBot, type Bot } from '../kit/bot';
import { MinigameInputSchema, type MinigameAction, type MinigameInput } from '../types';
import type { Show } from './core';
import { createConfig, createShow, scoreOf } from './logic';
import type { PlaceId } from './skins';

export const LENGTHS = [30, 35, 60, 75, 90, 105, 120, 150] as const;
export const seeded = (seed: number | string): RandomStream => createRng(`live-test-${seed}`, 'minigame');

const BOOKINGS: Readonly<Record<PlaceId, { skin: string; job: string; year: number; action?: string; sport?: string }>> = {
  club: { skin: 'concert_stage_1990s', job: 'path_fame', year: 1994, action: 'fame_gig' }, studio: { skin: 'music_band_session_1960s', job: 'path_fame', year: 1964, action: 'fame_single' }, church: { skin: 'music_band_session_1970s', job: 'path_fame', year: 1975, action: 'fame_album' },
  ballroom: { skin: 'concert_tour_1950s', job: 'path_fame', year: 1958, action: 'fame_domestic_tour' }, theatre: { skin: 'comeback_concert_2000s', job: 'path_fame', year: 2003, action: 'fame_comeback' }, stadium: { skin: 'concert_tour_1980s', job: 'musician', year: 1986 },
  sofa: { skin: 'talk_show_2000s', job: 'host', year: 2004 }, floor: { skin: 'broadcast_live_1970s', job: 'path_fame', year: 1975, action: 'fame_present' }, bedroom: { skin: 'livestream_2020s', job: 'path_fame', year: 2022, action: 'fame_livestream' },
  filmset: { skin: 'film_shoot_1960s', job: 'actor', year: 1965 }, hustings: { skin: 'election_debate_2010s', job: 'candidate', year: 2014 }, football: { skin: 'championship_final_1980s', job: 'athlete', year: 1985 }, basketball: { skin: 'match_day_final_1990s', job: 'path_fame', year: 1996, action: 'fame_big_match', sport: 'basketball' },
};
export const PLACE_IDS = Object.keys(BOOKINGS) as PlaceId[];

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput { return { ...occasion('stadium'), ...overrides }; }
export function occasion(place: PlaceId, over: Partial<MinigameInput> = {}): MinigameInput {
  const b = BOOKINGS[place];
  return { ...MinigameInputSchema.parse({ sessionId: 'live-test', archetype: 'live_performance', skin: { id: b.skin, jobId: b.job, label: 'The show', palette: `${Math.floor(b.year / 10) * 10}s` }, intensity: 'standard', difficulty: 0.5, year: b.year, city: 'london', attributes: { charisma: 14, coordination: 13, stamina: 13, stressTolerance: 13 }, mastery: 6, targetDurationSec: 30, params: { ...(b.action ? { pathAction: b.action } : {}), ...(b.sport ? { sportId: b.sport } : {}) } }), ...over };
}

export type Who = 'idle' | 'masher' | 'sensible' | 'practised' | 'holder' | MinigameAction;
const botFor = (who: Who, seed: string): Bot | null => (who === 'holder' ? null : who === 'idle' || who === 'masher' || who === 'sensible' ? createBot(who, { seed }) : who === 'practised' ? createBot('sensible', { seed, reactionMinMs: 160, reactionMaxMs: 240, errorRate: 0.05 }) : createBot('one_button', { seed, action: who } as never));

export interface Run { readonly show: Show; readonly score: number; readonly acts: Set<number>; readonly kinds: Set<string> }
/** Play one with no page and no pictures. */
export function playShow(input: MinigameInput, who: Who, seed = 'a', watch?: (s: Show) => void): Run {
  const show = createShow(createConfig(input), seeded(seed)); const bot = botFor(who, seed); const held = new Set<MinigameAction>(); const acts = new Set<number>(); const kinds = new Set<string>(); if (who === 'holder') held.add('left');
  let now = 0; const frame = 1000 / 30; let first = who === 'holder';
  while (!show.over && now < input.targetDurationSec * 2500) {
    const pressed: MinigameAction[] = first ? ['left'] : []; first = false;
    if (bot) for (const m of bot.poll(now, { warnings: show.warnings(), desired: show.desired() })) { if (m.pressed) { pressed.push(m.action); held.add(m.action); } else held.delete(m.action); }
    for (let i = 0; i < 4; i++) { show.step(frame / 4, i ? [] : pressed, (a) => held.has(a)); for (const e of show.events.splice(0)) if (e.type === 'tell') kinds.add(e.kind); }
    acts.add(show.act); watch?.(show); now += frame;
  }
  return { show, score: scoreOf(show), acts, kinds };
}
