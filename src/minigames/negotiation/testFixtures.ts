/** Shared fixtures for the negotiation tests (not collected). */
import { createRng, type RandomStream } from '../../engine/rng';
import { createBot, type BotOptions } from '../kit/bot';
import { MinigameInputSchema, type MinigameAction, type MinigameInput } from '../types';
import { CHARACTERS, CHARACTER_IDS, type CharacterId } from './core';
import { createConfig, scoreOf } from './logic';
import { simFor } from './sims';
import type { PlaceId } from './skins';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;
export const LENGTHS = [30, 60, 75, 90, 120, 150] as const;
export function seeded(seed: number | string): RandomStream { return createRng(`negotiation-test-${seed}`, 'minigame'); }
export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'negotiation-test', archetype: 'negotiation', skin: { id: 'classroom_1950s', jobId: 'teacher', label: 'Teacher', palette: '1950s' }, intensity, difficulty: 0.5, year: 1955, city: 'london',
    attributes: { charisma: 13, empathy: 14, publicSpeaking: 13, intelligence: 13, stressTolerance: 12 }, mastery: 4, targetDurationSec: TARGET_SECONDS[intensity], params: {},
  });
  return { ...base, ...overrides };
}
/** Every place there is, as the rest of the game asks for it. */
export const OCCASIONS: Readonly<Record<PlaceId, readonly [skin: string, job: string, action?: string]>> = {
  classroom: ['classroom_1950s', 'teacher'], house: ['deal_1980s', 'estate_agent'], union: ['union_1970s', 'docker'], embassy: ['diplomacy_1960s', 'diplomat'], study: ['school_debate_1950s', 'student_debater'], campus: ['campus_union_1960s', 'student_union_officer'],
  fence: ['fence_deal_1970s', 'fence'], label: ['record_label_1980s', 'label_executive'], settlement: ['law_chambers_1990s', 'lawyer'], office: ['quiet_word_1970s', 'clerk'], startup: ['internship_pitch_2010s', 'intern'],
  transfer: ['path_deal_1990s', 'path_fame', 'fame_transfer'], brand: ['path_deal_2010s', 'path_fame', 'fame_endorse'], feud: ['path_feud_1980s', 'path_fame', 'fame_feud'], appeal: ['path_prison_1970s', 'path_crime', 'prison_appeal'],
  theatre: ['path_audition_1960s', 'path_fame', 'fame_audition'], gala: ['path_charity_1980s', 'path_fame', 'fame_charity'], studio: ['path_series_2000s', 'path_fame', 'fame_series'], board: ['path_board_1960s', 'path_military', 'military_commission'],
  launder: ['path_books_1990s', 'path_crime', 'crime_launder'], fraud: ['path_scam_1980s', 'path_crime', 'crime_op_fraud'], protection: ['path_rounds_1950s', 'path_crime', 'crime_op_protection'], syndicate: ['path_table_1970s', 'path_crime', 'crime_op_syndicate'],
};
export function occasion(place: PlaceId, more: Partial<MinigameInput> = {}): MinigameInput {
  const [id, jobId, action] = OCCASIONS[place]; const year = Number(/(\d{4})s/.exec(id)![1]) + 5;
  return sampleInput({ skin: { id, jobId, label: place, palette: `${year - 5}s` }, year, params: action ? { pathAction: action } : {}, ...more });
}
export type Tester = 'idle' | 'masher' | 'sensible' | 'practised' | 'holder' | MinigameAction;
export interface Run { sim: ReturnType<typeof simFor>; score: number; warned: { action: MinigameAction; reachable: boolean }[]; acts: Set<number> }
/** A whole session without a screen: a test player, thirty looks a second. `holder` leans on one direction for ever. */
export function playSim(input: MinigameInput, who: Tester, seed: string, character?: CharacterId): Run {
  const rng = seeded(seed); const them = CHARACTERS[character ?? CHARACTER_IDS[rng.int(0, 5)]!]; const sim = simFor({ config: createConfig(input), rng, them }); const held = new Set<MinigameAction>(); const seen = new Set<string | number>(); const run: Run = { sim, score: 0, warned: [], acts: new Set() };
  const bot = who === 'holder' ? null : who === 'practised' ? createBot('sensible', { seed, reactionMinMs: 160, reactionMaxMs: 240, errorRate: 0.05 }) : who === 'sensible' || who === 'masher' || who === 'idle' ? createBot(who, { seed }) : createBot('one_button', { seed, action: who } as BotOptions);
  if (who === 'holder') held.add('right');
  for (let f = 0; !sim.over && f < 30 * 200; f++) {
    const warnings = sim.warnings(); const pressed = new Set<MinigameAction>(); run.acts.add(sim.act);
    for (const w of warnings) if (!seen.has(w.id)) { seen.add(w.id); let reachable = false; for (let x = 20; x < 1600 && !reachable; x += 40) for (let y = 20; y < 900; y += 40) if (sim.hit(x, y) === w.action) { reachable = true; break; } run.warned.push({ action: w.action ?? 'confirm', reachable }); }
    for (const m of bot?.poll((f * 1000) / 30, { warnings, desired: sim.desired() }) ?? []) { if (m.pressed) { if (!held.has(m.action)) pressed.add(m.action); held.add(m.action); } else held.delete(m.action); }
    for (let i = 0; i < 4; i++) { sim.step({ pressed: (a) => i === 0 && pressed.has(a), held: (a) => held.has(a) }, 1000 / 120); sim.cues.length = 0; }
  }
  run.score = scoreOf(sim.tally); return run;
}
