/** Live Performance — stat-based auto-resolve. */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { resolveLiveSkin } from './skins';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveLiveSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const jitter = (rng.next() - 0.5) * 0.09;
  const score = Math.min(
    AUTO_RESOLVE_SCORE_CAP,
    clamp01(0.4 + ability * 0.42 - input.difficulty * 0.12 + jitter),
  );
  const safe = Math.round(3 + score * 8);
  const showstoppers = Math.max(0, Math.round(score * 5 - 1));
  const hits = Math.round(showstoppers * (0.2 + score * 0.6));
  const walkout = score < 0.18 ? 1 : 0;
  return capAutoResolve(input, score, {
    masteryGain: Math.round((0.08 + 0.18 * score) * 1000) / 1000,
    metrics: {
      hype: Math.round(38 + score * 55),
      composure: Math.round(52 + score * 42),
      stamina: Math.round(48 + score * 44),
      safe,
      showstoppers,
      showstopperHits: hits,
      showstopperMisses: showstoppers - hits,
      missed: Math.round((1 - score) * 4),
      recovered: Math.round((1 - score) * 3),
      bestStreak: Math.round(score * 4),
      finale: walkout ? 0 : 1,
      sessionSeconds: input.targetDurationSec,
    },
    incidents: walkout
      ? ['walkout']
      : score > 0.5
        ? ['standing_ovation', 'showstopper_landed']
        : ['finale'],
  });
}
