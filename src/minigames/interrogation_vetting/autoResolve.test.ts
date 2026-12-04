import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameInput } from '../types';
import { autoResolve } from './autoResolve';
import { sampleInput, seeded } from './testFixtures';

const SKINS = [
  ['police_interview_1950s', 'solicitor'],
  ['dv_vetting_2010s', 'vetting_officer'],
  ['press_sting_2000s', 'publicist'],
  ['backroom_lobby_2010s', 'party_whip'],
] as const;

function clampedSeconds(value: number): number {
  return Math.round(Math.min(150, Math.max(30, value)));
}

function input(id: string, jobId: string, overrides: Partial<MinigameInput> = {}): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '1990s' }, ...overrides });
}

describe('interrogation autoResolve', () => {
  for (const [id, jobId] of SKINS) {
    for (const intensity of ['minimal', 'standard', 'intense'] as const) {
      for (const duration of [20, 90, 300]) {
        it(`caps ${id}/${intensity}/${duration}s`, () => {
          const result = autoResolve(input(id, jobId, { intensity, targetDurationSec: duration }), seeded(`${id}${intensity}${duration}`));
          expect(MinigameResultSchema.safeParse(result).success).toBe(true);
          expect(result.score).toBeLessThanOrEqual(0.7);
          expect(result.autoResolved).toBe(true);
          expect(result.completed).toBe(true);
          expect(result.metrics.sessionSeconds).toBe(clampedSeconds(duration));
          expect(result.durationMs).toBe(0);
        });
      }
    }
  }

  it('is deterministic for a seed and separates strong and weak characters', () => {
    const weak = input('police_interview_1950s', 'solicitor');
    const strong: MinigameInput = {
      ...weak,
      attributes: {
        analytical: 90,
        stressTolerance: 90,
        memory: 90,
        publicSpeaking: 90,
      },
    };
    const one = autoResolve(weak, seeded('same'));
    const two = autoResolve(weak, seeded('same'));
    expect(one).toEqual(two);
    expect(autoResolve(strong, seeded('same')).score).toBeGreaterThanOrEqual(one.score);
  });

  it('trades favours in the back room and reads the world context it is given', () => {
    const backroom = autoResolve(
      input('backroom_lobby_2010s', 'party_whip', { seedPayload: { billClauses: ['clause nine'] } }),
      seeded('backroom'),
    );
    expect(backroom.metrics.favorsTraded).toBeGreaterThan(0);
    expect(backroom.metrics.quidProQuo).toBeGreaterThan(0);
    expect(backroom.metrics.clauses).toBe(1);
    expect(backroom.incidents).toContain('favor_traded');

    const cool = autoResolve(
      input('police_interview_1950s', 'solicitor', { context: { clout: 95, reputation: 95, pressHeat: 5 } }),
      seeded('cool'),
    );
    const hot = autoResolve(
      input('police_interview_1950s', 'solicitor', { context: { clout: 5, reputation: 5, pressHeat: 95 } }),
      seeded('hot'),
    );
    expect(cool.score).toBeGreaterThan(hot.score);
  });
});
