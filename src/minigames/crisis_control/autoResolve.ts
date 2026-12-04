/**
 * Crisis Control — stat-based auto-resolve.
 *
 * Simulates the character holding the room: how many incidents they contain, how much exposure
 * they take and whether the board breaks. Scoring is the shared `crisisScore`, and the contract's
 * cap keeps auto-play below a played session.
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
  clamp,
  clamp01,
  createCrisisState,
  summarizeCrisis,
  type CrisisState,
} from './logic';
import { resolveCrisisSkin } from './skins';

export interface CrisisSimulation {
  state: CrisisState;
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
}

/** Turn an ability (0–1) into a plausible shift on the incident board. */
export function simulateCrisis(
  ability: number,
  input: MinigameInput,
  rng: RandomStream,
): CrisisSimulation {
  const skin = resolveCrisisSkin(input);
  const state = createCrisisState(input, skin, rng);
  const skill = clamp01(ability);
  const config = state.config;
  const jitter = (rng.next() - 0.5) * 0.1;

  const expected = Math.max(1, Math.round(config.sessionSeconds / config.spawnInterval));
  const containment = clamp01(0.25 + 0.62 * skill - 0.22 * config.difficulty + jitter);
  const contained = Math.min(expected, Math.round(expected * containment));
  const breaches = Math.max(0, Math.round(expected * (1 - containment) * 0.5));

  const exposure = clamp(
    12 +
      66 * (1 - skill) +
      24 * config.difficulty +
      breaches * config.breachPenalty * 0.45 +
      (rng.next() - 0.5) * 8,
    0,
    100,
  );
  const overflow = exposure >= 100;

  state.spawnedCount = expected;
  state.stats.contained = contained;
  state.stats.breaches = breaches;
  state.stats.dispatches = contained + Math.round((expected - contained) * 0.4);
  state.stats.refused = skill < 0.4 ? Math.max(0, Math.round((0.4 - skill) * 4)) : 0;
  state.exposure = exposure;
  state.stats.peakExposure = Math.round(exposure * 10) / 10;
  state.elapsedMs = overflow
    ? Math.round(config.sessionSeconds * 1000 * clamp(0.35 + 0.35 * (1 - skill), 0.25, 0.9))
    : config.sessionSeconds * 1000;
  state.reason = overflow ? 'overflow' : 'timeout';
  state.finished = true;
  state.status = overflow
    ? `Exposure hit 100 after ${Math.round(state.elapsedMs / 1000)}s.`
    : `The room held with ${Math.round(exposure)} exposure.`;

  const summary = summarizeCrisis(state);
  return { state, score: summary.score, metrics: summary.metrics, incidents: summary.incidents };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveCrisisSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const simulation = simulateCrisis(ability, input, rng);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, simulation.score);
  return capAutoResolve(input, score, {
    metrics: simulation.metrics,
    masteryGain: Math.round((0.1 + 0.15 * score) * 1000) / 1000,
    incidents: simulation.incidents,
  });
}
