import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, gradeForScore } from '../types';
import { Camera, SoundBoard } from '../kit';
import {
  ATHLETIC_MATCH_ID,
  attributeGainsFor,
  buildResult,
  chooseScene,
  computeShellLayout,
  createSceneContext,
  helpAlphaAt,
  insideRect,
  masteryGainFor,
  readEvent,
  readForm,
  resolveSport,
  sanitizeIncidents,
  sanitizeMetrics,
  targetDurationMs,
} from './logic';
import { resolveAthleticSkin } from './skins';
import { ALL_LENGTHS, sampleInput, seeded, sportInput } from './testFixtures';

function contextFor(input = sampleInput()) {
  const skin = resolveAthleticSkin(input);
  const key = chooseScene(input.params.sportId);
  return { input, skin, key, context: createSceneContext(input, skin, key, new SoundBoard({ headless: true }), new Camera(), seeded(1)) };
}

describe('match play scene selection', () => {
  it('picks the scene folder from params.sportId, athletics by default', () => {
    expect(ATHLETIC_MATCH_ID).toBe('athletic_match');
    expect(chooseScene(undefined)).toBe('athletics');
    expect(chooseScene('')).toBe('athletics');
    expect(chooseScene('athletics')).toBe('athletics');
    expect(chooseScene('boxing')).toBe('boxing');
    expect(chooseScene('BOXING')).toBe('boxing');
    expect(chooseScene('rugby_union')).toBe('team');
    expect(chooseScene('basketball')).toBe('team');
    expect(chooseScene('handball')).toBe('team');
    expect(chooseScene('swimming')).toBe('athletics');
    expect(chooseScene(42)).toBe('athletics');
  });

  it('resolves the five sports and falls back to athletics', () => {
    expect(resolveSport('boxing')).toBe('boxing');
    expect(resolveSport('rugby_union')).toBe('rugby_union');
    expect(resolveSport('basketball')).toBe('basketball');
    expect(resolveSport('handball')).toBe('handball');
    expect(resolveSport('athletics')).toBe('athletics');
    expect(resolveSport(undefined)).toBe('athletics');
    expect(resolveSport('nonsense')).toBe('athletics');
  });

  it('reads event and form with sensible defaults', () => {
    expect(readEvent({ event: ' 100m ' })).toBe('100m');
    expect(readEvent({})).toBe('');
    expect(readEvent(undefined)).toBe('');
    expect(readEvent({ event: 7 })).toBe('');
    expect(readForm({ form: 82 })).toBe(82);
    expect(readForm({})).toBe(50);
    expect(readForm({ form: 150 })).toBe(100);
    expect(readForm({ form: -20 })).toBe(0);
    expect(readForm({ form: 'high' })).toBe(50);
  });

  it('builds the context from the input and rng', () => {
    const input = sportInput('boxing', { difficulty: 0.7, targetDurationSec: 60, year: 1968, city: 'new_york', params: { sportId: 'boxing', form: 77 } });
    const skin = resolveAthleticSkin(input);
    const rng = seeded(3);
    const context = createSceneContext(input, skin, 'boxing', new SoundBoard({ headless: true }), new Camera(), rng);
    expect(context.key).toBe('boxing');
    expect(context.sportId).toBe('boxing');
    expect(context.form).toBe(77);
    expect(context.durationMs).toBe(60000);
    expect(context.difficulty).toBeCloseTo(0.7, 6);
    expect(context.year).toBe(1968);
    expect(context.city).toBe('new_york');
    expect(context.palette.city).toBe('new_york');
    expect(context.rng).toBe(rng);
    expect(context.sound).toBeInstanceOf(SoundBoard);
    expect(context.camera).toBeInstanceOf(Camera);
  });

  it('scales session length from targetDurationSec and clamps it', () => {
    for (const seconds of ALL_LENGTHS) {
      expect(targetDurationMs(sampleInput({ targetDurationSec: seconds }))).toBe(seconds * 1000);
    }
    expect(targetDurationMs(sampleInput({ targetDurationSec: 15 }))).toBe(15000);
    expect(targetDurationMs(sampleInput({ targetDurationSec: 900 }))).toBe(900000);
    expect(targetDurationMs(sampleInput({ targetDurationSec: 240 }))).toBe(240000);
  });

  it('fades the opening prompt between 5.3 s and 6.5 s', () => {
    expect(helpAlphaAt(0)).toBe(1);
    expect(helpAlphaAt(3000)).toBe(1);
    expect(helpAlphaAt(5300)).toBe(1);
    expect(helpAlphaAt(5900)).toBeCloseTo(0.5, 6);
    expect(helpAlphaAt(6500)).toBe(0);
    expect(helpAlphaAt(9000)).toBe(0);
  });
});

describe('match play result building', () => {
  it('builds a schema-valid result whose grade matches its rounded score', () => {
    const { input, context, skin } = contextFor();
    const result = buildResult(input, context, { score: 0.7777, metrics: { mark: 10.4, place: 2, junk: Number.NaN }, incidents: ['match_injury', 'bad id!', 'match_injury'] }, { autoResolved: false, durationMs: 75000.4 });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBe(0.778);
    expect(result.grade).toBe(gradeForScore(0.778));
    expect(result.durationMs).toBe(75000);
    expect(result.metrics).toEqual({ mark: 10.4, place: 2 });
    expect(result.incidents).toEqual(['match_injury']);
    expect(result.attributeGains).toEqual(attributeGainsFor(0.778, skin));
    expect(Object.keys(result.attributeGains)).toEqual([...skin.attributes]);
    expect(result.masteryGain).toBe(masteryGainFor(0.778));
  });

  it('clamps the score and always has at least one metric', () => {
    const { input, context } = contextFor();
    const high = buildResult(input, context, { score: 4, metrics: {} }, { autoResolved: false });
    expect(high.score).toBe(1);
    expect(high.grade).toBe('excellent');
    expect(high.metrics.form).toBe(50);
    const low = buildResult(input, context, { score: -2, metrics: {} }, { autoResolved: true });
    expect(low.score).toBe(0);
    expect(low.autoResolved).toBe(true);
    expect(low.attributeGains).toEqual({});
    expect(low.durationMs).toBe(0);
    expect(low.completed).toBe(true);
  });

  it('sanitises metrics and incidents', () => {
    expect(sanitizeMetrics({ a: 1, b: Number.POSITIVE_INFINITY, c: Number.NaN, d: 0.5 })).toEqual({ a: 1, d: 0.5 });
    expect(sanitizeMetrics(undefined)).toEqual({});
    expect(sanitizeIncidents(['alarm_tripped', 'NOT_OK', 'match_injury', 'match_injury'])).toEqual(['alarm_tripped', 'match_injury']);
    expect(sanitizeIncidents(undefined)).toEqual([]);
  });

  it('keeps attribute gains and mastery inside their contract ranges', () => {
    for (const score of [0, 0.25, 0.5, 0.75, 1]) {
      const gains = attributeGainsFor(score, resolveAthleticSkin(sampleInput()));
      for (const value of Object.values(gains)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
      expect(masteryGainFor(score)).toBeGreaterThanOrEqual(0.2);
      expect(masteryGainFor(score)).toBeLessThanOrEqual(0.6);
    }
  });
});

describe('match play shell layout', () => {
  const sizes: Array<[number, number]> = [
    [1280, 720],
    [1920, 1080],
    [2560, 1600],
    [3840, 2160],
  ];
  it('keeps overlay cards on screen at 16:9 and 16:10 from 720p to 4K', () => {
    for (const [w, h] of sizes) {
      const layout = computeShellLayout(w, h);
      for (const rect of [layout.full, layout.endCard, layout.pauseCard]) {
        expect(rect.x, `${w}x${h}`).toBeGreaterThanOrEqual(0);
        expect(rect.y, `${w}x${h}`).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.w, `${w}x${h}`).toBeLessThanOrEqual(w + 1e-6);
        expect(rect.y + rect.h, `${w}x${h}`).toBeLessThanOrEqual(h + 1e-6);
        expect(rect.w).toBeGreaterThan(0);
        expect(rect.h).toBeGreaterThan(0);
      }
      expect(layout.ui).toBeGreaterThan(0.3);
      expect(insideRect(layout.pauseCard, w / 2, h / 2)).toBe(true);
    }
  });
});
