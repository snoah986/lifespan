/**
 * Negotiation — stat-based auto-resolve.
 *
 * Simulates the character working the room: how much leverage and trust they build, how much of
 * the package they win and whether the counterpart signs. Scoring is the shared `dealScore`, and
 * the contract's cap keeps auto-play below manual play.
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
  closeDeal,
  createNegotiationState,
  packageQuality,
  summarizeNegotiation,
  tickNegotiation,
  type NegotiationState,
} from './logic';
import { resolveNegotiationSkin } from './skins';

export interface NegotiationSimulation {
  state: NegotiationState;
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
}

/** Turn an ability (0–1) into a plausible negotiating session. */
export function simulateNegotiation(
  ability: number,
  input: MinigameInput,
  rng: RandomStream,
): NegotiationSimulation {
  const skin = resolveNegotiationSkin(input);
  const state = createNegotiationState(input, skin, rng);
  const skill = clamp01(ability);
  const jitter = () => (rng.next() - 0.5) * 0.12;

  state.leverage = Math.round(clamp(14 + 72 * skill - 18 * state.config.difficulty + jitter() * 40, 5, 100));
  state.trust = Math.round(clamp(48 + 28 * skill - 18 * state.config.difficulty + jitter() * 40, 10, 95));
  state.patience = Math.round(clamp(state.patienceMax * (0.3 + 0.5 * skill + jitter()), 8, state.patienceMax));
  state.round = clamp(Math.round(state.config.rounds * (0.45 + 0.45 * skill)), 2, state.config.rounds);

  const target = clamp01(0.36 + 0.42 * skill - 0.16 * state.config.difficulty + jitter() * 0.3);
  const revealed = clamp(Math.round(1 + 3 * skill + jitter() * 2), 1, state.issues.length);
  state.issues.forEach((issue, index) => {
    issue.revealed = index < revealed;
    issue.share = clamp01(target + (index === 0 ? 0.02 : index === 1 ? 0 : index === 2 ? -0.03 : -0.05));
  });

  state.stats.probes = revealed;
  state.stats.anchors = Math.round(state.config.rounds * (0.2 + 0.25 * skill));
  state.stats.pressures = Math.round((1 - skill) * 2 + state.config.difficulty);
  state.stats.bluffs = skill > 0.6 ? 1 : 0;
  state.stats.bluffsCalled = state.stats.bluffs > 0 && state.resolve < 0.45 ? 1 : 0;
  state.stats.counterpartBluffs = Math.round(state.config.bluffFrequency * state.round);
  state.elapsedMs = Math.round(
    state.config.sessionSeconds * 1000 * clamp01(0.45 + 0.4 * skill + jitter()),
  );

  closeDeal(state);
  if (!state.finished) {
    // The rounds ran out without agreement: force the timeout ending.
    tickNegotiation(state, state.config.sessionSeconds * 1000);
  } else if (state.accepted) {
    state.status = `${state.counterpartName} signs at ${Math.round(packageQuality(state) * 100)}%.`;
  }

  const summary = summarizeNegotiation(state);
  return { state, score: summary.score, metrics: summary.metrics, incidents: summary.incidents };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveNegotiationSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const simulation = simulateNegotiation(ability, input, rng);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, simulation.score);
  return capAutoResolve(input, score, {
    metrics: simulation.metrics,
    masteryGain: Math.round((0.12 + 0.1 * score) * 1000) / 1000,
    incidents: simulation.incidents,
  });
}
