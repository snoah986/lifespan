/**
 * Order Juggling — pure queue-and-timer simulation.
 *
 * Orders arrive with patience bars, need a sequence of station steps, and each station locks for a
 * cooldown after use. Nothing here touches the DOM or a clock: the host feeds `advanceOrder` with
 * real frame times and normalised actions, and the seeded rng only decides what arrives next.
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
import type { OrderSkin } from './skins';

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

export const ORDER_JUGGLING_ID = 'order_juggling';

/** Orders start arriving after a short read-in. */
export const SPAWN_LEAD_IN_MS = 1200;
/** Largest frame step accepted from the host (survives tab stalls). */
export const MAX_STEP_MS = 100;
/** Patience cost of pressing the wrong station. */
export const WRONG_STATION_PENALTY_MS = 1500;
/** Patience cost of trying a station that is still cooling down. */
export const BLOCKED_STATION_PENALTY_MS = 800;

/** How each intensity changes the room. Pay/mastery scaling stays in the contract. */
export const JUGGLE_PACING: Readonly<
  Record<Intensity, { arrivalMultiplier: number; patienceMultiplier: number; slotBonus: number; cooldownMultiplier: number }>
> = {
  minimal: { arrivalMultiplier: 1.25, patienceMultiplier: 1.2, slotBonus: -1, cooldownMultiplier: 1.1 },
  standard: { arrivalMultiplier: 1, patienceMultiplier: 1, slotBonus: 0, cooldownMultiplier: 1 },
  intense: { arrivalMultiplier: 0.82, patienceMultiplier: 0.85, slotBonus: 1, cooldownMultiplier: 0.85 },
};

export interface OrderConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  /** Average time between arrivals. */
  readonly arrivalIntervalMs: number;
  /** Base patience at arrival. */
  readonly patienceMs: number;
  /** Orders that can wait at once before arrivals are turned away. */
  readonly maxActive: number;
  /** Steps each order needs, 2–4. */
  readonly stepsPerTask: number;
  /** How long a station locks after one step. */
  readonly cooldownMs: number;
}

export interface OrderStep {
  readonly station: number;
  readonly label: string;
}

export interface OrderTask {
  readonly id: number;
  readonly title: string;
  readonly steps: readonly OrderStep[];
  stepIndex: number;
  patienceMs: number;
  readonly maxPatienceMs: number;
  readonly arrivedMs: number;
}

export interface OrderStats {
  spawned: number;
  served: number;
  lost: number;
  skipped: number;
  walkedOut: number;
  stepsCompleted: number;
  wrongStation: number;
  stationBlocked: number;
  /** Sum of patience left (0–1) over served orders. */
  patienceSum: number;
}

export interface OrderState {
  readonly config: OrderConfig;
  readonly skin: OrderSkin;
  elapsedMs: number;
  tasks: OrderTask[];
  /** Remaining cooldown per station, ms. */
  readonly stations: number[];
  nextSpawnMs: number;
  nextTaskId: number;
  selectedTaskId: number | null;
  selectedStation: number;
  streak: number;
  bestStreak: number;
  stats: OrderStats;
  lastMessage: string | null;
  finished: boolean;
}

export interface OrderTick {
  spawned: number;
  lost: number;
  skipped: number;
  finished: boolean;
}

export type ExecuteKind = 'step' | 'served' | 'wrong' | 'blocked' | 'idle';

export interface ExecuteOutcome {
  readonly kind: ExecuteKind;
  readonly taskId: number | null;
  readonly station: number;
  readonly label: string | null;
  readonly patienceRatio: number;
}

export interface OrderSummary {
  readonly stats: OrderStats;
  readonly config: OrderConfig;
  readonly skinId: OrderSkin['id'];
  readonly bestStreak: number;
  readonly elapsedMs: number;
}

/* ------------------------------------------------------------------ setup */

export function createOrderConfig(input: MinigameInput): OrderConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = JUGGLE_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const arrivalIntervalMs = Math.max(
    1800,
    Math.round((lerp(9500, 4200, difficulty) * pacing.arrivalMultiplier) / 50) * 50,
  );
  const patienceMs = Math.max(6000, Math.round((lerp(28000, 15000, difficulty) * pacing.patienceMultiplier) / 500) * 500);
  const maxActive = Math.round(clamp(2 + 2 * difficulty + pacing.slotBonus, 1, 5));
  const stepsPerTask = 2 + (difficulty >= 0.4 ? 1 : 0) + (difficulty >= 0.75 ? 1 : 0);
  const cooldownMs = Math.max(900, Math.round((lerp(3600, 2000, difficulty) * pacing.cooldownMultiplier) / 100) * 100);

  return { difficulty, intensity, sessionSeconds, arrivalIntervalMs, patienceMs, maxActive, stepsPerTask, cooldownMs };
}

export function expectedTaskCount(config: OrderConfig): number {
  const usable = config.sessionSeconds * 1000 - SPAWN_LEAD_IN_MS;
  return Math.max(1, Math.floor(usable / config.arrivalIntervalMs));
}

export function createOrderState(config: OrderConfig, skin: OrderSkin): OrderState {
  return {
    config,
    skin,
    elapsedMs: 0,
    tasks: [],
    stations: [0, 0, 0],
    nextSpawnMs: SPAWN_LEAD_IN_MS,
    nextTaskId: 1,
    selectedTaskId: null,
    selectedStation: 0,
    streak: 0,
    bestStreak: 0,
    stats: {
      spawned: 0,
      served: 0,
      lost: 0,
      skipped: 0,
      walkedOut: 0,
      stepsCompleted: 0,
      wrongStation: 0,
      stationBlocked: 0,
      patienceSum: 0,
    },
    lastMessage: null,
    finished: false,
  };
}

/* ------------------------------------------------------------------ orders */

/** A sequence of steps that never asks for the same station twice in a row. */
function rollSteps(skin: OrderSkin, count: number, rng: RandomStream): OrderStep[] {
  const steps: OrderStep[] = [];
  let previous = -1;
  for (let i = 0; i < count; i++) {
    let station = rng.int(0, 2);
    if (station === previous) station = (station + rng.int(1, 2)) % 3;
    previous = station;
    const labels = skin.stepLabels[station]!;
    steps.push({ station, label: labels[rng.int(0, labels.length - 1)]! });
  }
  return steps;
}

function spawnTask(state: OrderState, rng: RandomStream): void {
  const steps = rollSteps(state.skin, state.config.stepsPerTask, rng);
  const maxPatienceMs = Math.round(state.config.patienceMs * (0.9 + rng.next() * 0.2));
  const task: OrderTask = {
    id: state.nextTaskId++,
    title: state.skin.taskNames[rng.int(0, state.skin.taskNames.length - 1)]!,
    steps,
    stepIndex: 0,
    patienceMs: maxPatienceMs,
    maxPatienceMs,
    arrivedMs: state.elapsedMs,
  };
  state.tasks.push(task);
  state.stats.spawned += 1;
  if (state.selectedTaskId === null) state.selectedTaskId = task.id;
}

export function selectedTask(state: OrderState): OrderTask | null {
  return state.tasks.find((task) => task.id === state.selectedTaskId) ?? null;
}

export function nextStep(task: OrderTask): OrderStep | null {
  return task.steps[task.stepIndex] ?? null;
}

function selectFallback(state: OrderState): void {
  if (state.selectedTaskId === null || !state.tasks.some((task) => task.id === state.selectedTaskId)) {
    state.selectedTaskId = state.tasks[0]?.id ?? null;
  }
}

/* ----------------------------------------------------------------- advance */

/**
 * Advance the room by one host frame. Patience only drains for orders already on the board;
 * arrivals are skipped (not lost) when the board is full, so a fast player is never punished by a
 * queue of ghosts.
 */
export function advanceOrder(state: OrderState, dtMs: number, rng: RandomStream): OrderTick {
  const tick: OrderTick = { spawned: 0, lost: 0, skipped: 0, finished: state.finished };
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return tick;

  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) return tick;

  const step = Math.min(dtMs, MAX_STEP_MS, remaining);
  state.elapsedMs += step;

  for (let i = 0; i < state.stations.length; i++) {
    state.stations[i] = Math.max(0, (state.stations[i] ?? 0) - step);
  }

  const survivors: OrderTask[] = [];
  for (const task of state.tasks) {
    task.patienceMs -= step;
    if (task.patienceMs <= 0) {
      state.stats.lost += 1;
      tick.lost += 1;
      state.streak = 0;
      state.lastMessage = `${task.title} gave up`;
      continue;
    }
    survivors.push(task);
  }
  state.tasks = survivors;
  selectFallback(state);

  while (state.nextSpawnMs <= state.elapsedMs) {
    if (state.tasks.length < state.config.maxActive) {
      spawnTask(state, rng);
      tick.spawned += 1;
    } else {
      state.stats.skipped += 1;
      tick.skipped += 1;
    }
    state.nextSpawnMs += state.config.arrivalIntervalMs;
  }

  if (state.elapsedMs >= sessionMs) {
    state.finished = true;
    tick.finished = true;
  }
  return tick;
}

/* ----------------------------------------------------------------- actions */

export function cycleTask(state: OrderState, delta: 1 | -1): void {
  if (state.tasks.length === 0) {
    state.selectedTaskId = null;
    return;
  }
  const ids = state.tasks.map((task) => task.id);
  const current = state.selectedTaskId === null ? -1 : ids.indexOf(state.selectedTaskId);
  const next = current < 0 ? 0 : (current + delta + ids.length) % ids.length;
  state.selectedTaskId = ids[next] ?? ids[0] ?? null;
}

export function cycleStation(state: OrderState, delta: 1 | -1): void {
  state.selectedStation = (state.selectedStation + delta + 3) % 3;
}

/**
 * Work the next step of the selected order at the selected station.
 * Wrong station or a station still on cooldown costs patience; a completed order frees the slot.
 */
export function executeSelected(state: OrderState): ExecuteOutcome {
  const task = selectedTask(state);
  if (state.finished || !task) {
    return { kind: 'idle', taskId: null, station: state.selectedStation, label: null, patienceRatio: 0 };
  }
  const step = nextStep(task);
  if (!step) return { kind: 'idle', taskId: task.id, station: state.selectedStation, label: null, patienceRatio: 0 };

  const patienceRatio = clamp01(task.patienceMs / task.maxPatienceMs);

  if ((state.stations[state.selectedStation] ?? 0) > 0) {
    state.stats.stationBlocked += 1;
    task.patienceMs = Math.max(1, task.patienceMs - BLOCKED_STATION_PENALTY_MS);
    state.streak = 0;
    state.lastMessage = `${state.skin.stationLabels[state.selectedStation]} is still busy`;
    return { kind: 'blocked', taskId: task.id, station: state.selectedStation, label: step.label, patienceRatio };
  }

  if (state.selectedStation !== step.station) {
    state.stats.wrongStation += 1;
    task.patienceMs = Math.max(1, task.patienceMs - WRONG_STATION_PENALTY_MS);
    state.streak = 0;
    state.lastMessage = `Wrong station — ${step.label} belongs at ${state.skin.stationLabels[step.station]}`;
    return { kind: 'wrong', taskId: task.id, station: state.selectedStation, label: step.label, patienceRatio };
  }

  state.stations[step.station] = state.config.cooldownMs;
  task.stepIndex += 1;
  state.stats.stepsCompleted += 1;
  state.streak += 1;
  state.bestStreak = Math.max(state.bestStreak, state.streak);

  if (task.stepIndex >= task.steps.length) {
    state.stats.served += 1;
    state.stats.patienceSum += patienceRatio;
    state.tasks = state.tasks.filter((candidate) => candidate !== task);
    state.selectedTaskId = null;
    selectFallback(state);
    state.lastMessage = `${task.title} done (${Math.round(patienceRatio * 100)}% patience left)`;
    return { kind: 'served', taskId: task.id, station: step.station, label: step.label, patienceRatio };
  }

  state.lastMessage = step.label;
  return { kind: 'step', taskId: task.id, station: step.station, label: step.label, patienceRatio };
}

/** Comp an order and send it away: no lost customer, but no credit either. */
export function walkOutSelected(state: OrderState): boolean {
  const task = selectedTask(state);
  if (!task || state.finished) return false;
  state.tasks = state.tasks.filter((candidate) => candidate !== task);
  state.stats.walkedOut += 1;
  state.streak = 0;
  state.selectedTaskId = null;
  selectFallback(state);
  state.lastMessage = `${task.title} sent away`;
  return true;
}

/* ----------------------------------------------------------------- scoring */

export function summarize(state: OrderState): OrderSummary {
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    bestStreak: state.bestStreak,
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
  };
}

/**
 * Serving orders well matters most, then picking the right station, then how much patience was left.
 * A long unbroken run is worth a little extra; walking orders out never scores.
 */
export function computeScore(summary: OrderSummary): number {
  const { stats, config } = summary;
  const expected = expectedTaskCount(config);
  const servedRate = clamp01(stats.served / expected);
  const accuracy = clamp01(
    stats.stepsCompleted / Math.max(1, stats.stepsCompleted + stats.wrongStation + stats.stationBlocked),
  );
  const timeliness = stats.served > 0 ? clamp01(stats.patienceSum / stats.served) : 0;
  const streak = clamp01(summary.bestStreak / Math.max(1, expected * config.stepsPerTask * 0.6));
  return clamp01(0.5 * servedRate + 0.28 * accuracy + 0.14 * timeliness + 0.08 * streak);
}

export function masteryGainFor(score: number): number {
  return Math.round(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6) * 1000) / 1000;
}

export function metricsFrom(summary: OrderSummary): Record<string, number> {
  const { stats, config } = summary;
  return {
    ordersSpawned: stats.spawned,
    ordersServed: stats.served,
    ordersLost: stats.lost,
    ordersSkipped: stats.skipped,
    ordersWalkedOut: stats.walkedOut,
    stepsCompleted: stats.stepsCompleted,
    wrongStation: stats.wrongStation,
    stationBlocked: stats.stationBlocked,
    patienceLeft: round3(stats.served > 0 ? stats.patienceSum / stats.served : 0),
    streakMax: summary.bestStreak,
    expectedOrders: expectedTaskCount(config),
    maxActive: config.maxActive,
    stepsPerOrder: config.stepsPerTask,
    accuracy: round3(stats.stepsCompleted / Math.max(1, stats.stepsCompleted + stats.wrongStation + stats.stationBlocked)),
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

/** The three visible attributes this skin's shift exercises, scaled by performance. */
export function attributeGainsFor(score: number, skin: OrderSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: OrderSummary): string[] {
  const { stats } = summary;
  const incidents: string[] = [];
  if (stats.lost >= 3) incidents.push('orders_walked_out');
  if (stats.lost === 0 && stats.wrongStation + stats.stationBlocked === 0 && stats.served >= 3) {
    incidents.push('clean_service');
  }
  if (stats.served >= 8) incidents.push('ran_off_their_feet');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: OrderSummary,
  skin: OrderSkin,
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
