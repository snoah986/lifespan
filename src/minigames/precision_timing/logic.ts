/**
 * Precision Timing — pure steady-hand simulation.
 *
 * The needle sits on a dial and trembles with the hand. Left and Right nudge it; holding Brace
 * halves the tremor but also slows your hand. Commit scores the needle against a narrow tolerance
 * band: the closer to the centre, the better the cut, and a miss spoils the piece and tires the hand.
 * Nothing here touches the DOM or a clock.
 */
import type { RandomStream } from '../../engine/rng';
import {
  INTENSITIES,
  MinigameResultSchema,
  gradeForScore,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import type { PrecisionSkin } from './skins';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}
function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export const PRECISION_TIMING_ID = 'precision_timing';
export const MAX_STEP_MS = 100;
export const LEAD_IN_MS = 600;
export const START_STEADINESS = 1;
export const FATIGUE_HIT = 0.006;
export const FATIGUE_MISS = 0.03;
export const BRACE_TREMOR_FACTOR = 0.45;
export const BRACE_SPEED_FACTOR = 0.55;

export const PRECISION_PACING: Readonly<
  Record<
    Intensity,
    { commitMult: number; tremorPeriodMult: number; tremorMult: number; toleranceMult: number; nudgeMult: number }
  >
> = {
  minimal: { commitMult: 1.15, tremorPeriodMult: 1.2, tremorMult: 0.8, toleranceMult: 1.18, nudgeMult: 1.1 },
  standard: { commitMult: 1, tremorPeriodMult: 1, tremorMult: 1, toleranceMult: 1, nudgeMult: 1 },
  intense: { commitMult: 0.85, tremorPeriodMult: 0.85, tremorMult: 1.2, toleranceMult: 0.82, nudgeMult: 0.9 },
};

export interface PrecisionConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly commitMs: number;
  readonly tremorPeriodMs: number;
  readonly tremorAmplitude: number;
  readonly bandHalfWidth: number;
  readonly nudgeSpeed: number;
  readonly nudgeStep: number;
  readonly expectedTasks: number;
}

export interface PrecisionStats {
  commits: number;
  hits: number;
  misses: number;
  qualitySum: number;
  bestQuality: number;
}

export interface PrecisionState {
  readonly config: PrecisionConfig;
  readonly skin: PrecisionSkin;
  elapsedMs: number;
  beatRemainingMs: number;
  needle: number;
  bandCenter: number;
  steadiness: number;
  leftHeld: boolean;
  rightHeld: boolean;
  braced: boolean;
  currentTask: string;
  stats: PrecisionStats;
  lastMessage: string | null;
  finished: boolean;
}

export interface PrecisionTick {
  finished: boolean;
}

export type PrecisionOutcomeKind = 'hit' | 'miss' | 'blocked' | 'idle';

export interface PrecisionOutcome {
  readonly kind: PrecisionOutcomeKind;
  readonly quality: number;
  readonly message: string;
}

export interface PrecisionSummary {
  readonly stats: PrecisionStats;
  readonly config: PrecisionConfig;
  readonly skinId: PrecisionSkin['id'];
  readonly elapsedMs: number;
  readonly steadiness: number;
}

/* ------------------------------------------------------------------ setup */

/** What a person needs to bring the needle into the band before each cut. */
const STEER_MS = 1900;

export function createPrecisionConfig(input: MinigameInput): PrecisionConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = PRECISION_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const commitMs = Math.max(350, Math.round((lerp(750, 480, difficulty) * pacing.commitMult) / 25) * 25);
  const tremorPeriodMs = Math.max(600, Math.round((lerp(2000, 1300, difficulty) * pacing.tremorPeriodMult) / 25) * 25);
  const tremorAmplitude = lerp(0.1, 0.18, difficulty) * pacing.tremorMult;
  const bandHalfWidth = clamp(lerp(0.085, 0.05, difficulty) * pacing.toleranceMult, 0.025, 0.14);
  const nudgeSpeed = lerp(0.55, 0.68, difficulty) * pacing.nudgeMult;
  const nudgeStep = 0.05;
  const usable = Math.max(0, sessionSeconds * 1000 - LEAD_IN_MS);
  const expectedTasks = Math.max(1, Math.floor(usable / (commitMs + STEER_MS)));

  return {
    difficulty,
    intensity,
    sessionSeconds,
    commitMs,
    tremorPeriodMs,
    tremorAmplitude,
    bandHalfWidth,
    nudgeSpeed,
    nudgeStep,
    expectedTasks,
  };
}

export function createPrecisionState(config: PrecisionConfig, skin: PrecisionSkin): PrecisionState {
  return {
    config,
    skin,
    elapsedMs: 0,
    beatRemainingMs: LEAD_IN_MS,
    needle: 0.5,
    bandCenter: 0.5,
    steadiness: START_STEADINESS,
    leftHeld: false,
    rightHeld: false,
    braced: false,
    currentTask: skin.taskNames[0] ?? 'Task',
    stats: { commits: 0, hits: 0, misses: 0, qualitySum: 0, bestQuality: 0 },
    lastMessage: null,
    finished: false,
  };
}

/* ------------------------------------------------------------------ geometry */

export function effectiveHalfWidth(state: PrecisionState): number {
  return state.config.bandHalfWidth * (0.55 + 0.45 * clamp01(state.steadiness));
}

function rollNext(state: PrecisionState, rng: RandomStream): void {
  state.bandCenter = 0.25 + rng.next() * 0.5;
  const names = state.skin.taskNames;
  if (names.length > 0) state.currentTask = names[rng.int(0, names.length - 1)] ?? state.currentTask;
}

/* ----------------------------------------------------------------- advance */

export function advancePrecision(state: PrecisionState, dtMs: number): PrecisionTick {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return { finished: state.finished };
  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) {
    state.finished = true;
    return { finished: true };
  }
  const step = Math.min(dtMs, MAX_STEP_MS, remaining);
  state.elapsedMs += step;

  if (state.beatRemainingMs > 0) {
    state.beatRemainingMs = Math.max(0, state.beatRemainingMs - step);
  } else {
    const cfg = state.config;
    const steadiness = clamp01(state.steadiness);
    const braceTremor = state.braced ? BRACE_TREMOR_FACTOR : 1;
    const braceSpeed = state.braced ? BRACE_SPEED_FACTOR : 1;
    const amp = cfg.tremorAmplitude * (1 + 0.8 * (1 - steadiness)) * braceTremor;
    const tremor = Math.sin((state.elapsedMs / cfg.tremorPeriodMs) * Math.PI * 2) * amp;
    const direction = (state.rightHeld ? 1 : 0) - (state.leftHeld ? 1 : 0);
    const speed = cfg.nudgeSpeed * (0.7 + 0.3 * steadiness) * braceSpeed * direction;
    state.needle = clamp01(state.needle + (tremor + speed) * (step / 1000));
  }

  if (state.elapsedMs >= sessionMs) state.finished = true;
  return { finished: state.finished };
}

/* ----------------------------------------------------------------- actions */

export type HoldControl = 'left' | 'right' | 'brace';

/** Press or release Left, Right or Brace. A fresh press gives one small nudge. */
export function setHold(state: PrecisionState, control: HoldControl, pressed: boolean): void {
  if (state.finished) return;
  if (control === 'left') {
    if (pressed && !state.leftHeld && state.beatRemainingMs <= 0) {
      state.needle = clamp01(state.needle - state.config.nudgeStep);
    }
    state.leftHeld = pressed;
  } else if (control === 'right') {
    if (pressed && !state.rightHeld && state.beatRemainingMs <= 0) {
      state.needle = clamp01(state.needle + state.config.nudgeStep);
    }
    state.rightHeld = pressed;
  } else {
    state.braced = pressed;
  }
}

export function clearHolds(state: PrecisionState): void {
  state.leftHeld = false;
  state.rightHeld = false;
  state.braced = false;
}

function blockedMessage(state: PrecisionState): string {
  return `Setting up the next piece — ${(state.beatRemainingMs / 1000).toFixed(1)}s`;
}

/** Commit the cut at the needle's current position. */
export function performCommit(state: PrecisionState, rng?: RandomStream): PrecisionOutcome {
  if (state.finished) return { kind: 'idle', quality: 0, message: 'Session complete' };
  if (state.beatRemainingMs > 0) return { kind: 'blocked', quality: 0, message: blockedMessage(state) };

  const cfg = state.config;
  const half = effectiveHalfWidth(state);
  const distance = Math.abs(state.needle - state.bandCenter);
  let quality = 0;
  let kind: 'hit' | 'miss' = 'miss';
  let message = 'Off the line — the piece is spoiled';

  if (distance <= half) {
    kind = 'hit';
    quality = clamp01(1 - 0.7 * (distance / Math.max(0.0001, half)));
    state.stats.hits += 1;
    state.stats.qualitySum += quality;
    state.steadiness = clamp01(state.steadiness - FATIGUE_HIT);
    message = quality > 0.85 ? 'Clean cut — dead on the line' : 'Good cut — inside the band';
  } else {
    state.stats.misses += 1;
    state.steadiness = clamp01(state.steadiness - FATIGUE_MISS);
  }

  state.stats.commits += 1;
  state.stats.bestQuality = Math.max(state.stats.bestQuality, quality);
  state.beatRemainingMs = cfg.commitMs;
  state.needle = 0.5;
  state.lastMessage = message;
  if (rng) rollNext(state, rng);
  return { kind, quality, message };
}

/* ----------------------------------------------------------------- scoring */

export function summarize(state: PrecisionState): PrecisionSummary {
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
    steadiness: clamp01(state.steadiness),
  };
}

export function timingRate(summary: PrecisionSummary): number {
  return clamp01(summary.stats.qualitySum / Math.max(0.0001, summary.config.expectedTasks));
}

export function accuracyOf(summary: PrecisionSummary): number {
  return summary.stats.commits > 0 ? clamp01(summary.stats.hits / summary.stats.commits) : 0;
}

export function computeScore(summary: PrecisionSummary): number {
  const timing = timingRate(summary);
  const accuracy = accuracyOf(summary);
  const control = clamp01(summary.steadiness);
  const participation = clamp01(summary.stats.commits / Math.max(1, summary.config.expectedTasks * 0.35));
  return clamp01(0.55 * timing + (0.2 * accuracy + 0.25 * control) * participation);
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function metricsFrom(summary: PrecisionSummary): Record<string, number> {
  const { stats, config } = summary;
  return {
    commits: stats.commits,
    hits: stats.hits,
    misses: stats.misses,
    qualitySum: round3(Math.max(0, stats.qualitySum)),
    timing: round3(timingRate(summary)),
    accuracy: round3(accuracyOf(summary)),
    steadiness: round3(clamp01(summary.steadiness)),
    bestQuality: round3(clamp01(stats.bestQuality)),
    expectedTasks: config.expectedTasks,
    commitMs: config.commitMs,
    tremorPeriodMs: config.tremorPeriodMs,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

export function attributeGainsFor(score: number, skin: PrecisionSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: PrecisionSummary): string[] {
  const { stats } = summary;
  const timing = timingRate(summary);
  const incidents: string[] = [];
  if (stats.misses >= 3) incidents.push('spoiled_work');
  if (stats.bestQuality >= 0.95) incidents.push('master_cut');
  if (stats.commits > 0 && stats.misses === 0 && timing >= 0.55) incidents.push('clean_run');
  if (summary.steadiness <= 0.3) incidents.push('hand_tired');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: PrecisionSummary,
  skin: PrecisionSkin,
  options: { autoResolved: boolean; completed?: boolean; durationMs?: number; score?: number },
): MinigameResult {
  const score = round3(clamp01(options.score ?? computeScore(summary)));
  const durationMs = Math.max(0, Math.round(options.durationMs ?? summary.elapsedMs));
  return MinigameResultSchema.parse({
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: gradeForScore(score),
    completed: options.completed ?? true,
    autoResolved: options.autoResolved,
    durationMs,
    attributeGains: options.autoResolved ? {} : attributeGainsFor(score, skin),
    masteryGain: masteryGainFor(score),
    metrics: metricsFrom(summary),
    incidents: incidentsFrom(summary),
  });
}
