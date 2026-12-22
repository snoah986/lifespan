import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateShift } from './autoResolve';
import { createSurveillanceConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('surveillance monitor auto-resolve', () => {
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
    const config = createSurveillanceConfig(input);
    const summary = simulateShift(0.8, input);

    expect(result.metrics.spawned).toBe(config.expectedEvents);
    expect(result.metrics.incidents).toBe(config.expectedIncidents);
    expect(result.metrics.caught).toBeLessThanOrEqual(result.metrics.incidents ?? 0);
    expect((result.metrics.caught ?? 0) + (result.metrics.missed ?? 0)).toBeLessThanOrEqual(config.expectedIncidents);
    expect((result.metrics.falseAlarms ?? 0) + (result.metrics.cleared ?? 0) + (result.metrics.ignored ?? 0)).toBe(
      config.expectedEvents - config.expectedIncidents,
    );
    expect(result.metrics.detection).toBeGreaterThan(0);
    expect(result.metrics.detection).toBeLessThanOrEqual(1);
    expect(result.metrics.precision).toBeLessThanOrEqual(1);
    expect(result.metrics.discipline).toBeLessThanOrEqual(1);
    expect(result.metrics.expectedEvents).toBe(config.expectedEvents);
    expect(summary.skinId).toBe('cctv');
  });

  it('scores stronger characters higher and harder shifts lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) / seeds.length;

    const strong = average({ attributes: { analytical: 19, memory: 19, stressTolerance: 19 } });
    const weak = average({ attributes: { analytical: 3, memory: 3, stressTolerance: 3 } });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates every job skin with its own attributes', () => {
    const inputs = [
      sampleInput({ skin: { id: 'factory_line_1950s', jobId: 'foreman', label: 'Foreman', palette: '1950s' } }),
      sampleInput({ skin: { id: 'signal_box_1960s', jobId: 'signal_operator', label: 'Signal operator', palette: '1960s' } }),
      sampleInput({ skin: { id: 'customs_desk_1990s', jobId: 'customs_officer', label: 'Customs officer', palette: '1990s' } }),
      sampleInput({
        intensity: 'intense',
        skin: { id: 'network_ops_2000s', jobId: 'operations_analyst', label: 'Analyst', palette: '2000s' },
      }),
    ];
    for (const input of inputs) {
      const result = autoResolve(input, seeded('skin'));
      expect(result.score).toBeGreaterThan(0);
      expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    }
  });
});
