import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import { Camera, InputState, SoundBoard } from '../kit';
import { makeFakeCtx } from '../kit/testCtx';
import {
  buildResult,
  chooseScene,
  createSceneContext,
  helpAlphaAt,
  targetDurationMs,
} from './logic';
import { sceneModuleFor } from './scenes';
import { resolveAthleticSkin } from './skins';
import { ALL_LENGTHS, SPORT_IDS, sampleInput, seeded, type TestSportId } from './testFixtures';

/**
 * Generic match play scene tests. They run whichever scene is in each folder (currently the
 * temporary stand-in; later the real boxing, athletics and team scenes) and only use behaviour
 * every scene must have: finish within 10% of the target, deterministic results for the same
 * inputs, a schema-valid result, and drawing at every supported resolution.
 */

const STEP_MS = 1000 / 120;

interface ScriptOptions {
  readonly sportId: TestSportId | undefined;
  readonly targetDurationSec?: number;
  readonly difficulty?: number;
  readonly event?: string;
  readonly form?: number;
  readonly sessionId: string;
  /** Hold confirm for 70 ms every `confirmEveryMs`, starting at `firstPressMs` (0 = never press). */
  readonly confirmEveryMs?: number;
  readonly firstPressMs?: number;
}

function runScript(options: ScriptOptions) {
  const params: Record<string, unknown> = {};
  if (options.sportId !== undefined) params.sportId = options.sportId;
  if (options.event !== undefined) params.event = options.event;
  params.form = options.form ?? 60;
  const input = sampleInput({
    sessionId: options.sessionId,
    difficulty: options.difficulty ?? 0.5,
    targetDurationSec: options.targetDurationSec ?? 30,
    params,
  });
  const skin = resolveAthleticSkin(input);
  const key = chooseScene(input.params.sportId);
  const context = createSceneContext(input, skin, key, new SoundBoard({ headless: true }), new Camera(), seeded(input.sessionId));
  const scene = sceneModuleFor(key);
  const state = scene.create(context);
  const kitInput = new InputState();
  const duration = targetDurationMs(input);

  let elapsed = 0;
  let nextPress = options.firstPressMs ?? 0;
  let releaseAt = -1;
  const maxSteps = Math.ceil(duration / STEP_MS) + 10;
  for (let i = 0; i < maxSteps && elapsed < duration - 1e-6; i++) {
    if (options.confirmEveryMs && nextPress > 0 && elapsed >= nextPress && releaseAt < 0) {
      kitInput.press('confirm');
      releaseAt = elapsed + 70;
      nextPress += options.confirmEveryMs;
    }
    if (releaseAt >= 0 && elapsed >= releaseAt) {
      kitInput.release('confirm');
      releaseAt = -1;
    }
    kitInput.update(STEP_MS);
    elapsed = Math.min(duration, elapsed + STEP_MS);
    const asked = scene.step(state, { input: kitInput, elapsedMs: elapsed, durationMs: duration, stepMs: STEP_MS });
    if (asked === true) {
      if (elapsed < duration * 0.9) throw new Error(`${key} asked to finish before 90% of the target`);
      break;
    }
  }
  const raw = scene.result(state, context);
  const result = buildResult(input, context, raw, { autoResolved: false, durationMs: elapsed });
  return { durationMs: duration, elapsedMs: elapsed, result, raw, context, state, key, scene };
}

const SCENE_SPORTS: ReadonlyArray<{ key: 'boxing' | 'athletics' | 'team'; sportId: TestSportId | undefined }> = [
  { key: 'boxing', sportId: 'boxing' },
  { key: 'athletics', sportId: 'athletics' },
  { key: 'team', sportId: 'rugby_union' },
];

describe('match play scenes — every length finishes', () => {
  it('ends within 10% of the target for all three scene folders and all eight lengths', () => {
    for (const { key, sportId } of SCENE_SPORTS) {
      for (const seconds of ALL_LENGTHS) {
        const run = runScript({ sportId, targetDurationSec: seconds, sessionId: `len-${key}-${seconds}` });
        expect(run.key).toBe(key);
        expect(run.durationMs).toBe(seconds * 1000);
        const tolerance = Math.max(1, run.durationMs * 0.1);
        expect(Math.abs(run.elapsedMs - run.durationMs), `${key} ${seconds}s`).toBeLessThanOrEqual(tolerance);
        expect(run.result.durationMs, `${key} ${seconds}s`).toBeGreaterThanOrEqual(run.durationMs * 0.9);
        expect(run.result.durationMs, `${key} ${seconds}s`).toBeLessThanOrEqual(run.durationMs * 1.1);
        expect(run.result.completed).toBe(true);
        expect(run.result.autoResolved).toBe(false);
        expect(run.result.score, `${key} ${seconds}s idle score`).toBeLessThan(0.35);
        expect(() => MinigameResultSchema.parse(run.result)).not.toThrow();
      }
    }
  }, 30_000);
});

describe('match play scenes — determinism and contract', () => {
  it('gives the same result for the same seed and the same scripted inputs', () => {
    for (const { sportId } of SCENE_SPORTS) {
      const options = {
        sportId,
        targetDurationSec: 30,
        confirmEveryMs: 420,
        firstPressMs: 300,
      } as const;
      const a = runScript({ ...options, sessionId: `det-a-${sportId ?? 'default'}` });
      const b = runScript({ ...options, sessionId: `det-b-${sportId ?? 'default'}` });
      expect({ ...a.result, sessionId: 'x' }, `${sportId ?? 'default'}`).toEqual({ ...b.result, sessionId: 'x' });
      expect(a.raw, `${sportId ?? 'default'}`).toEqual(b.raw);
    }
  }, 30_000);

  it('keeps every sport id, event and form intact and returns a valid score', () => {
    for (const sportId of SPORT_IDS) {
      const run = runScript({
        sportId,
        targetDurationSec: 30,
        event: 'long_jump',
        form: 60,
        confirmEveryMs: 600,
        firstPressMs: 200,
        sessionId: `contract-${sportId}`,
      });
      expect(run.context.sportId).toBe(sportId);
      expect(run.context.event).toBe('long_jump');
      expect(run.context.form).toBe(60);
      expect(run.result.score).toBeGreaterThanOrEqual(0);
      expect(run.result.score).toBeLessThanOrEqual(1);
      expect(run.result.grade).toBe(run.result.grade.toLowerCase());
      expect(() => MinigameResultSchema.parse(run.result)).not.toThrow();
    }
  }, 20_000);

  it('keeps the result safe to read at elapsed zero', () => {
    for (const { sportId } of SCENE_SPORTS) {
      const params: Record<string, unknown> = { form: 50 };
      if (sportId !== undefined) params.sportId = sportId;
      const input = sampleInput({ sessionId: `zero-${sportId ?? 'default'}`, params });
      const skin = resolveAthleticSkin(input);
      const key = chooseScene(input.params.sportId);
      const context = createSceneContext(input, skin, key, new SoundBoard({ headless: true }), new Camera(), seeded('zero'));
      const scene = sceneModuleFor(key);
      const state = scene.create(context);
      const raw = scene.result(state, context);
      expect(Number.isFinite(raw.score)).toBe(true);
      expect(raw.score).toBeGreaterThanOrEqual(0);
      expect(raw.score).toBeLessThanOrEqual(1);
      const debug = scene.debug?.(state, context);
      if (debug) {
        expect(Number.isFinite(debug.score)).toBe(true);
        expect(debug.score).toBeGreaterThanOrEqual(0);
        expect(debug.score).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('match play scenes — drawing', () => {
  const SIZES: Array<[number, number]> = [
    [1280, 720],
    [1920, 1080],
    [2560, 1600],
    [3840, 2160],
  ];

  it('draws every sport (playing and ending) at all four resolutions without crashing', () => {
    for (const sportId of SPORT_IDS) {
      const run = runScript({ sportId, targetDurationSec: 30, confirmEveryMs: 500, firstPressMs: 250, sessionId: `draw-${sportId}` });
      for (const [width, height] of SIZES) {
        for (const ending of [false, true]) {
          const fake = makeFakeCtx();
          const view = {
            width,
            height,
            ui: Math.min(4, Math.max(0.35, height / 1080)),
            palette: run.context.palette,
            skin: run.context.skin,
            sportId: run.context.sportId,
            event: run.context.event,
            elapsedMs: ending ? run.durationMs : 15000,
            durationMs: run.durationMs,
            ending,
            helpAlpha: ending ? 0 : helpAlphaAt(15000),
          };
          expect(() => run.scene.draw(fake.ctx, run.state, view), `${sportId} ${width}x${height} ending=${ending}`).not.toThrow();
          expect(fake.ops.length, `${sportId} ${width}x${height}`).toBeGreaterThan(30);
        }
      }
    }
  }, 20_000);
});
