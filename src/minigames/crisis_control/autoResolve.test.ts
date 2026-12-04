import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateCrisis } from './autoResolve';
import { sampleInput, seeded } from './testFixtures';

describe('crisis control auto-resolve', () => {
  it('is deterministic for a seed and never exceeds the cap', () => {
    const input = sampleInput();
    const a = autoResolve(input, seeded(11));
    const b = autoResolve(input, seeded(11));
    expect(a).toEqual(b);
    expect(a.autoResolved).toBe(true);
    expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(a.score).toBeGreaterThanOrEqual(0);
    expect(a.attributeGains).toEqual({});
    expect(MinigameResultSchema.safeParse(a).success).toBe(true);
    expect(a.durationMs).toBe(0);
  });

  it('reports a plausible shift in its metrics', () => {
    const input = sampleInput({ intensity: 'intense', targetDurationSec: 150, difficulty: 0.6 });
    const sim = simulateCrisis(0.55, input, seeded(4));

    expect(sim.metrics.spawned!).toBeGreaterThan(0);
    expect(sim.metrics.contained!).toBeGreaterThanOrEqual(0);
    expect(sim.metrics.contained!).toBeLessThanOrEqual(sim.metrics.spawned!);
    expect(sim.metrics.breaches!).toBeGreaterThanOrEqual(0);
    expect(sim.metrics.exposure!).toBeGreaterThanOrEqual(0);
    expect(sim.metrics.exposure!).toBeLessThanOrEqual(100);
    expect(sim.metrics.elapsedSeconds!).toBeLessThanOrEqual(sim.metrics.sessionSeconds!);
    expect([0, 1]).toContain(sim.metrics.held);
    expect(sim.state.finished).toBe(true);
    expect(sim.incidents.length).toBeGreaterThan(0);
    expect(sim.score).toBeGreaterThanOrEqual(0);
    expect(sim.score).toBeLessThanOrEqual(1);
  });

  it('scores stronger characters higher', () => {
    const seeds = Array.from({ length: 20 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) /
      seeds.length;
    const strong = average({
      attributes: { coordination: 19, stressTolerance: 19, charisma: 19, analytical: 19, resilience: 18 },
    });
    const weak = average({
      attributes: { coordination: 3, stressTolerance: 3, charisma: 3, analytical: 3, resilience: 3 },
    });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(weak).toBeGreaterThanOrEqual(0);
  });

  it('breaks the room for an unskilled hand on a brutal board', () => {
    const input = sampleInput({ difficulty: 1, intensity: 'intense', targetDurationSec: 150 });
    const sim = simulateCrisis(0, input, seeded(3));
    expect(sim.metrics.held).toBe(0);
    expect(sim.metrics.exposure).toBe(100);
    expect(sim.incidents).toContain('exposure_overflow');
    expect(sim.score).toBeLessThan(0.5);
  });

  it('uses the resolved room', () => {
    const input = sampleInput({
      skin: { id: 'fame_1960s', jobId: 'actor', label: 'Actor', palette: '1960s' },
    });
    const sim = simulateCrisis(0.5, input, seeded(9));
    expect(sim.state.skin.id).toBe('fame');
    expect(sim.state.incidents.every((incident) => incident.label.length > 0)).toBe(true);
  });
});
