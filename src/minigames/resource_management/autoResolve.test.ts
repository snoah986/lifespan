import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateShift } from './autoResolve';
import { createResourceConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('resource management auto-resolve', () => {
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
    const input = sampleInput({ difficulty: 0.5 });
    const result = autoResolve(input, seeded(3));
    const config = createResourceConfig(input);
    const summary = simulateShift(0.8, input);

    expect(result.metrics.totalBeats).toBe(config.totalBeats);
    expect(result.metrics.beatMs).toBe(config.beatMs);
    expect(result.metrics.beats).toBe(config.totalBeats);
    expect(result.metrics.committed).toBeGreaterThan(0);
    expect((result.metrics.committed ?? 0) + (result.metrics.autoCommitted ?? 0)).toBe(config.totalBeats);
    expect(result.metrics.service).toBeGreaterThan(0);
    expect(result.metrics.service).toBeLessThanOrEqual(1);
    expect(result.metrics.efficiency).toBeGreaterThan(0);
    expect(result.metrics.efficiency).toBeLessThanOrEqual(1);
    expect(result.metrics.stewardship).toBeLessThanOrEqual(1);
    expect(result.metrics.stockLeft).toBeGreaterThanOrEqual(0);
    expect(summary.skinId).toBe('shop');
  });

  it('scores stronger characters higher and harder work lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) / seeds.length;

    const strong = average({ attributes: { analytical: 19, mathAptitude: 19, resilience: 19 } });
    const weak = average({ attributes: { analytical: 3, mathAptitude: 3, resilience: 3 } });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(strong - weak).toBeGreaterThan(0.1);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates every job skin with its own attributes', () => {
    const inputs = [
      sampleInput({
        skin: { id: 'ward_supplies_1970s', jobId: 'nurse', label: 'Ward sister', palette: '1970s' },
        attributes: { analytical: 16, stressTolerance: 17, empathy: 15 },
      }),
      sampleInput({
        skin: { id: 'farm_harvest_1960s', jobId: 'farmer', label: 'Farmer', palette: '1960s' },
        attributes: { resilience: 17, stamina: 16, analytical: 10 },
      }),
      sampleInput({
        intensity: 'intense',
        skin: { id: 'control_room_2020s', jobId: 'controller', label: 'Control room operator', palette: '2020s' },
        attributes: { analytical: 16, stressTolerance: 15, mathAptitude: 14 },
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
