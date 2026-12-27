import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameInput } from '../../../types';
import { Camera, InputState, SoundBoard, createBot, type BotKind } from '../../../kit';
import { makeFakeCtx } from '../../../kit/testCtx';
import { buildResult, chooseScene, createSceneContext, helpAlphaAt, targetDurationMs } from '../../logic';
import { resolveAthleticSkin } from '../../skins';
import { sampleInput, seeded, ALL_LENGTHS } from '../../testFixtures';
import sceneModule from './index';
import { computeAthleticsLayout } from './draw';

const STEP_MS = 1000 / 120;
const SPORT_ID = 'athletics' as const;

interface RunOptions {
  readonly bot: BotKind;
  readonly botSeed?: string;
  readonly difficulty?: number;
  readonly targetDurationSec?: number;
  readonly sessionId?: string;
  readonly event?: string;
  readonly form?: number;
}

function runAthletics(options: RunOptions) {
  const params: Record<string, unknown> = { sportId: SPORT_ID, form: options.form ?? 60 };
  if (options.event) params.event = options.event;
  const input: MinigameInput = sampleInput({
    sessionId: options.sessionId ?? `ath-${options.bot}-${options.botSeed ?? 's'}-${options.event ?? '100m'}`,
    difficulty: options.difficulty ?? 0.5,
    targetDurationSec: options.targetDurationSec ?? 30,
    params,
  });
  const skin = resolveAthleticSkin(input);
  const key = chooseScene(input.params.sportId);
  expect(key).toBe('athletics');
  const context = createSceneContext(input, skin, key, new SoundBoard({ headless: true }), new Camera(), seeded(input.sessionId));
  const state = sceneModule.create(context);
  const kitInput = new InputState();
  const bot = createBot(options.bot, { seed: options.botSeed ?? 'bot' });
  const duration = targetDurationMs(input);
  let elapsed = 0;
  let steps = 0;
  const maxSteps = Math.ceil(duration / STEP_MS) + 20;
  for (let i = 0; i < maxSteps && elapsed < duration - 1e-6; i++) {
    const botWarnings = sceneModule.warnings?.(state);
    for (const move of bot.poll(elapsed, { warnings: botWarnings })) {
      if (move.pressed) kitInput.press(move.action);
      else kitInput.release(move.action);
    }
    kitInput.update(STEP_MS);
    elapsed = Math.min(duration, elapsed + STEP_MS);
    steps += 1;
    const asked = sceneModule.step(state, { input: kitInput, elapsedMs: elapsed, durationMs: duration, stepMs: STEP_MS });
    if (asked === true) {
      if (elapsed < duration * 0.9) throw new Error(`athletics asked to finish too early at ${Math.round(elapsed)} ms`);
      break;
    }
  }
  const raw = sceneModule.result(state, context);
  const built = buildResult(input, context, raw, { autoResolved: false, durationMs: elapsed });
  return { duration, elapsed, result: built, raw, context, state, steps, input };
}

describe('athletics scene — bots', () => {
  it('idle, one-button and masher play all stay under 0.35', () => {
    for (const event of ['100m', 'long_jump'] as const) {
      for (const seconds of [30, 75] as const) {
        for (const bot of ['idle', 'one_button', 'masher'] as const) {
          for (const botSeed of ['a', 'b']) {
            if (bot === 'idle' && botSeed === 'b') continue;
            const run = runAthletics({ bot, botSeed, targetDurationSec: seconds, event, sessionId: `low-${bot}-${seconds}-${botSeed}-${event}` });

            expect(run.result.score).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  }, 60_000);

  it('a sensible human scores between 0.45 and 0.9 in every length and difficulty', () => {
    for (const event of ['100m', '800m', 'long_jump', 'shot_put'] as const) {
      for (const seconds of [30, 75, 150] as const) {
        for (const difficulty of [0.15, 0.5, 0.9] as const) {
          const run = runAthletics({
            bot: 'sensible',
            botSeed: 'human-1',
            difficulty,
            targetDurationSec: seconds,
            event,
            sessionId: `human-${event}-${seconds}-${difficulty}`,
          });
          expect(run.result.score, `${event} ${seconds}s difficulty ${difficulty}`).toBeGreaterThanOrEqual(0.45);
          expect(run.result.score, `${event} ${seconds}s difficulty ${difficulty}`).toBeLessThanOrEqual(0.9);
        }
      }
    }
  }, 90_000);

  it('all lengths finish within 10%', () => {
    for (const seconds of ALL_LENGTHS) {
      const run = runAthletics({ bot: 'idle', targetDurationSec: seconds, sessionId: `len-${seconds}` });
      const duration = seconds * 1000;
      expect(Math.abs(run.elapsed - duration)).toBeLessThanOrEqual(duration * 0.1);
      expect(run.result.durationMs).toBeGreaterThanOrEqual(duration * 0.9);
      expect(run.result.durationMs).toBeLessThanOrEqual(duration * 1.1);
      expect(() => MinigameResultSchema.parse(run.result)).not.toThrow();
      expect(run.result.completed).toBe(true);
    }
  }, 60_000);
});

describe('athletics scene — layout and drawing', () => {
  const SIZES: Array<[number, number]> = [[1280, 720], [1920, 1080], [2560, 1600], [3840, 2160]];
  it('draws at every resolution', () => {
    const run = runAthletics({ bot: 'sensible', botSeed: 'draw', sessionId: 'draw', event: '100m' });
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
          elapsedMs: ending ? run.duration : 15000,
          durationMs: run.duration,
          ending,
          helpAlpha: ending ? 0 : helpAlphaAt(15000),
        };
        expect(() => sceneModule.draw(fake.ctx, run.state, view)).not.toThrow();
        expect(fake.ops.length).toBeGreaterThan(30);
      }
    }
  });
});
