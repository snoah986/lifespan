/** Shared fixtures for the Courtroom Trial tests (not collected). */
import { createRng, type RandomStream } from '../../engine/rng';
import { createBot, type BotKind, type BotOptions } from '../kit';
import { createConfig } from './logic';
import { Pilot } from './pilot';
import { createSim, step, type Buttons, type Sim } from './sim';
import { MinigameInputSchema, type MinigameInput } from '../types';

export const TARGET_SECONDS = { minimal: 30, standard: 75, intense: 150 } as const;

export function seeded(seed: number | string): RandomStream {
  return createRng(`court-test-${seed}`, 'minigame');
}

export function sampleInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  const intensity = overrides.intensity ?? 'standard';
  const base = MinigameInputSchema.parse({
    sessionId: 'court-test',
    archetype: 'courtroom_trial',
    skin: { id: 'criminal_trial_1950s', jobId: 'barrister', label: 'Defence counsel', palette: '1950s' },
    intensity,
    difficulty: 0.5,
    year: 1958,
    city: 'london',
    attributes: {
      analytical: 15,
      publicSpeaking: 14,
      stressTolerance: 13,
      empathy: 12,
      memory: 12,
    },
    mastery: 4,
    targetDurationSec: TARGET_SECONDS[intensity],
    params: {},
    context: {
      caseId: 'CASE-WORLD-0007',
      suspectId: 'suspect_hale',
      witnessIds: ['witness_hale', 'witness_voss', 'witness_reed'],
      forensicClues: ['stopped clock', 'partial fingerprint'],
      city: 'london',
      year: 1958,
    },
  });
  return { ...base, ...overrides };
}

/** One court of each kind, as the engine sends them. */
export const COURTS = [
  { id: 'criminal_trial_1950s', jobId: 'barrister' }, { id: 'prosecution_brief_1980s', jobId: 'prosecutor' }, { id: 'civil_negligence_2010s', jobId: 'solicitor' },
  { id: 'parole_board_2020s', jobId: 'probation_officer' }, { id: 'prison_appeal_1990s', jobId: 'appeal_counsel' }, { id: 'prison_parole', jobId: 'parole_board' },
] as const;
export const courtInput = (i: number, overrides: Partial<MinigameInput> = {}): MinigameInput => sampleInput({ skin: { ...COURTS[i]!, label: 'Court', palette: '1950s' }, ...overrides });

export interface Played { readonly sim: Sim; readonly presses: number }
/** Plays a whole hearing with one of the kit's players and no screen. */
export function playThrough(input: MinigameInput, who: BotKind | 'confirm' | 'alt' | 'down' | 'right', seed: string, watch?: (sim: Sim) => void): Played {
  const sim = createSim(createConfig(input), createRng(`court-test-${seed}`, 'minigame')); const pilot = new Pilot(); let presses = 0;
  const bot = who === 'confirm' || who === 'alt' || who === 'down' || who === 'right' ? createBot('one_button', { seed, action: who } as BotOptions) : createBot(who, { seed }); const held = new Set<string>();
  while (!sim.over) {
    const now = new Set<string>(); const fresh = new Set<string>();
    for (const m of bot.poll(sim.ms, pilot.observe(sim))) { if (m.pressed) { held.add(m.action); now.add(m.action); fresh.add(m.action); presses++; } else if (!fresh.has(m.action)) held.delete(m.action); }
    const b: Buttons = { mx: Number(held.has('right')) - Number(held.has('left')), my: Number(held.has('down')) - Number(held.has('up')), left: now.has('left'), right: now.has('right'), up: now.has('up') || now.has('tab_prev'), down: now.has('down') || now.has('tab_next'), confirm: now.has('confirm'), alt: now.has('alt'), back: now.has('back') };
    step(sim, b, 1000 / 60); watch?.(sim); sim.events = [];
  }
  return { sim, presses };
}
