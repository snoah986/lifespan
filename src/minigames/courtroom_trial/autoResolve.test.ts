import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameInput } from '../types';
import { autoResolve } from './autoResolve';
import { sampleInput, seeded } from './testFixtures';

const SKINS = [
  ['criminal_trial_1950s', 'barrister'],
  ['civil_suit_1990s', 'solicitor'],
  ['regulatory_hearing_2010s', 'compliance_officer'],
  ['sports_tribunal_1970s', 'union_rep'],
] as const;

function input(id: string, jobId: string, overrides: Partial<MinigameInput> = {}): MinigameInput {
  return sampleInput({
    skin: { id, jobId, label: id, palette: '1990s' },
    ...overrides,
  });
}

describe('courtroom autoResolve', () => {
  for (const [id, jobId] of SKINS) {
    for (const intensity of ['minimal', 'standard', 'intense'] as const) {
      for (const duration of [20, 90, 300]) {
        it(`caps ${id}/${intensity}/${duration}s`, () => {
          const result = autoResolve(input(id, jobId, { intensity, targetDurationSec: duration }), seeded(`${id}${intensity}${duration}`));
          expect(MinigameResultSchema.safeParse(result).success).toBe(true);
          expect(result.score).toBeLessThanOrEqual(0.7);
          expect(result.autoResolved).toBe(true);
          expect(result.completed).toBe(true);
          expect(result.metrics.sessionSeconds).toBe(duration);
          expect(result.durationMs).toBe(0);
        });
      }
    }
  }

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
    const two = autoResolve(weak, seeded('same'));
    expect(one).toEqual(two);
    expect(autoResolve(strong, seeded('same')).score).toBeGreaterThanOrEqual(one.score);
  });
});
