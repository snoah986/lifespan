import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  ATHLETIC_MATCH_ID,
  LEAD_IN_MS,
  MAX_STEP_MS,
  START_ENERGY,
  accuracyOf,
  advanceAthletic,
  buildResult,
  clamp01,
  computeScore,
  createAthleticConfig,
  createAthleticState,
  effectiveZoneWidth,
  incidentsFrom,
  markerPosition,
  metricsFrom,
  performRest,
  performTry,
  summarize,
  timingRate,
  type AthleticState,
  type AthleticSummary,
} from './logic';
import { ATHLETIC_SKINS, resolveAthleticSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function run(state: AthleticState, ms: number): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    advanceAthletic(state, dt);
    left -= dt;
  }
}

function makeState(input = sampleInput(), seed: number | string = 1) {
  const skin = resolveAthleticSkin(input);
  return { state: createAthleticState(createAthleticConfig(input), skin), rng: seeded(seed) };
}

/** Put the sweep marker at a chosen 0–1 position on the bar. */
function aimMarker(state: AthleticState, position: number): void {
  state.beatElapsedMs = (clamp01(position) / 2) * state.config.sweepMs;
  if (markerPosition(state) > position + 0.001) state.beatElapsedMs = (1 - clamp01(position) / 2) * state.config.sweepMs;
}

function playBot(kind: 'good' | 'spam' | 'idle', input = sampleInput(), seed: number | string = 5): number {
  const { state, rng } = makeState(input, seed);
  while (!state.finished) {
    if (state.beatRemainingMs <= 0) {
      if (kind === 'spam') {
        performTry(state, rng);
      } else if (kind === 'good') {
        if (state.energy < 0.3) {
          performRest(state, rng);
        } else {
          let guard = 0;
          while (
            !state.finished &&
            state.beatRemainingMs <= 0 &&
            Math.abs(markerPosition(state) - state.zoneCenter) > 0.025 &&
            guard < 300
          ) {
            advanceAthletic(state, 10);
            guard++;
          }
          if (!state.finished && state.beatRemainingMs <= 0) performTry(state, rng);
        }
      }
    }
    advanceAthletic(state, 10);
  }
  return computeScore(summarize(state));
}

describe('athletic match config', () => {
  it('scales the event with difficulty', () => {
    const easy = createAthleticConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createAthleticConfig(sampleInput({ difficulty: 0.95 }));
    expect(hard.zoneWidth).toBeLessThan(easy.zoneWidth);
    expect(hard.sweepMs).toBeLessThan(easy.sweepMs);
    expect(hard.beatMs).toBeLessThan(easy.beatMs);
    expect(hard.energyDrain).toBeGreaterThan(easy.energyDrain);
    expect(hard.restRecovery).toBeLessThan(easy.restRecovery);
  });

  it('scales with intensity', () => {
    const minimal = createAthleticConfig(sampleInput({ intensity: 'minimal' }));
    const standard = createAthleticConfig(sampleInput({ intensity: 'standard' }));
    const intense = createAthleticConfig(sampleInput({ intensity: 'intense' }));
    expect(minimal.zoneWidth).toBeGreaterThan(standard.zoneWidth);
    expect(intense.zoneWidth).toBeLessThan(standard.zoneWidth);
    expect(minimal.sweepMs).toBeGreaterThan(standard.sweepMs);
    expect(intense.energyDrain).toBeGreaterThan(standard.energyDrain);
    expect(minimal.restRecovery).toBeGreaterThan(standard.restRecovery);
  });

  it('honours session length and clamps it', () => {
    const short = createAthleticConfig(sampleInput({ targetDurationSec: 30 }));
    const long = createAthleticConfig(sampleInput({ targetDurationSec: 150 }));
    expect(short.sessionSeconds).toBe(30);
    expect(long.sessionSeconds).toBe(150);
    expect(long.expectedAttempts).toBeGreaterThan(short.expectedAttempts);
    expect(createAthleticConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createAthleticConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });
});

describe('athletic match session', () => {
  it('holds the first effort until the read-in ends', () => {
    const { state, rng } = makeState();
    expect(performTry(state, rng).kind).toBe('blocked');
    expect(performRest(state, rng).kind).toBe('blocked');
    expect(state.stats.attempts).toBe(0);
    run(state, LEAD_IN_MS);
    expect(state.beatRemainingMs).toBe(0);
    expect(markerPosition(state)).toBe(0);
  });

  it('sweeps the marker back and forth while ready', () => {
    const { state } = makeState();
    run(state, LEAD_IN_MS);
    expect(markerPosition(state)).toBe(0);
    run(state, state.config.sweepMs / 4);
    expect(markerPosition(state)).toBeCloseTo(0.5, 1);
    run(state, state.config.sweepMs / 4);
    expect(markerPosition(state)).toBeCloseTo(1, 1);
    run(state, state.config.sweepMs / 2);
    expect(markerPosition(state)).toBeCloseTo(0, 1);
  });

  it('scores a centred effort as a clean hit and spends energy', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    state.zoneCenter = 0.5;
    aimMarker(state, 0.5);
    const energy = state.energy;
    const outcome = performTry(state, rng);
    expect(outcome.kind).toBe('hit');
    expect(outcome.quality).toBeCloseTo(1, 2);
    expect(state.stats.hits).toBe(1);
    expect(state.stats.attempts).toBe(1);
    expect(state.energy).toBeLessThan(energy);
    expect(state.beatRemainingMs).toBe(state.config.beatMs);
  });

  it('marks an effort outside the zone as a miss', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    state.zoneCenter = 0.5;
    aimMarker(state, 0);
    const outcome = performTry(state, rng);
    expect(outcome.kind).toBe('miss');
    expect(outcome.quality).toBe(0);
    expect(state.stats.misses).toBe(1);
    expect(state.energy).toBeLessThan(START_ENERGY);
  });

  it('blocks the next action until the cooldown ends', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    state.zoneCenter = 0.5;
    aimMarker(state, 0.5);
    performTry(state, rng);
    expect(performTry(state, rng).kind).toBe('blocked');
    expect(performRest(state, rng).kind).toBe('blocked');
    expect(state.stats.attempts).toBe(1);
    run(state, state.config.beatMs);
    expect(performRest(state, rng).kind).toBe('rest');
  });

  it('rest recovers energy and spends one beat without an effort', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    state.energy = 0.4;
    const outcome = performRest(state, rng);
    expect(outcome.kind).toBe('rest');
    expect(state.energy).toBeGreaterThan(0.4);
    expect(state.stats.rests).toBe(1);
    expect(state.stats.attempts).toBe(0);
    expect(state.beatRemainingMs).toBe(state.config.beatMs);
  });

  it('narrows the zone as energy falls', () => {
    const { state } = makeState();
    state.energy = 1;
    const full = effectiveZoneWidth(state);
    state.energy = 0.2;
    expect(effectiveZoneWidth(state)).toBeLessThan(full);
  });

  it('a centred effort on an empty tank is weak and counts as exhausted', () => {
    const { state, rng } = makeState();
    run(state, LEAD_IN_MS);
    state.zoneCenter = 0.5;
    state.energy = 0;
    aimMarker(state, 0.5);
    const outcome = performTry(state, rng);
    expect(outcome.kind).toBe('hit');
    expect(outcome.exhausted).toBe(true);
    expect(outcome.quality).toBeCloseTo(0.4, 2);
    expect(state.stats.exhausted).toBe(1);
    expect(state.energy).toBe(0);
  });

  it('ends the session at the session length and refuses more actions', () => {
    const { state, rng } = makeState(sampleInput({ targetDurationSec: 15 }));
    run(state, 16000);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(15000);
    expect(performTry(state, rng).kind).toBe('idle');
    expect(performRest(state, rng).kind).toBe('idle');
  });
});

describe('scoring', () => {
  const base = makeState().state;
  const baseStats = base.stats;

  function summary(overrides: {
    attempts?: number;
    hits?: number;
    misses?: number;
    qualitySum?: number;
    exhausted?: number;
    energyLeft?: number;
  }): AthleticSummary {
    const attempts = overrides.attempts ?? overrides.hits ?? 0;
    const hits = overrides.hits ?? 0;
    return {
      stats: {
        ...baseStats,
        attempts,
        hits,
        misses: overrides.misses ?? Math.max(0, attempts - hits),
        qualitySum: overrides.qualitySum ?? 0,
        exhausted: overrides.exhausted ?? 0,
        bestQuality: 0,
      },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.sessionSeconds * 1000,
      energyLeft: overrides.energyLeft ?? 0.5,
    };
  }

  it('scores doing nothing as zero', () => {
    expect(computeScore(summary({}))).toBe(0);
    expect(timingRate(summary({}))).toBe(0);
    expect(accuracyOf(summary({}))).toBe(0);
  });

  it('rewards clean timing and punishes misses and exhaustion', () => {
    const expected = base.config.expectedAttempts;
    const good = computeScore(summary({ attempts: Math.round(expected * 0.65), hits: Math.round(expected * 0.65), qualitySum: expected * 0.9 }));
    const messy = computeScore(summary({ attempts: expected, hits: 3, qualitySum: 2, exhausted: 4 }));
    expect(good).toBeGreaterThan(0.7);
    expect(good).toBeLessThanOrEqual(1);
    expect(messy).toBeLessThan(0.35);
    expect(good).toBeGreaterThan(messy);
  });

  it('a timed bot beats a spammer and an idle player', () => {
    const good = playBot('good');
    const spam = playBot('spam');
    const idle = playBot('idle');
    expect(good).toBeGreaterThan(0.65);
    expect(spam).toBeLessThan(good - 0.3);
    expect(idle).toBeLessThan(0.05);
  });

  it('builds a schema-valid result with event-specific gains', () => {
    const input = sampleInput();
    const { state, rng } = makeState(input);
    run(state, LEAD_IN_MS);
    state.zoneCenter = 0.5;
    aimMarker(state, 0.5);
    performTry(state, rng);
    const result = buildResult(input, summarize(state), state.skin, {
      autoResolved: false,
      durationMs: state.elapsedMs,
    });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeGreaterThan(0);
    expect(result.grade).toBe(result.grade.toLowerCase());
    expect(Object.keys(result.attributeGains)).toEqual(['coordination', 'stamina', 'fitness']);
    expect(result.metrics.attempts).toBe(1);
    expect(result.metrics.hits).toBe(1);
    expect(result.metrics.sessionSeconds).toBeGreaterThan(0);
  });

  it('names the module and reports clean and tired performances', () => {
    expect(ATHLETIC_MATCH_ID).toBe('athletic_match');
    const expected = base.config.expectedAttempts;
    const clean = incidentsFrom(
      summary({ attempts: Math.round(expected * 0.7), hits: Math.round(expected * 0.7), qualitySum: expected * 0.7 }),
    );
    expect(clean).toContain('clean_performance');
    const record = incidentsFrom(summary({ attempts: expected, hits: expected, qualitySum: expected }));
    expect(record).toContain('record_pace');
    const tired = incidentsFrom(summary({ attempts: 10, hits: 0, qualitySum: 0, exhausted: 2, misses: 10 }));
    expect(tired).toContain('ran_out_of_gas');
    expect(tired).toContain('off_the_pace');
    expect(tired).not.toContain('clean_performance');
  });

  it('reports a live summary and metrics', () => {
    const { state, rng } = makeState();
    expect(accuracyOf(summarize(state))).toBe(0);
    run(state, LEAD_IN_MS);
    state.zoneCenter = 0.5;
    aimMarker(state, 0.5);
    performTry(state, rng);
    const live = summarize(state);
    expect(live.energyLeft).toBeLessThan(1);
    expect(Object.keys(metricsFrom(live)).length).toBeGreaterThan(10);
  });
});

describe('event skins', () => {
  const skinFor = (id: string, jobId: string, palette = '1960s', year = 1964) =>
    resolveAthleticSkin(sampleInput({ skin: { id, jobId, label: 'Event', palette }, year }));

  it('routes boxing, field, distance and sprint skins', () => {
    expect(skinFor('boxing_ring_1960s', 'boxer').id).toBe('boxing');
    expect(skinFor('field_event_1970s', 'athlete', '1970s', 1974).id).toBe('field');
    expect(skinFor('distance_race_1980s', 'runner', '1980s', 1984).id).toBe('distance');
    expect(skinFor('sprint_track_1950s', 'athlete', '1950s', 1954).id).toBe('sprint');
  });

  it('falls back to sprint and varies the palette by decade', () => {
    expect(skinFor('unknown', 'unknown').id).toBe('sprint');
    const fifties = skinFor('sprint_track_1950s', 'athlete', '1950s', 1954);
    const eighties = skinFor('sprint_track_1980s', 'athlete', '1980s', 1984);
    expect(fifties.palette.bg).not.toBe(eighties.palette.bg);
    expect(Object.keys(ATHLETIC_SKINS).length).toBeGreaterThanOrEqual(4);
  });
});
