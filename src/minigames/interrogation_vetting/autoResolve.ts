/** Interrogation & Vetting — stat-based auto-resolve. */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { resolveInterrogationSkin } from './skins';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveInterrogationSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const jitter = (rng.next() - 0.5) * 0.08;
  const score = Math.min(
    AUTO_RESOLVE_SCORE_CAP,
    clamp01(0.4 + ability * 0.42 - input.difficulty * 0.12 + jitter),
  );
  const measured = Math.round(2 + score * 6);
  const bluffs = Math.max(0, Math.round(score * 4 - 1));
  const landed = Math.round(bluffs * (0.2 + score * 0.55));
  const caught = bluffs - landed;
  const exposed = score < 0.16 ? 1 : 0;
  return capAutoResolve(input, score, {
    masteryGain: Math.round((0.08 + 0.18 * score) * 1000) / 1000,
    metrics: {
      consistency: Math.round(42 + score * 50),
      stress: Math.round(66 - score * 38),
      suspicion: Math.round(72 - score * 60),
      measuredTruth: measured,
      noComment: Math.round(2 + (1 - score) * 4),
      deflections: Math.round(1 + (1 - score) * 3),
      bluffs,
      bluffsLanded: landed,
      bluffsCaught: caught,
      contradictions: caught + (score < 0.3 ? 1 : 0),
      timedOut: Math.round((1 - score) * 2),
      cleared: exposed ? 0 : 1,
      sessionSeconds: input.targetDurationSec,
    },
    incidents: exposed
      ? ['exposed']
      : score > 0.5
        ? ['cleared', 'bluff_landed']
        : ['cleared'],
  });
}
