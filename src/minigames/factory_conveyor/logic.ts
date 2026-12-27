/**
 * Factory Conveyor — pure simulation and scoring.
 *
 * No Pixi, no DOM, no Math.random, no clocks: this module is fully deterministic for a given
 * sequence of `advance` / `applyAction` calls and a seeded rng, so it can be tested headlessly.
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

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * How each intensity changes the line itself. Pay and mastery scaling stay in the contract's
 * INTENSITY_RULES (owned by the engine); session length comes from `input.targetDurationSec`.
 */
export const CONVEYOR_PACING: Readonly<Record<Intensity, { speedMultiplier: number; faultMultiplier: number }>> = {
  minimal: { speedMultiplier: 0.85, faultMultiplier: 0.9 },
  standard: { speedMultiplier: 1, faultMultiplier: 1 },
  intense: { speedMultiplier: 1.2, faultMultiplier: 1.1 },
};

export const FACTORY_CONVEYOR_ID = 'factory_conveyor';

/** Belt progress (0 = infeed, 1 = end of belt) where the inspection gate sits. */
export const GATE_PROGRESS = 0.74;
/** Half-width of the strike window at full rhythm, in belt progress units. */
export const ZONE_HALF_WIDTH = 0.074;
/** Half-width of the perfect band. */
export const PERFECT_HALF_WIDTH = 0.03;
/** Items are spawned after a short lead-in so the player can read the line. */
export const SPAWN_LEAD_IN_MS = 1100;
/** Largest simulation step accepted from the host, to survive tab stalls. */
export const MAX_STEP_MS = 100;
/** The player's item cue appears early; the bot warning is deliberately closer to the gate. */
export const VISUAL_CUE_LEAD_MS = 850;
export const BOT_WARNING_LEAD_MS = 270;

export type ItemKind = 'good' | 'faulty';

export type ConveyorAction = 'accept' | 'reject' | 'pass';

export type JudgementKind =
  | 'perfect'
  | 'good'
  | 'wrong'
  | 'deferred'
  | 'missed'
  | 'escaped'
  | 'misfire';

export interface ConveyorConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly spawnIntervalMs: number;
  readonly traverseMs: number;
  readonly faultRate: number;
  readonly gateProgress: number;
  readonly zoneHalfWidth: number;
  readonly perfectHalfWidth: number;
}

export interface ConveyorItem {
  readonly id: number;
  readonly kind: ItemKind;
  /** 0 … 1 along the belt. */
  progress: number;
  judged: boolean;
}

export interface ConveyorStats {
  spawned: number;
  perfect: number;
  good: number;
  wrong: number;
  deferred: number;
  missed: number;
  escaped: number;
  misfires: number;
}

export interface ConveyorState {
  readonly config: ConveyorConfig;
  elapsedMs: number;
  items: ConveyorItem[];
  nextSpawnMs: number;
  nextItemId: number;
  /** 0 … 1, drains over the shift, refilled by perfect hits. */
  energy: number;
  /** 0 … 1, knocked by mistakes, recovers slowly. */
  composure: number;
  combo: number;
  bestCombo: number;
  stats: ConveyorStats;
  last: Judgement | null;
  finished: boolean;
}

export interface ConveyorTick {
  spawned: number;
  escaped: number;
  missed: number;
  finished: boolean;
}

export interface Judgement {
  kind: JudgementKind;
  itemId: number | null;
  /** What was on the belt, so the renderer can colour the scrap correctly. */
  itemKind: ItemKind | null;
  /** Belt progress of the judged item (0 for a misfire). */
  progress: number;
  /** 0 at the gate centre, 1 at the edge of the window. */
  distance: number;
  correct: boolean;
  combo: number;
}

export interface ConveyorSummary {
  readonly stats: ConveyorStats;
  readonly bestCombo: number;
  readonly config: ConveyorConfig;
  readonly elapsedMs: number;
}

/** Time remaining until this item reaches inspection, in milliseconds. */
export function timeToGateMs(state: ConveyorState, item: ConveyorItem): number {
  return (state.config.gateProgress - item.progress) * state.config.traverseMs;
}

/* ------------------------------------------------------------------ setup */

export function createConveyorConfig(input: MinigameInput): ConveyorConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const rules = CONVEYOR_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.max(10, Math.round(target));

  // Faster belt with difficulty; intensity scales the whole line.
  const baseIntervalMs = lerp(1500, 640, difficulty);
  const spawnIntervalMs = Math.max(300, baseIntervalMs / rules.speedMultiplier);
  const traverseMs = spawnIntervalMs * 3.2;
  const faultRate = clamp((0.24 + 0.22 * difficulty) * rules.faultMultiplier, 0.08, 0.62);

  return {
    difficulty,
    intensity,
    sessionSeconds,
    spawnIntervalMs,
    traverseMs,
    faultRate,
    gateProgress: GATE_PROGRESS,
    zoneHalfWidth: ZONE_HALF_WIDTH,
    perfectHalfWidth: PERFECT_HALF_WIDTH,
  };
}

export function expectedItemCount(config: ConveyorConfig): number {
  const usableMs = config.sessionSeconds * 1000 - SPAWN_LEAD_IN_MS;
  return Math.max(1, Math.floor(usableMs / config.spawnIntervalMs));
}

export function createConveyorState(config: ConveyorConfig): ConveyorState {
  return {
    config,
    elapsedMs: 0,
    items: [],
    nextSpawnMs: SPAWN_LEAD_IN_MS,
    nextItemId: 1,
    energy: 1,
    composure: 1,
    combo: 0,
    bestCombo: 0,
    stats: {
      spawned: 0,
      perfect: 0,
      good: 0,
      wrong: 0,
      deferred: 0,
      missed: 0,
      escaped: 0,
      misfires: 0,
    },
    last: null,
    finished: false,
  };
}

/* ------------------------------------------------------------------ rhythm */

export function rhythmWindowScale(state: ConveyorState): number {
  const mix = 0.55 * state.energy + 0.45 * state.composure;
  return clamp(0.62 + 0.38 * mix, 0.5, 1.15);
}

export function windowProgress(state: ConveyorState): {
  half: number;
  perfect: number;
  gate: number;
} {
  const scale = rhythmWindowScale(state);
  return {
    half: state.config.zoneHalfWidth * scale,
    perfect: state.config.perfectHalfWidth * scale,
    gate: state.config.gateProgress,
  };
}

/* ------------------------------------------------------------------ advance */

/**
 * Advance the belt by one host frame. `rng` is the seeded minigame stream and is only used to
 * decide whether a newly spawned item is faulty.
 */
export function advanceConveyor(state: ConveyorState, dtMs: number, rng: RandomStream): ConveyorTick {
  const tick: ConveyorTick = { spawned: 0, escaped: 0, missed: 0, finished: state.finished };
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return tick;

  const { config } = state;
  const sessionMs = config.sessionSeconds * 1000;
  const dt = Math.min(dtMs, MAX_STEP_MS);
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) return tick;

  const step = Math.min(dt, remaining);
  state.elapsedMs += step;

  // Move the belt.
  const delta = step / config.traverseMs;
  for (const item of state.items) item.progress += delta;

  // Spawn on the beat.
  while (state.nextSpawnMs <= state.elapsedMs) {
    const kind: ItemKind = rng.next() < config.faultRate ? 'faulty' : 'good';
    state.items.push({
      id: state.nextItemId++,
      kind,
      progress: Math.max(0, (state.elapsedMs - state.nextSpawnMs) / config.traverseMs),
      judged: false,
    });
    state.stats.spawned += 1;
    tick.spawned += 1;
    state.nextSpawnMs += config.spawnIntervalMs;
  }

  // Items that leave the belt unjudged.
  const survivors: ConveyorItem[] = [];
  for (const item of state.items) {
    if (item.progress >= 1) {
      if (item.judged) continue;
      if (item.kind === 'faulty') {
        state.stats.escaped += 1;
        tick.escaped += 1;
        state.composure = clamp01(state.composure - 0.2);
      } else {
        state.stats.missed += 1;
        tick.missed += 1;
      }
      state.combo = 0;
      continue;
    }
    survivors.push(item);
  }
  state.items = survivors;

  // Fatigue and composure.
  const frac = step / sessionMs;
  state.energy = clamp01(state.energy - (0.55 + 0.45 * config.difficulty) * frac);
  state.composure = clamp01(state.composure + frac * 0.5);

  if (state.elapsedMs >= sessionMs) {
    state.finished = true;
    tick.finished = true;
  }
  return tick;
}

/* ------------------------------------------------------------------ actions */

/**
 * Apply one sort to the item currently inside the inspection window (nearest the gate).
 * Returns the judgement, or a `misfire` judgement when the window is empty.
 */
export function applyConveyorAction(
  state: ConveyorState,
  action: ConveyorAction,
): Judgement | null {
  if (state.finished) return null;

  const { half, perfect, gate } = windowProgress(state);
  let candidate: ConveyorItem | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const item of state.items) {
    if (item.judged) continue;
    const distance = Math.abs(item.progress - gate);
    if (distance <= half && distance < bestDistance) {
      bestDistance = distance;
      candidate = item;
    }
  }

  if (!candidate) {
    state.stats.misfires += 1;
    state.combo = 0;
    state.composure = clamp01(state.composure - 0.14);
    const misfire: Judgement = {
      kind: 'misfire',
      itemId: null,
      itemKind: null,
      progress: 0,
      distance: 1,
      correct: false,
      combo: 0,
    };
    state.last = misfire;
    return misfire;
  }

  const inTime = bestDistance <= perfect;
  const looksCorrect =
    (action === 'accept' && candidate.kind === 'good') ||
    (action === 'reject' && candidate.kind === 'faulty');

  let kind: JudgementKind;
  let correct = false;
  if (action === 'pass') {
    // Deliberately letting it by. Safe for a good unit, a scrap for a faulty one.
    if (candidate.kind === 'faulty') {
      kind = 'escaped';
      state.stats.escaped += 1;
      state.composure = clamp01(state.composure - 0.16);
    } else {
      kind = 'deferred';
      state.stats.deferred += 1;
    }
    state.combo = 0;
  } else if (looksCorrect) {
    correct = true;
    kind = inTime ? 'perfect' : 'good';
    if (inTime) {
      state.stats.perfect += 1;
      state.energy = clamp01(state.energy + 0.95 / expectedItemCount(state.config));
      state.composure = clamp01(state.composure + 0.04);
    } else {
      state.stats.good += 1;
    }
    state.combo += 1;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
  } else {
    kind = 'wrong';
    state.stats.wrong += 1;
    state.combo = 0;
    state.composure = clamp01(state.composure - 0.2);
  }

  candidate.judged = true;
  state.items = state.items.filter((item) => item !== candidate);

  const judgement: Judgement = {
    kind,
    itemId: candidate.id,
    itemKind: candidate.kind,
    progress: candidate.progress,
    distance: clamp01(bestDistance / Math.max(0.0001, half)),
    correct,
    combo: state.combo,
  };
  state.last = judgement;
  return judgement;
}

/* ------------------------------------------------------------------ scoring */

export function summarize(state: ConveyorState): ConveyorSummary {
  return {
    stats: state.stats,
    bestCombo: state.bestCombo,
    config: state.config,
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
  };
}

export function computeScore(summary: ConveyorSummary): number {
  const s = summary.stats;
  const expected = expectedItemCount(summary.config);
  const correct = s.perfect + s.good;
  const mistakes = s.wrong + s.escaped;
  const handled = correct + mistakes + s.deferred + s.missed;

  if (handled === 0 && s.misfires === 0) return 0;

  const penaltyDenominator = correct + mistakes + s.missed + s.misfires * 0.6;
  const accuracy = clamp01(correct / Math.max(1, penaltyDenominator));
  const precision = correct > 0 ? clamp01((s.perfect + 0.55 * s.good) / correct) : 0;
  const coverage = clamp01(handled / expected);
  const rhythm = 0.7 + 0.3 * precision;
  const combo = clamp01(summary.bestCombo / Math.max(1, expected * 0.6));

  return clamp01(0.7 * accuracy * rhythm + 0.2 * coverage * accuracy + 0.1 * combo);
}

export function masteryGainFor(score: number): number {
  return Math.round(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6) * 1000) / 1000;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function metricsFrom(summary: ConveyorSummary): Record<string, number> {
  const s = summary.stats;
  const correct = s.perfect + s.good;
  const mistakes = s.wrong + s.escaped;
  const handled = correct + mistakes + s.deferred + s.missed;
  const judged = correct + mistakes + s.deferred;
  return {
    itemsSorted: judged,
    itemsOnBelt: handled,
    mistakes,
    misfires: s.misfires,
    perfect: s.perfect,
    good: s.good,
    wrong: s.wrong,
    deferred: s.deferred,
    missed: s.missed,
    escaped: s.escaped,
    comboMax: summary.bestCombo,
    expectedItems: expectedItemCount(summary.config),
    accuracy: round3(correct / Math.max(1, correct + mistakes + s.missed)),
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

/** Visible attributes a shift on the line exercises; gains scale with how well it went. */
export function attributeGainsFor(score: number): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  return {
    coordination: round3(0.15 + 0.35 * s),
    stamina: round3(0.1 + 0.15 * s),
    stressTolerance: round3(0.05 + 0.15 * s),
  };
}

export function incidentsFrom(summary: ConveyorSummary): string[] {
  const s = summary.stats;
  const incidents: string[] = [];
  if (summary.bestCombo >= 20) incidents.push('caught_defect_streak');
  if (s.escaped >= 5) incidents.push('faulty_units_shipped');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: ConveyorSummary,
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
    attributeGains: options.autoResolved ? {} : attributeGainsFor(score),
    masteryGain: masteryGainFor(score),
    metrics: metricsFrom(summary),
    incidents: incidentsFrom(summary),
  });
}
