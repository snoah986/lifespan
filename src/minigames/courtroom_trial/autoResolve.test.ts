import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameInput } from '../types';
import { autoResolve } from './autoResolve';
import { sampleInput, seeded } from './testFixtures';

const SKINS = [
  ['criminal_trial_1950s', 'barrister'],
  ['prosecution_brief_1980s', 'prosecutor'],
  ['civil_negligence_2010s', 'solicitor'],
  ['parole_board_2020s', 'probation_officer'],
] as const;

function input(id: string, jobId: string, overrides: Partial<MinigameInput> = {}): MinigameInput {
  return sampleInput({
    skin: { id, jobId, label: id, palette: '1980s' },
    ...overrides,
  });
}

describe('courtroom autoResolve', () => {
  for (const [id, jobId] of SKINS) {
    for (const intensity of ['minimal', 'standard', 'intense'] as const) {
      for (const duration of [30, 90, 150]) {
        it(`caps ${id}/${intensity}/${duration}s`, () => {
          const result = autoResolve(
            input(id, jobId, { intensity, targetDurationSec: duration }),
            seeded(`${id}${intensity}${duration}`),
          );
          expect(MinigameResultSchema.safeParse(result).success).toBe(true);
          expect(result.score).toBeLessThanOrEqual(0.7);
          expect(result.autoResolved).toBe(true);
          expect(result.completed).toBe(true);
          expect(result.metrics.sessionSeconds).toBe(duration);
          expect(result.durationMs).toBe(0);
          expect(result.verdict).toBeDefined();
          expect(result.sentenceMultiplier).toBeGreaterThanOrEqual(0);
          expect(result.payoutMultiplier).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(result.reputationDelta)).toBe(true);
        });
      }
    }
  }

  it('clamps short and oversized auto clocks into the adaptive window', () => {
    const short = autoResolve(input('criminal_trial_1950s', 'barrister', { targetDurationSec: 20 }), seeded('short'));
    expect(short.metrics.sessionSeconds).toBe(30);
    const long = autoResolve(input('parole_board_2020s', 'probation_officer', { targetDurationSec: 300 }), seeded('long'));
    expect(long.metrics.sessionSeconds).toBe(150);
  });

  it('is deterministic for a seed and separates strong and weak characters', () => {
    const weak = input('criminal_trial_1950s', 'barrister');
    const strong: MinigameInput = {
      ...weak,
      attributes: {
        analytical: 90,
        publicSpeaking: 90,
        stressTolerance: 90,
        empathy: 90,
        memory: 90,
      },
    };
    const one = autoResolve(weak, seeded('same'));
    expect(one).toEqual(autoResolve(weak, seeded('same')));
    expect(autoResolve(strong, seeded('same')).score).toBeGreaterThanOrEqual(one.score);
  });
});
