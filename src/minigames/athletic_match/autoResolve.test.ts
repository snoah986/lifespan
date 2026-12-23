import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve, fallbackAuto } from './autoResolve';
import { chooseScene, createSceneContext } from './logic';
import { Camera, SoundBoard } from '../kit';
import { resolveAthleticSkin } from './skins';
import { SPORT_IDS, sampleInput, seeded, sportInput } from './testFixtures';

describe('match play auto-resolve', () => {
  it('is deterministic for a seed and always capped below manual play', () => {
    const input = sampleInput();
    const a = autoResolve(input, seeded(11));
    const b = autoResolve(input, seeded(11));
    expect(a).toEqual(b);
    expect(a.autoResolved).toBe(true);
    expect(a.completed).toBe(true);
    expect(a.durationMs).toBe(0);
    expect(a.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(a.attributeGains).toEqual({});
    expect(() => MinigameResultSchema.parse(a)).not.toThrow();
    expect(a.sessionId).toBe(input.sessionId);
  });

  it('reports each sport with its own metrics', () => {
    const boxing = autoResolve(sportInput('boxing'), seeded(1));
    expect(boxing.metrics.rounds).toBeGreaterThan(0);
    expect(() => MinigameResultSchema.parse(boxing)).not.toThrow();

    const athletics = autoResolve(sportInput('athletics', { params: { event: 'long_jump' } }), seeded(2));
    expect(typeof athletics.metrics.mark).toBe('number');
    expect(athletics.metrics.place).toBeGreaterThanOrEqual(1);

    for (const team of ['rugby_union', 'basketball', 'handball'] as const) {
      const result = autoResolve(sportInput(team), seeded(3));
      expect(result.metrics.chances).toBeGreaterThan(0);
      expect(result.metrics.scored).toBeGreaterThanOrEqual(0);
      expect(result.metrics.scored).toBeLessThanOrEqual(result.metrics.chances ?? 0);
    }
  });

  it('scores stronger characters higher and harder events lower', () => {
    const seeds = Array.from({ length: 25 }, (_, i) => i);
    const average = (overrides: Parameters<typeof sampleInput>[0]) =>
      seeds.reduce((total, seed) => total + autoResolve(sampleInput(overrides), seeded(seed)).score, 0) / seeds.length;
    const strong = average({ attributes: { fitness: 19, stamina: 19, coordination: 19 } });
    const weak = average({ attributes: { fitness: 3, stamina: 3, coordination: 3 } });
    expect(strong).toBeGreaterThan(weak);
    expect(strong).toBeGreaterThan(0);
    expect(weak).toBeLessThan(strong);
    const gentle = average({ difficulty: 0.1 });
    const brutal = average({ difficulty: 0.95 });
    expect(gentle).toBeGreaterThan(brutal);
  });

  it('simulates every skin, sport, pacing and length', () => {
    for (const sportId of SPORT_IDS) {
      for (const intensity of ['minimal', 'standard', 'intense'] as const) {
        for (const sport of sportId === 'boxing' ? ['boxing_ring_1960s', 'boxing_night_2020s'] : ['sprint_track_1950s', 'sprint_meet_2000s']) {
          const input = sampleInput({
            intensity,
            targetDurationSec: intensity === 'minimal' ? 30 : intensity === 'standard' ? 75 : 150,
            skin: { id: sport, jobId: sport.includes('boxing') ? 'boxer' : 'athlete', label: 'Event', palette: sport.includes('1950') ? '1950s' : sport.includes('1960') ? '1960s' : sport.includes('2000') ? '2000s' : '2020s' },
            params: { sportId, form: 70, event: '100m' },
          });
          const result = autoResolve(input, seeded(`all-${sportId}-${intensity}-${sport}`));
          expect(() => MinigameResultSchema.parse(result)).not.toThrow();
          expect(result.score).toBeGreaterThanOrEqual(0);
          expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
          expect(Object.keys(result.metrics).length).toBeGreaterThan(0);
          expect(result.incidents).not.toContain('match_injury');
        }
      }
    }
  });

  it('falls back cleanly when a scene has no auto simulation', () => {
    const input = sportInput('athletics');
    const skin = resolveAthleticSkin(input);
    const context = createSceneContext(input, skin, chooseScene('athletics'), new SoundBoard({ headless: true }), new Camera(), seeded(4));
    const athletics = fallbackAuto(context, 0.55);
    expect(athletics.metrics.mark).toBeDefined();
    expect(athletics.metrics.place).toBeGreaterThanOrEqual(1);
    expect(athletics.score).toBeCloseTo(0.55, 6);

    const boxingInput = sportInput('boxing');
    const boxingContext = createSceneContext(boxingInput, resolveAthleticSkin(boxingInput), 'boxing', new SoundBoard({ headless: true }), new Camera(), seeded(4));
    expect(fallbackAuto(boxingContext, 0.5).metrics.rounds).toBeGreaterThan(0);

    const teamInput = sportInput('handball');
    const teamContext = createSceneContext(teamInput, resolveAthleticSkin(teamInput), 'team', new SoundBoard({ headless: true }), new Camera(), seeded(4));
    const team = fallbackAuto(teamContext, 0.5);
    expect(team.metrics.scored).toBeGreaterThanOrEqual(0);
    expect(team.metrics.chances).toBeGreaterThan(0);
  });
});
