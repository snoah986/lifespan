import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateSession } from './autoResolve';
import { createPrecisionConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('precision timing auto-resolve', () => {
  it('is deterministic for a seed and capped below manual play', () => {
    const input = sampleInput();
    const a = autoResolve(input, seeded(11));
    const b = autoResolve(input, seeded(11));
    expect(a).toEqual(b);
    expect(a.autoResolved).toBe(true);
    expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(a.score).toBeGreaterThan(0);
    expect(() => MinigameResultSchema.parse(a)).not.toThrow();
    expect(a.attributeGains).toEqual({});
    expect(a.sessionId).toBe(input.sessionId);
  });

  it('keeps metrics consistent with the configuration', () => {
    const input = sampleInput({ difficulty: 0.55 });
    const result = autoResolve(input, seeded(3));
    const config = createPrecisionConfig(input);
    const summary = simulateSession(0.8, input);

    expect(result.metrics.commits).toBeGreaterThan(0);
    expect(result.metrics.hits).toBeLessThanOrEqual(result.metrics.commits ?? 0);
    expect(result.metrics.commits).toBeLessThanOrEqual(config.expectedTasks);
    expect(result.metrics.timing).toBeGreaterThan(0);
    expect(result.metrics.timing).toBeLessThanOrEqual(1);
    expect(result.metrics.steadiness).toBeGreaterThan(0);
    expect(result.metrics.steadiness).toBeLessThanOrEqual(1);
    expect(result.metrics.expectedTasks).toBe(config.expectedTasks);
    expect(summary.skinId).toBe('surgery');
  });

  it('scores stronger characters higher and harder work lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) / seeds.length;

    const strong = average({ attributes: { coordination: 19, analytical: 19, stressTolerance: 19 } });
    const weak = average({ attributes: { coordination: 3, analytical: 3, stressTolerance: 3 } });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates every job skin with its own attributes', () => {
    const inputs = [
      sampleInput({ skin: { id: 'machining_shop_1970s', jobId: 'machinist', label: 'Machinist', palette: '1970s' } }),
      sampleInput({
        intensity: 'intense',
        skin: { id: 'electronics_bench_2000s', jobId: 'technician', label: 'Technician', palette: '2000s' },
      }),
      sampleInput({ skin: { id: 'craft_watch_1980s', jobId: 'watchmaker', label: 'Watchmaker', palette: '1980s' } }),
    ];
    for (const input of inputs) {
      const result = autoResolve(input, seeded('skin'));
      expect(result.score).toBeGreaterThan(0);
      expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    }
  });
});
