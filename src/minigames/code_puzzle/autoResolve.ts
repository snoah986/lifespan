/**
 * Code Puzzle — stat-based auto-resolve.
 *
 * The simulated session uses the same scoring function as live play and the contract's hard cap,
 * so a character's stats produce a plausible, replayable set of numbers without mounting a game.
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
  createCodeConfig,
  masteryGainFor,
  metricsFrom,
  type CodeStats,
  type CodeSummary,
} from './logic';
import { resolveCodeSkin } from './skins';

/** Turn an ability (0–1) into a session that tells the same story as its score. */
export function simulateSession(ability: number, input: MinigameInput): CodeSummary {
  const config = createCodeConfig(input);
  const expected = Math.max(1, config.expectedPuzzles);
  const skill = clamp01(ability);

  const solved = Math.min(expected, Math.round(expected * clamp01(0.2 + 0.85 * skill)));
  const missed = expected - solved;
  const skipped = Math.round(missed * clamp01(0.25 + 0.2 * (1 - skill)));
  const wrongRuns = Math.max(
    0,
    Math.round((solved + skipped) * (1 - skill) * 0.9 + (solved > 0 ? (1 - skill) * 0.5 : 0)),
  );
  const runs = solved + wrongRuns;
  const sessionMs = config.sessionSeconds * 1000;
  const elapsedMs =
    solved > 0
      ? Math.min(
          sessionMs,
          Math.max(
            1,
            Math.round(
              solved * config.perPuzzleMs * (1.15 - 0.35 * skill) + wrongRuns * config.wrongRunPenaltyMs,
            ),
          ),
        )
      : sessionMs;
  const averageLines = (config.minLines + config.maxLines) / 2;
  const stats: CodeStats = {
    solved,
    skipped,
    runs,
    wrongRuns,
    moves: Math.round((solved + skipped) * averageLines * 1.5),
    puzzlesSeen: solved + skipped,
  };
  return { stats, config, elapsedMs };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveCodeSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateSession(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
