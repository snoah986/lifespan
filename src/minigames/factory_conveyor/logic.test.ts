import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { sampleInput, seeded } from './testFixtures';
import {
  MinigameResultSchema,
  gradeForScore,
  type MinigameInput,
} from '../types';
import {
  advanceConveyor,
  applyConveyorAction,
  buildResult,
  computeScore,
  createConveyorConfig,
  createConveyorState,
  expectedItemCount,
  masteryGainFor,
  metricsFrom,
  summarize,
  timeToGateMs,
  windowProgress,
  type ConveyorStats,
  type ConveyorConfig,
  type ConveyorState,
} from './logic';

function baseInput(overrides: Partial<MinigameInput> = {}): MinigameInput {
  return sampleInput({ difficulty: 0.4, ...overrides });
}

function runFor(state: ConveyorState, ms: number, rng: RandomStream): void {
  let left = ms;
  while (left > 0) {
    const step = Math.min(50, left);
    advanceConveyor(state, step, rng);
    left -= step;
  }
}

function nearestToGate(state: ConveyorState) {
  const gate = state.config.gateProgress;
  return [...state.items].sort(
    (a, b) => Math.abs(a.progress - gate) - Math.abs(b.progress - gate),
  )[0];
}

/** Puts one item in the window and returns a state plus that item. */
function stateWithItemInWindow(seed = 3): { state: ConveyorState; kind: 'good' | 'faulty' } {
  const config = createConveyorConfig(baseInput({ difficulty: 0.2 }));
  const state = createConveyorState(config);
  const rng = seeded(seed);
  const arrival = 1100 + config.traverseMs * config.gateProgress;
  runFor(state, arrival, rng);
  const item = nearestToGate(state);
  if (!item) throw new Error('expected an item on the belt');
  return { state, kind: item.kind };
}

describe('conveyor config', () => {
  it('measures the cue countdown from item position to the inspection gate', () => {
    const state = createConveyorState(createConveyorConfig(baseInput()));
    const item = { id: 1, kind: 'good' as const, progress: 0.5, judged: false };
    state.items.push(item);
    expect(timeToGateMs(state, item)).toBeCloseTo((0.74 - 0.5) * state.config.traverseMs);
  });

  it('takes the session length from the engine\'s targetDurationSec', () => {
    expect(createConveyorConfig(baseInput({ intensity: 'minimal' })).sessionSeconds).toBe(30);
    expect(createConveyorConfig(baseInput({ intensity: 'standard' })).sessionSeconds).toBe(75);
    expect(createConveyorConfig(baseInput({ intensity: 'intense' })).sessionSeconds).toBe(150);
    expect(createConveyorConfig(baseInput({ targetDurationSec: 45 })).sessionSeconds).toBe(45);
  });

  it('runs the line faster at higher intensity', () => {
    const minimal = createConveyorConfig(baseInput({ intensity: 'minimal' }));
    const intense = createConveyorConfig(baseInput({ intensity: 'intense' }));
    expect(intense.spawnIntervalMs).toBeLessThan(minimal.spawnIntervalMs);
  });

  it('speeds the belt up with difficulty and keeps fault rate sane', () => {
    const easy = createConveyorConfig(baseInput({ difficulty: 0 }));
    const hard = createConveyorConfig(baseInput({ difficulty: 1 }));
    expect(hard.spawnIntervalMs).toBeLessThan(easy.spawnIntervalMs);
    expect(hard.faultRate).toBeGreaterThan(easy.faultRate);
    for (const config of [easy, hard]) {
      expect(config.faultRate).toBeGreaterThanOrEqual(0.08);
      expect(config.faultRate).toBeLessThanOrEqual(0.62);
      expect(config.zoneHalfWidth).toBeGreaterThan(0);
      expect(config.perfectHalfWidth).toBeLessThan(config.zoneHalfWidth);
    }
  });

  it('clamps out-of-range difficulty instead of producing nonsense', () => {
    const weird = createConveyorConfig(baseInput({ difficulty: 9 }));
    expect(weird.difficulty).toBe(1);
    const nan = createConveyorConfig(baseInput({ difficulty: Number.NaN }));
    expect(Number.isFinite(nan.spawnIntervalMs)).toBe(true);
  });
});

describe('belt simulation', () => {
  it('spawns on the beat and advances items', () => {
    const config = createConveyorConfig(baseInput({ difficulty: 0.2 }));
    const state = createConveyorState(config);
    const rng = seeded(11);
    runFor(state, 3000, rng);
    expect(state.stats.spawned).toBeGreaterThan(0);
    expect(state.items.length).toBeGreaterThan(0);
    for (const item of state.items) {
      expect(item.progress).toBeGreaterThanOrEqual(0);
      expect(item.progress).toBeLessThanOrEqual(1);
    }
  });

  it('counts unjudged items that leave the belt', () => {
    const config = createConveyorConfig(baseInput({ difficulty: 0.2 }));
    const state = createConveyorState(config);
    const rng = seeded(12);
    runFor(state, config.traverseMs + 2200, rng);
    expect(state.stats.missed + state.stats.escaped).toBeGreaterThan(0);
    // A good unit leaving the line is not a "mistake"; scrap escaping is.
    expect(state.stats.missed).toBeGreaterThanOrEqual(0);
  });

  it('ignores non-positive and non-finite steps', () => {
    const state = createConveyorState(createConveyorConfig(baseInput()));
    const rng = seeded(1);
    advanceConveyor(state, 0, rng);
    advanceConveyor(state, -50, rng);
    advanceConveyor(state, Number.NaN, rng);
    expect(state.elapsedMs).toBe(0);
    expect(state.stats.spawned).toBe(0);
  });

  it('finishes at the session length', () => {
    const config = createConveyorConfig(baseInput({ intensity: 'minimal', difficulty: 0 }));
    const state = createConveyorState(config);
    const rng = seeded(2);
    runFor(state, config.sessionSeconds * 1000 + 5000, rng);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(config.sessionSeconds * 1000);
  });

  it('is deterministic for a seeded rng', () => {
    const config = createConveyorConfig(baseInput({ difficulty: 0.6 }));
    const run = () => {
      const state = createConveyorState(config);
      const rng = seeded(99);
      runFor(state, 6000, rng);
      return state.items.map((item) => [item.id, item.kind, item.progress]);
    };
    expect(run()).toEqual(run());
  });
});

describe('rhythm window', () => {
  it('narrows as energy and composure drain', () => {
    const state = createConveyorState(createConveyorConfig(baseInput()));
    const fresh = windowProgress(state).half;
    state.energy = 0.1;
    state.composure = 0.1;
    const tired = windowProgress(state).half;
    expect(tired).toBeLessThan(fresh);
    expect(tired).toBeGreaterThan(0);
  });

  it('drains energy over a shift and knocks composure on mistakes', () => {
    const state = createConveyorState(createConveyorConfig(baseInput({ difficulty: 0.3 })));
    const start = state.energy;
    const rng = seeded(4);
    runFor(state, 4000, rng);
    expect(state.energy).toBeLessThan(start);

    const before = state.composure;
    applyConveyorAction(state, 'accept');
    if (state.stats.misfires > 0) expect(state.composure).toBeLessThan(before);
  });
});

describe('sorting judgements', () => {
  it('accepts good units and rejects faulty ones', () => {
    for (const seed of [3, 5, 8, 13, 21, 34]) {
      const { state, kind } = stateWithItemInWindow(seed);
      const judgement = applyConveyorAction(state, kind === 'good' ? 'accept' : 'reject');
      expect(judgement).not.toBeNull();
      expect(['perfect', 'good']).toContain(judgement?.kind);
      expect(judgement?.correct).toBe(true);
      expect(judgement?.itemKind).toBe(kind);
      expect(state.combo).toBe(1);
      expect(state.bestCombo).toBe(1);
    }
  });

  it('flags a good unit sent to the reject bin as wrong', () => {
    const { state, kind } = stateWithItemInWindow(7);
    const judgement = applyConveyorAction(state, kind === 'good' ? 'reject' : 'accept');
    expect(judgement?.kind).toBe('wrong');
    expect(judgement?.correct).toBe(false);
    expect(state.stats.wrong).toBe(1);
    expect(state.combo).toBe(0);
  });

  it('treats PASS as safe for a good unit and an escape for faulty scrap', () => {
    for (const seed of [3, 5, 8, 13, 21, 34, 55]) {
      const { state, kind } = stateWithItemInWindow(seed);
      const judgement = applyConveyorAction(state, 'pass');
      expect(judgement?.kind).toBe(kind === 'good' ? 'deferred' : 'escaped');
      expect(judgement?.correct).toBe(false);
    }
  });

  it('removes the judged item so it cannot be double-scored', () => {
    const { state, kind } = stateWithItemInWindow(6);
    const before = state.items.length;
    applyConveyorAction(state, kind === 'good' ? 'accept' : 'reject');
    expect(state.items.length).toBe(before - 1);
    const again = applyConveyorAction(state, kind === 'good' ? 'accept' : 'reject');
    if (again) expect(again.itemId).not.toBe(undefined);
  });

  it('misfires when the gate is empty', () => {
    const state = createConveyorState(createConveyorConfig(baseInput()));
    const judgement = applyConveyorAction(state, 'accept');
    expect(judgement?.kind).toBe('misfire');
    expect(state.stats.misfires).toBe(1);
    expect(state.composure).toBeLessThan(1);
  });

  it('does nothing once the shift is over', () => {
    const state = createConveyorState(createConveyorConfig(baseInput()));
    state.finished = true;
    expect(applyConveyorAction(state, 'accept')).toBeNull();
  });
});

describe('scoring', () => {
  const config: ConveyorConfig = createConveyorConfig(baseInput({ difficulty: 0.3 }));
  const expected = expectedItemCount(config);

  function stats(overrides: Partial<ConveyorStats> = {}): ConveyorStats {
    return {
      spawned: expected,
      perfect: 0,
      good: 0,
      wrong: 0,
      deferred: 0,
      missed: 0,
      escaped: 0,
      misfires: 0,
      ...overrides,
    };
  }

  it('scores a flawless shift at 1', () => {
    const score = computeScore({
      stats: stats({ perfect: expected }),
      bestCombo: expected,
      config,
      elapsedMs: config.sessionSeconds * 1000,
    });
    expect(score).toBeCloseTo(1, 5);
  });

  it('scores an untouched belt at 0', () => {
    const score = computeScore({
      stats: stats(),
      bestCombo: 0,
      config,
      elapsedMs: 0,
    });
    expect(score).toBe(0);
  });

  it('rewards correct sorting over wrong sorting', () => {
    const good = computeScore({
      stats: stats({ perfect: Math.floor(expected * 0.8), good: Math.ceil(expected * 0.2) }),
      bestCombo: expected,
      config,
      elapsedMs: config.sessionSeconds * 1000,
    });
    const bad = computeScore({
      stats: stats({ wrong: expected }),
      bestCombo: 0,
      config,
      elapsedMs: config.sessionSeconds * 1000,
    });
    const half = computeScore({
      stats: stats({ perfect: Math.floor(expected / 2), wrong: Math.ceil(expected / 2) }),
      bestCombo: 4,
      config,
      elapsedMs: config.sessionSeconds * 1000,
    });
    expect(good).toBeGreaterThan(half);
    expect(half).toBeGreaterThan(bad);
    expect(bad).toBeLessThan(0.4);
    for (const score of [good, half, bad]) {
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    }
  });

  it('gives a high score to a player who sorts every unit cleanly', () => {
    const state = createConveyorState(createConveyorConfig(baseInput({ difficulty: 0.45 })));
    const rng = seeded(1234);
    const totalMs = state.config.sessionSeconds * 1000;
    for (let elapsed = 0; elapsed < totalMs && !state.finished; elapsed += 16) {
      advanceConveyor(state, 16, rng);
      const { perfect, gate } = windowProgress(state);
      const candidate = state.items.find((item) => Math.abs(item.progress - gate) <= perfect);
      if (candidate) {
        applyConveyorAction(state, candidate.kind === 'good' ? 'accept' : 'reject');
      }
    }
    const score = computeScore(summarize(state));
    expect(score).toBeGreaterThan(0.9);
    expect(state.stats.wrong + state.stats.escaped).toBe(0);
  });
});

describe('results', () => {
  it('builds a schema-valid result with counts and bounded mastery', () => {
    const config = createConveyorConfig(baseInput({ intensity: 'minimal', difficulty: 0.5 }));
    const stats: ConveyorStats = {
      spawned: 12,
      perfect: 7,
      good: 2,
      wrong: 1,
      deferred: 1,
      missed: 1,
      escaped: 0,
      misfires: 1,
    };
    const summary = {
      stats,
      bestCombo: 5,
      config,
      elapsedMs: config.sessionSeconds * 1000,
    };
    const result = buildResult(baseInput({ intensity: 'minimal' }), summary, { autoResolved: false });

    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.sessionId).toBe('shift-test');
    expect(result.archetype).toBe('conveyor_rhythm');
    expect(result.completed).toBe(true);
    expect(result.incidents).toEqual([]);
    expect(result.attributeGains.coordination).toBeGreaterThan(0);
    expect(result.grade).toBe(gradeForScore(result.score));
    expect(result.masteryGain).toBeGreaterThanOrEqual(0.2);
    expect(result.masteryGain).toBeLessThanOrEqual(0.6);
    expect(result.metrics.itemsSorted).toBe(11);
    expect(result.metrics.mistakes).toBe(1);
    expect(result.metrics.misfires).toBe(1);
    expect(result.autoResolved).toBe(false);
    expect(result.durationMs).toBe(config.sessionSeconds * 1000);
  });

  it('keeps mastery inside 0.2–0.6 for every score', () => {
    for (const score of [0, 0.1, 0.5, 0.75, 1]) {
      const gain = masteryGainFor(score);
      expect(gain).toBeGreaterThanOrEqual(0.2);
      expect(gain).toBeLessThanOrEqual(0.6);
    }
  });

  it('rounds metrics deterministically', () => {
    const config = createConveyorConfig(baseInput());
    const summary = {
      stats: {
        spawned: 10,
        perfect: 3,
        good: 3,
        wrong: 1,
        deferred: 0,
        missed: 1,
        escaped: 1,
        misfires: 0,
      },
      bestCombo: 3,
      config,
      elapsedMs: 45000,
    };
    expect(metricsFrom(summary)).toEqual(metricsFrom(summary));
    expect(Number.isInteger(metricsFrom(summary).itemsSorted)).toBe(true);
  });
});
