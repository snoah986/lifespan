/**
 * Node Logic — stat-based auto-resolve.
 *
 * The simulated session uses the same scoring function as live play and the contract's hard cap,
 * so a character's stats produce a plausible, replayable set of numbers without the host mounting
 * a game.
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
  createNodeConfig,
  lerp,
  masteryGainFor,
  metricsFrom,
  type NodeStats,
  type NodeSummary,
} from './logic';
import { resolveNodeSkin } from './skins';

/** Turn an ability (0–1, already nudged by the stat roll) into a session that tells the same story. */
export function simulateSession(ability: number, input: MinigameInput): NodeSummary {
  const skin = resolveNodeSkin(input);
  const config = createNodeConfig(input);
  const skill = clamp01(ability);
  const expected = config.expectedBoards;
  const sessionMs = config.sessionSeconds * 1000;

  const boardMs = Math.max(1, Math.round(config.parMs * lerp(1.55, 0.8, skill)));
  const desired = Math.floor(expected * clamp01(0.2 + 0.9 * skill));
  const fit = Math.floor(sessionMs / boardMs);
  const solved = Math.max(0, Math.min(expected, desired, fit));

  const boardTimes = Array.from({ length: solved }, () => boardMs);
  const usedMs = solved * boardMs;
  const remainingMs = Math.max(0, sessionMs - usedMs);
  const progress = Math.max(0, Math.min(1, remainingMs / boardMs));
  const partial = solved < expected ? clamp01(progress * clamp01(skill * 1.2)) : 0;

  const overloads = Math.round(Math.max(0, (solved + 1) * (1 - skill) * 0.9));
  const loopsRefused = Math.round(overloads * 1.6 + solved * 0.15);

  const stats: NodeStats = {
    solved,
    overloads,
    loopsRefused,
    resets: 0,
    linksSwitched: solved * (config.loadCount * 2 + 1) + Math.round(overloads * 1.5),
    boardTimes,
    totalLinksOn: solved * (config.loadCount + 1),
  };

  const elapsedMs = Math.min(
    sessionMs,
    Math.max(0, Math.round(usedMs + (solved < expected ? progress * boardMs : 0))),
  );

  return { stats, config, skinId: skin.id, solved, expected, overloads, partial, elapsedMs };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveNodeSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateSession(ability, input);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
