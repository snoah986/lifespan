/** Swipe Moment — the result when nobody plays it: skill, pressure and one roll. */
import type { RandomStream } from '../../engine/rng';
import { capAutoResolve, type MinigameInput, type MinigameResult } from '../types';
import { contextOf } from './logic';
import { momentOdds } from './odds';

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const odds = momentOdds(contextOf(input));
  const success = rng.chance(odds);
  const touch = rng.next();
  return capAutoResolve(input, success ? 0.6 + touch * 0.1 : 0.15 + touch * 0.25, {
    metrics: { accuracy: Math.round((success ? 0.5 + touch * 0.3 : touch * 0.3) * 100) / 100, power: 0.5, outcome: success ? 1 : 0, ratingDelta: success ? 0.6 : -0.1 },
  });
}
