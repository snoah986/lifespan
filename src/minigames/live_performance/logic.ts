/**
 * Live Performance — pure seeded show simulation.
 *
 * Cues arrive inside a timing window. A safe move protects the room; a showstopper can lift the
 * roof or empty it. Hype, composure and stamina all move, and the room can walk out.
 */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  INTENSITIES,
  MinigameResultSchema,
  gradeForScore,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { resolveLiveSkin, type LiveSkin, type PerformanceCue } from './skins';

export const LIVE_PERFORMANCE_ID = 'live_performance';
export const MAX_LIVE_STEP_MS = 120;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(Number.isFinite(value) ? value : 0, 0, 1);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export type LiveMove = 'safe' | 'showstopper' | 'recover';
export type LiveEnding = 'finale' | 'walkout';

export interface LiveConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly cueIntervalMs: number;
  readonly cueWindowMs: number;
  readonly mastery: number;
}

export interface LiveCueState extends PerformanceCue {
  readonly instanceId: number;
  readonly windowTotalMs: number;
  windowMs: number;
}

export interface LiveStats {
  safe: number;
  showstoppers: number;
  showstopperHits: number;
  showstopperMisses: number;
  missed: number;
  recovered: number;
  streak: number;
  bestStreak: number;
}

export interface LiveState {
  readonly skin: LiveSkin;
  readonly config: LiveConfig;
  activeCue: LiveCueState | null;
  hype: number;
  composure: number;
  stamina: number;
  cueTimerMs: number;
  elapsedMs: number;
  nextCueId: number;
  stats: LiveStats;
  momentum: number[];
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  reason: LiveEnding | null;
}

const PACING: Readonly<Record<Intensity, { cue: number; window: number }>> = {
  minimal: { cue: 1.15, window: 1.2 },
  standard: { cue: 1, window: 1 },
  intense: { cue: 0.78, window: 0.8 },
};

export function createLiveConfig(input: MinigameInput): LiveConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = PACING[intensity];
  return {
    difficulty,
    intensity,
    sessionSeconds: Math.round(clamp(input.targetDurationSec, 20, 300)),
    cueIntervalMs: Math.round(clamp((7200 - difficulty * 2400) * pacing.cue, 2300, 12000)),
    cueWindowMs: Math.round(clamp((2400 - difficulty * 650) * pacing.window, 800, 3800)),
    mastery: clamp(input.mastery, 0, 20),
  };
}

export function createLiveState(input: MinigameInput, skin: LiveSkin, rng: RandomStream): LiveState {
  const config = createLiveConfig(input);
  const state: LiveState = {
    skin,
    config,
    activeCue: null,
    hype: 42,
    composure: 78,
    stamina: 88,
    cueTimerMs: config.cueIntervalMs * 0.35,
    elapsedMs: 0,
    nextCueId: 1,
    stats: {
      safe: 0,
      showstoppers: 0,
      showstopperHits: 0,
      showstopperMisses: 0,
      missed: 0,
      recovered: 0,
      streak: 0,
      bestStreak: 0,
    },
    momentum: [0],
    status: `${skin.role} steps into ${skin.venue}.`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
  };
  spawnCue(state, rng);
  return state;
}

export function spawnCue(state: LiveState, rng: RandomStream): LiveCueState {
  const cue = rng.pick(state.skin.cues);
  const active: LiveCueState = {
    ...cue,
    instanceId: state.nextCueId++,
    windowTotalMs: state.config.cueWindowMs,
    windowMs: state.config.cueWindowMs,
  };
  state.activeCue = active;
  state.status = `CUE: ${active.label} — safe or showstopper?`;
  state.lastOutcome = 'neutral';
  return active;
}

export function availableLiveMoves(): readonly LiveMove[] {
  return ['safe', 'showstopper', 'recover'];
}

export function liveMoveLabel(move: LiveMove): string {
  return move === 'safe' ? 'SAFE' : move === 'showstopper' ? 'SHOWSTOPPER' : 'RECOVER';
}

function shift(state: LiveState, key: 'hype' | 'composure' | 'stamina', amount: number): void {
  state[key] = clamp(state[key] + amount, 0, 100);
}

function recordMomentum(state: LiveState): void {
  state.momentum.push(clamp((state.hype - 50) / 50, -1, 1));
  if (state.momentum.length > 48) state.momentum.shift();
}

function reject(state: LiveState, move: LiveMove, message: string): LiveOutcome {
  state.status = message;
  state.lastOutcome = 'bad';
  return { ok: false, move, message };
}

export interface LiveOutcome {
  readonly ok: boolean;
  readonly move: LiveMove;
  readonly message: string;
}

/** Take the reliable version of the cue; timing still matters for how much it lands. */
export function safeMove(state: LiveState): LiveOutcome {
  if (state.finished) return reject(state, 'safe', 'The show is over.');
  const cue = state.activeCue;
  if (!cue) return reject(state, 'safe', 'No cue is live yet.');
  const timing = clamp01(cue.windowMs / Math.max(1, cue.windowTotalMs));
  const gain = 5 + timing * 6 + (state.stamina > 40 ? 1 : 0);
  shift(state, 'hype', gain);
  shift(state, 'composure', 1.5);
  shift(state, 'stamina', -(4 + (1 - timing) * 3));
  state.stats.safe += 1;
  state.activeCue = null;
  recordMomentum(state);
  state.status = `${cue.safeLabel}. The room stays with you.`;
  state.lastOutcome = 'good';
  return { ok: true, move: 'safe', message: state.status };
}

/** The swing. Success is composure, stamina, mastery and timing against difficulty. */
export function showstopperMove(state: LiveState, rng: RandomStream): LiveOutcome {
  if (state.finished) return reject(state, 'showstopper', 'The show is over.');
  const cue = state.activeCue;
  if (!cue) return reject(state, 'showstopper', 'No cue is live yet.');
  const timing = clamp01(cue.windowMs / Math.max(1, cue.windowTotalMs));
  const chance = clamp01(
    0.16 +
      (state.composure / 100) * 0.34 +
      (state.stamina / 100) * 0.22 +
      (state.config.mastery / 20) * 0.1 +
      timing * 0.12 -
      state.config.difficulty * 0.28,
  );
  state.stats.showstoppers += 1;
  state.activeCue = null;
  if (rng.next() < chance) {
    const gain = 11 + timing * 8;
    shift(state, 'hype', gain);
    shift(state, 'composure', -6);
    shift(state, 'stamina', -16);
    state.stats.showstopperHits += 1;
    state.stats.streak += 1;
    state.stats.bestStreak = Math.max(state.stats.bestStreak, state.stats.streak);
    recordMomentum(state);
    state.status = `${cue.showstopperLabel}. It lands — the room erupts.`;
    state.lastOutcome = 'good';
    return { ok: true, move: 'showstopper', message: state.status };
  }
  shift(state, 'hype', -6);
  shift(state, 'composure', -14);
  shift(state, 'stamina', -8);
  state.stats.showstopperMisses += 1;
  state.stats.streak = 0;
  recordMomentum(state);
  state.status = `${cue.showstopperLabel}. It misses; you have to recover the room.`;
  state.lastOutcome = 'bad';
  return { ok: true, move: 'showstopper', message: state.status };
}

/** Breathe, reset the shoulders and take a little air out of the room. */
export function recoverMove(state: LiveState): LiveOutcome {
  if (state.finished) return reject(state, 'recover', 'The show is over.');
  const hadCue = state.activeCue !== null;
  state.activeCue = null;
  shift(state, 'composure', 15);
  shift(state, 'stamina', 12);
  shift(state, 'hype', hadCue ? -3 : -1.5);
  state.stats.recovered += 1;
  recordMomentum(state);
  state.status = hadCue ? 'You let the cue pass and reset the room.' : 'You take a breath between beats.';
  state.lastOutcome = 'neutral';
  return { ok: true, move: 'recover', message: state.status };
}

export function executeLiveMove(state: LiveState, move: LiveMove, rng: RandomStream): LiveOutcome {
  switch (move) {
    case 'safe':
      return safeMove(state);
    case 'showstopper':
      return showstopperMove(state, rng);
    case 'recover':
      return recoverMove(state);
  }
}

function missCue(state: LiveState): void {
  const cue = state.activeCue;
  if (!cue) return;
  state.activeCue = null;
  shift(state, 'hype', -4);
  shift(state, 'composure', -7);
  shift(state, 'stamina', -3);
  state.stats.missed += 1;
  recordMomentum(state);
  state.status = `${cue.label} passes unanswered. The room cools.`;
  state.lastOutcome = 'bad';
}

function finish(state: LiveState, reason: LiveEnding): void {
  state.finished = true;
  state.reason = reason;
  state.status = reason === 'walkout' ? 'The room has emptied. The show is over.' : `Finale: ${state.skin.winLabel}.`;
  state.lastOutcome = reason === 'walkout' ? 'bad' : 'neutral';
}

export function tickLive(
  state: LiveState,
  deltaMs: number,
  rng: RandomStream,
): { finished: boolean; reason: LiveEnding | null } {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_LIVE_STEP_MS);
  if (step <= 0) return { finished: false, reason: null };
  state.elapsedMs += step;

  if (state.activeCue) {
    state.activeCue.windowMs = Math.max(0, state.activeCue.windowMs - step);
    if (state.activeCue.windowMs <= 0) missCue(state);
  } else {
    state.cueTimerMs -= step;
    if (state.cueTimerMs <= 0) {
      spawnCue(state, rng);
      state.cueTimerMs = state.config.cueIntervalMs * (0.82 + rng.next() * 0.4);
    }
  }

  if (state.composure <= 0 || state.stamina <= 0) {
    finish(state, 'walkout');
    return { finished: true, reason: 'walkout' };
  }
  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    finish(state, 'finale');
    return { finished: true, reason: 'finale' };
  }
  return { finished: false, reason: null };
}

export function liveScore(state: LiveState): number {
  const hype = clamp01(state.hype / 100);
  const composure = clamp01(state.composure / 100);
  const stamina = clamp01(state.stamina / 100);
  const answered = state.stats.safe + state.stats.showstopperHits + state.stats.showstopperMisses;
  const consistency = clamp01(state.stats.safe / Math.max(1, answered));
  const risk = clamp01(state.stats.showstopperHits / Math.max(1, state.stats.showstoppers));
  return clamp01(0.5 * hype + 0.2 * composure + 0.15 * stamina + 0.1 * consistency + 0.05 * risk);
}

export interface LiveSummary {
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

export function summarizeLive(state: LiveState): LiveSummary {
  const score = round3(liveScore(state));
  const incidents: string[] = [];
  if (state.reason === 'walkout') incidents.push('walkout');
  if (state.reason === 'finale') incidents.push(state.hype >= 65 ? 'standing_ovation' : 'finale');
  if (state.stats.showstopperHits > 0) incidents.push('showstopper_landed');
  if (state.stats.showstopperMisses > 0) incidents.push('showstopper_missed');
  if (state.stats.missed > 0) incidents.push('cue_missed');
  if (state.stats.bestStreak >= 2) incidents.push('hot_streak');
  return {
    score,
    metrics: {
      hype: round2(state.hype),
      composure: round2(state.composure),
      stamina: round2(state.stamina),
      safe: state.stats.safe,
      showstoppers: state.stats.showstoppers,
      showstopperHits: state.stats.showstopperHits,
      showstopperMisses: state.stats.showstopperMisses,
      missed: state.stats.missed,
      recovered: state.stats.recovered,
      bestStreak: state.stats.bestStreak,
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
      sessionSeconds: state.config.sessionSeconds,
      finale: state.reason === 'finale' ? 1 : 0,
    },
    incidents,
    masteryGain: round3(clamp01(0.1 + 0.25 * score)),
  };
}

export function buildLiveResult(
  state: LiveState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeLive(state);
  const score = autoResolved ? Math.min(AUTO_RESOLVE_SCORE_CAP, summary.score) : summary.score;
  const gains: Partial<Record<string, number>> = {};
  if (!autoResolved) {
    for (const attribute of state.skin.attributes) gains[attribute] = round3(0.05 + 0.3 * score);
  }
  return MinigameResultSchema.parse({
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: gradeForScore(score),
    completed: true,
    autoResolved,
    durationMs: Math.max(0, Math.round(durationMs)),
    attributeGains: gains as MinigameResult['attributeGains'],
    masteryGain: autoResolved ? Math.min(summary.masteryGain, round3(0.1 + 0.25 * score)) : summary.masteryGain,
    metrics: summary.metrics,
    incidents: summary.incidents,
  });
}

export function createSessionState(
  input: MinigameInput,
  rng: RandomStream,
): { skin: LiveSkin; state: LiveState } {
  const skin = resolveLiveSkin(input);
  return { skin, state: createLiveState(input, skin, rng) };
}
