import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import { blockerAt, chooseGoalLane, createGoalRush, goalRushResult, keeperAt, shootGoalRush, stepGoalRush } from './goalRush';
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

  it('leaves the gap to be read: the keeper and defender settle before the green window, not at the start', () => {
    const lanes = ['left', 'centre', 'right'];
    for (let seed = 0; seed < 20; seed++) {
      const state = createGoalRush(sampleInput(), seeded(seed));
      expect(Math.abs(Math.round(blockerAt(state)))).toBe(lanes.indexOf(state.targetLane));
      while (state.elapsedMs < 2_300) stepGoalRush(state, 50);
      expect(Math.abs(Math.round(keeperAt(state)))).toBe(lanes.indexOf(state.keeperLane));
      expect(Math.abs(Math.round(blockerAt(state)))).toBe(lanes.indexOf(state.blockerLane));
    }
  });

  it('counts either side of the keeper as open on a penalty, and says who stopped the ball otherwise', () => {
    const pen = createGoalRush(sampleInput({ kind: 'penalty', defenders: 0 }), seeded(5));
    chooseGoalLane(pen, pen.blockerLane);
    readyAtTarget(pen);
    shootGoalRush(pen);
    expect(pen.end).toBe('goal');
    for (const [lane, end] of [['keeperLane', 'saved'], ['blockerLane', 'blocked']] as const) {
      const state = createGoalRush(sampleInput(), seeded(6));
      chooseGoalLane(state, state[lane]);
      readyAtTarget(state);
      shootGoalRush(state);
      expect(state.end).toBe(end);
    }
  });
});
