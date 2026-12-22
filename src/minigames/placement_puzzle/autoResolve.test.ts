import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateSession } from './autoResolve';
import { createPlacementConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('placement puzzle auto-resolve', () => {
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
    const config = createPlacementConfig(input);
    const summary = simulateSession(0.8, input);

    expect(result.metrics.loadsSealed).toBe(config.loadsTotal);
    expect(result.metrics.loadsTotal).toBe(config.loadsTotal);
    expect(result.metrics.targetsMet).toBeLessThanOrEqual(config.loadsTotal);
    expect(result.metrics.valueRate).toBeGreaterThan(0);
    expect(result.metrics.valueRate).toBeLessThanOrEqual(1);
    expect(result.metrics.fillRate).toBeGreaterThan(0);
    expect(result.metrics.fillRate).toBeLessThanOrEqual(1);
    expect(result.metrics.piecesPlaced).toBeGreaterThan(0);
    expect(result.metrics.loadMs).toBe(config.loadMs);
    expect(summary.skinId).toBe('loading');
  });

  it('scores stronger characters higher and harder work lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) / seeds.length;

    const strong = average({ attributes: { coordination: 19, resilience: 19, analytical: 19 } });
    const weak = average({ attributes: { coordination: 3, resilience: 3, analytical: 3 } });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates every job skin with its own attributes', () => {
    const inputs = [
      sampleInput({ skin: { id: 'shop_window_1960s', jobId: 'window_dresser', label: 'Window dresser', palette: '1960s' } }),
      sampleInput({
        intensity: 'intense',
        skin: { id: 'composing_room_1970s', jobId: 'typesetter', label: 'Typesetter', palette: '1970s' },
      }),
      sampleInput({ skin: { id: 'circuit_board_1980s', jobId: 'electronics_assembler', label: 'Assembler', palette: '1980s' } }),
    ];
    for (const input of inputs) {
      const result = autoResolve(input, seeded('skin'));
      expect(result.score).toBeGreaterThan(0);
      expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    }
  });
});
