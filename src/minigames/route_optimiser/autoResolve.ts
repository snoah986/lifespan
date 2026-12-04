/**
 * Route Optimiser — stat-based auto-resolve.
 *
 * Builds a real seeded shift, then plays it out at the character's ability: urgent jobs first,
 * a plausible number of street moves, fuel and clock left. Scoring is the same `routeScore` the
 * player's shift uses, and the contract's cap keeps auto-play below manual play.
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
  createRouteState,
  endShift,
  summarizeRoute,
  type RouteState,
} from './logic';
import { resolveRouteSkin } from './skins';

export interface RouteSimulation {
  state: RouteState;
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
}

/** Turn an ability (0–1) into a plausible driven shift. */
export function simulateRouteShift(ability: number, input: MinigameInput, rng: RandomStream): RouteSimulation {
  const skin = resolveRouteSkin(input);
  const state = createRouteState(input, skin, rng);
  const skill = clamp01(ability);

  const jobs = [...state.jobs].sort((a, b) =>
    a.priority === b.priority ? 0 : a.priority === 'urgent' ? -1 : 1,
  );
  const jitter = rng.next();
  const fraction = clamp01(0.3 + 0.72 * skill + (jitter - 0.5) * 0.14);
  const delivered = clamp(Math.round(state.jobs.length * fraction), 0, state.jobs.length);
  jobs.slice(0, delivered).forEach((job) => {
    job.status = 'delivered';
  });

  const expected = Math.max(1, state.expectedMoves);
  state.moves = Math.round(expected * (1.02 + (1 - skill) * 0.85 + rng.next() * 0.15));
  state.fuel = Math.max(
    0,
    Math.round(state.fuelStart * clamp01(0.18 + 0.62 * skill - 0.12 * state.config.difficulty + (rng.next() - 0.5) * 0.12)),
  );
  state.elapsedMs = Math.round(
    state.config.sessionSeconds * 1000 * clamp01(0.5 + 0.38 * skill + (rng.next() - 0.5) * 0.08),
  );
  state.stats.trafficMoves = Math.round(state.config.trafficEdges * (0.3 + (1 - skill) * 0.5));
  state.stats.blockedAttempts = Math.round((1 - skill) * 2);
  state.stats.oneWayAttempts = Math.round((1 - skill) * 1.5);
  state.stats.uTurnsPrevented = Math.round((1 - skill) * 1.2);

  if (delivered === state.jobs.length) {
    endShift(state, 'delivered');
  } else if (state.fuel === 0) {
    endShift(state, 'fuel');
  } else {
    endShift(state, 'time');
    state.elapsedMs = state.config.sessionSeconds * 1000;
  }

  const summary = summarizeRoute(state);
  return { state, score: summary.score, metrics: summary.metrics, incidents: summary.incidents };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveRouteSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const simulation = simulateRouteShift(ability, input, rng);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, simulation.score);
  return capAutoResolve(input, score, {
    metrics: simulation.metrics,
    masteryGain: Math.round((0.12 + 0.1 * score) * 1000) / 1000,
    incidents: simulation.incidents,
  });
}
