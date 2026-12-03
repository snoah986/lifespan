import { describe, expect, it } from 'vitest';
import { createRng } from '../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  gradeForScore,
  MinigameInputSchema,
  MinigameResultSchema,
} from './types';

const input = MinigameInputSchema.parse({
  sessionId: 's1',
  archetype: 'conveyor_rhythm',
  skin: { id: 'conveyor_biscuits_1950s', jobId: 'factory_worker', label: 'Biscuit line', palette: '1950s_postwar' },
  intensity: 'standard',
  difficulty: 0.3,
  year: 1962,
  city: 'london',
  attributes: { coordination: 20, stamina: 20 },
  mastery: 20,
});

describe('minigame contract', () => {
  it('never passes hidden traits to a minigame', () => {
    const res = MinigameInputSchema.safeParse({ ...input, attributes: { paranoia: 12 } });
    expect(res.success).toBe(false);
  });

  it('caps auto-resolve even for a perfect character', () => {
    const rng = createRng('t', 'minigame');
    for (let i = 0; i < 200; i++) {
      const score = autoResolveScore({ ...input, difficulty: 0 }, ['coordination', 'stamina'], rng);
      expect(score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    }
    const result = capAutoResolve(input, 0.99);
    expect(result.score).toBe(AUTO_RESOLVE_SCORE_CAP);
    expect(MinigameResultSchema.safeParse(result).success).toBe(true);
  });

  it('rejects results whose grade does not match the score, or that break the cap', () => {
    const played = { ...capAutoResolve(input, 0.5), autoResolved: false, score: 0.95, grade: 'excellent' as const };
    expect(MinigameResultSchema.safeParse(played).success).toBe(true);
    expect(MinigameResultSchema.safeParse({ ...played, grade: 'poor' }).success).toBe(false);
    expect(MinigameResultSchema.safeParse({ ...played, autoResolved: true }).success).toBe(false);
  });

  it('grades scores', () => {
    expect([0, 0.3, 0.5, 0.7, 0.9].map(gradeForScore)).toEqual(['fail', 'poor', 'fair', 'good', 'excellent']);
  });
});
