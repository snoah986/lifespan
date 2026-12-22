import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateSession } from './autoResolve';
import { createCodeConfig } from './logic';
import { sampleInput, seeded } from './testFixtures';

describe('code puzzle auto-resolve', () => {
  it('is deterministic for a given seed and capped below manual play', () => {
    const input = sampleInput();
    const a = autoResolve(input, seeded(11));
    const b = autoResolve(input, seeded(11));
    expect(a).toEqual(b);
    expect(a.autoResolved).toBe(true);
    expect(a.completed).toBe(true);
    expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(a.durationMs).toBe(0);
    expect(a.attributeGains).toEqual({});
    expect(() => MinigameResultSchema.parse(a)).not.toThrow();
    expect(a.sessionId).toBe(input.sessionId);
  });

  it('tells the same story in metrics as in score', () => {
    const input = sampleInput({ difficulty: 0.55, attributes: { analytical: 16, memory: 15, resilience: 14 } });
    const result = autoResolve(input, seeded(3));
    const config = createCodeConfig(input);
    const expected = config.expectedPuzzles;

    const solved = result.metrics.puzzlesSolved ?? 0;
    expect(result.metrics.expectedPuzzles).toBe(expected);
    expect(solved).toBeGreaterThan(0);
    expect(solved).toBeLessThanOrEqual(expected);
    expect(result.metrics.testRuns ?? 0).toBeGreaterThanOrEqual(solved);
    expect(result.metrics.accuracy ?? 0).toBeGreaterThan(0);
    expect(result.metrics.accuracy ?? 0).toBeLessThanOrEqual(1);
    expect(result.metrics.pace ?? 0).toBeGreaterThanOrEqual(0);
    expect(result.metrics.pace ?? 0).toBeLessThanOrEqual(1);
    expect(result.metrics.sessionSeconds ?? 0).toBeGreaterThan(0);
    expect(result.metrics.sessionSeconds ?? 0).toBeLessThanOrEqual(config.sessionSeconds);
    expect(result.metrics.linesMin).toBe(config.minLines);
    expect(result.metrics.linesMax).toBe(config.maxLines);
    expect(result.metrics.linesMoved ?? 0).toBeGreaterThanOrEqual(0);
  });

  it('scores stronger characters higher and harder problems lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) /
      seeds.length;

    const strong = average({ attributes: { analytical: 19, memory: 19, resilience: 19 } });
    const weak = average({ attributes: { analytical: 3, memory: 3, resilience: 3 } });
    expect(strong).toBeGreaterThan(weak);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates a session for every job skin', () => {
    const cases = [
      ['punch_room_1950s', 'key_punch_operator', 'Card punch operator', '1950s', 1958],
      ['mainframe_terminal_1960s', 'computer_operator', 'Mainframe operator', '1960s', 1966],
      ['micro_desk_1980s', 'programmer', 'Home computer programmer', '1980s', 1984],
      ['office_pc_1990s', 'it_support', 'Office IT support', '1990s', 1996],
      ['web_studio_2000s', 'web_developer', 'Web developer', '2000s', 2003],
      ['laptop_2020s', 'software_engineer', 'Software engineer', '2020s', 2023],
    ] as const;

    for (const [id, jobId, label, palette, year] of cases) {
      const input = sampleInput({
        skin: { id, jobId, label, palette },
        year,
        attributes: { analytical: 17, memory: 16, resilience: 14, mathAptitude: 15 },
      });
      const result = autoResolve(input, seeded(`skin-${id}`));
      expect(result.score, id).toBeGreaterThan(0);
      expect(() => MinigameResultSchema.parse(result)).not.toThrow();
      expect(simulateSession(0.8, input).stats.solved, id).toBeGreaterThan(0);
      expect(simulateSession(0.8, input).stats.solved).toBeLessThanOrEqual(input.targetDurationSec);
    }
  });
});
