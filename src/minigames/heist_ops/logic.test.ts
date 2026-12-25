import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  HEIST_OPS_ID,
  buildHeistResult,
  createHeistState,
  executeHeistAction,
  heistDesired,
  heistScore,
  heistWarnings,
  setHeistKey,
  summarizeHeist,
  tickHeist,
} from './logic';
import { HEIST_SKINS } from './skins';
import { sampleInput } from './testFixtures';

describe('heist ops logic', () => {
  it('creates a state with loot and guards', () => {
    const state = createHeistState(sampleInput({ targetDurationSec: 60 }), HEIST_SKINS.syndicate_heist);
    expect(state.loot.length).toBeGreaterThan(0);
    expect(state.guards.length).toBeGreaterThan(1);
    expect(state.lootTarget).toBeGreaterThan(0);
  });
  it('uses the requested session length even when the mission normally runs longer', () => {
    const state = createHeistState(sampleInput({ targetDurationSec: 30 }), HEIST_SKINS.syndicate_heist);
    expect(state.config.sessionSeconds).toBe(30);
  });
  it('moves and ticks without finishing immediately', () => {
    const state = createHeistState(sampleInput({ targetDurationSec: 60 }), HEIST_SKINS.syndicate_heist);
    setHeistKey(state, 'right', true);
    tickHeist(state, 500);
    expect(state.player.x).toBeGreaterThan(0.08);
    expect(state.finished).toBe(false);
  });
  it('interacts with loot', () => {
    const state = createHeistState(sampleInput({ targetDurationSec: 60 }), HEIST_SKINS.syndicate_heist);
    state.player.x = state.loot[0]!.x;
    state.player.y = state.loot[0]!.y;
    const result = executeHeistAction(state, 'confirm', { next: () => 0.5 } as any);
    expect(result.ok).toBe(true);
    expect(state.lootTaken).toBe(1);
  });
  it('tracks good and bad directional calls for the result score', () => {
    const state = createHeistState(sampleInput({ targetDurationSec: 60 }), HEIST_SKINS.syndicate_heist);
    const wanted = Object.entries(heistDesired(state)).find(([, on]) => on)?.[0] ?? 'right';
    executeHeistAction(state, wanted, { next: () => 0.5 } as any);
    expect(state.stats.correctCalls).toBe(1);
    executeHeistAction(state, wanted === 'right' ? 'left' : 'right', { next: () => 0.5 } as any);
    expect(state.stats.badCalls).toBe(1);
  });
  it('reports a valid result', () => {
    const state = createHeistState(sampleInput({ targetDurationSec: 60 }), HEIST_SKINS.syndicate_heist);
    const built = buildHeistResult(state, sampleInput({ targetDurationSec: 60 }), 1000, false);
    expect(MinigameResultSchema.safeParse(built).success).toBe(true);
    expect(built.metrics.loot).toBeDefined();
    expect(built.metrics.noise).toBeDefined();
  });
  it('exposes desired movement and warnings', () => {
    const state = createHeistState(sampleInput({ targetDurationSec: 60 }), HEIST_SKINS.syndicate_heist);
    expect(typeof heistDesired(state)).toBe('object');
    expect(Array.isArray(heistWarnings(state))).toBe(true);
    expect(HEIST_OPS_ID).toBe('heist_ops');
  });
  it('summarizes and scores', () => {
    const state = createHeistState(sampleInput({ targetDurationSec: 60 }), HEIST_SKINS.syndicate_heist);
    const summary = summarizeHeist(state);
    expect(summary.score).toBeGreaterThanOrEqual(0);
    expect(summary.score).toBeLessThanOrEqual(1);
    expect(heistScore(state)).toBe(summary.score);
  });
});
