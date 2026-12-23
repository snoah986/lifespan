import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import {
  advanceRush,
  buildResult,
  computeScore,
  createRushConfig,
  createRushState,
  expectedTaskCount,
  metricsFrom,
  rushSummary,
  setMove,
  tryInteract,
  type RushState,
} from './logic';
import { resolveOrderSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function makeState(input = sampleInput(), seed: number | string = 1, width = 1280, height = 720) {
  const skin = resolveOrderSkin(input);
  const config = createRushConfig(input);
  return { state: createRushState(config, skin, width, height), rng: seeded(seed), input, skin, config };
}

function run(state: RushState, ms: number, rng: RandomStream): void {
  advanceRush(state, ms, rng);
}

describe('rush config', () => {
  it('scales with difficulty and intensity', () => {
    const easy = createRushConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createRushConfig(sampleInput({ difficulty: 0.95 }));
    const intense = createRushConfig(sampleInput({ intensity: 'intense' }));
    expect(hard.spawnIntervalMs).toBeLessThan(easy.spawnIntervalMs);
    expect(hard.patienceMs).toBeLessThan(easy.patienceMs);
    expect(hard.maxActive).toBeGreaterThan(easy.maxActive);
    expect(intense.spawnIntervalMs).toBeLessThan(createRushConfig(sampleInput({ intensity: 'standard' })).spawnIntervalMs);
  });

  it('honours session length', () => {
    const short = createRushConfig(sampleInput({ targetDurationSec: 30 }));
    const long = createRushConfig(sampleInput({ targetDurationSec: 150 }));
    expect(short.sessionSeconds).toBe(30);
    expect(long.sessionSeconds).toBe(150);
    expect(expectedTaskCount(long)).toBeGreaterThan(expectedTaskCount(short));
  });
});

describe('rush flow', () => {
  it('spawns after lead-in and drains patience', () => {
    const { state, rng } = makeState();
    run(state, 1000, rng);
    expect(state.customers.length).toBe(0);
    run(state, 400, rng);
    expect(state.customers.length).toBe(1);
    run(state, 3000, rng);
    const customer = state.customers[0]!;
    customer.state = 'waiting';
    customer.x = customer.targetX;
    customer.y = customer.targetY;
    const before = customer.patienceMs;
    run(state, 1000, rng);
    expect(state.customers[0]!.patienceMs).toBeLessThan(before);
  });

  it('loses a customer when patience runs out', () => {
    const { state, rng } = makeState(sampleInput({ difficulty: 0.8 }));
    run(state, 4000, rng);
    const firstId = state.customers[0]?.id;
    if (state.customers[0]) {
      state.customers[0].state = 'waiting';
      state.customers[0].x = state.customers[0].targetX;
      state.customers[0].y = state.customers[0].targetY;
    }
    run(state, state.customers[0]!.maxPatienceMs + 5000, rng);
    expect(state.stats.lost).toBeGreaterThanOrEqual(1);
    expect(state.customers.some((customer) => customer.id === firstId && customer.state === 'waiting')).toBe(false);
  });

  it('picks up, processes and serves an order', () => {
    const { state, rng } = makeState();
    run(state, 4000, rng);
    const customer = state.customers[0]!;
    customer.state = 'waiting';
    customer.x = customer.targetX;
    customer.y = customer.targetY;
    state.player.x = customer.x;
    state.player.y = customer.y;
    tryInteract(state);
    expect(state.player.hands.length).toBe(1);
    for (let i = 0; i < 6; i++) {
      const hand = state.player.hands[0];
      if (!hand || hand.ready) break;
      const station = state.stations[hand.step]!;
      state.player.x = station.x + station.w / 2;
      state.player.y = station.y + station.h / 2;
      state.player.interactCooldownMs = 0;
      tryInteract(state);
    }
    expect(state.player.hands[0]!.ready).toBe(true);
    state.player.x = customer.x;
    state.player.y = customer.y;
    state.player.interactCooldownMs = 0;
    tryInteract(state);
    expect(state.stats.served).toBe(1);
    expect(state.player.hands.length).toBe(0);
  });

  it('ends at session length', () => {
    const { state, rng } = makeState(sampleInput({ targetDurationSec: 15 }));
    run(state, 16000, rng);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(15000);
  });
});

describe('scoring', () => {
  it('builds a valid result', () => {
    const { state, rng, input, skin } = makeState();
    run(state, 4000, rng);
    const customer = state.customers[0]!;
    customer.state = 'waiting';
    customer.x = customer.targetX;
    customer.y = customer.targetY;
    state.player.x = customer.x;
    state.player.y = customer.y;
    tryInteract(state);
    for (let i = 0; i < 6; i++) {
      const hand = state.player.hands[0];
      if (!hand || hand.ready) break;
      const station = state.stations[hand.step]!;
      state.player.x = station.x + station.w / 2;
      state.player.y = station.y + station.h / 2;
      state.player.interactCooldownMs = 0;
      tryInteract(state);
    }
    state.player.hands[0]!.ready = true;
    state.player.x = customer.x;
    state.player.y = customer.y;
    state.player.interactCooldownMs = 0;
    tryInteract(state);
    const result = buildResult(input, rushSummary(state), skin, { autoResolved: false, durationMs: state.elapsedMs });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.metrics.served).toBe(1);
    expect(result.metrics.bestStreak).toBeGreaterThanOrEqual(1);
  });

  it('scores idle at zero and good play above messy play', () => {
    const emptyBase = makeState().state;
    const goodBase = makeState().state;
    const messyBase = makeState().state;
    const empty = rushSummary(emptyBase);
    const goodSummary = rushSummary(goodBase);
    goodSummary.stats.served = 8;
    goodSummary.stats.spawned = 10;
    goodSummary.stats.bestStreak = 10;
    goodSummary.stats.patienceSum = 6.4;
    const messySummary = rushSummary(messyBase);
    messySummary.stats.served = 2;
    messySummary.stats.spawned = 10;
    messySummary.stats.lost = 6;
    messySummary.stats.bestStreak = 1;
    messySummary.stats.patienceSum = 0.8;
    messySummary.stats.wrongStation = 8;
    expect(computeScore(empty)).toBe(0);
    expect(computeScore(goodSummary)).toBeGreaterThan(computeScore(messySummary));
  });
});
