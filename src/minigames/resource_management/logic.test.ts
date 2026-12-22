import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  MAX_STEP_MS,
  RESOURCE_MANAGEMENT_ID,
  adjustAllocation,
  advanceResource,
  buildResult,
  clearPlan,
  commitPlan,
  computeScore,
  createResourceConfig,
  createResourceState,
  efficiencyOf,
  lastBeatMessage,
  moveSelection,
  remainingStock,
  selectNeed,
  serviceRate,
  stewardshipOf,
  summarize,
  type ResourceState,
  type ResourceSummary,
} from './logic';
import { RESOURCE_SKINS, resolveResourceSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function run(state: ResourceState, ms: number, rng?: ReturnType<typeof seeded>): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    advanceResource(state, dt, rng);
    left -= dt;
  }
}

function readyState(input = sampleInput(), seed: number | string = 1) {
  const skin = resolveResourceSkin(input);
  const state = createResourceState(createResourceConfig(input), skin);
  return { state, rng: seeded(seed), skin };
}

function playGood(state: ResourceState, rng: ReturnType<typeof seeded>): void {
  let guard = 0;
  while (!state.finished && guard++ < 5000) {
    advanceResource(state, 25, rng);
    if (state.finished) break;
    if (state.settled) continue;
    clearPlan(state);
    const order = [0, 1, 2].sort(
      (a, b) =>
        state.needs[b]!.urgency - state.needs[a]!.urgency ||
        state.needs[b]!.demand - state.needs[a]!.demand ||
        a - b,
    );
    for (const index of order) {
      const need = state.needs[index]!;
      const want = Math.max(0, Math.min(need.demand - (state.alloc[index] ?? 0), remainingStock(state)));
      for (let k = 0; k < want; k++) {
        selectNeed(state, index);
        adjustAllocation(state, 1);
      }
    }
    commitPlan(state);
  }
}

function playDump(state: ResourceState, rng: ReturnType<typeof seeded>): void {
  let guard = 0;
  while (!state.finished && guard++ < 5000) {
    advanceResource(state, 25, rng);
    if (state.finished) break;
    if (state.settled) continue;
    clearPlan(state);
    selectNeed(state, 0);
    for (let k = 0; k < 5; k++) adjustAllocation(state, 1);
    commitPlan(state);
  }
}

describe('resource management config', () => {
  it('scales beats, demand and supply with difficulty', () => {
    const easy = createResourceConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createResourceConfig(sampleInput({ difficulty: 0.95 }));
    expect(hard.beatMs).toBeLessThan(easy.beatMs);
    expect(hard.maxDemand).toBe(4);
    expect(hard.startStock).toBeLessThan(easy.startStock);
    expect(hard.supplyPerBeat).toBeLessThanOrEqual(easy.supplyPerBeat);
  });

  it('scales the work with intensity and session length', () => {
    const minimal = createResourceConfig(sampleInput({ intensity: 'minimal' }));
    const standard = createResourceConfig(sampleInput({ intensity: 'standard' }));
    const intense = createResourceConfig(sampleInput({ intensity: 'intense' }));
    expect(minimal.beatMs).toBeGreaterThan(standard.beatMs);
    expect(intense.beatMs).toBeLessThan(standard.beatMs);
    expect(minimal.supplyPerBeat).toBeGreaterThanOrEqual(intense.supplyPerBeat);
    expect(standard.totalBeats).toBeGreaterThan(minimal.totalBeats);
    expect(intense.totalBeats).toBeGreaterThan(standard.totalBeats);
    expect(createResourceConfig(sampleInput({ targetDurationSec: 30 })).sessionSeconds).toBe(30);
  });

  it('clamps session length and keeps whole beats', () => {
    const short = createResourceConfig(sampleInput({ targetDurationSec: 5 }));
    const long = createResourceConfig(sampleInput({ targetDurationSec: 900 }));
    expect(short.sessionSeconds).toBe(15);
    expect(long.sessionSeconds).toBe(300);
    expect(short.totalBeats).toBeGreaterThanOrEqual(1);
    expect(short.totalDurationMs).toBe(short.totalBeats * short.beatMs);
    expect(long.totalBeats).toBeGreaterThan(10);
  });
});

describe('allocation flow', () => {
  it('starts open on the first beat with three needs and zero plan', () => {
    const { state, skin } = readyState();
    expect(state.beatIndex).toBe(0);
    expect(state.settled).toBe(false);
    expect(state.stock).toBe(state.config.startStock);
    expect(state.alloc).toEqual([0, 0, 0]);
    expect(state.needs.map((need) => need.label)).toEqual([...skin.needLabels]);
    expect(state.needs.every((need) => need.demand >= 1 && need.urgency >= 1 && need.urgency <= 3)).toBe(true);
  });

  it('moves selection and allocates units to the selected need', () => {
    const { state } = readyState();
    expect(adjustAllocation(state, 1).kind).toBe('adjusted');
    expect(state.alloc[0]).toBe(1);
    moveSelection(state, 1);
    expect(state.selected).toBe(1);
    selectNeed(state, 2);
    expect(state.selected).toBe(2);
    adjustAllocation(state, 1);
    expect(state.alloc[2]).toBe(1);
    moveSelection(state, 1);
    expect(state.selected).toBe(0);
    adjustAllocation(state, -1);
    expect(state.alloc[0]).toBe(0);
    expect(adjustAllocation(state, -1).kind).toBe('at_zero');
  });

  it('blocks allocation beyond the stock or the per-need cap', () => {
    const { state } = readyState();
    state.stock = 2;
    adjustAllocation(state, 1);
    adjustAllocation(state, 1);
    expect(remainingStock(state)).toBe(0);
    expect(adjustAllocation(state, 1).kind).toBe('empty');

    const fresh = readyState().state;
    fresh.stock = 20;
    fresh.needs[0] = { ...fresh.needs[0]!, demand: 3 };
    for (let i = 0; i < 5; i++) adjustAllocation(fresh, 1);
    expect(fresh.alloc[0]).toBe(5);
    expect(adjustAllocation(fresh, 1).kind).toBe('capped');
    clearPlan(fresh);
    expect(fresh.alloc).toEqual([0, 0, 0]);
  });

  it('locks the plan while the beat is settled and refuses a second serve', () => {
    const { state } = readyState();
    state.alloc = [2, 1, 0];
    expect(commitPlan(state).kind).toBe('committed');
    expect(state.settled).toBe(true);
    expect(commitPlan(state).kind).toBe('blocked');
    expect(adjustAllocation(state, 1).kind).toBe('blocked');
    const selected = state.selected;
    moveSelection(state, 1);
    expect(state.selected).toBe(selected);
    clearPlan(state);
    expect(state.alloc).toEqual([2, 1, 0]);
  });
});

describe('serving a beat', () => {
  it('serves exact allocations with no waste and updates stock', () => {
    const { state } = readyState();
    const start = state.stock;
    const demands = state.needs.map((need) => need.demand);
    state.alloc = [...demands];
    const result = commitPlan(state);
    expect(result.kind).toBe('committed');
    expect(result.outcome?.wasted).toBe(0);
    expect(state.stock).toBe(start - demands.reduce((total, value) => total + value, 0));
    expect(state.stats.committed).toBe(1);
    expect(state.stats.served).toBe(state.stats.demand);
    expect(serviceRate(summarize(state))).toBeCloseTo(1, 5);
    expect(efficiencyOf(summarize(state))).toBeCloseTo(1, 5);
    expect(lastBeatMessage(state)).toMatch(/covered/);
  });

  it('counts over-allocation as waste and shortfall as unmet demand', () => {
    const { state } = readyState();
    state.needs[0] = { ...state.needs[0]!, demand: 2, urgency: 3 };
    state.alloc = [4, 0, 0];
    const wasted = commitPlan(state);
    expect(wasted.outcome?.wasted).toBe(2);
    expect(wasted.outcome?.served).toEqual([2, 0, 0]);
    expect(state.stats.served).toBe(2);
    expect(state.stats.demand).toBe(state.needs.reduce((total, need) => total + need.demand, 0));
    expect(state.stats.weightedServed).toBe(6);
    expect(efficiencyOf(summarize(state))).toBeLessThan(1);
    expect(lastBeatMessage(state)).toMatch(/wasted/);
  });

  it('auto-serves the standing plan when the beat deadline arrives', () => {
    const { state, rng } = readyState();
    const start = state.stock;
    state.alloc = [2, 1, 0];
    run(state, state.config.beatMs, rng);
    expect(state.beatIndex).toBe(1);
    expect(state.settled).toBe(false);
    expect(state.stats.beats).toBe(1);
    expect(state.stats.autoCommitted).toBe(1);
    expect(state.stats.committed).toBe(0);
    expect(state.stats.allocated).toBe(3);
    expect(state.stock).toBe(start - 3 + state.config.supplyPerBeat);
    expect(state.alloc).toEqual([0, 0, 0]);
    expect(state.selected).toBe(0);
    expect(state.needs.length).toBe(3);
  });

  it('carries leftover stock, caps the reserve and ends at the final beat', () => {
    const { state, rng } = readyState();
    state.alloc = [3, 2, 3];
    commitPlan(state);
    const afterServe = state.stock;
    run(state, state.config.beatMs, rng);
    expect(state.stock).toBe(Math.min(state.config.stockCap, afterServe + state.config.supplyPerBeat));

    run(state, state.config.totalDurationMs, rng);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(state.config.totalDurationMs);
    expect(state.stats.beats).toBe(state.config.totalBeats);
    expect(state.stats.committed + state.stats.autoCommitted).toBe(state.config.totalBeats);
  });

  it('ignores input once the session has finished', () => {
    const { state, rng } = readyState(sampleInput({ intensity: 'minimal' }));
    run(state, state.config.totalDurationMs + 1000, rng);
    expect(state.finished).toBe(true);
    const before = [...state.alloc];
    moveSelection(state, 1);
    adjustAllocation(state, 1);
    clearPlan(state);
    expect(state.alloc).toEqual(before);
    expect(commitPlan(state).kind).toBe('idle');
  });
});

describe('plays, scoring and result', () => {
  it('a steady allocator beats a dump-and-waste player and an idle one', () => {
    const input = sampleInput();
    const idle = readyState(input).state;
    run(idle, idle.config.totalDurationMs + 1000, seeded(9));
    expect(computeScore(summarize(idle))).toBe(0);

    const good = readyState(input, 2).state;
    playGood(good, seeded(2));
    const dump = readyState(input, 2).state;
    playDump(dump, seeded(2));
    expect(good.finished).toBe(true);
    expect(dump.finished).toBe(true);

    const goodScore = computeScore(summarize(good));
    const dumpScore = computeScore(summarize(dump));
    expect(goodScore).toBeGreaterThan(0.6);
    expect(goodScore).toBeGreaterThan(dumpScore + 0.15);
    expect(serviceRate(summarize(good))).toBeGreaterThan(serviceRate(summarize(dump)));
    expect(efficiencyOf(summarize(good))).toBeGreaterThan(efficiencyOf(summarize(dump)));
    expect(good.stats.wasted).toBe(0);
  });

  it('rewards a balanced reserve and penalises waste in incidents', () => {
    const base = readyState().state;
    const summaryWith = (stats: Partial<ResourceState['stats']>, stockLeft: number): ResourceSummary => ({
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.totalDurationMs,
      stockLeft,
      startStock: base.config.startStock,
    });

    const clean = buildResult(
      sampleInput(),
      summaryWith(
        {
          beats: 6, committed: 6, allocated: 30, served: 28, demand: 32, wasted: 0,
          weightedServed: 52, weightedDemand: 56, dryBeats: 0,
        },
        6,
      ),
      RESOURCE_SKINS.shop,
      { autoResolved: false },
    );
    expect(clean.incidents).toContain('no_waste');
    expect(clean.incidents).toContain('full_service');
    expect(clean.score).toBeGreaterThan(0.6);

    const messy = buildResult(
      sampleInput(),
      summaryWith(
        {
          beats: 6, committed: 3, autoCommitted: 3, allocated: 44, served: 16, demand: 36, wasted: 10,
          weightedServed: 20, weightedDemand: 60, dryBeats: 3,
        },
        0,
      ),
      RESOURCE_SKINS.shop,
      { autoResolved: false },
    );
    expect(messy.incidents).toContain('wasted_stock');
    expect(messy.incidents).toContain('stockout');
    expect(messy.score).toBeLessThan(clean.score);
    expect(stewardshipOf(summaryWith({}, 6))).toBeGreaterThan(stewardshipOf(summaryWith({}, 0)));
  });

  it('builds a schema-valid result with skin attributes and metrics', () => {
    const input = sampleInput();
    const { state, skin } = readyState(input);
    state.alloc = [3, 2, 3];
    commitPlan(state);
    const result = buildResult(input, summarize(state), skin, {
      autoResolved: false,
      durationMs: state.elapsedMs,
    });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.completed).toBe(true);
    expect(result.autoResolved).toBe(false);
    expect(Object.keys(result.attributeGains)).toEqual([...skin.attributes]);
    expect(result.metrics.committed).toBe(1);
    expect(result.metrics.service).toBeGreaterThan(0);
    expect(result.metrics.totalBeats).toBe(state.config.totalBeats);
    expect(result.masteryGain).toBeGreaterThanOrEqual(0.2);
    expect(RESOURCE_MANAGEMENT_ID).toBe('resource_management');
  });
});

describe('job skins', () => {
  const skinFor = (id: string, jobId: string, palette = '1950s') =>
    resolveResourceSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette } }));

  it('routes each workplace to its own skin', () => {
    expect(skinFor('corner_shop_1950s', 'shopkeeper').id).toBe('shop');
    expect(skinFor('farm_harvest_1960s', 'farmer', '1960s').id).toBe('farm');
    expect(skinFor('ward_supplies_1970s', 'nurse', '1970s').id).toBe('ward');
    expect(skinFor('depot_loading_1980s', 'storekeeper', '1980s').id).toBe('depot');
    expect(skinFor('control_room_2000s', 'controller', '2000s').id).toBe('control');
    expect(skinFor('control_room_2020s', 'controller', '2020s').id).toBe('control');
  });

  it('gives each trade its own labels and a palette by decade', () => {
    const shop = skinFor('corner_shop_1950s', 'shopkeeper', '1950s');
    const ward = skinFor('ward_supplies_1970s', 'nurse', '1970s');
    expect(shop.venue).toBe('THE CORNER SHOP');
    expect(ward.venue).toBe('THE HOSPITAL WARD');
    expect(ward.needLabels.join(' ')).not.toMatch(/tea|tinned|soap/i);
    expect(shop.palette.bg).not.toBe(ward.palette.bg);
    expect(shop.hint).toMatch(/Serve/);
  });

  it('has five internal skins covering the decades from the 1950s to the 2020s', () => {
    expect(Object.keys(RESOURCE_SKINS).sort()).toEqual(['control', 'depot', 'farm', 'shop', 'ward']);
  });
});
