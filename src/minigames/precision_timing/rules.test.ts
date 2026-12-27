import { describe, expect, it } from 'vitest';
import { createRng } from '../../engine/rng';
import type { InputState } from '../kit';
import { MinigameInputSchema, MinigameResultSchema, type MinigameAction } from '../types';
import { autoResolve } from './autoResolve';
import { CarpenterRules } from './carpenter/logic';
import { HairdresserRules } from './hairdresser/logic';
import type { Cues } from './logic';
import { jobOf } from './skins';
import { VetRules } from './vet/logic';

const STEP = 1000 / 120;
const setup = (seed: number, difficulty = 0.5) => ({ rng: createRng(`steady-${seed}`, 'minigame'), difficulty, durationMs: 30_000 });
const buttons = (held: MinigameAction[] = [], pressed: MinigameAction[] = []): InputState =>
  ({ held: (a: MinigameAction) => held.includes(a), wasPressed: (a: MinigameAction) => pressed.includes(a) }) as unknown as InputState;

/** Plays a whole session: holds what is wanted, and answers each warning after `wait` ms, or never. */
function run(rules: { cues: Cues<string>; desired?: () => Partial<Record<MinigameAction, boolean>> }, step: (i: InputState, now: number) => void, wait: number | undefined, steer = true): void {
  for (let now = STEP; now <= 30_000; now += STEP) {
    const cue = rules.cues.current;
    const want = steer ? (Object.keys(rules.desired?.() ?? {}) as MinigameAction[]) : [];
    step(buttons(want, cue && wait !== undefined && now >= cue.atMs + wait ? [cue.action] : []), now);
  }
}
const carpenter = (r: CarpenterRules) => (i: InputState, now: number) => { r.step(i, STEP, now); };
const hair = (r: HairdresserRules) => (i: InputState, now: number) => { r.step(i, now); };
const vet = (r: VetRules) => (i: InputState, now: number) => { r.step(i, STEP, now); };

describe('steady hands', () => {
  it('pays for quick, right work in all three jobs, and nothing for standing there', () => {
    for (let seed = 0; seed < 6; seed++) {
      const all = [
        () => { const r = new CarpenterRules(setup(seed)); return [r, carpenter(r)] as const; },
        () => { const r = new HairdresserRules(setup(seed)); return [r, hair(r)] as const; },
        () => { const r = new VetRules(setup(seed)); return [r, vet(r)] as const; },
      ];
      for (const make of all) {
        const play = (wait: number | undefined, steer = true): number => { const [r, step] = make(); run(r as never, step, wait, steer); return r.score(); };
        const quick = play(150); const slow = play(600);
        expect(quick).toBeGreaterThan(0.85);
        expect(slow).toBeLessThan(quick - 0.1);
        expect(play(undefined, false)).toBeLessThan(0.1);
      }
    }
  });

  it('charges for a press nobody asked for', () => {
    const r = new HairdresserRules(setup(1));
    r.step(buttons([], ['left']), 100);
    r.step(buttons([], ['confirm']), 200);
    expect(r.cues.strays).toBe(2);
    expect(r.cues.penalty).toBeCloseTo(0.06);
  });

  it('leaves a missed knot split in the board, and knocks the blade off the line', () => {
    const r = new CarpenterRules(setup(2));
    run(r as never, carpenter(r), undefined);
    expect(r.knots.length).toBeGreaterThan(4);
    expect(r.knots.every((k) => k.state === 'split')).toBe(true);
    expect(r.onLine).toBeGreaterThan(0.5);
  });

  it('keeps a tuft where a lock was missed, until the end', () => {
    const r = new HairdresserRules(setup(3));
    run(r as never, hair(r), undefined);
    expect(r.tufts + r.lumps).toBe(r.plan.length);
    expect(r.lumps).toBeGreaterThan(0);
  });

  it('loses the animal’s trust when it is not listened to, and gets the splinter out when it is', () => {
    const kind = new VetRules(setup(4)); run(kind as never, vet(kind), 200);
    const rough = new VetRules(setup(4)); run(rough as never, vet(rough), undefined, false);
    expect(kind.splinter).toBe(1);
    expect(kind.trust).toBeGreaterThan(rough.trust);
    expect(rough.splinter).toBe(0);
    expect(new Set(Array.from({ length: 30 }, (_, i) => new VetRules(setup(i)).animal)).size).toBe(3);
  });

  it('knows the job with or without a decade on the skin, and decides a skipped shift within the cap', () => {
    for (const [id, job] of [['carpenter', 'carpenter'], ['carpenter_1950s', 'carpenter'], ['hairdresser', 'hairdresser'], ['vet_2020s', 'vet']] as const) {
      const input = MinigameInputSchema.parse({ sessionId: 's', archetype: 'precision_timing', skin: { id, jobId: job, label: job, palette: '1950s' }, intensity: 'standard', difficulty: 0.5, year: 1955, city: 'london', attributes: { coordination: 14 }, mastery: 0.2, targetDurationSec: 30, params: {} });
      expect(jobOf(input)).toBe(job);
      const result = autoResolve(input, createRng('auto', 'minigame'));
      expect(MinigameResultSchema.safeParse(result).success).toBe(true);
      expect(result.score).toBeLessThanOrEqual(0.7);
    }
  });
});
