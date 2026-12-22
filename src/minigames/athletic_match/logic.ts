/**
 * Athletic Match — pure timing-and-energy simulation.
 *
 * A marker sweeps back and forth across a bar. Press GO while it is inside the zone for a clean
 * effort; press BREATHE to recover energy at the cost of one attempt. Low energy narrows the zone,
 * and an effort on an empty tank is weak. Nothing here touches the DOM or a clock.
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
import type { AthleticSkin } from './skins';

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

export const ATHLETIC_MATCH_ID = 'athletic_match';
export const MAX_STEP_MS = 100;
export const LEAD_IN_MS = 600;
export const START_ENERGY = 1;

export const ATHLETIC_PACING: Readonly<
  Record<Intensity, { beatMult: number; sweepMult: number; zoneMult: number; drainMult: number; recoveryMult: number }>
> = {
  minimal: { beatMult: 1.1, sweepMult: 1.12, zoneMult: 1.2, drainMult: 0.85, recoveryMult: 1.15 },
  standard: { beatMult: 1, sweepMult: 1, zoneMult: 1, drainMult: 1, recoveryMult: 1 },
  intense: { beatMult: 0.88, sweepMult: 0.9, zoneMult: 0.82, drainMult: 1.15, recoveryMult: 0.88 },
};

export interface AthleticConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly beatMs: number;
  readonly sweepMs: number;
  /** Full width of the target zone as a fraction of the bar at full energy. */
  readonly zoneWidth: number;
  readonly energyDrain: number;
  readonly restRecovery: number;
  readonly expectedAttempts: number;
}

export interface AthleticStats {
  attempts: number;
  hits: number;
  misses: number;
  rests: number;
  qualitySum: number;
  exhausted: number;
  bestQuality: number;
}

export interface AthleticState {
  readonly config: AthleticConfig;
  readonly skin: AthleticSkin;
  elapsedMs: number;
  beatRemainingMs: number;
  /** Time the marker has swept during the current ready beat. */
  beatElapsedMs: number;
  energy: number;
  zoneCenter: number;
  currentEvent: string;
  stats: AthleticStats;
  lastMessage: string | null;
  finished: boolean;
}

export interface AthleticTick {
  finished: boolean;
}

export type AthleticOutcomeKind = 'hit' | 'miss' | 'rest' | 'blocked' | 'idle';

export interface AthleticOutcome {
  readonly kind: AthleticOutcomeKind;
  readonly quality: number;
  readonly exhausted: boolean;
  readonly message: string;
}

export interface AthleticSummary {
  readonly stats: AthleticStats;
  readonly config: AthleticConfig;
  readonly skinId: AthleticSkin['id'];
  readonly elapsedMs: number;
  readonly energyLeft: number;
}

/* ------------------------------------------------------------------ setup */

export function createAthleticConfig(input: MinigameInput): AthleticConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = ATHLETIC_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const beatMs = Math.max(600, Math.round((lerp(1400, 900, difficulty) * pacing.beatMult) / 25) * 25);
  const sweepMs = Math.max(500, Math.round((lerp(1500, 950, difficulty) * pacing.sweepMult) / 25) * 25);
  const zoneWidth = clamp(lerp(0.24, 0.12, difficulty) * pacing.zoneMult, 0.06, 0.34);
  const energyDrain = lerp(0.09, 0.14, difficulty) * pacing.drainMult;
  const restRecovery = lerp(0.3, 0.22, difficulty) * pacing.recoveryMult;
  const expectedAttempts = Math.max(1, Math.floor((sessionSeconds * 1000 - LEAD_IN_MS) / beatMs));

  return { difficulty, intensity, sessionSeconds, beatMs, sweepMs, zoneWidth, energyDrain, restRecovery, expectedAttempts };
}

export function createAthleticState(config: AthleticConfig, skin: AthleticSkin): AthleticState {
  return {
    config,
    skin,
    elapsedMs: 0,
    beatRemainingMs: LEAD_IN_MS,
    beatElapsedMs: 0,
    energy: START_ENERGY,
    zoneCenter: 0.5,
    currentEvent: skin.eventNames[0] ?? 'Effort',
    stats: { attempts: 0, hits: 0, misses: 0, rests: 0, qualitySum: 0, exhausted: 0, bestQuality: 0 },
    lastMessage: null,
    finished: false,
  };
}

/* ------------------------------------------------------------------ geometry */

/** Marker position on the 0–1 bar: a triangle wave over sweepMs. */
export function markerPosition(state: AthleticState): number {
  const sweep = Math.max(1, state.config.sweepMs);
  const phase = (state.beatElapsedMs % sweep) / sweep;
  return phase < 0.5 ? phase * 2 : 2 - phase * 2;
}

/** Effective zone width shrinks as energy falls. */
export function effectiveZoneWidth(state: AthleticState): number {
  return state.config.zoneWidth * (0.6 + 0.4 * clamp01(state.energy));
}

/* ----------------------------------------------------------------- advance */

export function advanceAthletic(state: AthleticState, dtMs: number): AthleticTick {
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
    state.beatElapsedMs = 0;
  } else {
    state.beatElapsedMs += step;
  }
  if (state.elapsedMs >= sessionMs) state.finished = true;
  return { finished: state.finished };
}

/* ----------------------------------------------------------------- actions */

function rollNext(state: AthleticState, rng: RandomStream): void {
  const half = state.config.zoneWidth / 2;
  const min = half + 0.03;
  const max = 1 - half - 0.03;
  state.zoneCenter = max > min ? min + rng.next() * (max - min) : 0.5;
  const names = state.skin.eventNames;
  if (names.length > 0) state.currentEvent = names[rng.int(0, names.length - 1)] ?? state.currentEvent;
}

function blockedMessage(state: AthleticState): string {
  return `Next effort in ${(state.beatRemainingMs / 1000).toFixed(1)}s`;
}

/** Press GO: score the sweep marker against the zone and spend energy. */
export function performTry(state: AthleticState, rng?: RandomStream): AthleticOutcome {
  if (state.finished) return { kind: 'idle', quality: 0, exhausted: false, message: 'Session complete' };
  if (state.beatRemainingMs > 0) {
    return { kind: 'blocked', quality: 0, exhausted: false, message: blockedMessage(state) };
  }

  const cfg = state.config;
  const marker = markerPosition(state);
  const half = effectiveZoneWidth(state) / 2;
  const distance = Math.abs(marker - state.zoneCenter);
  const lost = state.energy <= 0.02;
  if (lost) state.stats.exhausted += 1;

  let quality = 0;
  let kind: 'hit' | 'miss' = 'miss';
  let message = 'Wide of the zone';

  if (distance <= half) {
    kind = 'hit';
    quality = clamp01(1 - 0.7 * (distance / Math.max(0.0001, half)));
    if (lost) quality *= 0.4;
    state.stats.hits += 1;
    state.stats.qualitySum += quality;
    message = lost ? 'Empty tank — the effort is weak' : quality > 0.85 ? 'Clean effort — right in the zone' : 'Good timing — inside the zone';
  } else {
    state.stats.misses += 1;
    message = lost ? 'Empty tank — wide of the zone' : 'Wide of the zone';
  }

  if (!lost) state.energy = Math.max(0, state.energy - cfg.energyDrain);
  else state.energy = 0;

  state.stats.attempts += 1;
  state.stats.bestQuality = Math.max(state.stats.bestQuality, quality);
  state.beatRemainingMs = cfg.beatMs;
  state.beatElapsedMs = 0;
  state.lastMessage = message;
  if (rng) rollNext(state, rng);
  return { kind, quality, exhausted: lost, message };
}

/** Press BREATHE: recover energy, spend one attempt's worth of time. */
export function performRest(state: AthleticState, rng?: RandomStream): AthleticOutcome {
  if (state.finished) return { kind: 'idle', quality: 0, exhausted: false, message: 'Session complete' };
  if (state.beatRemainingMs > 0) {
    return { kind: 'blocked', quality: 0, exhausted: false, message: blockedMessage(state) };
  }
  state.energy = clamp01(state.energy + state.config.restRecovery);
  state.stats.rests += 1;
  state.beatRemainingMs = state.config.beatMs;
  state.beatElapsedMs = 0;
  state.lastMessage = 'Breathe — energy back up';
  if (rng) rollNext(state, rng);
  return { kind: 'rest', quality: 0, exhausted: false, message: state.lastMessage };
}

/* ----------------------------------------------------------------- scoring */

export function summarize(state: AthleticState): AthleticSummary {
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
    energyLeft: clamp01(state.energy),
  };
}

export function timingRate(summary: AthleticSummary): number {
  return clamp01(summary.stats.qualitySum / Math.max(0.0001, summary.config.expectedAttempts));
}

export function accuracyOf(summary: AthleticSummary): number {
  return summary.stats.attempts > 0 ? clamp01(summary.stats.hits / summary.stats.attempts) : 0;
}

export function computeScore(summary: AthleticSummary): number {
  const timing = timingRate(summary);
  const accuracy = accuracyOf(summary);
  const control = clamp01(1 - Math.min(1, summary.stats.exhausted * 0.34));
  const participation = clamp01(summary.stats.attempts / Math.max(1, summary.config.expectedAttempts * 0.35));
  return clamp01(0.55 * timing + (0.2 * accuracy + 0.25 * control) * participation);
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function metricsFrom(summary: AthleticSummary): Record<string, number> {
  const { stats, config } = summary;
  return {
    attempts: stats.attempts,
    hits: stats.hits,
    misses: stats.misses,
    rests: stats.rests,
    qualitySum: round3(Math.max(0, stats.qualitySum)),
    timing: round3(timingRate(summary)),
    accuracy: round3(accuracyOf(summary)),
    energyLeft: round3(clamp01(summary.energyLeft)),
    exhausted: stats.exhausted,
    bestQuality: round3(clamp01(stats.bestQuality)),
    expectedAttempts: config.expectedAttempts,
    beatMs: config.beatMs,
    sweepMs: config.sweepMs,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

export function attributeGainsFor(score: number, skin: AthleticSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: AthleticSummary): string[] {
  const { stats } = summary;
  const timing = timingRate(summary);
  const accuracy = accuracyOf(summary);
  const incidents: string[] = [];
  if (stats.exhausted > 0) incidents.push('ran_out_of_gas');
  if (stats.misses >= 3) incidents.push('off_the_pace');
  if (stats.attempts > 0 && stats.exhausted === 0 && accuracy >= 0.85 && timing >= 0.55) {
    incidents.push('clean_performance');
  }
  if (timing >= 0.9) incidents.push('record_pace');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: AthleticSummary,
  skin: AthleticSkin,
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
