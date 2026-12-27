/** Shared fixtures for the Interrogation & Vetting tests (not collected). */
import { createRng, type RandomStream } from '../../engine/rng';
import { createBot, type BotOptions } from '../kit/bot';
import { MinigameInputSchema, type MinigameAction, type MinigameInput } from '../types';
import type { Mode, Tally } from './core';
import { HallSim } from './hallSim';
import { createConfig, scoreOf } from './logic';
import { PressSim } from './pressSim';
import { RoomSim } from './roomSim';
import type { VenueId } from './skins';
import { StepSim } from './stepSim';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`interrogation-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'interrogation-test',
    archetype: 'interrogation_vetting',
    skin: { id: 'police_interview_1950s', jobId: 'solicitor', label: 'Duty solicitor', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1958,
    city: 'london',
    attributes: {
      analytical: 15,
      stressTolerance: 14,
      memory: 13,
      publicSpeaking: 13,
    },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
  });
  return { ...base, ...overrides };
}

export const OCCASIONS: Readonly<Record<VenueId, readonly [skin: string, job: string]>> = {
  police: ['police_interview_1950s', 'solicitor'], vetting: ['dv_vetting_2010s', 'vetting_officer'], intel: ['intel_interview_security_1970s', 'intel_apply'], board: ['military_board_security_1960s', 'officer'], parole: ['parole_board_1990s', 'resettlement_officer'],
  sting: ['press_sting_2000s', 'publicist'], feud: ['press_feud_1980s', 'path_fame'], junket: ['press_interview_1990s', 'path_fame'], doorstep: ['press_ambush_1980s', 'actor'], corridor: ['backroom_lobby_2010s', 'party_whip'],
};
export const occasion = (venue: VenueId, more: Partial<MinigameInput> = {}): MinigameInput => sampleInput({ skin: { id: OCCASIONS[venue][0], jobId: OCCASIONS[venue][1], label: venue, palette: '1990s' }, ...more });

export type Tester = 'idle' | 'masher' | 'sensible' | 'practised' | MinigameAction;
export interface Run { mode: Mode; tally: Tally; score: number; warned: { action: MinigameAction; reachable: boolean }[]; questions: Set<string>; acts: Set<number> }
export function simFor(input: MinigameInput, seed: string): Mode {
  const setup = { config: createConfig(input), rng: seeded(seed), nameSeed: 7 };
  switch (setup.config.skin.mode) { case 'press': return new PressSim(setup); case 'doorstep': return new StepSim(setup); case 'corridor': return new HallSim(setup); default: return new RoomSim(setup); }
}
/** A whole session without a screen: a test player, thirty looks a second. */
export function playSim(input: MinigameInput, who: Tester, seed: string): Run {
  const mode = simFor(input, seed); const held = new Set<MinigameAction>(); const seen = new Set<string | number>(); const run: Run = { mode, tally: mode.tally, score: 0, warned: [], questions: new Set(), acts: new Set() };
  const bot = who === 'practised' ? createBot('sensible', { seed, reactionMinMs: 160, reactionMaxMs: 240, errorRate: 0.05 }) : who === 'sensible' || who === 'masher' || who === 'idle' ? createBot(who, { seed }) : createBot('one_button', { seed, action: who } as BotOptions);
  for (let f = 0; !mode.over && f < 30 * 200; f++) {
    const warnings = mode.warnings(); const pressed = new Set<MinigameAction>(); run.acts.add(mode.act); const q = (mode as { question?: string }).question; if (q) run.questions.add(q);
    for (const w of warnings) if (!seen.has(w.id)) { seen.add(w.id); let reachable = false; for (let x = 20; x < 1600 && !reachable; x += 40) for (let y = 20; y < 900; y += 40) if (mode.hit(x, y) === (w.action ?? 'confirm')) { reachable = true; break; } run.warned.push({ action: w.action ?? 'confirm', reachable }); }
    for (const m of bot.poll((f * 1000) / 30, { warnings, desired: mode.desired() })) { if (m.pressed) { if (!held.has(m.action)) pressed.add(m.action); held.add(m.action); } else held.delete(m.action); }
    for (let i = 0; i < 4; i++) { mode.step({ pressed: (a) => i === 0 && pressed.has(a), held: (a) => held.has(a) }, 1000 / 120); mode.cues.length = 0; }
  }
  run.score = scoreOf(mode.tally); return run;
}
