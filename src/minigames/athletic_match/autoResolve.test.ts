import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateMatch } from './autoResolve';
import { createAthleticConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('athletic match auto-resolve', () => {
  it('is deterministic for a given seed and capped below manual play', () => {
    const input = sampleInput();
    const a = autoResolve(input, seeded(11));
    const b = autoResolve(input, seeded(11));
    expect(a).toEqual(b);
    expect(a.autoResolved).toBe(true);
    expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(() => MinigameResultSchema.parse(a)).not.toThrow();
    expect(a.sessionId).toBe(input.sessionId);
    expect(a.attributeGains).toEqual({});
  });

  it('tells the same story in metrics as in score', () => {
    const input = sampleInput({
      difficulty: 0.55,
      attributes: { fitness: 16, stamina: 15, coordination: 14, resilience: 15 },
    });
    const result = autoResolve(input, seeded(3));
    const config = createAthleticConfig(input);
    expect(result.metrics.attempts).toBeGreaterThan(0);
    expect(result.metrics.hits).toBeGreaterThanOrEqual(0);
    expect((result.metrics.hits ?? 0) + (result.metrics.misses ?? 0)).toBe(result.metrics.attempts);
    expect(result.metrics.timing).toBeGreaterThanOrEqual(0);
    expect(result.metrics.timing).toBeLessThanOrEqual(1);
    expect(result.metrics.accuracy).toBeGreaterThanOrEqual(0);
    expect(result.metrics.accuracy).toBeLessThanOrEqual(1);
    expect(result.metrics.energyLeft).toBeGreaterThanOrEqual(0);
    expect(result.metrics.energyLeft).toBeLessThanOrEqual(1);
    expect(result.metrics.expectedAttempts).toBe(config.expectedAttempts);
  });

  it('scores stronger characters higher and harder events lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) /
      seeds.length;
    const strong = average({ attributes: { fitness: 19, stamina: 19, coordination: 19 } });
    const weak = average({ attributes: { fitness: 3, stamina: 3, coordination: 3 } });
    expect(strong).toBeGreaterThan(weak);
    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates an event for every skin and pacing', () => {
    const inputs = [
      sampleInput({ skin: { id: 'boxing_ring_1960s', jobId: 'boxer', label: 'Boxer', palette: '1960s' }, attributes: { coordination: 16, resilience: 15, stamina: 14 } }),
      sampleInput({ skin: { id: 'field_event_1970s', jobId: 'athlete', label: 'Field', palette: '1970s' }, attributes: { coordination: 15, strength: 15, fitness: 14 } }),
      sampleInput({ skin: { id: 'distance_race_1980s', jobId: 'runner', label: 'Distance', palette: '1980s' }, attributes: { stamina: 16, resilience: 15, fitness: 14 } }),
      sampleInput({ intensity: 'intense' }),
      sampleInput({ intensity: 'minimal', targetDurationSec: 30 }),
    ];
    for (const input of inputs) {
      const result = autoResolve(input, seeded('skin'));
      expect(result.score).toBeGreaterThan(0);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
      expect(simulateMatch(0.8, input).stats.attempts).toBeGreaterThan(0);
    }
  });
});
