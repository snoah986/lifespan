/** The Table — the bargain settled without you in the room. Deterministic, and never better than 0.7. */
import type { RandomStream } from '../../engine/rng';
import { AUTO_RESOLVE_SCORE_CAP, autoResolveScore, capAutoResolve, type MinigameInput, type MinigameResult } from '../types';
import { createConfig, round3 } from './logic';
import { clamp01 } from './pen';

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const c = createConfig(input); const ability = autoResolveScore(input, c.skin.attributes, rng); const jitter = (rng.next() - 0.5) * 0.08;
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, clamp01(0.36 + ability * 0.45 - c.difficulty * 0.12 + jitter)); const collapsed = score < 0.25;
  return capAutoResolve(input, score, {
    masteryGain: round3(0.08 + 0.18 * score), incidents: [collapsed ? 'deal_collapsed' : 'deal_closed'],
    metrics: { dealShare: collapsed ? 0 : Math.round(score * 100), rounds: Math.max(1, Math.round((c.seconds / 6) * (0.4 + score * 0.5))), accepted: collapsed ? 0 : 1, sessionSeconds: c.seconds },
  });
}
