/**
 * Music Composition — stat-based auto-resolve.
 *
 * The simulated session plays the same briefs and uses the same scoring function as live play,
 * with the contract's hard cap, so character stats produce a plausible, replayable result without
 * the host mounting a game.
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
  continueFromReview,
  createMusicConfig,
  createMusicState,
  currentSection,
  evaluateChoice,
  masteryGainFor,
  metricsFrom,
  placeSelected,
  type MusicState,
} from './logic';
import { resolveMusicSkin } from './skins';

/**
 * Play a whole set: ability sets the target quality for each section (with a little seeded
 * noise), and the simulated player takes the option closest to that target. A stronger character
 * lands nearer the brief; a weaker one drifts toward the weak phrases.
 */
export function simulateSession(state: MusicState, ability: number, rng: RandomStream): MusicState {
  const skill = clamp01(ability);
  let guard = 0;

  while (!state.finished && guard < 200) {
    guard += 1;
    if (state.phase === 'review') {
      continueFromReview(state, rng);
      continue;
    }
    const section = currentSection(state);
    if (!section) break;
    const targetQuality = clamp01(skill + (rng.next() - 0.5) * 0.1);
    const count = section.options.length;
    let chosen = section.bestOption;
    let bestDelta = Number.POSITIVE_INFINITY;
    for (let i = 0; i < count; i++) {
      const delta = Math.abs(evaluateChoice(section, i).quality - targetQuality);
      if (delta < bestDelta - 1e-9) {
        bestDelta = delta;
        chosen = i;
      }
    }
    state.selectedOption = chosen;
    placeSelected(state);
  }
  return state;
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveMusicSkin(input);
  const config = createMusicConfig(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const state = createMusicState(config, skin, rng);
  simulateSession(state, ability, rng);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(state));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(state),
    masteryGain: masteryGainFor(score),
  });
}
