import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateRouteShift } from './autoResolve';
import { createRouteConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('route optimiser auto-resolve', () => {
  it('is deterministic for a given seed and capped', () => {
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

  it('reports a plausible shift in its metrics', () => {
    const input = sampleInput({ intensity: 'intense', targetDurationSec: 150, difficulty: 0.55 });
    const config = createRouteConfig(input);
    const sim = simulateRouteShift(0.55, input, seeded(4));

    expect(sim.metrics.jobs).toBe(config.jobCount);
    expect(sim.metrics.delivered!).toBeLessThanOrEqual(sim.metrics.jobs!);
    expect(sim.metrics.fuelLeft!).toBeLessThanOrEqual(sim.metrics.fuelStart!);
    expect(sim.metrics.moves).toBeGreaterThan(0);
    expect(sim.metrics.elapsedSeconds).toBeLessThanOrEqual(config.sessionSeconds);
    expect(sim.score).toBeGreaterThanOrEqual(0);
    expect(sim.score).toBeLessThanOrEqual(1);
  });

  it('scores stronger characters higher', () => {
    const seeds = Array.from({ length: 20 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) /
      seeds.length;
    const strong = average({ attributes: { coordination: 19, stressTolerance: 19, charisma: 18 } });
    const weak = average({ attributes: { coordination: 4, stressTolerance: 4, charisma: 4 } });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });

  it('uses the resolved desk and delivers urgent work first', () => {
    const input = sampleInput({
      intensity: 'intense',
      difficulty: 0.6,
      skin: { id: 'ambulance_control_1950s', jobId: 'paramedic', label: 'Paramedic', palette: '1950s' },
    });
    const sim = simulateRouteShift(0.4, input, seeded(9));
    expect(sim.state.skin.id).toBe('emergency');
    const delivered = sim.state.jobs.filter((job) => job.status === 'delivered');
    const urgentDelivered = delivered.filter((job) => job.priority === 'urgent').length;
    expect(urgentDelivered).toBe(Math.min(delivered.length, sim.state.jobs.filter((job) => job.priority === 'urgent').length));
  });
});
