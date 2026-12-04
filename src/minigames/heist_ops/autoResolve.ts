/** Heist Ops — stat-based auto-resolve. */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { readWorldContext } from '../shared/worldContext';
import { resolveHeistSkin } from './skins';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveHeistSkin(input);
  const context = readWorldContext(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const jitter = (rng.next() - 0.5) * 0.08;
  const score = Math.min(
    AUTO_RESOLVE_SCORE_CAP,
    clamp01(0.38 + ability * 0.44 - input.difficulty * 0.1 + jitter),
  );
  const detective = skin.id === 'detective_case';
  const success = score >= 0.34;
  const gambles = Math.max(0, Math.round(score * 3));
  const gambleWins = success ? Math.max(1, Math.round(gambles * 0.6)) : 0;
  const loot = detective ? 0 : Math.round(context.stolenAmount * (0.25 + score * 0.7));
  const evidence = detective ? Math.round(skin.caseThreshold * (0.5 + score * 0.9)) : Math.round(score * 240);
  return capAutoResolve(input, score, {
    masteryGain: Math.round((0.08 + 0.18 * score) * 1000) / 1000,
    metrics: {
      loot,
      evidence,
      evidenceStrength: evidence,
      noise: Math.round(72 - score * 48),
      heat: Math.round(78 - score * 58),
      trace: Math.round(64 - score * 46),
      responseSeconds: Math.round(8 + score * 30),
      collected: Math.round(1 + score * 3),
      objectives: 2,
      objectiveTotal: skin.nodes.filter((node) => node.loot > 0 || node.evidence > 0).length,
      secured: Math.round(2 + score * 3),
      assignments: Math.round(2 + score * 4),
      specials: Math.round(1 + score * 3),
      bribes: skin.id === 'turf_launder' ? Math.round(score * 2) : 0,
      noiseSpikes: score < 0.35 ? 1 : 0,
      warrants: detective && success ? 1 : 0,
      caseOpened: detective && success ? 1 : 0,
      aborted: success ? 0 : 1,
      speed: 1,
      sessionSeconds: Math.min(skin.maxSeconds, Math.max(skin.minSeconds, input.targetDurationSec)),
      success: success ? 1 : 0,
      streak: success ? Math.round(1 + score * 3) : 0,
      bestStreak: success ? Math.round(1 + score * 3) : 0,
      momentum: Math.round(clamp01(score * 0.75) * 100) / 100,
      tier: success ? (score >= 0.8 ? 3 : score >= 0.6 ? 2 : 1) : 0,
      gambles,
      gambleWins,
      gambleLosses: gambles - gambleWins,
      gambleRate: gambles === 0 ? 0 : Math.round((gambleWins / gambles) * 100) / 100,
    },
    incidents: [
      ...(success
        ? detective
          ? ['case_file_opened', 'warrant_filed']
          : ['clean_getaway', 'objectives_met']
        : ['busted']),
      ...(gambleWins > 0 ? ['gamble_landed'] : []),
      ...(success && score >= 0.6 ? ['hot_streak'] : []),
    ],
  });
}
