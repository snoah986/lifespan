/**
 * Training Circuit — stat-based auto-resolve.
 *
 * The simulated session uses the same scoring function as live play and the contract's hard cap,
 * so a character's stats produce plausible, replayable numbers without mounting the game.
 */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import {
  clamp01,
  computeScore,
  createTrainingConfig,
  masteryGainFor,
  metricsFrom,
  type TrainingStats,
  type TrainingSummary,
} from './logic';
import { resolveTrainingSkin } from './skins';

function round(value: number): number {
  return Math.round(value);
}

/** Turn an ability (0–1) into a session that tells the same story as its score. */
export function simulateTraining(ability: number, input: MinigameInput): TrainingSummary {
  const skin = resolveTrainingSkin(input);
  const config = createTrainingConfig(input);
  const beats = config.expectedBeats;
  const skill = clamp01(ability / AUTO_RESOLVE_SCORE_CAP);

  let pushes = Math.max(0, round(beats * clamp01(0.1 + 0.42 * skill)));
  let forms = Math.max(0, round(beats * clamp01(0.08 + 0.16 * skill)));
  let rests = Math.max(0, round(beats * clamp01(0.22 - 0.04 * skill)));

  const total = pushes + forms + rests;
  if (total > beats) {
    const scale = beats / total;
    pushes = Math.floor(pushes * scale);
    forms = Math.floor(forms * scale);
    rests = Math.max(0, beats - pushes - forms);
  }
  const actions = pushes + forms + rests;

  const formAverage = clamp01(0.1 + 0.62 * skill);
  const injuries = skill < 0.45 ? round((0.45 - skill) * 4) : 0;
  const wallHits = skill < 0.5 ? round((0.5 - skill) * 6) : 0;
  const progress = pushes * config.pushGain * (0.75 + 0.25 * skill);

  const stats: TrainingStats = {
    pushes,
    forms,
    rests,
    actions,
    formSum: formAverage * Math.max(1, actions),
    formSamples: actions,
    injuries,
    wallHits,
  };

  return {
    stats,
    config,
    skinId: skin.id,
    elapsedMs: config.sessionSeconds * 1000,
    progress,
    energyLeft: clamp01(0.1 + 0.2 * skill),
    formLeft: formAverage,
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveTrainingSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateTraining(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
