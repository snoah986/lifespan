import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameInput } from '../types';
import { autoResolve } from './autoResolve';
import { sampleInput, seeded } from './testFixtures';

const SKINS = [
  ['street_hustle_1970s', 'street_hustler'],
  ['syndicate_heist_1980s', 'crew_leader'],
  ['turf_launder_1990s', 'money_mover'],
  ['detective_case_2010s', 'detective'],
] as const;

function input(id: string, jobId: string, overrides: Partial<MinigameInput> = {}): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '1980s' }, ...overrides });
}

describe('heist autoResolve', () => {
  for (const [id, jobId] of SKINS) {
    for (const intensity of ['minimal', 'standard', 'intense'] as const) {
      for (const duration of [30, 90, 150]) {
        it(`caps ${id}/${intensity}/${duration}s`, () => {
          const result = autoResolve(input(id, jobId, { intensity, targetDurationSec: duration }), seeded(`${id}${intensity}${duration}`));
          expect(MinigameResultSchema.safeParse(result).success).toBe(true);
          expect(result.score).toBeLessThanOrEqual(0.7);
          expect(result.autoResolved).toBe(true);
          expect(result.completed).toBe(true);
          expect(result.metrics.sessionSeconds).toBe(
            Math.min(HEIST_MAX[id]!, Math.max(HEIST_MIN[id]!, duration)),
          );
          expect(result.durationMs).toBe(0);
          expect(result.attributeGains).toEqual({});
        });
      }
    }
  }

  it('is deterministic and stronger characters do no worse', () => {
    const weak = input('detective_case_2010s', 'detective');
    const strong: MinigameInput = {
      ...weak,
      attributes: { analytical: 90, memory: 90, empathy: 90, stressTolerance: 90 },
    };
    const one = autoResolve(weak, seeded('same'));
    expect(one).toEqual(autoResolve(weak, seeded('same')));
    expect(autoResolve(strong, seeded('same')).score).toBeGreaterThanOrEqual(one.score);
  });
});

const HEIST_MIN: Record<string, number> = { street_hustle_1970s: 30, syndicate_heist_1980s: 90, turf_launder_1990s: 60, detective_case_2010s: 60 };
const HEIST_MAX: Record<string, number> = { street_hustle_1970s: 45, syndicate_heist_1980s: 150, turf_launder_1990s: 90, detective_case_2010s: 120 };
