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
  createNegotiationState,
  makeOffer,
  playCard,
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
  const jitter = () => (rng.next() - 0.5) * 0.08;

  state.opponentWalkaway = clamp(0.48 + 0.22 * skill + jitter(), 0.38, 0.82);
  state.line = clamp(state.opponentWalkaway + 0.12 + jitter(), 0.45, 0.92);
  state.trust = Math.round(clamp(35 + 45 * skill + jitter() * 40, 15, 90));
  state.nerve = Math.round(clamp(30 + 50 * skill + jitter() * 40, 15, 90));
  state.patience = Math.round(clamp(state.patienceMax * (0.35 + 0.5 * skill), 10, state.patienceMax));
  state.elapsedMs = Math.round(input.targetDurationSec * 1000 * clamp(0.45 + 0.35 * skill, 0.2, 0.95));

  if (skill > 0.35 && state.cards.length > 0 && !state.cards[0]!.used) {
    state.selectedCard = 0;
    playCard(state, rng);
  }
  if (skill > 0.65 && state.cards.length > 1 && !state.cards[1]!.used) {
    state.selectedCard = 1;
    playCard(state, rng);
  }

  state.line = clamp(state.opponentWalkaway - 0.02, 0.1, 0.95);
  makeOffer(state);
  if (!state.finished) {
    state.elapsedMs = state.config.sessionSeconds * 1000;
    state.finished = true;
    state.reason = 'timeout';
    state.status = `Time is up and the ${state.skin.packageNoun} is not agreed.`;
    state.lastOutcome = 'bad';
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
