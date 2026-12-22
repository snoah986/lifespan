/**
 * Resource Management — pure stock-allocation simulation.
 *
 * Each beat brings three needs with a demand and an urgency. The player has a limited stock and
 * one plan: give units to each need, then commit before the beat ends. Units above a need's demand
 * are wasted; unmet demand counts against service. Leftover stock carries over and a small supply
 * arrives for each new beat. Nothing here touches the DOM or a clock.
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
import type { ResourceSkin } from './skins';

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

export const RESOURCE_MANAGEMENT_ID = 'resource_management';
export const MAX_STEP_MS = 100;
export const NEEDS_COUNT = 3;

export const RESOURCE_PACING: Readonly<Record<Intensity, { beatMult: number; supplyMult: number }>> = {
  minimal: { beatMult: 1.25, supplyMult: 1.15 },
  standard: { beatMult: 1, supplyMult: 1 },
  intense: { beatMult: 0.85, supplyMult: 0.85 },
};

export interface ResourceConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly beatMs: number;
  readonly totalBeats: number;
  readonly totalDurationMs: number;
  readonly startStock: number;
  readonly stockCap: number;
  readonly supplyPerBeat: number;
  readonly maxDemand: number;
}

export interface ResourceStats {
  beats: number;
  committed: number;
  autoCommitted: number;
  allocated: number;
  served: number;
  demand: number;
  wasted: number;
  weightedServed: number;
  weightedDemand: number;
  dryBeats: number;
  servedByNeed: number[];
  demandByNeed: number[];
}

export interface ResourceNeed {
  readonly label: string;
  readonly demand: number;
  readonly urgency: number;
}

export interface BeatOutcome {
  readonly kind: 'committed' | 'auto';
  readonly served: number[];
  readonly wasted: number;
  readonly satisfaction: number;
}

export interface ResourceState {
  readonly config: ResourceConfig;
  readonly skin: ResourceSkin;
  elapsedMs: number;
  beatIndex: number;
  beatElapsedMs: number;
  stock: number;
  alloc: number[];
  selected: number;
  needs: ResourceNeed[];
  settled: boolean;
  lastOutcome: BeatOutcome | null;
  stats: ResourceStats;
  finished: boolean;
}

export type AllocationOutcomeKind = 'adjusted' | 'empty' | 'capped' | 'at_zero' | 'blocked' | 'idle';

export interface AllocationOutcome {
  readonly kind: AllocationOutcomeKind;
  readonly value: number;
  readonly message: string;
}

export interface CommitOutcome {
  readonly kind: 'committed' | 'blocked' | 'idle';
  readonly message: string;
  readonly outcome: BeatOutcome | null;
}

export interface ResourceSummary {
  readonly stats: ResourceStats;
  readonly config: ResourceConfig;
  readonly skinId: ResourceSkin['id'];
  readonly elapsedMs: number;
  readonly stockLeft: number;
  readonly startStock: number;
}

/* ------------------------------------------------------------------ setup */

export function createResourceConfig(input: MinigameInput): ResourceConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = RESOURCE_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const beatMs = Math.max(2500, Math.round((lerp(9000, 5500, difficulty) * pacing.beatMult) / 100) * 100);
  const maxDemand = difficulty >= 0.65 ? 4 : 3;
  const startStock = Math.max(6, Math.round(lerp(14, 9, difficulty)));
  const stockCap = startStock + 12;
  const supplyPerBeat = Math.max(2, Math.round(lerp(5, 4, difficulty) * pacing.supplyMult));
  const totalBeats = Math.max(1, Math.floor((sessionSeconds * 1000) / beatMs));
  const totalDurationMs = totalBeats * beatMs;

  return {
    difficulty,
    intensity,
    sessionSeconds,
    beatMs,
    totalBeats,
    totalDurationMs,
    startStock,
    stockCap,
    supplyPerBeat,
    maxDemand,
  };
}

function initialNeeds(skin: ResourceSkin): ResourceNeed[] {
  const demands = [3, 2, 3];
  const urgencies = [2, 1, 2];
  return skin.needLabels.map((label, index) => ({
    label,
    demand: demands[index] ?? 2,
    urgency: urgencies[index] ?? 1,
  }));
}

function rollNeeds(state: ResourceState, rng: RandomStream): void {
  state.needs = state.skin.needLabels.map((label) => ({
    label,
    demand: rng.int(1, state.config.maxDemand),
    urgency: rng.int(1, 3),
  }));
}

export function createResourceState(config: ResourceConfig, skin: ResourceSkin): ResourceState {
  return {
    config,
    skin,
    elapsedMs: 0,
    beatIndex: 0,
    beatElapsedMs: 0,
    stock: config.startStock,
    alloc: [0, 0, 0],
    selected: 0,
    needs: initialNeeds(skin),
    settled: false,
    lastOutcome: null,
    stats: {
      beats: 0,
      committed: 0,
      autoCommitted: 0,
      allocated: 0,
      served: 0,
      demand: 0,
      wasted: 0,
      weightedServed: 0,
      weightedDemand: 0,
      dryBeats: 0,
      servedByNeed: [0, 0, 0],
      demandByNeed: [0, 0, 0],
    },
    finished: false,
  };
}

/* ----------------------------------------------------------------- helpers */

export function totalAllocated(state: ResourceState): number {
  return state.alloc.reduce((total, value) => total + value, 0);
}

export function remainingStock(state: ResourceState): number {
  return Math.max(0, state.stock - totalAllocated(state));
}

export function beatRemainingMs(state: ResourceState): number {
  return Math.max(0, state.config.beatMs - state.beatElapsedMs);
}

/* ----------------------------------------------------------------- advance */

export function advanceResource(
  state: ResourceState,
  dtMs: number,
  rng?: RandomStream,
): { finished: boolean } {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return { finished: state.finished };
  const cfg = state.config;
  const remaining = cfg.totalDurationMs - state.elapsedMs;
  if (remaining <= 0) {
    state.finished = true;
    return { finished: true };
  }
  const beatLeft = cfg.beatMs - state.beatElapsedMs;
  const step = Math.min(dtMs, MAX_STEP_MS, remaining, beatLeft);
  state.elapsedMs += step;
  state.beatElapsedMs += step;

  if (state.beatElapsedMs >= cfg.beatMs - 0.0001) {
    state.beatElapsedMs = cfg.beatMs;
    if (!state.settled) settleBeat(state, 'auto');
    if (state.beatIndex + 1 >= cfg.totalBeats) {
      state.elapsedMs = cfg.totalDurationMs;
      state.finished = true;
    } else {
      state.beatIndex += 1;
      state.beatElapsedMs = 0;
      state.settled = false;
      state.lastOutcome = null;
      state.alloc = [0, 0, 0];
      state.selected = 0;
      state.stock = Math.min(cfg.stockCap, state.stock + cfg.supplyPerBeat);
      if (rng) rollNeeds(state, rng);
    }
  }

  if (state.elapsedMs >= cfg.totalDurationMs) state.finished = true;
  return { finished: state.finished };
}

/* ----------------------------------------------------------------- actions */

export function moveSelection(state: ResourceState, delta: number): void {
  if (state.finished || state.settled) return;
  state.selected = (state.selected + delta + NEEDS_COUNT) % NEEDS_COUNT;
}

export function selectNeed(state: ResourceState, index: number): void {
  if (state.finished || state.settled) return;
  if (!Number.isFinite(index)) return;
  state.selected = ((Math.round(index) % NEEDS_COUNT) + NEEDS_COUNT) % NEEDS_COUNT;
}

export function adjustAllocation(state: ResourceState, delta: number): AllocationOutcome {
  if (state.finished) return { kind: 'idle', value: 0, message: 'Session complete' };
  if (state.settled) return { kind: 'blocked', value: state.alloc[state.selected] ?? 0, message: 'This beat is already served' };
  if (!Number.isFinite(delta) || delta === 0) {
    return { kind: 'blocked', value: state.alloc[state.selected] ?? 0, message: 'No change' };
  }

  const index = state.selected;
  const need = state.needs[index]!;
  const current = state.alloc[index] ?? 0;
  if (delta > 0) {
    if (remainingStock(state) <= 0) {
      return { kind: 'empty', value: current, message: 'No stock left in the plan' };
    }
    const cap = Math.min(6, need.demand + 2);
    if (current >= cap) {
      return { kind: 'capped', value: current, message: 'That is the most this need can take' };
    }
    state.alloc[index] = current + 1;
    return { kind: 'adjusted', value: current + 1, message: `${need.label}: ${current + 1} units` };
  }

  if (current <= 0) return { kind: 'at_zero', value: 0, message: 'Nothing allocated here' };
  state.alloc[index] = current - 1;
  return { kind: 'adjusted', value: current - 1, message: `${need.label}: ${current - 1} units` };
}

export function clearPlan(state: ResourceState): void {
  if (state.finished || state.settled) return;
  state.alloc = [0, 0, 0];
}

function outcomeMessage(served: number[], wasted: number, totalServed: number, totalDemand: number): string {
  if (wasted > 0) return `Served ${totalServed} of ${totalDemand} · ${wasted} wasted beyond need`;
  if (totalServed >= totalDemand) return `All ${totalDemand} units of need covered`;
  return `Served ${totalServed} of ${totalDemand} · shortfall carried by the next beat`;
}

function settleBeat(state: ResourceState, kind: 'committed' | 'auto'): BeatOutcome {
  const stats = state.stats;
  let allocated = 0;
  let servedTotal = 0;
  let demandTotal = 0;
  let wastedTotal = 0;
  let weightedServed = 0;
  let weightedDemand = 0;
  const served: number[] = [];

  state.needs.forEach((need, index) => {
    const plan = state.alloc[index] ?? 0;
    const got = Math.min(plan, need.demand);
    const over = Math.max(0, plan - need.demand);
    served.push(got);
    allocated += plan;
    servedTotal += got;
    demandTotal += need.demand;
    wastedTotal += over;
    weightedServed += got * need.urgency;
    weightedDemand += need.demand * need.urgency;
    stats.servedByNeed[index] = (stats.servedByNeed[index] ?? 0) + got;
    stats.demandByNeed[index] = (stats.demandByNeed[index] ?? 0) + need.demand;
  });

  state.stock = Math.max(0, state.stock - allocated);
  stats.beats += 1;
  if (kind === 'committed') stats.committed += 1;
  else stats.autoCommitted += 1;
  stats.allocated += allocated;
  stats.served += servedTotal;
  stats.demand += demandTotal;
  stats.wasted += wastedTotal;
  stats.weightedServed += weightedServed;
  stats.weightedDemand += weightedDemand;
  if (state.stock <= 0) stats.dryBeats += 1;

  const satisfaction = weightedDemand > 0 ? clamp01(weightedServed / weightedDemand) : 0;
  const beatOutcome: BeatOutcome = { kind, served, wasted: wastedTotal, satisfaction };
  state.settled = true;
  state.lastOutcome = beatOutcome;
  if (kind === 'auto') {
    // Keep the outcome readable in the stage message via the beat's satisfaction; no extra field needed.
    state.alloc = [...served];
  }
  return beatOutcome;
}

export function commitPlan(state: ResourceState): CommitOutcome {
  if (state.finished) return { kind: 'idle', message: 'Session complete', outcome: null };
  if (state.settled) return { kind: 'blocked', message: 'This beat is already served', outcome: null };
  const outcome = settleBeat(state, 'committed');
  const totalServed = outcome.served.reduce((total, value) => total + value, 0);
  const demandTotal = state.needs.reduce((total, need) => total + need.demand, 0);
  const message =
    outcome.kind === 'committed'
      ? outcomeMessage(outcome.served, outcome.wasted, totalServed, demandTotal)
      : 'Beat closed early — the plan was auto-served.';
  return { kind: 'committed', message, outcome };
}

export function lastBeatMessage(state: ResourceState): string {
  if (!state.lastOutcome) return '';
  const outcome = state.lastOutcome;
  const totalServed = outcome.served.reduce((total, value) => total + value, 0);
  const demandTotal = state.needs.reduce((total, need) => total + need.demand, 0);
  if (outcome.kind === 'auto') return 'Beat closed — the plan was auto-served.';
  return outcomeMessage(outcome.served, outcome.wasted, totalServed, demandTotal);
}

/* ----------------------------------------------------------------- scoring */

export function summarize(state: ResourceState): ResourceSummary {
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    elapsedMs: Math.min(state.elapsedMs, state.config.totalDurationMs),
    stockLeft: state.stock,
    startStock: state.config.startStock,
  };
}

export function serviceRate(summary: ResourceSummary): number {
  return summary.stats.weightedDemand > 0
    ? clamp01(summary.stats.weightedServed / summary.stats.weightedDemand)
    : 0;
}

export function efficiencyOf(summary: ResourceSummary): number {
  return summary.stats.allocated > 0 ? clamp01(1 - summary.stats.wasted / summary.stats.allocated) : 0;
}

export function stewardshipOf(summary: ResourceSummary): number {
  return clamp01(summary.stockLeft / Math.max(1, summary.startStock));
}

export function participationOf(summary: ResourceSummary): number {
  return clamp01(summary.stats.allocated / Math.max(1, summary.config.totalBeats * 4));
}

export function computeScore(summary: ResourceSummary): number {
  const service = serviceRate(summary);
  const efficiency = efficiencyOf(summary);
  const stewardship = stewardshipOf(summary);
  const participation = participationOf(summary);
  return clamp01(0.55 * service + (0.2 * efficiency + 0.25 * stewardship) * participation);
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function metricsFrom(summary: ResourceSummary): Record<string, number> {
  const { stats, config } = summary;
  return {
    beats: stats.beats,
    committed: stats.committed,
    autoCommitted: stats.autoCommitted,
    allocated: stats.allocated,
    served: stats.served,
    demand: stats.demand,
    wasted: stats.wasted,
    service: round3(serviceRate(summary)),
    efficiency: round3(efficiencyOf(summary)),
    stewardship: round3(stewardshipOf(summary)),
    stockLeft: round3(summary.stockLeft),
    dryBeats: stats.dryBeats,
    totalBeats: config.totalBeats,
    beatMs: config.beatMs,
    supplyPerBeat: config.supplyPerBeat,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

export function attributeGainsFor(score: number, skin: ResourceSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: ResourceSummary): string[] {
  const { stats } = summary;
  const service = serviceRate(summary);
  const incidents: string[] = [];
  if (stats.allocated > 0 && stats.wasted === 0) incidents.push('no_waste');
  if (service >= 0.85) incidents.push('full_service');
  if (stats.wasted >= 6) incidents.push('wasted_stock');
  if (stats.dryBeats >= 2) incidents.push('stockout');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: ResourceSummary,
  skin: ResourceSkin,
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
