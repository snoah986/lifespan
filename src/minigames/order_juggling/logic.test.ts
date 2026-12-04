import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import {
  advanceOrder,
  buildResult,
  computeScore,
  createOrderConfig,
  createOrderState,
  cycleStation,
  cycleTask,
  executeSelected,
  expectedTaskCount,
  JUGGLE_PACING,
  MAX_STEP_MS,
  nextStep,
  ORDER_JUGGLING_ID,
  selectedTask,
  summarize,
  walkOutSelected,
  type OrderState,
} from './logic';
import { ORDER_SKINS, resolveOrderSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

/** Advance in host-sized frames so MAX_STEP_MS does not swallow the time. */
function run(state: OrderState, ms: number, rng: RandomStream): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    advanceOrder(state, dt, rng);
    left -= dt;
  }
}

function makeState(input = sampleInput(), seed: number | string = 1): { state: OrderState; rng: RandomStream } {
  const skin = resolveOrderSkin(input);
  return { state: createOrderState(createOrderConfig(input), skin), rng: seeded(seed) };
}

/** Work the selected order to completion, waiting out each station cooldown. */
function serveSelected(state: OrderState, rng: RandomStream): void {
  const id = state.selectedTaskId;
  for (let guard = 0; guard < 12; guard++) {
    const task = state.tasks.find((candidate) => candidate.id === id);
    if (!task) return;
    state.selectedTaskId = task.id;
    const step = nextStep(task);
    if (!step) return;
    state.selectedStation = step.station;
    run(state, state.config.cooldownMs + 20, rng);
    executeSelected(state);
  }
}

describe('order juggling config', () => {
  it('scales arrival rate, concurrent orders and step count with difficulty', () => {
    const easy = createOrderConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createOrderConfig(sampleInput({ difficulty: 0.95 }));

    expect(hard.arrivalIntervalMs).toBeLessThan(easy.arrivalIntervalMs);
    expect(hard.patienceMs).toBeLessThan(easy.patienceMs);
    expect(hard.maxActive).toBeGreaterThan(easy.maxActive);
    expect(hard.stepsPerTask).toBeGreaterThanOrEqual(easy.stepsPerTask);
    expect(hard.cooldownMs).toBeLessThanOrEqual(easy.cooldownMs);
  });

  it('scales the room with intensity', () => {
    const minimal = createOrderConfig(sampleInput({ intensity: 'minimal' }));
    const standard = createOrderConfig(sampleInput({ intensity: 'standard' }));
    const intense = createOrderConfig(sampleInput({ intensity: 'intense' }));

    expect(standard.maxActive).toBeGreaterThan(minimal.maxActive);
    expect(intense.maxActive).toBeGreaterThan(standard.maxActive);
    expect(intense.arrivalIntervalMs).toBeLessThan(standard.arrivalIntervalMs);
    expect(minimal.arrivalIntervalMs).toBeGreaterThan(standard.arrivalIntervalMs);
    expect(JUGGLE_PACING.intense.slotBonus).toBe(1);
  });

  it('honours the host session length and expected order count', () => {
    const short = createOrderConfig(sampleInput({ targetDurationSec: 30 }));
    const long = createOrderConfig(sampleInput({ targetDurationSec: 150 }));
    expect(short.sessionSeconds).toBe(30);
    expect(long.sessionSeconds).toBe(150);
    expect(expectedTaskCount(long)).toBeGreaterThan(expectedTaskCount(short));
  });

  it('clamps session length into a playable window', () => {
    expect(createOrderConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createOrderConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });
});

describe('order flow', () => {
  it('spawns the first order after a lead-in and drains its patience', () => {
    const { state, rng } = makeState();
    run(state, 1000, rng);
    expect(state.tasks.length).toBe(0);
    run(state, 500, rng);
    expect(state.tasks.length).toBe(1);
    const task = state.tasks[0]!;
    const before = task.patienceMs;
    run(state, 1000, rng);
    expect(task.patienceMs).toBeLessThan(before);
    expect(task.steps.length).toBe(state.config.stepsPerTask);
    expect(task.steps.every((step) => step.station >= 0 && step.station <= 2)).toBe(true);
  });

  it('never asks for the same station twice in a row', () => {
    const { state, rng } = makeState(sampleInput({ difficulty: 0.9 }), 4);
    run(state, 12000, rng);
    for (const task of state.tasks) {
      for (let i = 1; i < task.steps.length; i++) {
        expect(task.steps[i]!.station).not.toBe(task.steps[i - 1]!.station);
      }
    }
  });

  it('loses an order when its patience reaches zero', () => {
    const { state, rng } = makeState(sampleInput({ difficulty: 0.8 }));
    run(state, 1500, rng);
    const firstId = state.tasks[0]!.id;
    run(state, state.config.patienceMs + 3000, rng);
    expect(state.stats.lost).toBeGreaterThanOrEqual(1);
    expect(state.tasks.some((task) => task.id === firstId)).toBe(false);
  });

  it('skips arrivals instead of stacking more orders than the room holds', () => {
    const { state, rng } = makeState(sampleInput({ difficulty: 0.7 }), 7);
    run(state, state.config.sessionSeconds * 1000, rng);
    expect(state.tasks.length).toBeLessThanOrEqual(state.config.maxActive);
    expect(state.stats.skipped).toBeGreaterThan(0);
  });

  it('completes a step at the right station and locks it on cooldown', () => {
    const { state, rng } = makeState();
    run(state, 1500, rng);
    const task = selectedTask(state)!;
    const step = nextStep(task)!;
    state.selectedStation = step.station;
    const outcome = executeSelected(state);

    expect(outcome.kind).toBe(task.steps.length === 1 ? 'served' : 'step');
    expect(state.stats.stepsCompleted).toBe(1);
    expect(state.stations[step.station]).toBe(state.config.cooldownMs);
    expect(state.bestStreak).toBe(1);
  });

  it('penalises the wrong station and blocked stations without completing the step', () => {
    const { state, rng } = makeState();
    run(state, 1500, rng);
    const task = selectedTask(state)!;
    const step = nextStep(task)!;
    const wrongStation = (step.station + 1) % 3;
    state.selectedStation = wrongStation;
    const patience = task.patienceMs;

    const wrong = executeSelected(state);
    expect(wrong.kind).toBe('wrong');
    expect(state.stats.wrongStation).toBe(1);
    expect(task.patienceMs).toBeLessThan(patience);
    expect(task.stepIndex).toBe(0);

    state.selectedStation = step.station;
    executeSelected(state);
    const blocked = executeSelected(state);
    expect(blocked.kind).toBe('blocked');
    expect(state.stats.stationBlocked).toBe(1);
  });

  it('serves a whole order and frees its slot', () => {
    const { state, rng } = makeState();
    run(state, 1500, rng);
    const id = state.selectedTaskId;
    serveSelected(state, rng);
    expect(state.stats.served).toBe(1);
    expect(state.tasks.some((task) => task.id === id)).toBe(false);
    expect(state.stats.patienceSum).toBeGreaterThan(0);
  });

  it('cycles the selection and sends orders away', () => {
    const { state, rng } = makeState(sampleInput({ difficulty: 0.6 }), 3);
    run(state, 9000, rng);
    expect(state.tasks.length).toBeGreaterThan(1);
    const first = state.selectedTaskId;
    cycleTask(state, 1);
    expect(state.selectedTaskId).not.toBe(first);
    cycleTask(state, -1);
    expect(state.selectedTaskId).toBe(first);
    cycleStation(state, 1);
    expect(state.selectedStation).toBe(1);
    const count = state.tasks.length;
    expect(walkOutSelected(state)).toBe(true);
    expect(state.tasks.length).toBe(count - 1);
    expect(state.stats.walkedOut).toBe(1);
  });

  it('ends the shift at the session length', () => {
    const { state, rng } = makeState(sampleInput({ targetDurationSec: 15 }));
    run(state, 16000, rng);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(15000);
  });
});

describe('scoring', () => {
  const base = makeState().state;

  function summary(stats: Partial<OrderState['stats']>) {
    return {
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      bestStreak: 0,
      elapsedMs: base.config.sessionSeconds * 1000,
    };
  }

  it('rewards served orders and punishes idle shifts', () => {
    const idle = computeScore(summary({}));
    const good = computeScore(summary({ served: expectedTaskCount(base.config), stepsCompleted: 30, patienceSum: 28, spawned: 30 }));
    const messy = computeScore(summary({ served: 2, stepsCompleted: 6, wrongStation: 10, stationBlocked: 4, lost: 6 }));

    expect(idle).toBe(0);
    expect(good).toBeGreaterThan(0.8);
    expect(good).toBeGreaterThan(messy);
  });

  it('stays inside 0…1 and never counts walked-out orders as service', () => {
    const walked = computeScore(summary({ served: 0, walkedOut: 5, stepsCompleted: 3 }));
    expect(walked).toBeGreaterThanOrEqual(0);
    expect(walked).toBeLessThanOrEqual(1);
    expect(computeScore(summary({ served: 500, stepsCompleted: 500, patienceSum: 500 }))).toBeLessThanOrEqual(1);
  });

  it('builds a schema-valid result with skin-specific attribute gains', () => {
    const input = sampleInput();
    const { state, rng } = makeState(input);
    run(state, 1500, rng);
    serveSelected(state, rng);
    const result = buildResult(input, summarize(state), state.skin, {
      autoResolved: false,
      durationMs: state.elapsedMs,
    });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeGreaterThan(0);
    expect(result.grade).toBe(result.grade.toLowerCase());
    expect(Object.keys(result.attributeGains)).toEqual(['charisma', 'memory', 'coordination']);
    expect(result.metrics.ordersServed).toBe(1);
    expect(result.metrics.sessionSeconds).toBeGreaterThan(0);
  });

  it('marks a clean run and names the module id', () => {
    expect(ORDER_JUGGLING_ID).toBe('order_juggling');
    const summaryClean = summary({ served: 4, stepsCompleted: 12, patienceSum: 3.6 });
    const result = buildResult(sampleInput(), summaryClean, ORDER_SKINS.retail, { autoResolved: false });
    expect(result.incidents).toContain('clean_service');
  });
});

describe('job skins', () => {
  const skinFor = (id: string, jobId: string, palette = '1960s') =>
    resolveOrderSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette } }));

  it('routes hospital shifts to the ward, never the café', () => {
    const ward = skinFor('hospital_ward_1960s', 'nurse');
    expect(ward.id).toBe('ward');
    expect(ward.stationLabels).toEqual(['Vitals', 'Meds', 'Notes']);
    expect(ward.taskNames.join(' ')).not.toMatch(/table|coffee|tea/i);
    expect(ward.attributes).toContain('empathy');
  });

  it('routes shop shifts to the retail counter', () => {
    const retail = skinFor('shop_counter_1980s', 'shop_assistant', '1980s');
    expect(retail.id).toBe('retail');
    expect(retail.stationLabels).toEqual(['Till', 'Stockroom', 'Counter']);
    expect(retail.attributes).toContain('charisma');
  });

  it('falls back to the diner/pub floor and varies the palette by decade', () => {
    const diner = skinFor('cafe_kitchen_1950s', 'waitress', '1950s');
    expect(diner.id).toBe('diner');
    expect(diner.venue).toBe('THE COUNTER');
    expect(diner.palette.bg).not.toBe(skinFor('cafe_kitchen_2010s', 'waitress', '2010s').palette.bg);
  });
});
