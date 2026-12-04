import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateShift } from './autoResolve';
import { expectedTaskCount, createOrderConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('order juggling auto-resolve', () => {
  it('is deterministic for a given seed and capped below manual play', () => {
    const input = sampleInput();
    const a = autoResolve(input, seeded(11));
    const b = autoResolve(input, seeded(11));
    expect(a).toEqual(b);
    expect(a.autoResolved).toBe(true);
    expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(() => MinigameResultSchema.parse(a)).not.toThrow();
    expect(a.sessionId).toBe(input.sessionId);
  });

  it('tells the same story in metrics as in score', () => {
    const input = sampleInput({ difficulty: 0.55, attributes: { charisma: 16, memory: 15, coordination: 14 } });
    const result = autoResolve(input, seeded(3));
    const config = createOrderConfig(input);
    const expected = expectedTaskCount(config);

    expect(result.metrics.ordersServed).toBeGreaterThan(0);
    expect(result.metrics.ordersServed).toBeLessThanOrEqual(expected);
    expect((result.metrics.ordersLost ?? 0) + (result.metrics.ordersServed ?? 0)).toBeLessThanOrEqual(expected);
    expect(result.metrics.patienceLeft).toBeGreaterThan(0);
    expect(result.metrics.patienceLeft).toBeLessThanOrEqual(1);
    expect(result.metrics.stepsPerOrder).toBe(config.stepsPerTask);
    expect(result.metrics.maxActive).toBe(config.maxActive);
    expect(result.attributeGains).toEqual({});
  });

  it('scores stronger characters higher and harder shifts lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) / seeds.length;

    const strong = average({ attributes: { charisma: 19, memory: 19, coordination: 19 } });
    const weak = average({ attributes: { charisma: 3, memory: 3, coordination: 3 } });
    expect(strong).toBeGreaterThan(weak);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates a shift for every job skin', () => {
    const ward = sampleInput({
      skin: { id: 'hospital_ward_1960s', jobId: 'nurse', label: 'Staff nurse', palette: '1960s' },
      attributes: { empathy: 17, stressTolerance: 16, stamina: 12 },
    });
    const retail = sampleInput({ intensity: 'intense' });
    for (const input of [ward, retail]) {
      const result = autoResolve(input, seeded('skin'));
      expect(result.score).toBeGreaterThan(0);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
      expect(simulateShift(0.8, input).stats.served).toBeGreaterThan(0);
    }
  });
});
