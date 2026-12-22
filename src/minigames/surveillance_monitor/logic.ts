/**
 * Surveillance Monitor — pure watch-room simulation.
 *
 * Four feeds carry timed events. Some events are real incidents; the rest are routine activity.
 * The operator picks a feed, then flags or dismisses its current event before the countdown runs
 * out. Flagging routine activity is a false alarm; dismissing or missing a real incident is a miss.
 * There is no DOM, no clock and no randomness outside the supplied RNG stream.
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
import type { SurveillanceSkin } from './skins';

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

export const SURVEILLANCE_MONITOR_ID = 'surveillance_monitor';
export const MAX_STEP_MS = 100;
export const LEAD_IN_MS = 800;
export const FEED_COUNT = 4;
export const GENUINE_RATE = 0.45;

export const SURVEILLANCE_PACING: Readonly<Record<Intensity, { spawnMult: number; patienceMult: number }>> = {
  minimal: { spawnMult: 1.2, patienceMult: 1.2 },
  standard: { spawnMult: 1, patienceMult: 1 },
  intense: { spawnMult: 0.82, patienceMult: 0.8 },
};

export interface SurveillanceConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly spawnIntervalMs: number;
  readonly patienceMs: number;
  readonly genuineRate: number;
  readonly expectedEvents: number;
  readonly expectedIncidents: number;
}

export interface MonitorEvent {
  readonly id: number;
  readonly genuine: boolean;
  readonly label: string;
  readonly detail: string;
  remainingMs: number;
  readonly patienceMs: number;
}

export interface FeedState {
  readonly index: number;
  readonly label: string;
  event: MonitorEvent | null;
}

export interface MonitorStats {
  spawned: number;
  incidents: number;
  noise: number;
  flagged: number;
  dismissed: number;
  caught: number;
  missed: number;
  falseAlarms: number;
  cleared: number;
  ignored: number;
}

export interface MonitorState {
  readonly config: SurveillanceConfig;
  readonly skin: SurveillanceSkin;
  readonly feeds: FeedState[];
  selected: number;
  elapsedMs: number;
  spawnTimerMs: number;
  nextEventId: number;
  stats: MonitorStats;
  lastMessage: string | null;
  finished: boolean;
}

export type ResolveDecision = 'flag' | 'dismiss';
export type ResolveKind = 'caught' | 'false_alarm' | 'missed' | 'cleared' | 'quiet' | 'idle';

export interface ResolveOutcome {
  readonly kind: ResolveKind;
  readonly message: string;
}

export interface MonitorSummary {
  readonly stats: MonitorStats;
  readonly config: SurveillanceConfig;
  readonly skinId: SurveillanceSkin['id'];
  readonly elapsedMs: number;
}

/* ------------------------------------------------------------------ setup */

export function createSurveillanceConfig(input: MinigameInput): SurveillanceConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = SURVEILLANCE_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const spawnIntervalMs = Math.max(
    500,
    Math.round((lerp(2200, 1300, difficulty) * pacing.spawnMult) / 25) * 25,
  );
  const patienceMs = Math.max(2000, Math.round((lerp(7000, 4200, difficulty) * pacing.patienceMult) / 25) * 25);
  const usable = Math.max(0, sessionSeconds * 1000 - LEAD_IN_MS);
  const expectedEvents = Math.max(1, Math.floor(usable / spawnIntervalMs));
  const expectedIncidents = Math.max(1, Math.round(expectedEvents * GENUINE_RATE));

  return {
    difficulty,
    intensity,
    sessionSeconds,
    spawnIntervalMs,
    patienceMs,
    genuineRate: GENUINE_RATE,
    expectedEvents,
    expectedIncidents,
  };
}

export function createMonitorState(config: SurveillanceConfig, skin: SurveillanceSkin): MonitorState {
  return {
    config,
    skin,
    feeds: skin.feeds.map((label, index) => ({ index, label, event: null })),
    selected: 0,
    elapsedMs: 0,
    spawnTimerMs: LEAD_IN_MS,
    nextEventId: 1,
    stats: {
      spawned: 0,
      incidents: 0,
      noise: 0,
      flagged: 0,
      dismissed: 0,
      caught: 0,
      missed: 0,
      falseAlarms: 0,
      cleared: 0,
      ignored: 0,
    },
    lastMessage: null,
    finished: false,
  };
}

/* ------------------------------------------------------------------ events */

export function spawnEvent(state: MonitorState, rng: RandomStream): MonitorEvent | null {
  const empty = state.feeds.filter((feed) => feed.event === null);
  if (empty.length === 0) return null;
  const feed = empty[rng.int(0, empty.length - 1)]!;
  const genuine = rng.next() < state.config.genuineRate;
  const pool = genuine ? state.skin.incidents : state.skin.noise;
  const template = pool[rng.int(0, pool.length - 1)]!;
  const event: MonitorEvent = {
    id: state.nextEventId++,
    genuine,
    label: template.label,
    detail: template.detail,
    remainingMs: state.config.patienceMs,
    patienceMs: state.config.patienceMs,
  };
  feed.event = event;
  state.stats.spawned += 1;
  if (genuine) state.stats.incidents += 1;
  else state.stats.noise += 1;
  if (state.selected === feed.index) state.lastMessage = null;
  return event;
}

export function advanceMonitor(state: MonitorState, rng: RandomStream, dtMs: number): { finished: boolean } {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return { finished: state.finished };
  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) {
    state.finished = true;
    return { finished: true };
  }
  const step = Math.min(dtMs, MAX_STEP_MS, remaining);
  state.elapsedMs += step;

  for (const feed of state.feeds) {
    const event = feed.event;
    if (!event) continue;
    event.remainingMs -= step;
    if (event.remainingMs <= 0) {
      if (event.genuine) {
        state.stats.missed += 1;
        state.lastMessage = `Missed incident: ${event.label} on ${feed.label}`;
      } else {
        state.stats.ignored += 1;
      }
      feed.event = null;
    }
  }

  state.spawnTimerMs -= step;
  let guard = 0;
  while (state.spawnTimerMs <= 0 && state.elapsedMs < sessionMs && guard++ < 16) {
    state.spawnTimerMs += state.config.spawnIntervalMs;
    spawnEvent(state, rng);
  }

  if (state.elapsedMs >= sessionMs) state.finished = true;
  return { finished: state.finished };
}

/* ------------------------------------------------------------------ actions */

export function cycleFeed(state: MonitorState, delta: number): number {
  if (state.finished) return state.selected;
  const count = state.feeds.length;
  state.selected = ((state.selected + delta) % count + count) % count;
  return state.selected;
}

export function selectFeed(state: MonitorState, index: number): number {
  if (state.finished) return state.selected;
  const count = state.feeds.length;
  if (Number.isInteger(index) && index >= 0 && index < count) state.selected = index;
  return state.selected;
}

export function selectedFeed(state: MonitorState): FeedState {
  return state.feeds[state.selected] ?? state.feeds[0]!;
}

export function resolveSelected(state: MonitorState, decision: ResolveDecision): ResolveOutcome {
  if (state.finished) return { kind: 'idle', message: 'Session complete' };
  const feed = selectedFeed(state);
  const event = feed.event;
  if (!event) {
    const message = `${feed.label} is quiet — nothing to log.`;
    state.lastMessage = message;
    return { kind: 'quiet', message };
  }

  let outcome: ResolveOutcome;
  if (decision === 'flag') {
    state.stats.flagged += 1;
    if (event.genuine) {
      state.stats.caught += 1;
      outcome = { kind: 'caught', message: `Incident flagged on ${feed.label} — response sent.` };
    } else {
      state.stats.falseAlarms += 1;
      outcome = { kind: 'false_alarm', message: `False alarm on ${feed.label} — that was routine.` };
    }
  } else {
    state.stats.dismissed += 1;
    if (event.genuine) {
      state.stats.missed += 1;
      outcome = { kind: 'missed', message: `Real incident dismissed on ${feed.label} — missed.` };
    } else {
      state.stats.cleared += 1;
      outcome = { kind: 'cleared', message: `Routine activity cleared on ${feed.label}.` };
    }
  }

  feed.event = null;
  state.lastMessage = outcome.message;
  return outcome;
}

/* ------------------------------------------------------------------ scoring */

export function summarize(state: MonitorState): MonitorSummary {
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
  };
}

export function decisionsCount(stats: MonitorStats): number {
  return stats.flagged + stats.dismissed;
}

export function effectiveCaught(stats: MonitorStats): number {
  return Math.max(0, stats.caught - 0.4 * stats.falseAlarms);
}

export function detectionRate(summary: MonitorSummary): number {
  return clamp01(effectiveCaught(summary.stats) / Math.max(1, summary.config.expectedIncidents));
}

export function precisionRate(summary: MonitorSummary): number {
  const { stats } = summary;
  return stats.flagged > 0 ? clamp01(stats.caught / stats.flagged) : 0;
}

export function disciplineRate(summary: MonitorSummary): number {
  const { stats, config } = summary;
  return clamp01(1 - stats.falseAlarms / Math.max(1, config.expectedIncidents * 0.5));
}

export function participationRate(summary: MonitorSummary): number {
  return clamp01(decisionsCount(summary.stats) / Math.max(1, summary.config.expectedEvents * 0.25));
}

export function computeScore(summary: MonitorSummary): number {
  const raw = 0.55 * detectionRate(summary) + 0.25 * precisionRate(summary) + 0.2 * disciplineRate(summary);
  return clamp01(raw * participationRate(summary));
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function metricsFrom(summary: MonitorSummary): Record<string, number> {
  const { stats, config } = summary;
  return {
    spawned: stats.spawned,
    incidents: stats.incidents,
    noise: stats.noise,
    flagged: stats.flagged,
    dismissed: stats.dismissed,
    caught: stats.caught,
    missed: stats.missed,
    falseAlarms: stats.falseAlarms,
    cleared: stats.cleared,
    ignored: stats.ignored,
    detection: round3(detectionRate(summary)),
    precision: round3(precisionRate(summary)),
    discipline: round3(disciplineRate(summary)),
    expectedEvents: config.expectedEvents,
    expectedIncidents: config.expectedIncidents,
    spawnIntervalMs: config.spawnIntervalMs,
    patienceMs: config.patienceMs,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

export function attributeGainsFor(score: number, skin: SurveillanceSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: MonitorSummary): string[] {
  const { stats, config } = summary;
  const incidents: string[] = [];
  if (stats.falseAlarms >= 4) incidents.push('false_alarm_run');
  if (stats.caught >= config.expectedIncidents && stats.falseAlarms === 0 && stats.missed === 0) {
    incidents.push('sharp_eye');
  }
  if (stats.missed === 0 && stats.falseAlarms === 0 && stats.caught >= Math.max(1, Math.round(config.expectedIncidents * 0.4))) {
    incidents.push('clean_watch');
  }
  if (decisionsCount(stats) === 0) incidents.push('quiet_shift');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: MonitorSummary,
  skin: SurveillanceSkin,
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
