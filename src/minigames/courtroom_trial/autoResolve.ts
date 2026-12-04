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
  const verdict = won ? skin.verdictWin : skin.verdictLoss;
  const sentenceMultiplier =
    verdict === 'convicted' ? 1.2 : verdict === 'denied' ? 1.1 : verdict === 'settled' ? 0.55 : verdict === 'paroled' ? 0.25 : 0;
  const payoutMultiplier = won ? Math.min(1.2, 0.85 + score * 0.25) : 0.2 + score * 0.2;
  return capAutoResolve(input, score, {
    masteryGain: Math.round((0.08 + 0.18 * score) * 1000) / 1000,
    metrics: {
      jurySway: sway,
      composure: Math.round(55 + score * 40),
      presented: Math.round(2 + score * 3),
      crossExams: Math.round(1 + score * 3),
      objections: claims,
      sustained: Math.round(claims * (0.25 + score * 0.6)),
      pleas: Math.round(score * 2),
      claimsLanded: claims - Math.round(claims * (0.25 + score * 0.6)),
      won: won ? 1 : 0,
      verdictCode: won ? 1 : 2,
      sentenceMultiplier,
      payoutMultiplier,
      reputationDelta: won ? score * 0.5 : -score * 0.5,
      swings: Math.round(score * 2),
      swingsLanded: Math.round(score * 2 * (0.3 + score * 0.5)),
      streak: Math.round(score * 5),
      bestStreak: Math.round(score * 6),
      momentum: Math.round(clamp01(score - 0.15) * 100) / 100,
      tier: score > 0.85 ? 3 : score > 0.7 ? 2 : score > 0.5 ? 1 : 0,
      gambles: Math.round(score * 2),
      gambleWins: Math.round(score * 2 * (0.3 + score * 0.5)),
      gambleLosses: Math.round(score * 2 * (0.7 - score * 0.5)),
      gambleRate: score > 0.5 ? Math.round((0.3 + score * 0.5) * 100) / 100 : 0,
      sessionSeconds: Math.min(150, Math.max(30, Math.round(input.targetDurationSec))),
    },
    verdict,
    sentenceMultiplier,
    payoutMultiplier,
    reputationDelta: won ? score * 0.5 : -score * 0.5,
    incidents: won
      ? ['verdict_won', ...(score > 0.8 ? ['blazing_streak', 'gamble_landed'] : score > 0.6 ? ['hot_streak'] : [])]
      : ['verdict_lost', 'gamble_missed'],
  });
}
