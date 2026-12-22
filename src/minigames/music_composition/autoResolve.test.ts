import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, simulateSession } from './autoResolve';
import {
  computeScore,
  createMusicConfig,
  createMusicState,
  SECTIONS_PER_TUNE,
} from './logic';
import { resolveMusicSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

describe('music composition auto-resolve', () => {
  it('is deterministic for a given seed, capped and schema valid', () => {
    const input = sampleInput();
    const first = autoResolve(input, seeded(11));
    const second = autoResolve(input, seeded(11));
    expect(first).toEqual(second);
    expect(first.autoResolved).toBe(true);
    expect(first.completed).toBe(true);
    expect(first.score).toBeGreaterThan(0);
    expect(first.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(() => MinigameResultSchema.parse(first)).not.toThrow();
    expect(first.sessionId).toBe(input.sessionId);
    expect(first.durationMs).toBe(0);
    expect(first.attributeGains).toEqual({});

    const config = createMusicConfig(input);
    expect(first.metrics.tunesCompleted).toBe(config.tuneCount);
    expect(first.metrics.sectionsPlaced).toBe(config.tuneCount * SECTIONS_PER_TUNE);
    expect(first.metrics.shapeScore).toBeGreaterThan(0);
    expect(first.metrics.fitScore).toBeGreaterThan(0);
    expect(first.metrics.score).toBeCloseTo(first.score, 3);
  });

  it('scores stronger characters higher and harder shifts lower', () => {
    const seeds = Array.from({ length: 25 }, (_, index) => index);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) / seeds.length;

    const strong = average({
      attributes: { coordination: 19, memory: 19, charisma: 19, creativity: 19, analytical: 19, resilience: 19 },
    });
    const weak = average({
      attributes: { coordination: 3, memory: 3, charisma: 3, creativity: 3, analytical: 3, resilience: 3 },
    });
    expect(strong).toBeGreaterThan(weak + 0.05);

    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal + 0.03);
  });

  it('simulates every skin and every pacing without escaping the cap', () => {
    const skinIds = [
      'dance_hall_1950s',
      'beat_group_1960s',
      'session_1970s',
      'synth_studio_1980s',
      'studio_demo_2000s',
      'bedroom_producer_2020s',
    ] as const;
    for (const skinId of skinIds) {
      const decade = /(19|20)\d{2}/.exec(skinId)?.[0] ?? '1950';
      for (const intensity of ['minimal', 'standard', 'intense'] as const) {
        const input = sampleInput({
          intensity,
          skin: { id: skinId, jobId: 'musician', label: 'Musician', palette: `${decade}s` },
        });
        const result = autoResolve(input, seeded(`${skinId}-${intensity}`));
        expect(result.score).toBeGreaterThan(0);
        expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
        expect(result.metrics.tunesPlanned).toBeGreaterThanOrEqual(1);
        expect(() => MinigameResultSchema.parse(result)).not.toThrow();
      }
    }
  });

  it('simulates a better session for higher ability with the same seed', () => {
    const input = sampleInput({ targetDurationSec: 30, intensity: 'minimal', difficulty: 0.45 });
    const run = (ability: number) => {
      const rng = seeded('sim');
      const state = createMusicState(createMusicConfig(input), resolveMusicSkin(input), rng);
      simulateSession(state, ability, rng);
      return computeScore(state);
    };
    const expert = run(1);
    const novice = run(0);
    expect(expert).toBeGreaterThan(novice + 0.2);
    expect(expert).toBeLessThanOrEqual(1);
    expect(novice).toBeGreaterThan(0);
  });
});
