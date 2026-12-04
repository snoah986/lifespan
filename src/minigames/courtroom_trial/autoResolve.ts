/** Courtroom Trial — stat-based auto-resolve. */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { resolveCourtSkin } from './skins';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveCourtSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const jitter = (rng.next() - 0.5) * 0.08;
  const score = Math.min(
    AUTO_RESOLVE_SCORE_CAP,
    clamp01(0.42 + ability * 0.42 - input.difficulty * 0.12 + jitter),
  );
  const sway = Math.round(35 + score * 55);
  const won = sway >= 55;
  const claims = Math.max(3, Math.round(input.targetDurationSec / 12));
  return capAutoResolve(input, score, {
    masteryGain: Math.round((0.08 + 0.18 * score) * 1000) / 1000,
    metrics: {
      jurySway: sway,
      composure: Math.round(55 + score * 40),
      presented: Math.round(2 + score * 3),
      crossExams: Math.round(1 + score * 3),
      objections: claims,
      sustained: Math.round(claims * (0.25 + score * 0.6)),
      rebuttals: Math.round(1 + score * 2),
      claimsLanded: claims - Math.round(claims * (0.25 + score * 0.6)),
      won: won ? 1 : 0,
      sessionSeconds: input.targetDurationSec,
    },
    incidents: won ? ['verdict_won'] : ['verdict_lost'],
  });
}
