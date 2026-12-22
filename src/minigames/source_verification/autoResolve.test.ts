import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateSession } from './autoResolve';
import { createSourceConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('source verification auto-resolve', () => {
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
    const config = createSourceConfig(input);
    const summary = simulateSession(0.8, input);

    expect(result.metrics.filed).toBeGreaterThan(0);
    expect(result.metrics.filed).toBeLessThanOrEqual(config.expectedClaims);
    expect(result.metrics.verdictCorrect).toBeLessThanOrEqual(result.metrics.filed ?? 0);
    expect(result.metrics.sourceCorrect).toBeLessThanOrEqual(result.metrics.filed ?? 0);
    expect(result.metrics.evidence).toBeGreaterThan(0);
    expect(result.metrics.evidence).toBeLessThanOrEqual(1);
    expect(result.metrics.accuracy).toBeGreaterThanOrEqual(0);
    expect(result.metrics.accuracy).toBeLessThanOrEqual(1);
    expect(result.metrics.expectedClaims).toBe(config.expectedClaims);
    expect(result.metrics.claimSeconds).toBe(config.claimSeconds);
    expect(result.metrics.reviewMs).toBe(config.reviewMs);
    expect(summary.skinId).toBe('press');
  });

  it('scores stronger characters higher and harder desks lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) / seeds.length;

    const strong = average({
      attributes: { analytical: 19, memory: 19, stressTolerance: 19, resilience: 19, mathAptitude: 19 },
    });
    const weak = average({
      attributes: { analytical: 3, memory: 3, stressTolerance: 3, resilience: 3, mathAptitude: 3 },
    });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(strong).toBeGreaterThan(0.4);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates every job skin with its own attributes', () => {
    const inputs = [
      sampleInput({ skin: { id: 'police_records_1960s', jobId: 'police_clerk', label: 'Records clerk', palette: '1960s' } }),
      sampleInput({
        intensity: 'intense',
        skin: { id: 'archive_room_1970s', jobId: 'archivist', label: 'Archivist', palette: '1970s' },
      }),
      sampleInput({ skin: { id: 'audit_office_1980s', jobId: 'auditor', label: 'Auditor', palette: '1980s' } }),
      sampleInput({ skin: { id: 'compliance_desk_2020s', jobId: 'compliance_officer', label: 'Compliance officer', palette: '2020s' } }),
    ];
    for (const input of inputs) {
      const result = autoResolve(input, seeded('skin'));
      expect(result.score).toBeGreaterThan(0);
      expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    }
  });
});
