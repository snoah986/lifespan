/**
 * TEMPORARY stand-in scene tests (delete this file with standin.ts when the real scene lands).
 *
 * Checks this folder's stand-in against the design book's test list: idle, one-button and masher
 * play stay under 0.35; a sensible human scores 0.45–0.9 in every length and difficulty; results
 * are deterministic, schema-valid, report the sport's metrics and never claim a false injury.
 */
import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameInput } from '../../../types';
import { Camera, InputState, SoundBoard, createBot, type BotKind } from '../../../kit';
import { makeFakeCtx } from '../../../kit/testCtx';
import { buildResult, chooseScene, createSceneContext, helpAlphaAt, targetDurationMs } from '../../logic';
import { resolveAthleticSkin } from '../../skins';
import { sampleInput, seeded } from '../../testFixtures';
import { computeStandinLayout } from './team';
import sceneModule from './index';

const SPORT_ID = 'rugby_union' as const;
const EVENT = '';
const KEY = 'team' as const;

interface RunOptions {
  readonly bot: BotKind;
  readonly botSeed?: string;
  readonly botOptions?: Parameters<typeof createBot>[1];
  readonly difficulty?: number;
  readonly targetDurationSec?: number;
  readonly sessionId?: string;
}

function runStandin(options: RunOptions) {
  const params: Record<string, unknown> = { sportId: SPORT_ID, form: 60 };
  if (EVENT) params.event = EVENT;
  const input: MinigameInput = sampleInput({
    sessionId: options.sessionId ?? `standin-${SPORT_ID}-${options.bot}-${options.botSeed ?? 's'}`,
    difficulty: options.difficulty ?? 0.5,
    targetDurationSec: options.targetDurationSec ?? 30,
    params,
  });
  const skin = resolveAthleticSkin(input);
  const key = chooseScene(input.params.sportId);
  expect(key).toBe(KEY);
  const context = createSceneContext(input, skin, key, new SoundBoard({ headless: true }), new Camera(), seeded(input.sessionId));
  const state = sceneModule.create(context);
  const kitInput = new InputState();
  const bot = createBot(options.bot, { seed: options.botSeed ?? 'bot', ...options.botOptions });
  const duration = targetDurationMs(input);
  const stepMs = 1000 / 120;

  let elapsed = 0;
  const maxSteps = Math.ceil(duration / stepMs) + 10;
  for (let i = 0; i < maxSteps && elapsed < duration - 1e-6; i++) {
    const warnings = sceneModule.warnings?.(state);
    for (const move of bot.poll(elapsed, { warnings })) {
      if (move.pressed) kitInput.press(move.action);
      else kitInput.release(move.action);
    }
    kitInput.update(stepMs);
    elapsed = Math.min(duration, elapsed + stepMs);
    const asked = sceneModule.step(state, { input: kitInput, elapsedMs: elapsed, durationMs: duration, stepMs });
    if (asked === true) {
      if (elapsed < duration * 0.9) throw new Error(`stand-in asked to finish too early at ${Math.round(elapsed)} ms`);
      break;
    }
  }
  const raw = sceneModule.result(state, context);
  const result = buildResult(input, context, raw, { autoResolved: false, durationMs: elapsed });
  return { duration, elapsed, result, raw, context, state, stepMs };
}

describe('stand-in scene — bots', () => {
  it('idle, one-button and masher play all stay under 0.35', () => {
    for (const seconds of [30, 75] as const) {
      for (const bot of ['idle', 'one_button', 'masher'] as const) {
        for (const botSeed of ['a', 'b']) {
          if (bot === 'idle' && botSeed === 'b') continue;
          const run = runStandin({ bot, botSeed, targetDurationSec: seconds, sessionId: `low-${bot}-${seconds}-${botSeed}` });
          expect(run.result.score, `${bot} ${seconds}s seed ${botSeed}`).toBeLessThan(0.35);
          expect(run.result.score).toBeGreaterThanOrEqual(0);
        }
      }
    }
  }, 30_000);

  it('a sensible human scores between 0.45 and 0.9 in every length and difficulty', () => {
    for (const seconds of [30, 75, 150] as const) {
      for (const difficulty of [0.15, 0.5, 0.9]) {
        const run = runStandin({
          bot: 'sensible',
          botSeed: 'human-1',
          difficulty,
          targetDurationSec: seconds,
          sessionId: `human-${seconds}-${difficulty}`,
        });
        expect(run.result.score, `${seconds}s difficulty ${difficulty}`).toBeGreaterThanOrEqual(0.45);
        expect(run.result.score, `${seconds}s difficulty ${difficulty}`).toBeLessThanOrEqual(0.9);
      }
    }
  }, 30_000);

  it('rewards sharper timing with a stronger team result', () => {
    const careful = runStandin({ bot: 'sensible', botSeed: 'timing-check', sessionId: 'timing-careful' });
    const practised = runStandin({
      bot: 'sensible',
      botSeed: 'timing-check',
      botOptions: { reactionMinMs: 160, reactionMaxMs: 240, errorRate: 0.05 },
      sessionId: 'timing-practised',
    });
    expect(typeof careful.raw.metrics.timingQuality).toBe('number');
    expect(practised.raw.metrics.timingQuality).toBeGreaterThan(careful.raw.metrics.timingQuality ?? 0);
    expect(practised.result.score).toBeGreaterThan(careful.result.score);
  });

  it('a different bot seed gives a different performance; the same seed gives the same result', () => {
    const a = runStandin({ bot: 'sensible', botSeed: 'same', sessionId: 'det-a' });
    const b = runStandin({ bot: 'sensible', botSeed: 'same', sessionId: 'det-b' });
    expect({ ...a.result, sessionId: 'x' }).toEqual({ ...b.result, sessionId: 'x' });
    expect(a.raw).toEqual(b.raw);
    const c = runStandin({ bot: 'sensible', botSeed: 'other', sessionId: 'det-c' });
    expect(c.raw.metrics.scored).not.toBe(a.raw.metrics.scored);
  });
});

describe('stand-in scene — reporting', () => {
  it('reports form, a win flag that agrees with the score, and only real incidents', () => {
    for (const bot of ['idle', 'sensible'] as const) {
      const run = runStandin({ bot, botSeed: 'flags', sessionId: `flags-${bot}` });
      expect(run.result.metrics.form).toBe(60);
      expect(run.result.metrics.win).toBe(run.result.score >= 0.6 ? 1 : 0);
      expect(run.result.incidents).not.toContain('match_injury');
      for (const incident of run.result.incidents) {
        expect(['ran_out_of_gas', 'off_the_pace', 'clean_performance', 'record_pace']).toContain(incident);
      }
      expect(() => MinigameResultSchema.parse(run.result)).not.toThrow();
      expect(run.elapsed).toBeGreaterThanOrEqual(run.duration * 0.9);
      expect(run.elapsed).toBeLessThanOrEqual(run.duration * 1.1);
    }
  });

  it('reports the sport-specific metrics for this folder', () => {
    const run = runStandin({ bot: 'sensible', botSeed: 'metrics', sessionId: 'metrics' });
    const metrics = run.result.metrics;
    const keyName: string = KEY;
    if (keyName === 'boxing') expect(metrics.rounds).toBeGreaterThan(0);
    if (keyName === 'athletics') {
      expect(typeof metrics.mark).toBe('number');
      expect(metrics.place).toBeGreaterThanOrEqual(1);
    }
    if (keyName === 'team') {
      expect(metrics.chances).toBeGreaterThan(0);
      expect(metrics.scored).toBeGreaterThanOrEqual(0);
      expect(metrics.scored).toBeLessThanOrEqual(metrics.chances ?? 0);
    }
  });
});

describe('stand-in scene — layout and drawing', () => {
  const SIZES: Array<[number, number]> = [
    [1280, 720],
    [1920, 1080],
    [2560, 1600],
    [3840, 2160],
  ];

  it('keeps its layout on screen at every supported resolution', () => {
    for (const [w, h] of SIZES) {
      const l = computeStandinLayout(w, h);
      const inside = (x: number, y: number): boolean => x >= 0 && x <= w && y >= 0 && y <= h;
      expect(inside(l.player.x, l.player.y)).toBe(true);
      expect(inside(l.defender.x, l.defender.y)).toBe(true);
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

  it('draws the playing and ending picture at every resolution', () => {
    const run = runStandin({ bot: 'sensible', botSeed: 'draw', sessionId: 'draw' });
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
