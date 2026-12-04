import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateEvidenceSession } from './autoResolve';
import { createEvidenceConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('evidence builder auto-resolve', () => {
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

  it('tells the case story in metrics', () => {
    const input = sampleInput({ intensity: 'intense', targetDurationSec: 150, difficulty: 0.6 });
    const config = createEvidenceConfig(input);
    const result = autoResolve(input, seeded(4));

    expect(result.metrics.casesOffered).toBe(config.caseCount);
    expect(result.metrics.casesFiled).toBe(config.caseCount);
    expect(result.metrics.contradictionsExpected).toBe(config.caseCount * config.contradictions);
    expect(result.metrics.contradictionsFound ?? 0).toBeLessThanOrEqual(
      result.metrics.contradictionsExpected ?? 0,
    );
    expect(result.metrics.evidenceMarked ?? 0).toBeGreaterThanOrEqual(0);
    expect(result.metrics.evidenceMarked ?? 0).toBeLessThanOrEqual(config.caseCount * config.evidenceCount);
  });

  it('scores stronger characters higher', () => {
    const seeds = Array.from({ length: 20 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) /
      seeds.length;
    const strong = average({ attributes: { analytical: 19, memory: 19, languageAptitude: 18 } });
    const weak = average({ attributes: { analytical: 4, memory: 4, languageAptitude: 4 } });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });

  it('uses the resolved desk and keeps simulated case scores in bounds', () => {
    const input = sampleInput({
      skin: { id: 'police_caseboard_1950s', jobId: 'detective', label: 'Detective', palette: '1950s' },
    });
    const sim = simulateEvidenceSession(0.6, input, seeded(9));
    expect(sim.skinId).toBe('detective');
    expect(sim.records).toHaveLength(sim.config.caseCount);
    for (const record of sim.records) {
      expect(record.caseScore).toBeGreaterThanOrEqual(0);
      expect(record.caseScore).toBeLessThanOrEqual(1);
      expect(record.markedTrue).toBeLessThanOrEqual(record.totalEvidence);
    }
  });
});
