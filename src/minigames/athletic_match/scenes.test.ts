import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import { Camera, InputState, SoundBoard, createBot, type BotKind } from '../kit';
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
import { ALL_LENGTHS, SPORT_IDS, sampleInput, seeded, sportInput, type TestSportId } from './testFixtures';
import { computeStandinLayout } from './scenes/boxing/standin';

const STEP_MS = 1000 / 120;

interface RunOptions {
  readonly sportId: TestSportId | undefined;
  readonly bot?: BotKind;
  readonly botSeed?: string;
  readonly difficulty?: number;
  readonly targetDurationSec?: number;
  readonly event?: string;
  readonly form?: number;
  readonly sessionId?: string;
}

interface RunOutput {
  readonly durationMs: number;
  readonly elapsedMs: number;
  readonly score: number;
  readonly result: ReturnType<typeof buildResult>;
  readonly raw: ReturnType<ReturnType<typeof sceneModuleFor>['result']>;
  readonly context: ReturnType<typeof createSceneContext>;
  readonly state: unknown;
  readonly key: ReturnType<typeof chooseScene>;
}

function runScene(options: RunOptions): RunOutput {
  const params: Record<string, unknown> = {};
  if (options.sportId !== undefined) params.sportId = options.sportId;
  if (options.event !== undefined) params.event = options.event;
  params.form = options.form ?? 60;
  const input = sampleInput({
    sessionId: options.sessionId ?? `scene-${options.sportId ?? 'athletics'}-${options.bot ?? 'idle'}-${options.botSeed ?? 's'}`,
    difficulty: options.difficulty ?? 0.5,
    targetDurationSec: options.targetDurationSec ?? 75,
    params,
  });
  const skin = resolveAthleticSkin(input);
  const key = chooseScene(input.params.sportId);
  const sound = new SoundBoard({ headless: true });
  const camera = new Camera();
  const context = createSceneContext(input, skin, key, sound, camera, seeded(input.sessionId));
  const scene = sceneModuleFor(key);
  const state = scene.create(context);
  const kitInput = new InputState();
  const bot = createBot(options.bot ?? 'idle', { seed: options.botSeed ?? 'bot' });
  const duration = targetDurationMs(input);

  let elapsed = 0;
  const maxSteps = Math.ceil(duration / STEP_MS) + 10;
  for (let i = 0; i < maxSteps && elapsed < duration - 1e-6; i++) {
    const warnings = scene.warnings ? scene.warnings(state) : undefined;
    for (const move of bot.poll(elapsed, { warnings })) {
      if (move.pressed) kitInput.press(move.action);
      else kitInput.release(move.action);
    }
    kitInput.update(STEP_MS);
    elapsed = Math.min(duration, elapsed + STEP_MS);
    const asked = scene.step(state, { input: kitInput, elapsedMs: elapsed, durationMs: duration, stepMs: STEP_MS });
    if (asked === true) {
      if (elapsed < duration * 0.9) throw new Error(`${key} asked to finish too early at ${Math.round(elapsed)} ms`);
      break;
    }
  }
  const raw = scene.result(state, context);
  const result = buildResult(input, context, raw, { autoResolved: false, durationMs: elapsed });
  return { durationMs: duration, elapsedMs: elapsed, score: result.score, result, raw, context, state, key };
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
        const run = runScene({ sportId, bot: 'idle', targetDurationSec: seconds, sessionId: `len-${key}-${seconds}` });
        expect(run.key).toBe(key);
        expect(run.durationMs).toBe(seconds * 1000);
        const tolerance = Math.max(1, run.durationMs * 0.1);
        expect(Math.abs(run.elapsedMs - run.durationMs), `${key} ${seconds}s`).toBeLessThanOrEqual(tolerance);
        expect(run.result.durationMs, `${key} ${seconds}s`).toBeGreaterThanOrEqual(run.durationMs * 0.9);
        expect(run.result.durationMs, `${key} ${seconds}s`).toBeLessThanOrEqual(run.durationMs * 1.1);
        expect(run.result.completed).toBe(true);
        expect(run.result.autoResolved).toBe(false);
        expect(() => MinigameResultSchema.parse(run.result)).not.toThrow();
      }
    }
  }, 30_000);
});

describe('match play scenes — bots', () => {
  it('idle, one-button and masher play all stay under 0.35', () => {
    for (const { sportId } of SCENE_SPORTS) {
      for (const seconds of [30, 75] as const) {
        for (const bot of ['idle', 'one_button', 'masher'] as const) {
          for (const botSeed of ['a', 'b']) {
            if (bot === 'idle' && botSeed === 'b') continue;
            const run = runScene({
              sportId,
              bot,
              botSeed,
              targetDurationSec: seconds,
              sessionId: `low-${sportId ?? 'default'}-${bot}-${seconds}-${botSeed}`,
            });
            expect(run.score, `${sportId} ${bot} ${seconds}s seed ${botSeed}`).toBeLessThan(0.35);
            expect(run.score).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  }, 30_000);

  it('a sensible human scores between 0.45 and 0.9 in every scene and length', () => {
    for (const { sportId } of SCENE_SPORTS) {
      for (const seconds of [30, 75, 150] as const) {
        for (const difficulty of [0.15, 0.5, 0.9]) {
          const run = runScene({
            sportId,
            bot: 'sensible',
            botSeed: 'human-1',
            difficulty,
            targetDurationSec: seconds,
            sessionId: `human-${sportId ?? 'default'}-${seconds}-${difficulty}`,
          });
          expect(run.score, `${sportId} ${seconds}s diff ${difficulty}`).toBeGreaterThanOrEqual(0.45);
          expect(run.score, `${sportId} ${seconds}s diff ${difficulty}`).toBeLessThanOrEqual(0.9);
        }
      }
    }
  }, 30_000);

  it('gives the same result for the same seed and inputs', () => {
    const a = runScene({ sportId: 'boxing', bot: 'sensible', botSeed: 'same', targetDurationSec: 30, sessionId: 'det-a' });
    const b = runScene({ sportId: 'boxing', bot: 'sensible', botSeed: 'same', targetDurationSec: 30, sessionId: 'det-b' });
    expect({ ...a.result, sessionId: 'x' }).toEqual({ ...b.result, sessionId: 'x' });
    // replaying with the same bot seed and a different session id is identical too
    const c = runScene({ sportId: 'boxing', bot: 'sensible', botSeed: 'same', targetDurationSec: 30, sessionId: 'det-c' });
    expect({ ...a.result, sessionId: 'x' }).toEqual({ ...c.result, sessionId: 'x' });
    expect(a.raw).toEqual(b.raw);
    // a different bot seed produces a different performance
    const d = runScene({ sportId: 'boxing', bot: 'sensible', botSeed: 'other', targetDurationSec: 30, sessionId: 'det-d' });
    expect(d.raw.metrics.hits).not.toBe(a.raw.metrics.hits);
  });

  it('reports form, a win flag that agrees with the score, and only real incidents', () => {
    for (const { sportId } of SCENE_SPORTS) {
      for (const bot of ['idle', 'sensible'] as const) {
        const run = runScene({ sportId, bot, botSeed: 'flags', targetDurationSec: 30, form: 73, sessionId: `flags-${sportId ?? 'default'}-${bot}` });
        expect(run.result.metrics.form).toBe(73);
        expect(run.result.metrics.win).toBe(run.score >= 0.6 ? 1 : 0);
        expect(run.result.incidents).not.toContain('match_injury');
        for (const incident of run.result.incidents) {
          expect(['ran_out_of_gas', 'off_the_pace', 'clean_performance', 'record_pace']).toContain(incident);
        }
      }
    }
  });

  it('handles every sport id, event and form through the right scene', () => {
    for (const sportId of SPORT_IDS) {
      const run = runScene({ sportId, bot: 'sensible', botSeed: 'sports', targetDurationSec: 30, event: 'long_jump', sessionId: `sport-${sportId}` });
      expect(run.context.sportId).toBe(sportId);
      expect(run.context.event).toBe('long_jump');
      expect(run.context.form).toBe(60);
      expect(() => MinigameResultSchema.parse(run.result)).not.toThrow();
      expect(run.score, sportId).toBeGreaterThanOrEqual(0.45);
      expect(run.score, sportId).toBeLessThanOrEqual(0.9);
    }
  }, 20_000);
});

describe('match play scenes — drawing and layout', () => {
  const SIZES: Array<[number, number]> = [
    [1280, 720],
    [1920, 1080],
    [2560, 1600],
    [3840, 2160],
  ];

  it('draws every scene (playing and ending) at all four resolutions without crashing', () => {
    for (const sportId of SPORT_IDS) {
      const run = runScene({ sportId, bot: 'sensible', botSeed: 'draw', targetDurationSec: 30, sessionId: `draw-${sportId}` });
      const scene = sceneModuleFor(run.key);
      for (const [width, height] of SIZES) {
        for (const ending of [false, true]) {
          const fake = makeFakeCtx();
          const view = {
            width,
            height,
            ui: height / 1080,
            palette: run.context.palette,
            skin: run.context.skin,
            sportId: run.context.sportId,
            event: run.context.event,
            elapsedMs: ending ? run.durationMs : 15000,
            durationMs: run.durationMs,
            ending,
            helpAlpha: ending ? 0 : helpAlphaAt(15000),
          };
          expect(() => scene.draw(fake.ctx, run.state, view), `${sportId} ${width}x${height} ending=${ending}`).not.toThrow();
          expect(fake.ops.length).toBeGreaterThan(30);
        }
      }
    }
  });

  it('keeps the stand-in layout on screen at 1280×720, 1920×1080, 2560×1600 and 3840×2160', () => {
    for (const [w, h] of SIZES) {
      const l = computeStandinLayout(w, h);
      const inside = (x: number, y: number): boolean => x >= 0 && x <= w && y >= 0 && y <= h;
      expect(inside(l.player.x, l.player.y)).toBe(true);
      expect(inside(l.rival.x, l.rival.y)).toBe(true);
      expect(l.zoneBar.x).toBeGreaterThanOrEqual(0);
      expect(l.zoneBar.x + l.zoneBar.w).toBeLessThanOrEqual(w + 1e-6);
      expect(l.zoneBar.y).toBeGreaterThanOrEqual(0);
      expect(l.zoneBar.y + l.zoneBar.h).toBeLessThanOrEqual(h + 1e-6);
      expect(inside(l.timer.x - l.timer.radius, l.timer.y - l.timer.radius)).toBe(true);
      expect(inside(l.timer.x + l.timer.radius, l.timer.y + l.timer.radius)).toBe(true);
      expect(inside(l.energy.x - l.energy.radius, l.energy.y + l.energy.radius)).toBe(true);
      expect(l.promptY).toBeLessThanOrEqual(h);
      expect(l.player.scale).toBeGreaterThan(40);
      expect(l.ui).toBeGreaterThan(0);
    }
  });

  it('keeps the stand-in result safe to read at elapsed zero', () => {
    const input = sportInput('athletics');
    const skin = resolveAthleticSkin(input);
    const key = chooseScene(input.params.sportId);
    const context = createSceneContext(input, skin, key, new SoundBoard({ headless: true }), new Camera(), seeded('zero'));
    const scene = sceneModuleFor(key);
    const state = scene.create(context);
    const raw = scene.result(state, context);
    expect(raw.score).toBe(0);
    expect(Number.isFinite(raw.score)).toBe(true);
    const debug = scene.debug?.(state, context);
    expect(debug?.score).toBe(0);
    expect(Object.keys(debug?.metrics ?? {}).length).toBeGreaterThan(0);
  });
});
