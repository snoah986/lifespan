import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import { chooseGoalLane, createGoalRush, goalRushResult, shootGoalRush, stepGoalRush } from './goalRush';
import { sampleInput, seeded } from './testFixtures';

function readyAtTarget(state: ReturnType<typeof createGoalRush>): void {
  while (state.elapsedMs < state.targetAtMs) stepGoalRush(state, 50);
}

describe('Goal Rush', () => {
  it('shows a keeper and a separate open lane from a seeded start', () => {
    const a = createGoalRush(sampleInput(), seeded(44));
    const b = createGoalRush(sampleInput(), seeded(44));
    expect([a.targetLane, a.keeperLane, a.windowHalfMs]).toEqual([b.targetLane, b.keeperLane, b.windowHalfMs]);
    expect(a.targetLane).not.toBe(a.keeperLane);
  });

  it('rewards choosing the open gap and shooting on the green marker', () => {
    const state = createGoalRush(sampleInput(), seeded(11));
    chooseGoalLane(state, state.targetLane);
    readyAtTarget(state);
    expect(shootGoalRush(state)).toBe(true);
    expect(state.end).toBe('goal');
    expect(state.score).toBeCloseTo(0.9);
    expect(goalRushResult(state, sampleInput(), state.elapsedMs).metrics.outcome).toBe(1);
  });

  it('keeps one-button shooting and a wrong gap below a strong result', () => {
    const state = createGoalRush(sampleInput(), seeded(12));
    readyAtTarget(state);
    expect(shootGoalRush(state)).toBe(true);
    expect(state.score).toBeLessThan(0.35);

    const wrong = createGoalRush(sampleInput(), seeded(13));
    chooseGoalLane(wrong, wrong.targetLane === 'left' ? 'right' : 'left');
    readyAtTarget(wrong);
    shootGoalRush(wrong);
    expect(wrong.score).toBeLessThan(0.35);
  });

  it('gives skilled players a wider timing window and ends a missed chance cleanly', () => {
    const lower = createGoalRush(sampleInput({ skills: { finishing: 2 } }), seeded(2));
    const higher = createGoalRush(sampleInput({ skills: { finishing: 19 } }), seeded(2));
    expect(higher.windowHalfMs).toBeGreaterThan(lower.windowHalfMs);
    const missed = createGoalRush(sampleInput(), seeded(8));
    stepGoalRush(missed, 100);
    while (missed.phase !== 'over') stepGoalRush(missed, 100);
    expect(missed.end).toBe('too_slow');
    expect(() => MinigameResultSchema.parse(goalRushResult(missed, sampleInput(), missed.elapsedMs))).not.toThrow();
  });

  it('works for passes as well as shots', () => {
    const input = sampleInput({ kind: 'pass', defenders: 2, keeper: false });
    const state = createGoalRush(input, seeded(33));
    chooseGoalLane(state, state.targetLane);
    readyAtTarget(state);
    shootGoalRush(state);
    expect(state.end).toBe('found');
    expect(goalRushResult(state, input, state.elapsedMs).metrics.outcome).toBe(1);
  });
});
