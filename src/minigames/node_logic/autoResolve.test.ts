import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateSession } from './autoResolve';
import { createNodeConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('node logic auto-resolve', () => {
  it('is deterministic for a given seed and capped below manual play', () => {
    const input = sampleInput();
    const a = autoResolve(input, seeded(11));
    const b = autoResolve(input, seeded(11));
    expect(a).toEqual(b);
    expect(a.autoResolved).toBe(true);
    expect(a.completed).toBe(true);
    expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(a.score).toBeGreaterThanOrEqual(0);
    expect(() => MinigameResultSchema.parse(a)).not.toThrow();
    expect(a.sessionId).toBe(input.sessionId);
    expect(a.durationMs).toBe(0);
    expect(a.attributeGains).toEqual({});
  });

  it('tells the same story in metrics as in score', () => {
    const input = sampleInput({
      difficulty: 0.55,
      attributes: { analytical: 16, coordination: 15, resilience: 14 },
    });
    const result = autoResolve(input, seeded(3));
    const config = createNodeConfig(input);

    expect(result.metrics.boardsExpected).toBe(config.expectedBoards);
    expect(result.metrics.boardsSolved).toBeGreaterThanOrEqual(0);
    expect(result.metrics.boardsSolved).toBeLessThanOrEqual(config.expectedBoards);
    expect(result.metrics.overloads).toBeGreaterThanOrEqual(0);
    expect(result.metrics.loopsRefused).toBeGreaterThanOrEqual(0);
    expect(result.metrics.currentLoadsFed).toBeGreaterThanOrEqual(0);
    expect(result.metrics.currentLoadsFed).toBeLessThanOrEqual(1);
    expect(result.metrics.accuracy).toBeGreaterThanOrEqual(0);
    expect(result.metrics.accuracy).toBeLessThanOrEqual(1);
    expect(result.metrics.parMs).toBe(config.parMs);
    expect(result.metrics.sessionSeconds).toBeGreaterThan(0);
    expect(result.metrics.sessionSeconds).toBeLessThanOrEqual(config.sessionSeconds);
    if ((result.metrics.boardsSolved ?? 0) > 0) {
      expect(result.metrics.averageBoardMs).toBeGreaterThan(0);
    }
    expect(result.masteryGain).toBeGreaterThanOrEqual(0.2);
    expect(result.masteryGain).toBeLessThanOrEqual(0.6);

    const sharp = simulateSession(0.85, input);
    const rusty = simulateSession(0.25, input);
    expect(sharp.solved).toBeGreaterThanOrEqual(rusty.solved);
    expect(sharp.stats.boardTimes.length).toBeLessThanOrEqual(config.expectedBoards);
    for (const time of sharp.stats.boardTimes) expect(time).toBeGreaterThan(0);
  });

  it('scores stronger characters higher and harder boards lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) /
      seeds.length;

    const strong = average({ attributes: { analytical: 19, coordination: 19, resilience: 19 } });
    const weak = average({ attributes: { analytical: 3, coordination: 3, resilience: 3 } });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);

    const casual = average({ intensity: 'minimal', targetDurationSec: 30 });
    const intense = average({ intensity: 'intense', targetDurationSec: 150 });
    expect(casual).toBeGreaterThan(0);
    expect(intense).toBeGreaterThan(0);
  });

  it('simulates a session for every job skin', () => {
    const skins = [
      { id: 'electrician_workshop_1950s', jobId: 'electrician', label: 'Electrician', palette: '1950s', year: 1953 },
      { id: 'theatre_electrics_1960s', jobId: 'theatre_electrician', label: 'Theatre electrician', palette: '1960s', year: 1966 },
      { id: 'substation_engineer_1970s', jobId: 'power_engineer', label: 'Power engineer', palette: '1970s', year: 1974 },
      { id: 'mill_maintenance_1980s', jobId: 'maintenance_electrician', label: 'Maintenance electrician', palette: '1980s', year: 1986 },
      { id: 'site_electrician_2000s', jobId: 'site_electrician', label: 'Site electrician', palette: '2000s', year: 2004 },
      { id: 'server_floor_2020s', jobId: 'data_centre_engineer', label: 'Data centre engineer', palette: '2020s', year: 2024 },
    ];
    for (const entry of skins) {
      const input = sampleInput({
        skin: { id: entry.id, jobId: entry.jobId, label: entry.label, palette: entry.palette },
        year: entry.year,
        intensity: 'intense',
        targetDurationSec: 150,
      });
      const result = autoResolve(input, seeded(`skin-${entry.id}`));
      expect(result.score).toBeGreaterThan(0);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
      expect(simulateSession(0.8, input).stats.solved).toBeGreaterThan(0);
    }
  });
});
