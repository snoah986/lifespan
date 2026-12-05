import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameInput } from '../types';
import { autoResolve } from './autoResolve';
import { LIVE_ARENA_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

function clampedSeconds(value: number): number {
  return Math.round(Math.min(150, Math.max(30, value)));
}

function input(id: string, jobId: string, overrides: Partial<MinigameInput> = {}): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '2020s' }, ...overrides });
}

describe('live arena autoResolve', () => {
  for (const skin of Object.values(LIVE_ARENA_SKINS)) {
    for (const intensity of ['minimal', 'standard', 'intense'] as const) {
      for (const duration of [20, 90, 300]) {
        it(`caps ${skin.id}/${intensity}/${duration}s`, () => {
          const result = autoResolve(
            input(skin.id, skin.jobId, { intensity, targetDurationSec: duration }),
            seeded(`${skin.id}${intensity}${duration}`),
          );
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

  it('is deterministic for a seed and separates strong and weak performers', () => {
    const weak = input('concert_tour_2020s', 'musician');
    const strong: MinigameInput = {
      ...weak,
      attributes: {
        charisma: 90,
        coordination: 90,
        stamina: 90,
        stressTolerance: 90,
      },
    };
    const one = autoResolve(weak, seeded('same'));
    const two = autoResolve(weak, seeded('same'));
    expect(one).toEqual(two);
    expect(autoResolve(strong, seeded('same')).score).toBeGreaterThanOrEqual(one.score);
  });

  it('reads planks, rivals and standings in the debate book', () => {
    const debate = autoResolve(
      input('election_debate_2010s', 'candidate', {
        context: {
          policyPlanks: ['homes before speculation', 'free school meals'],
          rivals: ['Mara Voss', 'Mister Glass'],
          constituencyVotes: 12430,
          clout: 70,
          reputation: 65,
          pressHeat: 30,
        },
      }),
      seeded('debate'),
    );
    expect(debate.metrics.planks).toBe(2);
    expect(debate.metrics.rivals).toBe(2);
    expect(debate.metrics.voterSwing).toBeGreaterThanOrEqual(0);
    expect(debate.metrics.voterSwing).toBeLessThanOrEqual(100);
  });
});
