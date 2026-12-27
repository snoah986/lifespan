/**
 * Athletics scene for match play (§8b). Replaces the temporary stand-in entirely.
 */
import type { RandomStream } from '../../../../engine/rng';
import {
  Fx,
  clamp,
  clamp01,
  defaultLook,
  drawClockRing,
  drawPerson,
  drawPrompt,
  drawSpeechBubble,
  drawStaminaArc,
  hudColorsFrom,
  type BotWarning,
  type InputState,
  type PersonLook,
  type PoseName,
} from '../../../kit';
import type { SceneContext, SceneDebug, SceneFrame, SceneModule, SceneResult, SceneView } from '../contract';

export type EventMode = 'sprint' | 'distance' | 'field' | 'throw';

export interface AthState {
  readonly durationMs: number;
  readonly difficulty: number;
  readonly eventMode: EventMode;
  readonly rng: RandomStream;

  elapsedMs: number;

  // Race rhythm.
  readonly strideCadenceMs: number;
  readonly strideWindowMs: number;
  readonly expectedStrides: number;
  nextStrideAtMs: number;
  strideActive: boolean;
  strideStartMs: number;
  strideResolved: boolean;
  strideIndex: number;
  strideExpected: 'left' | 'right';
  strideCount: number;
  strideQualitySum: number;
  bestStrideQuality: number;
  strideMisses: number;
  progress: number;

  // Field / throw attempts.
  readonly attemptWindowMs: number;
  readonly attemptTimes: readonly number[];
  nextAttemptIndex: number;
  attemptActive: boolean;
  attemptStartMs: number;
  attemptResolved: boolean;
  attempts: number;
  attemptQualitySum: number;
  bestAttemptQuality: number;
  attemptMisses: number;

  energy: number;
  breatheCooldownMs: number;
  lastBreatheWarnAtMs: number;
  breatheWarnCount: number;

  pose: PoseName;
  poseUntilMs: number;
  outcome: 'none' | 'hit' | 'miss';
  outcomeAtMs: number;
  inputFeedbackAtMs: number;

  warnings: BotWarning[];
  look: PersonLook;
  rival: PersonLook;
  fx: Fx;
  sound: SceneContext['sound'];
}

const FIRST_STRIDE_AT_MS = 420;
const STRIDE_TARGET_MS = 210;
const BREATHE_ENERGY = 0.34;
const BREATHE_COOLDOWN_MS = 520;
const BREATHE_HOLD_MS = 220;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function eventModeOf(event: string): EventMode {
  const key = event.trim().toLowerCase();
  if (/jump/.test(key)) return 'field';
  if (/shot|throw|put|discus|javelin/.test(key)) return 'throw';
  if (/800|1500|mile|5k|10k|marathon|cross|distance|road/.test(key)) return 'distance';
  return 'sprint';
}

function strideCadence(difficulty: number): number {
  return Math.round(920 - 280 * clamp01(difficulty));
}

function attemptTimes(durationMs: number): readonly number[] {
  return [Math.round(durationMs * 0.22), Math.round(durationMs * 0.5), Math.round(durationMs * 0.78)];
}

function create(ctx: SceneContext): AthState {
  const difficulty = clamp01(ctx.difficulty);
  const cadence = strideCadence(difficulty);
  const expected = Math.max(1, Math.floor((ctx.durationMs - FIRST_STRIDE_AT_MS) / cadence) + 1);
  const mode = eventModeOf(ctx.event);
  const state: AthState = {
    durationMs: ctx.durationMs,
    difficulty,
    eventMode: mode,
    rng: ctx.rng,
    elapsedMs: 0,
    strideCadenceMs: cadence,
    strideWindowMs: 220,
    expectedStrides: expected,
    nextStrideAtMs: FIRST_STRIDE_AT_MS,
    strideActive: false,
    strideStartMs: 0,
    strideResolved: false,
    strideIndex: 0,
    strideExpected: 'left',
    strideCount: 0,
    strideQualitySum: 0,
    bestStrideQuality: 0,
    strideMisses: 0,
    progress: 0,
    attemptWindowMs: 450,
    attemptTimes: attemptTimes(ctx.durationMs),
    nextAttemptIndex: 0,
    attemptActive: false,
    attemptStartMs: 0,
    attemptResolved: false,
    attempts: 0,
    attemptQualitySum: 0,
    bestAttemptQuality: 0,
    attemptMisses: 0,
    energy: 1,
    breatheCooldownMs: 0,
    lastBreatheWarnAtMs: -10000,
    breatheWarnCount: 0,
    pose: 'idle',
    poseUntilMs: 0,
    outcome: 'none',
    outcomeAtMs: -10000,
    inputFeedbackAtMs: -10000,
    warnings: [],
    look: defaultLook(101, { year: ctx.year, age: 0.24, outfit: 'sport' }),
    rival: defaultLook(202, { year: ctx.year, age: 0.3, outfit: 'sport' }),
    fx: new Fx({ seed: 0x4173 + ctx.durationMs, max: 240 }),
    sound: ctx.sound,
  };
  state.fx.setBounds({ x: 0, y: 0, w: 1920, h: 1080 });
  return state;
}

function startStride(state: AthState): void {
  state.strideActive = true;
  state.strideResolved = false;
  state.strideIndex += 1;
  state.strideStartMs = state.elapsedMs;
  state.strideExpected = state.strideIndex % 2 === 0 ? 'right' : 'left';
  state.warnings.push({
    id: `stride-${state.strideIndex}`,
    atMs: state.elapsedMs,
    action: state.strideExpected,
    holdMs: 90,
    alternatives: [],
  });
  state.sound.play('tick', { volume: 0.65 });
}

function resolveStride(state: AthState, action: 'left' | 'right'): void {
  const t = state.elapsedMs - state.strideStartMs;
  const dt = t - STRIDE_TARGET_MS;
  let quality = 0;
  if (action === state.strideExpected && Math.abs(dt) <= state.strideWindowMs) {
    quality = clamp01(1 - 0.78 * (Math.abs(dt) / Math.max(1, state.strideWindowMs)));
    state.strideCount += 1;
    state.strideQualitySum += quality;
    state.bestStrideQuality = Math.max(state.bestStrideQuality, quality);
    state.progress = clamp01(state.strideCount / Math.max(1, state.expectedStrides));
    state.outcome = 'hit';
    state.outcomeAtMs = state.elapsedMs;
    state.pose = 'run';
    state.poseUntilMs = state.elapsedMs + 180;
    state.sound.play('step', { volume: 0.75 });
    state.fx.popup(quality > 0.78 ? 'CLEAN' : 'GOOD', 960, 500, { color: '#ffd166', size: 34 });
  } else {
    state.strideMisses += 1;
    state.outcome = 'miss';
    state.outcomeAtMs = state.elapsedMs;
    state.pose = 'duck';
    state.poseUntilMs = state.elapsedMs + 170;
    state.sound.play('swish', { volume: 0.55 });
  }
  if (quality > 0) state.energy = clamp01(state.energy - 0.07);
  state.strideResolved = true;
  state.strideActive = false;
  state.nextStrideAtMs = state.strideStartMs + state.strideCadenceMs;
}

function startAttempt(state: AthState): void {
  state.attemptActive = true;
  state.attemptResolved = false;
  state.attemptStartMs = state.elapsedMs;
  state.attempts += 1;
  state.warnings.push({
    id: `attempt-${state.attempts}`,
    atMs: state.elapsedMs,
    action: 'confirm',
    holdMs: 90,
    alternatives: ['alt'],
  });
  state.sound.play('tick', { volume: 0.7 });
}

function resolveAttempt(state: AthState): void {
  const t = state.elapsedMs - state.attemptStartMs;
  const dt = t - 360;
  let quality = 0;
  if (Math.abs(dt) <= state.attemptWindowMs) {
    if (Math.abs(dt) <= 120) quality = clamp01(1 - 0.72 * (Math.abs(dt) / 120));
    state.attemptQualitySum += quality;
    state.bestAttemptQuality = Math.max(state.bestAttemptQuality, quality);
    state.outcome = 'hit';
    state.outcomeAtMs = state.elapsedMs;
    state.pose = 'throw';
    state.poseUntilMs = state.elapsedMs + 240;
    state.sound.play('hit', { volume: 0.8 });
    state.fx.popup('GOOD', 960, 500, { color: '#ffd166', size: 34 });
  } else {
    state.attemptMisses += 1;
    state.outcome = 'miss';
    state.outcomeAtMs = state.elapsedMs;
    state.pose = 'duck';
    state.poseUntilMs = state.elapsedMs + 170;
    state.sound.play('swish', { volume: 0.55 });
  }
  state.energy = clamp01(state.energy - 0.1);
  state.attemptResolved = true;
  state.attemptActive = false;
}

function step(state: AthState, frame: SceneFrame): boolean | void {
  const input = frame.input;
  state.elapsedMs = Math.min(frame.elapsedMs, state.durationMs);
  const dtMs = frame.stepMs;

  if (['left', 'right', 'up', 'down', 'confirm', 'alt', 'tab_prev', 'tab_next'].some((action) => input.wasPressed(action as Parameters<typeof input.wasPressed>[0]))) {
    state.inputFeedbackAtMs = state.elapsedMs;
  }

  state.breatheCooldownMs = Math.max(0, state.breatheCooldownMs - dtMs);
  if (state.poseUntilMs <= state.elapsedMs && state.pose !== 'idle') state.pose = 'idle';

  if (input.holding('alt', BREATHE_HOLD_MS) && state.breatheCooldownMs <= 0 && state.energy < 0.995) {
    state.energy = clamp01(state.energy + BREATHE_ENERGY);
    state.breatheCooldownMs = BREATHE_COOLDOWN_MS;
    state.pose = 'run';
    state.poseUntilMs = state.elapsedMs + 150;
    state.sound.play('step', { volume: 0.55 });
    state.fx.popup('BREATHE', 960, 560, { color: '#a8e6ff', size: 28 });
  }

  if (state.energy < 0.42 && state.elapsedMs - state.lastBreatheWarnAtMs >= 1300) {
    state.breatheWarnCount += 1;
    state.lastBreatheWarnAtMs = state.elapsedMs;
    state.warnings.push({ id: `breathe-${state.breatheWarnCount}`, atMs: state.elapsedMs, action: 'alt', holdMs: 320 });
  }

  const race = state.eventMode === 'sprint' || state.eventMode === 'distance';

  if (race) {
    if (state.strideActive) {
      if (input.wasPressed('left') || input.wasPressed('right')) {
        const action = input.wasPressed('left') ? 'left' : 'right';
        if (!state.strideResolved) resolveStride(state, action);
      }
      if (state.elapsedMs - state.strideStartMs >= state.strideCadenceMs && !state.strideResolved) {
        state.strideMisses += 1;
        state.outcome = 'miss';
        state.outcomeAtMs = state.elapsedMs;
        state.pose = 'duck';
        state.poseUntilMs = state.elapsedMs + 170;
        state.strideResolved = true;
        state.strideActive = false;
        state.nextStrideAtMs = state.strideStartMs + state.strideCadenceMs;
      }
    } else if (state.elapsedMs >= state.nextStrideAtMs && state.nextStrideAtMs + state.strideCadenceMs <= state.durationMs) {
      startStride(state);
    }
  } else {
    if (state.attemptActive) {
      if (input.wasPressed('confirm') && !state.attemptResolved) resolveAttempt(state);
      if (state.elapsedMs - state.attemptStartMs >= state.attemptWindowMs && !state.attemptResolved) {
        state.attemptMisses += 1;
        state.outcome = 'miss';
        state.outcomeAtMs = state.elapsedMs;
        state.pose = 'duck';
        state.poseUntilMs = state.elapsedMs + 170;
        state.attemptResolved = true;
        state.attemptActive = false;
      }
    } else if (state.nextAttemptIndex < state.attemptTimes.length && state.elapsedMs >= state.attemptTimes[state.nextAttemptIndex]!) {
      startAttempt(state);
      state.nextAttemptIndex += 1;
    }
  }

  if (state.poseUntilMs <= state.elapsedMs && state.pose !== 'idle') state.pose = 'idle';
  state.fx.update(dtMs / 1000);
  return false;
}

function scoreOf(state: AthState): number {
  const race = state.eventMode === 'sprint' || state.eventMode === 'distance';
  if (race) {
    const timing = clamp01(state.strideQualitySum / Math.max(1, state.expectedStrides));
    const completion = state.progress;
    const control = clamp01(state.energy);
    const missed = clamp01(state.strideMisses / Math.max(1, state.expectedStrides));
    return clamp01(0.55 * timing + 0.3 * completion + 0.15 * control - 0.5 * missed);
  }
  const best = clamp01(state.bestAttemptQuality);
  const participation = clamp01(state.attempts / Math.max(1, state.attemptTimes.length));
  const control = clamp01(state.energy);
  return clamp01(0.5 * best + 0.25 * participation + 0.15 * control);
}

function markOf(state: AthState, score: number): number {
  const s = clamp01(score);
  switch (state.eventMode) {
    case 'distance':
      return round3(132 - 22 * s);
    case 'field':
      return round3(4.1 + 4.9 * s);
    case 'throw':
      return round3(7.5 + 8.5 * s);
    default:
      return round3(13.6 - 3.9 * s);
  }
}

function placeOf(score: number): number {
  return Math.max(1, Math.round(8 - 7 * clamp01(score)));
}

function metricsOf(state: AthState): Record<string, number> {
  const score = scoreOf(state);
  const race = state.eventMode === 'sprint' || state.eventMode === 'distance';
  const base: Record<string, number> = {
    mark: markOf(state, score),
    place: placeOf(score),
    energyLeft: round3(clamp01(state.energy)),
    form: 0,
  };
  if (race) {
    base.strides = state.strideCount;
    base.expectedStrides = state.expectedStrides;
    base.strideMisses = state.strideMisses;
    base.strideTiming = round3(clamp01(state.strideQualitySum / Math.max(1, state.expectedStrides)));
    base.progress = round3(state.progress);
  } else {
    base.attempts = state.attempts;
    base.expectedAttempts = state.attemptTimes.length;
    base.attemptMisses = state.attemptMisses;
    base.bestAttempt = round3(state.bestAttemptQuality);
  }
  return base;
}

function result(state: AthState, ctx: SceneContext): SceneResult {
  const score = scoreOf(state);
  const metrics = metricsOf(state);
  metrics.form = ctx.form;
  const incidents: string[] = [];
  if (state.energy <= 0.12) incidents.push('ran_out_of_gas');
  if (state.strideMisses >= 3 || state.attemptMisses >= 2) incidents.push('off_the_pace');
  if (score >= 0.65) incidents.push('clean_performance');
  if (score >= 0.88) incidents.push('record_pace');
  return {
    score,
    metrics: { ...metrics, win: score >= 0.6 ? 1 : 0 },
    incidents,
    headline: score >= 0.6 ? 'Arms up — that is the way to finish.' : 'The bell goes. Next time.',
  };
}

function auto(ctx: SceneContext, ability: number): SceneResult {
  const a = clamp01(ability);
  const mode = eventModeOf(ctx.event);
  const race = mode === 'sprint' || mode === 'distance';
  const durationMs = ctx.durationMs;
  const cadence = strideCadence(ctx.difficulty);
  const expectedStrides = Math.max(1, Math.floor((durationMs - FIRST_STRIDE_AT_MS) / cadence) + 1);
  const attempts = 3;
  const score = a;
  const mark =
    mode === 'distance'
      ? round3(132 - 22 * a)
      : mode === 'field'
        ? round3(4.1 + 4.9 * a)
        : mode === 'throw'
          ? round3(7.5 + 8.5 * a)
          : round3(13.6 - 3.9 * a);
  const metrics: Record<string, number> = {
    mark,
    place: Math.max(1, Math.round(8 - 7 * a)),
    energyLeft: 0.7,
    form: ctx.form,
    win: a >= 0.6 ? 1 : 0,
  };
  if (race) {
    metrics.strides = Math.round(expectedStrides * a);
    metrics.expectedStrides = expectedStrides;
    metrics.strideMisses = 0;
    metrics.strideTiming = round3(clamp01(a * 0.95));
    metrics.progress = 1;
  } else {
    metrics.attempts = attempts;
    metrics.expectedAttempts = attempts;
    metrics.attemptMisses = 0;
    metrics.bestAttempt = round3(clamp01(a * 0.95));
  }
  return {
    score,
    metrics,
    incidents: a >= 0.6 ? ['clean_performance'] : [],
    headline: a >= 0.6 ? 'A sharp day.' : 'Not quite today.',
  };
}

function debug(state: AthState, ctx: SceneContext): SceneDebug {
  const res = result(state, ctx);
  return {
    score: res.score,
    metrics: res.metrics,
    status: state.strideActive || state.attemptActive ? 'in action' : 'between actions',
  };
}

function warnings(state: AthState): readonly BotWarning[] {
  return state.warnings;
}

export const createAthletics = create;
export const stepAthletics = step;
export const resultAthletics = result;
export const autoAthletics = auto;
export const debugAthletics = debug;
export const warningsAthletics = warnings;

const sceneModule: SceneModule<AthState> = {
  create,
  step,
  draw: (() => {}) as any,
  result,
  auto,
  debug,
  warnings,
};

// draw is supplied by draw.ts via index.ts re-export; keep this module pure.
export { create, step, result, auto, debug, warnings };
export default sceneModule;
