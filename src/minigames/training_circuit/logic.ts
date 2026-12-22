/**
 * Training Circuit — pure pace, form and rest simulation.
 *
 * Each rep takes one beat. The player chooses Push (more work, costs energy and form), Form
 * (rebuild form, light work) or Rest (recover energy and a little form, no work). Form that drops
 * too low causes a twinge; pushing with an empty tank gives a sloppy rep. Nothing here touches the
 * DOM or a clock: the host feeds `advanceTraining` real frame times and normalised actions.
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
import type { TrainingSkin } from './skins';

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

export const TRAINING_CIRCUIT_ID = 'training_circuit';

/** Largest frame step accepted from the host (survives tab stalls). */
export const MAX_STEP_MS = 100;
/** Short read-in before the first rep is ready. */
export const LEAD_IN_MS = 600;
/** Starting form and energy at the first beat. */
export const START_FORM = 0.75;
export const START_ENERGY = 1;

export const TRAINING_ACTIONS = ['push', 'form', 'rest'] as const;
export type TrainingActionId = (typeof TRAINING_ACTIONS)[number];

/** How each intensity changes the session. Pay/mastery scaling stays in the contract. */
export const TRAINING_PACING: Readonly<
  Record<
    Intensity,
    { beatMult: number; gainMult: number; drainMult: number; decayMult: number; recoveryMult: number }
  >
> = {
  minimal: { beatMult: 1.15, gainMult: 1.1, drainMult: 0.85, decayMult: 0.85, recoveryMult: 1.15 },
  standard: { beatMult: 1, gainMult: 1, drainMult: 1, decayMult: 1, recoveryMult: 1 },
  intense: { beatMult: 0.86, gainMult: 0.93, drainMult: 1.15, decayMult: 1.18, recoveryMult: 0.88 },
};

export interface TrainingConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  /** How long one rep locks the player before the next choice. */
  readonly beatMs: number;
  /** Work added by a clean Push. */
  readonly pushGain: number;
  /** Energy a Push costs. */
  readonly energyDrain: number;
  /** Form a Push costs. */
  readonly pushFormCost: number;
  /** Form a Form action restores. */
  readonly formRecovery: number;
  /** Energy a Rest restores. */
  readonly restRecovery: number;
  /** Form a Rest restores. */
  readonly restFormRecovery: number;
  /** Work added by a Form action. */
  readonly formWork: number;
  /** Energy a Form action costs. */
  readonly formEnergyCost: number;
  /** Below this form, a Push causes a twinge. */
  readonly injuryThreshold: number;
  /** Beats available in a perfect session. */
  readonly expectedBeats: number;
  /** Work that counts as a full circuit. */
  readonly progressGoal: number;
}

export interface TrainingStats {
  pushes: number;
  forms: number;
  rests: number;
  actions: number;
  /** Sum of form sampled after each action. */
  formSum: number;
  formSamples: number;
  injuries: number;
  wallHits: number;
}

export interface TrainingState {
  readonly config: TrainingConfig;
  readonly skin: TrainingSkin;
  elapsedMs: number;
  /** Time left before the next rep can be chosen. */
  beatRemainingMs: number;
  progress: number;
  form: number;
  energy: number;
  selectedAction: number;
  currentExercise: string;
  stats: TrainingStats;
  lastMessage: string | null;
  finished: boolean;
}

export interface TrainingTick {
  finished: boolean;
}

export type TrainingOutcomeKind = TrainingActionId | 'blocked' | 'idle';

export interface TrainingOutcome {
  readonly kind: TrainingOutcomeKind;
  readonly action: TrainingActionId | null;
  readonly injured: boolean;
  readonly wallHit: boolean;
  readonly progress: number;
  readonly message: string;
}

export interface TrainingSummary {
  readonly stats: TrainingStats;
  readonly config: TrainingConfig;
  readonly skinId: TrainingSkin['id'];
  readonly elapsedMs: number;
  readonly progress: number;
  readonly energyLeft: number;
  readonly formLeft: number;
}

/* ------------------------------------------------------------------ setup */

export function createTrainingConfig(input: MinigameInput): TrainingConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = TRAINING_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const beatMs = Math.max(650, Math.round((lerp(1500, 950, difficulty) * pacing.beatMult) / 25) * 25);
  const pushGain = lerp(0.085, 0.06, difficulty) * pacing.gainMult;
  const energyDrain = lerp(0.1, 0.145, difficulty) * pacing.drainMult;
  const pushFormCost = lerp(0.045, 0.075, difficulty) * pacing.decayMult;
  const formRecovery = lerp(0.17, 0.115, difficulty) * pacing.recoveryMult;
  const restRecovery = lerp(0.22, 0.17, difficulty) * pacing.recoveryMult;
  const restFormRecovery = lerp(0.06, 0.035, difficulty) * pacing.recoveryMult;
  const formWork = pushGain * 0.25;
  const formEnergyCost = energyDrain * 0.35;
  const injuryThreshold = lerp(0.2, 0.28, difficulty);
  const expectedBeats = Math.max(1, Math.floor((sessionSeconds * 1000 - LEAD_IN_MS) / beatMs));
  const progressGoal = expectedBeats * pushGain * 0.55;

  return {
    difficulty,
    intensity,
    sessionSeconds,
    beatMs,
    pushGain,
    energyDrain,
    pushFormCost,
    formRecovery,
    restRecovery,
    restFormRecovery,
    formWork,
    formEnergyCost,
    injuryThreshold,
    expectedBeats,
    progressGoal,
  };
}

export function createTrainingState(config: TrainingConfig, skin: TrainingSkin): TrainingState {
  return {
    config,
    skin,
    elapsedMs: 0,
    beatRemainingMs: LEAD_IN_MS,
    progress: 0,
    form: START_FORM,
    energy: START_ENERGY,
    selectedAction: 0,
    currentExercise: skin.exerciseNames[0] ?? 'Rep',
    stats: {
      pushes: 0,
      forms: 0,
      rests: 0,
      actions: 0,
      formSum: 0,
      formSamples: 0,
      injuries: 0,
      wallHits: 0,
    },
    lastMessage: null,
    finished: false,
  };
}

/* ----------------------------------------------------------------- advance */

/** Advance the session clock and the rep cooldown. */
export function advanceTraining(state: TrainingState, dtMs: number): TrainingTick {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return { finished: state.finished };
  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) {
    state.finished = true;
    return { finished: true };
  }
  const step = Math.min(dtMs, MAX_STEP_MS, remaining);
  state.elapsedMs += step;
  state.beatRemainingMs = Math.max(0, state.beatRemainingMs - step);
  if (state.elapsedMs >= sessionMs) state.finished = true;
  return { finished: state.finished };
}

/* ----------------------------------------------------------------- actions */

export function selectedActionId(state: TrainingState): TrainingActionId {
  return TRAINING_ACTIONS[state.selectedAction] ?? 'push';
}

export function cycleAction(state: TrainingState, delta: 1 | -1): void {
  state.selectedAction = (state.selectedAction + delta + TRAINING_ACTIONS.length) % TRAINING_ACTIONS.length;
}

function idleOutcome(message: string): TrainingOutcome {
  return { kind: 'idle', action: null, injured: false, wallHit: false, progress: 0, message };
}

/**
 * Do one rep. A rep is blocked while the previous one is still playing out; a Push with no
 * energy is weak; a Push with too little form causes a twinge.
 */
export function performAction(
  state: TrainingState,
  action: TrainingActionId,
  rng?: RandomStream,
): TrainingOutcome {
  if (state.finished) return idleOutcome('Session complete');
  if (state.beatRemainingMs > 0) {
    const wait = (state.beatRemainingMs / 1000).toFixed(1);
    return { kind: 'blocked', action: null, injured: false, wallHit: false, progress: 0, message: `Next rep in ${wait}s` };
  }

  const cfg = state.config;
  let injured = false;
  let wallHit = false;
  let message = '';

  if (action === 'push') {
    const empty = state.energy <= 0.001;
    let gain = cfg.pushGain;
    if (empty) {
      wallHit = true;
      state.stats.wallHits += 1;
      gain *= 0.35;
      state.energy = 0;
      message = 'Empty tank — the rep is sloppy';
    } else {
      state.energy = Math.max(0, state.energy - cfg.energyDrain);
    }

    state.form = clamp01(state.form - cfg.pushFormCost * (empty ? 1.5 : 1));
    if (state.form < cfg.injuryThreshold) {
      injured = true;
      state.stats.injuries += 1;
      gain *= 0.5;
      state.form = Math.max(0, state.form - 0.05);
      message = 'A twinge — form was too low';
    } else if (!empty) {
      message = 'Rep pushed hard';
    }

    state.progress += gain;
    state.stats.pushes += 1;
  } else if (action === 'form') {
    state.form = clamp01(state.form + cfg.formRecovery);
    state.progress += cfg.formWork;
    state.energy = Math.max(0, state.energy - cfg.formEnergyCost);
    state.stats.forms += 1;
    message = 'Form work — steady and clean';
  } else {
    state.energy = clamp01(state.energy + cfg.restRecovery);
    state.form = clamp01(state.form + cfg.restFormRecovery);
    state.stats.rests += 1;
    message = 'Rest — breathing again';
  }

  state.stats.actions += 1;
  state.stats.formSum += state.form;
  state.stats.formSamples += 1;
  state.beatRemainingMs = cfg.beatMs;
  state.lastMessage = message;

  if (rng) {
    const names = state.skin.exerciseNames;
    if (names.length > 0) state.currentExercise = names[rng.int(0, names.length - 1)] ?? state.currentExercise;
  }

  return { kind: action, action, injured, wallHit, progress: state.progress, message };
}

export function performSelected(state: TrainingState, rng?: RandomStream): TrainingOutcome {
  return performAction(state, selectedActionId(state), rng);
}

/* ----------------------------------------------------------------- scoring */

export function summarize(state: TrainingState): TrainingSummary {
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
    progress: state.progress,
    energyLeft: clamp01(state.energy),
    formLeft: clamp01(state.form),
  };
}

export function formAverageOf(summary: TrainingSummary): number {
  const { stats } = summary;
  return stats.formSamples > 0 ? clamp01(stats.formSum / stats.formSamples) : 0;
}

/**
 * Work done matters most, then form and control while you were working. Form and control only
 * count once you have done a real share of the work, so doing nothing scores zero.
 */
export function computeScore(summary: TrainingSummary): number {
  const { stats, config } = summary;
  const goal = Math.max(0.0001, config.progressGoal);
  const workRate = clamp01(summary.progress / goal);
  const participation = clamp01(summary.progress / (goal * 0.4));
  const formQuality = formAverageOf(summary);
  const control = clamp01(1 - Math.min(1, stats.injuries * 0.5 + stats.wallHits * 0.15));
  return clamp01(0.55 * workRate + (0.25 * formQuality + 0.2 * control) * participation);
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function metricsFrom(summary: TrainingSummary): Record<string, number> {
  const { stats, config } = summary;
  const goal = Math.max(0.0001, config.progressGoal);
  return {
    pushActions: stats.pushes,
    formActions: stats.forms,
    restActions: stats.rests,
    totalActions: stats.actions,
    progressDone: round3(Math.max(0, summary.progress)),
    progressGoal: round3(config.progressGoal),
    workRate: round3(clamp01(summary.progress / goal)),
    formAverage: round3(formAverageOf(summary)),
    energyLeft: round3(clamp01(summary.energyLeft)),
    injuries: stats.injuries,
    wallHits: stats.wallHits,
    expectedBeats: config.expectedBeats,
    beatMs: config.beatMs,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

export function attributeGainsFor(score: number, skin: TrainingSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: TrainingSummary): string[] {
  const { stats, config } = summary;
  const goal = Math.max(0.0001, config.progressGoal);
  const workRate = summary.progress / goal;
  const incidents: string[] = [];
  if (stats.injuries > 0) incidents.push('niggling_injury');
  if (stats.wallHits >= 2) incidents.push('hit_the_wall');
  if (workRate >= 1) incidents.push('finished_circuit');
  if (stats.injuries === 0 && stats.wallHits === 0 && workRate >= 0.85 && formAverageOf(summary) >= 0.55) {
    incidents.push('trained_clean');
  }
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: TrainingSummary,
  skin: TrainingSkin,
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
