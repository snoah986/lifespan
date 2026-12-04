/**
 * Crisis Control — pure incident-board simulation.
 *
 * Incidents arrive on a seeded schedule, escalate while unattended and feed the exposure meter.
 * The player has a handful of crew slots: dispatch a crew to an incident and it burns the incident
 * down; resolve it and the crew goes on cooldown before it can be sent out again. Lose the room if
 * exposure reaches 100; otherwise survive to the end of the shift. No DOM and no clocks: the host
 * feeds frames and actions.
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
import { CRISIS_KINDS, type CrisisKind, type CrisisSkin } from './skins';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export const CRISIS_CONTROL_ID = 'crisis_control' as const;
export const MAX_STEP_MS = 100;
/** Containment dominates; a cool room, few breaches and time on the clock fill in the rest. */
export const CRISIS_WEIGHTS = { containment: 0.5, exposure: 0.3, response: 0.12, clock: 0.08 } as const;
/** Severity points burned per second by one assigned crew. */
export const CONTAIN_RATE = 10;

export const CRISIS_PACING: Readonly<
  Record<Intensity, { spawn: number; escalation: number; crews: number; exposure: number; cooldown: number }>
> = {
  minimal: { spawn: 1.2, escalation: -0.8, crews: 1, exposure: -0.2, cooldown: 0.5 },
  standard: { spawn: 0, escalation: 0, crews: 0, exposure: 0, cooldown: 0 },
  intense: { spawn: -0.9, escalation: 0.9, crews: -1, exposure: 0.2, cooldown: -0.5 },
};

export interface CrisisConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly spawnInterval: number;
  readonly escalationRate: number;
  readonly crewCount: number;
  readonly cooldownSeconds: number;
  readonly maxActive: number;
  readonly exposureRate: number;
  readonly breachPenalty: number;
}

export interface CrisisIncident {
  readonly id: number;
  readonly kind: CrisisKind;
  readonly label: string;
  /** 0–100. At 100 the incident breaches. */
  severity: number;
  readonly spawnedAtMs: number;
  assignedCrew: number | null;
  resolved: boolean;
  breached: boolean;
}

export interface CrisisCrew {
  readonly id: number;
  readonly name: string;
  assignedTo: number | null;
  /** Elapsed time (ms) before this crew is free again. */
  cooldownUntilMs: number;
}

export interface CrisisStats {
  dispatches: number;
  recalls: number;
  contained: number;
  breaches: number;
  refused: number;
  peakExposure: number;
}

export type CrisisEnding = 'timeout' | 'overflow';

export interface CrisisState {
  readonly config: CrisisConfig;
  readonly skin: CrisisSkin;
  readonly incidents: CrisisIncident[];
  readonly crews: CrisisCrew[];
  exposure: number;
  elapsedMs: number;
  spawnTimerMs: number;
  nextIncidentId: number;
  spawnedCount: number;
  selectedIncidentId: number | null;
  stats: CrisisStats;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  reason: CrisisEnding | null;
}

export function createCrisisConfig(input: MinigameInput): CrisisConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = CRISIS_PACING[intensity];
  const sessionSeconds = Math.round(clamp(input.targetDurationSec, 20, 300));

  return {
    difficulty,
    intensity,
    sessionSeconds,
    spawnInterval: round2(clamp(6.5 - difficulty * 2.6 + pacing.spawn, 1.6, 7)),
    escalationRate: round2(clamp(2.4 + difficulty * 3.6 + pacing.escalation, 1.2, 9)),
    crewCount: Math.round(clamp(4 - difficulty * 1.5 + pacing.crews, 2, 5)),
    cooldownSeconds: round2(clamp(3.2 - difficulty * 1.8 + pacing.cooldown, 0.8, 4.5)),
    maxActive: Math.round(clamp(3 + (sessionSeconds >= 90 ? 1 : 0), 3, 5)),
    exposureRate: round2(clamp(1.5 + difficulty * 1.4 + pacing.exposure, 0.8, 4)),
    breachPenalty: round1(16 + difficulty * 12),
  };
}

function buildCrews(skin: CrisisSkin, count: number): CrisisCrew[] {
  const crews: CrisisCrew[] = [];
  for (let i = 0; i < count; i++) {
    crews.push({
      id: i + 1,
      name: skin.roster[i % skin.roster.length] ?? `Crew ${i + 1}`,
      assignedTo: null,
      cooldownUntilMs: 0,
    });
  }
  return crews;
}

export function createCrisisState(
  input: MinigameInput,
  skin: CrisisSkin,
  rng: RandomStream,
): CrisisState {
  const config = createCrisisConfig(input);
  const state: CrisisState = {
    config,
    skin,
    incidents: [],
    crews: buildCrews(skin, config.crewCount),
    exposure: 0,
    elapsedMs: 0,
    spawnTimerMs: config.spawnInterval * 1000 * 0.6,
    nextIncidentId: 1,
    spawnedCount: 0,
    selectedIncidentId: null,
    stats: { dispatches: 0, recalls: 0, contained: 0, breaches: 0, refused: 0, peakExposure: 0 },
    status: `${skin.role} has the board. Keep exposure under 100.`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
  };

  // Open with two incidents already on the board so the first frames are never empty.
  spawnIncident(state, rng, 8 + config.difficulty * 4);
  spawnIncident(state, rng, 6 + config.difficulty * 4);
  state.selectedIncidentId = state.incidents[0]?.id ?? null;
  return state;
}

/** Add one incident if the board has room. Returns it, or null when the board is full. */
export function spawnIncident(
  state: CrisisState,
  rng: RandomStream,
  severity?: number,
): CrisisIncident | null {
  const active = state.incidents.filter((incident) => !incident.resolved);
  if (active.length >= state.config.maxActive) return null;

  const kind = rng.pick(CRISIS_KINDS);
  const incident: CrisisIncident = {
    id: state.nextIncidentId++,
    kind,
    label: state.skin.incidentLabels[kind],
    severity: clamp(severity ?? 6 + state.config.difficulty * 8 + rng.next() * 4, 1, 100),
    spawnedAtMs: state.elapsedMs,
    assignedCrew: null,
    resolved: false,
    breached: false,
  };
  state.incidents.push(incident);
  state.spawnedCount += 1;
  return incident;
}

export function activeIncidents(state: CrisisState): CrisisIncident[] {
  return state.incidents.filter((incident) => !incident.resolved);
}

export function availableCrews(state: CrisisState): CrisisCrew[] {
  return state.crews.filter(
    (crew) => crew.assignedTo === null && crew.cooldownUntilMs <= state.elapsedMs,
  );
}

export function selectedIncident(state: CrisisState): CrisisIncident | null {
  return state.incidents.find((incident) => incident.id === state.selectedIncidentId) ?? null;
}

/** Move the board cursor across the active incidents. Returns the new incident id. */
export function selectIncident(state: CrisisState, delta: number): number | null {
  const active = activeIncidents(state);
  if (active.length === 0) {
    state.selectedIncidentId = null;
    return null;
  }
  const current = active.findIndex((incident) => incident.id === state.selectedIncidentId);
  const index = current < 0 ? 0 : (current + delta + active.length * 4) % active.length;
  state.selectedIncidentId = active[index]!.id;
  return state.selectedIncidentId;
}

function releaseCrew(state: CrisisState, crewId: number): void {
  const crew = state.crews.find((candidate) => candidate.id === crewId);
  if (!crew) return;
  crew.assignedTo = null;
  crew.cooldownUntilMs = state.elapsedMs + state.config.cooldownSeconds * 1000;
}

export type DispatchOutcome = 'assigned' | 'no_crew' | 'missing';

/** Send the first free crew to an incident (reassigning if one is already there). */
export function dispatchCrew(
  state: CrisisState,
  incidentId: number | null = state.selectedIncidentId,
): DispatchOutcome {
  if (state.finished) return 'missing';
  const incident = state.incidents.find(
    (candidate) => candidate.id === incidentId && !candidate.resolved,
  );
  if (!incident) {
    state.status = 'That incident is already off the board.';
    state.lastOutcome = 'bad';
    return 'missing';
  }

  const crew = availableCrews(state)[0];
  if (!crew) {
    state.stats.refused += 1;
    state.status = `No ${state.skin.crewNoun} free — the room is stretched.`;
    state.lastOutcome = 'bad';
    return 'no_crew';
  }

  if (incident.assignedCrew !== null && incident.assignedCrew !== crew.id) {
    releaseCrew(state, incident.assignedCrew);
    state.stats.recalls += 1;
  }
  crew.assignedTo = incident.id;
  incident.assignedCrew = crew.id;
  state.stats.dispatches += 1;
  state.selectedIncidentId = incident.id;
  state.status = `${crew.name} on ${incident.label.toLowerCase()} (${Math.round(incident.severity)}%).`;
  state.lastOutcome = 'good';
  return 'assigned';
}

/** Pull the crew off an incident; it still pays the cooldown. */
export function recallCrew(state: CrisisState, incidentId: number | null = state.selectedIncidentId): boolean {
  if (state.finished) return false;
  const incident = state.incidents.find(
    (candidate) => candidate.id === incidentId && !candidate.resolved,
  );
  if (!incident || incident.assignedCrew === null) return false;
  const crew = state.crews.find((candidate) => candidate.id === incident.assignedCrew);
  releaseCrew(state, incident.assignedCrew);
  incident.assignedCrew = null;
  state.stats.recalls += 1;
  state.status = `${crew?.name ?? 'The crew'} pulled off ${incident.label.toLowerCase()}.`;
  state.lastOutcome = 'neutral';
  return true;
}

export interface CrisisTick {
  finished: boolean;
  reason: CrisisEnding | null;
}

export function tickCrisis(state: CrisisState, deltaMs: number, rng: RandomStream): CrisisTick {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_STEP_MS);
  const seconds = step / 1000;
  state.elapsedMs += step;

  for (const incident of state.incidents) {
    if (incident.resolved) continue;
    const assigned = incident.assignedCrew !== null;

    if (assigned) {
      incident.severity = clamp(incident.severity - CONTAIN_RATE * seconds, 0, 100);
      state.exposure += (incident.severity / 100) * state.config.exposureRate * 0.3 * seconds;
    } else {
      incident.severity = clamp(incident.severity + state.config.escalationRate * seconds, 0, 100);
      state.exposure += (incident.severity / 100) * state.config.exposureRate * seconds;
    }

    if (incident.severity >= 100) {
      incident.severity = 100;
      incident.resolved = true;
      incident.breached = true;
      state.stats.breaches += 1;
      state.exposure += state.config.breachPenalty;
      if (incident.assignedCrew !== null) releaseCrew(state, incident.assignedCrew);
      incident.assignedCrew = null;
      state.status = `${incident.label} breached — exposure +${state.config.breachPenalty}.`;
      state.lastOutcome = 'bad';
    } else if (assigned && incident.severity <= 0) {
      incident.severity = 0;
      incident.resolved = true;
      state.stats.contained += 1;
      if (incident.assignedCrew !== null) releaseCrew(state, incident.assignedCrew);
      incident.assignedCrew = null;
      state.status = `${incident.label} contained. Crew cycling back in ${state.config.cooldownSeconds}s.`;
      state.lastOutcome = 'good';
    }
  }

  state.exposure = clamp(state.exposure, 0, 100);
  state.stats.peakExposure = Math.max(state.stats.peakExposure, Math.round(state.exposure * 10) / 10);

  state.spawnTimerMs -= step;
  if (state.spawnTimerMs <= 0) {
    const incident = spawnIncident(state, rng);
    if (incident && state.selectedIncidentId === null) state.selectedIncidentId = incident.id;
    state.spawnTimerMs = state.config.spawnInterval * 1000 * (0.85 + rng.next() * 0.3);
  }

  if (state.exposure >= 100) {
    finish(state, 'overflow');
    return { finished: true, reason: state.reason };
  }
  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    finish(state, 'timeout');
    return { finished: true, reason: state.reason };
  }
  return { finished: false, reason: null };
}

function finish(state: CrisisState, reason: CrisisEnding): void {
  state.finished = true;
  state.reason = reason;
  if (reason === 'overflow') {
    state.status = 'Exposure hit 100. The room is lost.';
    state.lastOutcome = 'bad';
  } else {
    state.status = 'Clock run out; the room held.';
  }
}

/* ------------------------------------------------------------------ scoring */

export function containmentRatio(state: CrisisState): number {
  return state.spawnedCount === 0 ? 0 : clamp01(state.stats.contained / state.spawnedCount);
}

export function crisisScore(state: CrisisState): number {
  const containment = containmentRatio(state);
  const exposureHealth = 1 - clamp(state.exposure, 0, 100) / 100;
  const response = 1 - clamp01(state.spawnedCount === 0 ? 0 : state.stats.breaches / state.spawnedCount);
  const clock =
    state.reason === 'overflow'
      ? clamp01(state.elapsedMs / (state.config.sessionSeconds * 1000))
      : state.reason === 'timeout'
        ? 1
        : 0;
  return clamp01(
    CRISIS_WEIGHTS.containment * containment +
      CRISIS_WEIGHTS.exposure * exposureHealth +
      CRISIS_WEIGHTS.response * response +
      CRISIS_WEIGHTS.clock * clock,
  );
}

export interface CrisisSummary {
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

export function summarizeCrisis(state: CrisisState): CrisisSummary {
  const containment = containmentRatio(state);
  const incidents: string[] = [];
  if (state.reason === 'overflow') incidents.push('exposure_overflow');
  if (state.reason === 'timeout') incidents.push('room_held');
  if (state.stats.breaches > 0) incidents.push('breach');
  if (state.stats.refused > 0) incidents.push('hands_full');
  if (state.stats.contained > 0 && state.stats.breaches === 0 && state.stats.contained === state.spawnedCount) {
    incidents.push('clean_sweep');
  }

  const score = round3(crisisScore(state));
  return {
    score,
    metrics: {
      contained: state.stats.contained,
      spawned: state.spawnedCount,
      breaches: state.stats.breaches,
      containment: round3(containment),
      exposure: round1(state.exposure),
      peakExposure: state.stats.peakExposure,
      dispatches: state.stats.dispatches,
      recalls: state.stats.recalls,
      refused: state.stats.refused,
      crewCount: state.config.crewCount,
      cooldownSeconds: state.config.cooldownSeconds,
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
      sessionSeconds: state.config.sessionSeconds,
      held: state.reason === 'timeout' ? 1 : 0,
    },
    incidents,
    masteryGain: round3(clamp01(0.1 + 0.25 * score)),
  };
}

export function buildCrisisResult(
  state: CrisisState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeCrisis(state);
  const gains: Partial<Record<string, number>> = {};
  if (!autoResolved) {
    for (const attribute of state.skin.attributes) gains[attribute] = round3(0.05 + 0.3 * summary.score);
  }
  const result: MinigameResult = {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score: summary.score,
    grade: gradeForScore(summary.score),
    completed: true,
    autoResolved,
    durationMs: Math.max(0, Math.round(durationMs)),
    attributeGains: gains as MinigameResult['attributeGains'],
    masteryGain: summary.masteryGain,
    metrics: summary.metrics,
    incidents: summary.incidents,
  };
  return MinigameResultSchema.parse(result);
}
