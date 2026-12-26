/** Goal Rush: read which gap the keeper and the last defender leave, then shoot when the marker reaches green. */
import type { SwipeMomentContext } from '../../contracts/sport';
import type { RandomStream } from '../../engine/rng';
import { gradeForScore, MinigameResultSchema, type MinigameInput, type MinigameResult } from '../types';
import { contextOf } from './logic';
import { skillLevel } from './odds';

export type GoalLane = 'left' | 'centre' | 'right';
export type GoalRushEnd = 'goal' | 'found' | 'saved' | 'blocked' | 'wide' | 'cut_out' | 'too_slow';

export const GOAL_RUSH_READY_MS = 1_100;
export const GOAL_RUSH_TARGET_MS = 3_300;
export const GOAL_RUSH_WARNING_MS = 3_050;
export const GOAL_RUSH_END_MS = 5_100;
export const GOAL_RUSH_AFTER_MS = 1_500;

export interface GoalRushState {
  readonly context: SwipeMomentContext;
  readonly skill: number;
  readonly targetLane: GoalLane;
  readonly keeperLane: GoalLane;
  /** The lane a defender closes. A penalty has no defenders, so there it is a second open gap. */
  readonly blockerLane: GoalLane;
  readonly targetAtMs: number;
  readonly windowHalfMs: number;
  elapsedMs: number;
  phase: 'setup' | 'ready' | 'over';
  selectedLane?: GoalLane;
  end?: GoalRushEnd;
  overAtMs?: number;
  score: number;
  accuracy: number;
  power: number;
  ratingDelta: number;
  message?: string;
  messageUntilMs?: number;
}

const LANES: readonly GoalLane[] = ['left', 'centre', 'right'];
const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));
const clamp01 = (n: number): number => clamp(n, 0, 1);

function laneAt(rng: RandomStream): GoalLane {
  return LANES[Math.min(2, Math.floor(rng.next() * LANES.length))]!;
}

/** Skill widens the green window; pressure tightens it a little, never to a frame-perfect tap. */
export function createGoalRush(input: MinigameInput, rng: RandomStream): GoalRushState {
  const context = contextOf(input);
  const skill = skillLevel(context);
  const keeperLane = laneAt(rng);
  const openLanes = LANES.filter((lane) => lane !== keeperLane);
  const targetLane = openLanes[Math.min(1, Math.floor(rng.next() * openLanes.length))]!;
  return {
    context,
    skill,
    targetLane,
    keeperLane,
    blockerLane: openLanes.find((lane) => lane !== targetLane)!,
    targetAtMs: GOAL_RUSH_TARGET_MS,
    windowHalfMs: clamp(245 + skill * 12 - context.pressure * 55, 200, 450),
    elapsedMs: 0,
    phase: 'setup',
    score: 0,
    accuracy: 0,
    power: 0,
    ratingDelta: 0,
  };
}

const settle = (elapsedMs: number): number => {
  const t = clamp01((elapsedMs - 1_300) / 900);
  return t * t * (3 - 2 * t);
};

/** Where the keeper stands across the goal, 0 left to 2 right. He starts in the middle, then commits. */
export function keeperAt(state: GoalRushState): number {
  const t = settle(state.elapsedMs);
  return 1 + (LANES.indexOf(state.keeperLane) - 1) * t + Math.sin(state.elapsedMs / 170) * 0.09 * (1 - t * 0.6);
}

/** Where the last defender stands. He starts in the gap that will open, so it has to be read, not remembered. */
export function blockerAt(state: GoalRushState): number {
  const from = LANES.indexOf(state.targetLane);
  return from + (LANES.indexOf(state.blockerLane) - from) * settle(state.elapsedMs) + Math.sin(state.elapsedMs / 230) * 0.05;
}

export function isPass(state: GoalRushState): boolean {
  return state.context.kind === 'pass' || state.context.kind === 'cross';
}

export function isOpen(state: GoalRushState, lane: GoalLane | undefined): boolean {
  return lane === state.targetLane || (lane === state.blockerLane && state.context.defenders === 0);
}

export function chooseGoalLane(state: GoalRushState, lane: GoalLane): void {
  if (state.phase !== 'over') state.selectedLane = lane;
}

function finish(state: GoalRushState, end: GoalRushEnd, score: number, accuracy: number): void {
  state.phase = 'over';
  state.end = end;
  state.overAtMs = state.elapsedMs;
  state.accuracy = clamp01(accuracy);
  state.score = clamp(score, 0, 0.9);
  state.power = Math.round(state.accuracy * 100) / 100;
  state.ratingDelta = end === 'goal' || end === 'found' ? 0.45 + state.accuracy * 0.35 : state.accuracy > 0.7 ? -0.05 : -0.2;
}

/** A tap before the green window gets a plain cue; an actual attempt can only happen once the gap opens. */
export function shootGoalRush(state: GoalRushState): boolean {
  if (state.phase !== 'ready') return false;
  const now = state.elapsedMs;
  const distance = Math.abs(now - state.targetAtMs);
  if (now < state.targetAtMs - state.windowHalfMs) {
    state.message = 'Wait for green';
    state.messageUntilMs = now + 700;
    return false;
  }

  const timing = clamp01(1 - distance / state.windowHalfMs);
  const onGap = isOpen(state, state.selectedLane);
  if (onGap && timing > 0) {
    const end = isPass(state) ? 'found' : 'goal';
    finish(state, end, 0.57 + timing * 0.33, timing);
    return true;
  }

  const near = clamp01(1 - distance / (state.windowHalfMs * 2.4));
  const score = onGap ? 0.18 + near * 0.24 : 0.12 + near * 0.08;
  const end: GoalRushEnd = isPass(state) ? 'cut_out'
    : onGap ? (now > state.targetAtMs + state.windowHalfMs * 2 ? 'wide' : 'saved')
      : state.selectedLane === state.blockerLane ? 'blocked' : 'saved';
  finish(state, end, score, near);
  return true;
}

export function stepGoalRush(state: GoalRushState, stepMs: number): void {
  state.elapsedMs += clamp(stepMs, 0, 100);
  if (state.phase === 'setup' && state.elapsedMs >= GOAL_RUSH_READY_MS) state.phase = 'ready';
  if (state.phase === 'ready' && state.elapsedMs > GOAL_RUSH_END_MS) finish(state, 'too_slow', 0.08, 0);
  if (state.messageUntilMs !== undefined && state.elapsedMs >= state.messageUntilMs) {
    state.message = undefined;
    state.messageUntilMs = undefined;
  }
}

export function goalLaneAction(lane: GoalLane): 'left' | 'up' | 'right' {
  return lane === 'left' ? 'left' : lane === 'right' ? 'right' : 'up';
}

export function goalRushEndWord(end: GoalRushEnd): string {
  return {
    goal: 'GOAL!', found: 'A teammate gets there.', saved: 'The keeper saves it.', blocked: 'The defence gets in the way.',
    wide: 'Just wide.', cut_out: 'The pass is cut out.', too_slow: 'The chance closes.',
  }[end];
}

export function goalRushScore(state: GoalRushState): number { return state.score; }

export function goalRushResult(state: GoalRushState, input: MinigameInput, durationMs: number): MinigameResult {
  const outcome = state.end === 'goal' || state.end === 'found';
  const result: MinigameResult = {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score: state.score,
    grade: gradeForScore(state.score),
    completed: true,
    autoResolved: false,
    durationMs: Math.max(0, Math.round(durationMs)),
    attributeGains: {},
    masteryGain: 0,
    metrics: { accuracy: Math.round(state.accuracy * 100) / 100, power: state.power, outcome: outcome ? 1 : 0, ratingDelta: state.ratingDelta },
    incidents: [],
  };
  return MinigameResultSchema.parse(result) as MinigameResult;
}
