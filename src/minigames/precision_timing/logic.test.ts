import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  BRACE_TREMOR_FACTOR,
  FATIGUE_HIT,
  FATIGUE_MISS,
  LEAD_IN_MS,
  MAX_STEP_MS,
  PRECISION_TIMING_ID,
  advancePrecision,
  buildResult,
  computeScore,
  createPrecisionConfig,
  createPrecisionState,
  effectiveHalfWidth,
  performCommit,
  setHold,
  summarize,
  timingRate,
  type PrecisionState,
} from './logic';
import { PRECISION_SKINS, resolvePrecisionSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function run(state: PrecisionState, ms: number): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    advancePrecision(state, dt);
    left -= dt;
  }
}

function readyState(input = sampleInput(), seed: number | string = 1) {
  const skin = resolvePrecisionSkin(input);
  const state = createPrecisionState(createPrecisionConfig(input), skin);
  run(state, LEAD_IN_MS);
  return { state, rng: seeded(seed), skin };
}

function play(state: PrecisionState, rng: ReturnType<typeof seeded>, policy: 'good' | 'spam'): void {
  let guard = 0;
  while (!state.finished && guard++ < 10000) {
    advancePrecision(state, 20);
    if (state.finished) break;
    if (state.beatRemainingMs > 0) continue;
    if (policy === 'spam') {
      performCommit(state, rng);
      continue;
    }
    const diff = state.bandCenter - state.needle;
    if (Math.abs(diff) <= 0.03) {
      setHold(state, 'left', false);
      setHold(state, 'right', false);
      performCommit(state, rng);
    } else {
      const wantLeft = diff < 0;
      setHold(state, 'left', wantLeft);
      setHold(state, 'right', !wantLeft);
    }
  }
}

describe('precision timing config', () => {
  it('scales margins, tremor and cooldown with difficulty', () => {
    const easy = createPrecisionConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createPrecisionConfig(sampleInput({ difficulty: 0.95 }));
    expect(hard.bandHalfWidth).toBeLessThan(easy.bandHalfWidth);
    expect(hard.tremorAmplitude).toBeGreaterThan(easy.tremorAmplitude);
    expect(hard.tremorPeriodMs).toBeLessThan(easy.tremorPeriodMs);
    expect(hard.commitMs).toBeLessThan(easy.commitMs);
  });

  it('scales the work with intensity and honours the target duration', () => {
    const minimal = createPrecisionConfig(sampleInput({ intensity: 'minimal' }));
    const standard = createPrecisionConfig(sampleInput({ intensity: 'standard' }));
    const intense = createPrecisionConfig(sampleInput({ intensity: 'intense' }));
    expect(minimal.bandHalfWidth).toBeGreaterThan(standard.bandHalfWidth);
    expect(intense.bandHalfWidth).toBeLessThan(standard.bandHalfWidth);
    expect(intense.commitMs).toBeLessThan(standard.commitMs);
    expect(minimal.expectedTasks).toBeLessThan(standard.expectedTasks);
    expect(createPrecisionConfig(sampleInput({ targetDurationSec: 30 })).sessionSeconds).toBe(30);
    expect(createPrecisionConfig(sampleInput({ targetDurationSec: 150 })).expectedTasks).toBeGreaterThan(
      standard.expectedTasks,
    );
  });

  it('clamps session length into a playable window', () => {
    expect(createPrecisionConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createPrecisionConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });
});

describe('steady hand flow', () => {
  it('holds the needle during the lead-in and blocks early commits', () => {
    const input = sampleInput();
    const state = createPrecisionState(createPrecisionConfig(input), resolvePrecisionSkin(input));
    run(state, 300);
    expect(state.beatRemainingMs).toBeGreaterThan(0);
    expect(performCommit(state).kind).toBe('blocked');
    expect(state.needle).toBe(0.5);
    run(state, LEAD_IN_MS - 300);
    expect(state.beatRemainingMs).toBe(0);
    expect(state.needle).toBe(0.5);
  });

  it('gives one small nudge on a fresh press and moves further while held', () => {
    const { state } = readyState();
    setHold(state, 'left', true);
    const afterPress = state.needle;
    expect(afterPress).toBeCloseTo(0.45, 5);
    setHold(state, 'left', true);
    expect(state.needle).toBeCloseTo(afterPress, 5);
    advancePrecision(state, 100);
    expect(state.needle).toBeLessThan(afterPress);
    setHold(state, 'left', false);
    const beforeRight = state.needle;
    setHold(state, 'right', true);
    expect(state.needle).toBeGreaterThan(beforeRight);
  });

  it('trembles on its own and braces to calm the hand', () => {
    const a = readyState().state;
    const b = readyState().state;
    setHold(b, 'brace', true);
    advancePrecision(a, 100);
    advancePrecision(b, 100);
    const free = Math.abs(a.needle - 0.5);
    const braced = Math.abs(b.needle - 0.5);
    expect(free).toBeGreaterThan(0);
    expect(braced).toBeGreaterThan(0);
    expect(braced).toBeLessThan(free);
    expect(braced / free).toBeCloseTo(BRACE_TREMOR_FACTOR, 2);
  });

  it('scores a centred cut highest and lets the band narrow with tired hands', () => {
    const { state, rng } = readyState();
    const fullHalf = effectiveHalfWidth(state);
    state.steadiness = 0.4;
    expect(effectiveHalfWidth(state)).toBeLessThan(fullHalf);
    state.steadiness = 1;

    const centre = performCommit(state, rng);
    expect(centre.kind).toBe('hit');
    expect(centre.quality).toBeCloseTo(1, 5);
    expect(state.stats.hits).toBe(1);
    expect(state.steadiness).toBeCloseTo(1 - FATIGUE_HIT, 5);
  });

  it('gives partial quality near the edge and spoils a cut outside the band', () => {
    const { state, rng } = readyState();
    const half = effectiveHalfWidth(state);
    state.needle = state.bandCenter + half * 0.5;
    const edge = performCommit(state, rng);
    expect(edge.kind).toBe('hit');
    expect(edge.quality).toBeGreaterThan(0.5);
    expect(edge.quality).toBeLessThan(0.8);

    run(state, state.config.commitMs);
    state.needle = state.bandCenter + half * 2;
    const steadyBefore = state.steadiness;
    const miss = performCommit(state, rng);
    expect(miss.kind).toBe('miss');
    expect(miss.quality).toBe(0);
    expect(state.stats.misses).toBe(1);
    expect(state.steadiness).toBeCloseTo(steadyBefore - FATIGUE_MISS, 5);
  });

  it('locks the bench on cooldown and starts the next piece centred', () => {
    const { state, rng } = readyState();
    performCommit(state, rng);
    expect(state.beatRemainingMs).toBe(state.config.commitMs);
    expect(state.needle).toBe(0.5);
    expect(performCommit(state).kind).toBe('blocked');
    run(state, state.config.commitMs);
    expect(state.beatRemainingMs).toBe(0);
    expect(state.needle).toBe(0.5);
    expect(performCommit(state, rng).kind).not.toBe('blocked');
  });

  it('ignores holds and commits once the session has finished', () => {
    const { state, rng } = readyState(sampleInput({ targetDurationSec: 15 }));
    run(state, 16000);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(15000);
    const before = state.needle;
    setHold(state, 'right', true);
    expect(state.needle).toBe(before);
    expect(performCommit(state, rng).kind).toBe('idle');
  });
});

describe('plays, scoring and result', () => {
  it('a steady player beats a spam clicker and an idle one', () => {
    const input = sampleInput();
    const idleSkin = resolvePrecisionSkin(input);
    const idle = createPrecisionState(createPrecisionConfig(input), idleSkin);
    run(idle, 76000);
    expect(computeScore(summarize(idle))).toBe(0);

    const good = readyState(input, 2).state;
    play(good, seeded(2), 'good');
    const spam = readyState(input, 2).state;
    play(spam, seeded(2), 'spam');
    expect(good.finished).toBe(true);
    expect(spam.finished).toBe(true);

    const goodScore = computeScore(summarize(good));
    const spamScore = computeScore(summarize(spam));
    expect(good.stats.hits).toBeGreaterThan(spam.stats.hits);
    expect(goodScore).toBeGreaterThan(0.55);
    expect(goodScore).toBeGreaterThan(spamScore + 0.2);
    expect(spamScore).toBeLessThan(0.5);
    expect(timingRate(summarize(good))).toBeGreaterThan(timingRate(summarize(spam)));
  });

  it('builds a schema-valid result with skin attributes and incidents', () => {
    const input = sampleInput();
    const { state, rng, skin } = readyState(input);
    performCommit(state, rng);
    run(state, state.config.commitMs);
    play(state, rng, 'good');
    const result = buildResult(input, summarize(state), skin, {
      autoResolved: false,
      durationMs: state.elapsedMs,
    });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeGreaterThan(0);
    expect(result.completed).toBe(true);
    expect(result.autoResolved).toBe(false);
    expect(Object.keys(result.attributeGains)).toEqual([...skin.attributes]);
    expect(result.metrics.commits).toBe(state.stats.commits);
    expect(result.metrics.timing).toBeGreaterThan(0);
    expect(result.metrics.expectedTasks).toBe(state.config.expectedTasks);
    expect(PRECISION_TIMING_ID).toBe('precision_timing');
  });

  it('names incidents for spoiled work, tired hands and clean runs', () => {
    const base = readyState().state;
    const summaryWith = (stats: Partial<PrecisionState['stats']>, steadiness = 1) => ({
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.sessionSeconds * 1000,
      steadiness,
    });

    const clean = buildResult(
      sampleInput(),
      summaryWith({ commits: 40, hits: 40, qualitySum: 60, bestQuality: 0.98 }),
      PRECISION_SKINS.surgery,
      {
      autoResolved: false,
    });
    expect(clean.incidents).toContain('clean_run');
    expect(clean.incidents).toContain('master_cut');

    const messy = buildResult(
      sampleInput(),
      summaryWith({ commits: 10, hits: 4, misses: 6, qualitySum: 3.2, bestQuality: 0.9 }, 0.2),
      PRECISION_SKINS.surgery,
      { autoResolved: false },
    );
    expect(messy.incidents).toContain('spoiled_work');
    expect(messy.incidents).toContain('hand_tired');
  });
});

describe('job skins', () => {
  const skinFor = (id: string, jobId: string, palette = '1950s') =>
    resolvePrecisionSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette } }));

  it('routes hospital work to surgery and workshops to their trade', () => {
    expect(skinFor('surgery_theatre_1950s', 'surgeon').id).toBe('surgery');
    expect(skinFor('surgery_theatre_2020s', 'surgeon', '2020s').id).toBe('surgery');
    expect(skinFor('craft_bench_1960s', 'joiner', '1960s').id).toBe('craft');
    expect(skinFor('machining_shop_1970s', 'machinist', '1970s').id).toBe('machining');
    expect(skinFor('electronics_bench_2000s', 'technician', '2000s').id).toBe('electronics');
  });

  it('gives each trade its own wording and a palette by decade', () => {
    const surgery = skinFor('surgery_theatre_1950s', 'surgeon', '1950s');
    const electronics = skinFor('electronics_bench_2000s', 'technician', '2000s');
    expect(surgery.venue).toBe('THE OPERATING THEATRE');
    expect(electronics.venue).toBe('THE SOLDER BENCH');
    expect(surgery.taskNames.join(' ')).not.toMatch(/lathe|solder|dovetail/i);
    expect(surgery.palette.bg).not.toBe(electronics.palette.bg);
    expect(surgery.hint).toMatch(/Left and Right/);
  });

  it('has four skins covering the decades from the 1950s to the 2020s', () => {
    expect(Object.keys(PRECISION_SKINS).sort()).toEqual(['carpenter', 'craft', 'electronics', 'hairdresser', 'machining', 'surgery', 'vet']);
  });
});
