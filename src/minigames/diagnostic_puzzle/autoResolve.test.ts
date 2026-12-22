import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateShift } from './autoResolve';
import { createDiagnosticConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('diagnostic puzzle auto-resolve', () => {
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
    const config = createDiagnosticConfig(input);
    const summary = simulateShift(0.8, input);

    expect(result.metrics.casesSolved).toBeGreaterThan(0);
    expect(result.metrics.casesWrong).toBeGreaterThanOrEqual(0);
    expect(result.metrics.casesClosed).toBeLessThanOrEqual(config.expectedCases);
    expect(result.metrics.testsRun).toBeGreaterThanOrEqual(result.metrics.casesClosed ?? 0);
    expect(result.metrics.timing).toBeGreaterThanOrEqual(0);
    expect(result.metrics.timing).toBeLessThanOrEqual(1);
    expect(result.metrics.accuracy).toBeGreaterThan(0);
    expect(result.metrics.accuracy).toBeLessThanOrEqual(1);
    expect(result.metrics.care).toBeGreaterThan(0);
    expect(result.metrics.expectedCases).toBe(config.expectedCases);
    expect(summary.skinId).toBe('garage');
  });

  it('scores stronger characters higher and harder work lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) / seeds.length;

    const strong = average({ attributes: { analytical: 19, memory: 19, coordination: 19 } });
    const weak = average({ attributes: { analytical: 3, memory: 3, coordination: 3 } });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates every job skin with its own attributes', () => {
    const inputs = [
      sampleInput({ skin: { id: 'clinic_room_1970s', jobId: 'doctor', label: 'House doctor', palette: '1970s' } }),
      sampleInput({
        intensity: 'intense',
        skin: { id: 'helpdesk_1990s', jobId: 'it_technician', label: 'IT technician', palette: '1990s' },
      }),
      sampleInput({ skin: { id: 'radio_shop_1960s', jobId: 'radio_repairer', label: 'Radio repairer', palette: '1960s' } }),
    ];
    for (const input of inputs) {
      const result = autoResolve(input, seeded('skin'));
      expect(result.score).toBeGreaterThan(0);
      expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    }
  });
});
