import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateTraining } from './autoResolve';
import { createTrainingConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('training circuit auto-resolve', () => {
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
    const config = createTrainingConfig(input);

    expect(result.metrics.pushActions).toBeGreaterThan(0);
    expect(result.metrics.formActions).toBeGreaterThan(0);
    expect(result.metrics.restActions).toBeGreaterThan(0);
    expect(result.metrics.totalActions).toBeLessThanOrEqual(config.expectedBeats);
    expect(result.metrics.progressDone).toBeGreaterThan(0);
    expect(result.metrics.workRate).toBeGreaterThan(0);
    expect(result.metrics.workRate).toBeLessThanOrEqual(1);
    expect(result.metrics.formAverage).toBeGreaterThan(0);
    expect(result.metrics.formAverage).toBeLessThanOrEqual(1);
    expect(result.metrics.energyLeft).toBeGreaterThanOrEqual(0);
    expect(result.metrics.energyLeft).toBeLessThanOrEqual(1);
    expect(result.metrics.expectedBeats).toBe(config.expectedBeats);
  });

  it('scores stronger characters higher and harder sessions lower', () => {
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

  it('simulates a session for every job skin and pacing', () => {
    const skins = [
      sampleInput({
        skin: { id: 'boot_camp_1960s', jobId: 'recruit', label: 'Boot camp', palette: '1960s' },
        attributes: { stamina: 17, resilience: 16, strength: 14 },
      }),
      sampleInput({
        skin: { id: 'fitness_class_2000s', jobId: 'fitness_instructor', label: 'Health club', palette: '2000s' },
        attributes: { stamina: 16, coordination: 15, fitness: 14 },
      }),
      sampleInput({ intensity: 'intense' }),
      sampleInput({ intensity: 'minimal', targetDurationSec: 30 }),
    ];
    for (const input of skins) {
      const result = autoResolve(input, seeded('skin'));
      expect(result.score).toBeGreaterThan(0);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
      expect(simulateTraining(0.8, input).stats.pushes).toBeGreaterThan(0);
    }
  });
});
