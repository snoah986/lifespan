/**
 * Match play — stat-based auto-resolve.
 *
 * Deterministic and capped at 0.7. The ability score comes from the skin's visible attributes and
 * mastery (reduced by difficulty, with a little noise); the chosen scene turns that into its own
 * metrics (mark/place, scored/chances, rounds…) so auto-resolved sessions tell the same story.
 */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  autoResolveScore,
  capAutoResolve,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { Camera, SoundBoard, clamp01 } from '../kit';
import {
  chooseScene,
  createSceneContext,
  masteryGainFor,
  round3,
  sanitizeIncidents,
  sanitizeMetrics,
} from './logic';
import { sceneModuleFor } from './scenes';
import type { SceneContext, SceneResult } from './scenes/contract';
import { resolveAthleticSkin } from './skins';

/** Generic auto result when a scene does not implement `auto` (still honest about the four things §8 asks for). */
export function fallbackAuto(context: SceneContext, ability: number): SceneResult {
  const a = clamp01(ability);
  const metrics: Record<string, number> = {
    form: context.form,
    performance: round3(a),
    win: a >= 0.6 ? 1 : 0,
  };
  if (context.sportId === 'athletics') {
    metrics.mark = round3(context.event.includes('jump') || context.event.includes('shot') ? 5 + 3 * a : 14 - 3 * a);
    metrics.place = Math.max(1, Math.round(6 - 5 * a));
  } else if (context.sportId === 'boxing') {
    metrics.rounds = Math.max(1, Math.round(3 + 5 * a));
    metrics.win = a >= 0.6 ? 1 : 0;
  } else {
    metrics.scored = Math.round(6 * a);
    metrics.chances = 6;
  }
  return {
    score: Math.min(AUTO_RESOLVE_SCORE_CAP, a),
    metrics,
    incidents: [],
    headline: a >= 0.6 ? 'A sharp day.' : 'Not quite today.',
  };
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = resolveAthleticSkin(input);
  const key = chooseScene(input.params.sportId);
  const ability = clamp01(autoResolveScore(input, skin.attributes, rng));
  const sound = new SoundBoard({ headless: true });
  const camera = new Camera();
  const context = createSceneContext(input, skin, key, sound, camera, rng);
  const scene = sceneModuleFor(key);
  const sceneResult = scene.auto ? scene.auto(context, ability) : fallbackAuto(context, ability);

  const metrics = sanitizeMetrics(sceneResult.metrics);
  if (Object.keys(metrics).length === 0) metrics.form = context.form;
  const incidents = sanitizeIncidents(sceneResult.incidents);
  const score = Math.min(AUTO_RESOLVE_SCORE_CAP, clamp01(sceneResult.score));
  const result = capAutoResolve(input, score, {
    metrics,
    incidents,
    masteryGain: masteryGainFor(score),
  });
  return result;
}
