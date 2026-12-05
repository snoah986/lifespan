/** Live Arena — stat-based auto-resolve, capped exactly like a played session. */
import type { RandomStream } from '../../engine/rng';
import type { MinigameInput, MinigameResult } from '../types';
import { autoResolve as resolveLivePerformance } from '../live_performance/autoResolve';

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  return resolveLivePerformance(input, rng);
}
