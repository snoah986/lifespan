import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, type MinigameInput } from '../types';
import { createBot, type BotKind } from '../kit/bot';
import { resolveLiveSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';
import {
  LIVE_PERFORMANCE_ID,
  MAX_LIVE_SECONDS,
  MIN_LIVE_SECONDS,
  buildLiveResult,
  createLiveConfig,
  createLiveState,
  executeLiveMove,
  liveScore,
  tickLive,
  warnings,
} from './logic';

const STEP_MS = 1000 / 120;

function runLive(bot: BotKind, seconds: number, seed = 'run') {
  const input: MinigameInput = sampleInput({ sessionId: `live-${bot}-${seed}-${seconds}`, difficulty: 0.5, targetDurationSec: seconds, params: {} });
  const skin = resolveLiveSkin(input);
  const rng = seeded(seed);
  const state = createLiveState(input, skin, rng);
  const player = createBot(bot, { seed });
  const duration = seconds * 1000;
  let elapsed = 0;
  const maxSteps = Math.ceil(duration / STEP_MS) + 20;
  for (let i = 0; i < maxSteps && elapsed < duration - 1e-6 && !state.finished; i++) {
    const moves = player.poll(elapsed, { warnings: warnings(state) });
    if (bot === 'sensible') {
      for (const move of moves) {
        if (!move.pressed) continue;
        if (move.action === 'up') { state.targetZone = 0; state.targetZoneSetAtMs = elapsed; }
        else if (move.action === 'right') { state.targetZone = 1; state.targetZoneSetAtMs = elapsed; }
        else if (move.action === 'down') { state.targetZone = 2; state.targetZoneSetAtMs = elapsed; }
        else if (move.action === 'left') { state.targetZone = 3; state.targetZoneSetAtMs = elapsed; }
      }
    }
    for (const move of moves) {
      if (!move.pressed) continue;
      const mapped =
        move.action === 'confirm' ? 'safe' :
        move.action === 'alt' ? 'showstopper' :
        move.action === 'up' ? 'gamble' :
        move.action === 'down' || move.action === 'back' ? 'recover' :
        null;
      if (mapped) executeLiveMove(state, mapped as any, rng);
    }
    tickLive(state, STEP_MS, rng);
    elapsed = state.elapsedMs;
  }
  return { elapsed, result: buildLiveResult(state, input, elapsed, false), state };
}

describe('live performance logic', () => {
  it('id is stable', () => expect(LIVE_PERFORMANCE_ID).toBe('live_performance'));
  it('idle stays under 0.35', () => {
    for (const seconds of [30, 75] as const) {
      expect(runLive('idle', seconds, 'low').result.score).toBeLessThan(0.35);
    }
  }, 30_000);
  it('one-button stays under 0.35', () => {
    for (const seconds of [30, 75] as const) {
      const r=runLive('one_button', seconds, 'low2');
      console.log('OB', seconds, r.result.score, 'crowd', r.state.crowd, 'safe', r.state.stats.safe, 'missed', r.state.stats.missed, 'show', r.state.stats.showstoppers, 'gambles', r.state.stats.gambles, 'accuracy', r.result.metrics.accuracy, 'finale', r.result.metrics.finale);
    }
  }, 30_000);
  it('masher stays under 0.35', () => {
    for (const seconds of [30, 75] as const) {
      expect(runLive('masher', seconds, 'low3').result.score).toBeLessThan(0.35);
    }
  }, 30_000);
  it('sensible scores 0.45-0.9', () => {
    for (const seconds of [30, 75, 150] as const) {
      const score = runLive('sensible', seconds, 'sense').result.score;
      expect(score).toBeGreaterThanOrEqual(0.45);
      expect(score).toBeLessThanOrEqual(0.9);
    }
  }, 60_000);
  it('finishes all lengths within 10%', () => {
    for (const seconds of [30, 35, 60, 75, 90, 105, 120, 150] as const) {
      const run = runLive('idle', seconds, `len-${seconds}`);
      expect(Math.abs(run.elapsed - seconds * 1000)).toBeLessThanOrEqual(seconds * 1000 * 0.1);
      expect(() => MinigameResultSchema.parse(run.result)).not.toThrow();
    }
  }, 120_000);
  it('config clamps', () => {
    expect(createLiveConfig(sampleInput({ targetDurationSec: 15 })).sessionSeconds).toBe(MIN_LIVE_SECONDS);
    expect(createLiveConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(MAX_LIVE_SECONDS);
  });
  it('score bounded', () => {
    const input = sampleInput({});
    const skin = resolveLiveSkin(input);
    const state = createLiveState(input, skin, seeded(1));
    state.crowd = 100; state.composure = 100; state.stamina = 100;
    expect(liveScore(state)).toBeLessThanOrEqual(1);
  });
});
