import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import legalArgument from './index';
import { simulateArgument } from './autoResolve';
import { LEGAL_SKIN_LIST, resolveLegalSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

describe('legal argument auto-resolve', () => {
  it('is deterministic, schema-valid and capped for every skin and pacing', () => {
    for (const skin of LEGAL_SKIN_LIST) {
      for (const intensity of ['minimal', 'standard', 'intense'] as const) {
        for (const targetDurationSec of [30, 75, 150]) {
          const input = sampleInput({
            intensity,
            targetDurationSec,
            skin: { id: skin.id, jobId: skin.jobId, label: skin.jobLabel, palette: skin.paletteKey },
          });
          const seed = `auto-${skin.id}-${intensity}-${targetDurationSec}`;
          const first = legalArgument.autoResolve(input, seeded(seed));
          const second = legalArgument.autoResolve(input, seeded(seed));

          expect(first).toEqual(second);
          expect(() => MinigameResultSchema.parse(first)).not.toThrow();
          expect(first.autoResolved).toBe(true);
          expect(first.completed).toBe(true);
          expect(first.durationMs).toBe(0);
          expect(first.attributeGains).toEqual({});
          expect(first.sessionId).toBe(input.sessionId);
          expect(first.score).toBeGreaterThanOrEqual(0);
          expect(first.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
          expect(first.metrics.roundsPlanned).toBeGreaterThanOrEqual(2);
          expect(first.metrics.roundsPlanned).toBeLessThanOrEqual(skin.challenges.length);
          expect(first.metrics.missed).toBe(0);
        }
      }
    }
  });

  it('rewards higher visible attributes with the same seed', () => {
    const low = sampleInput({ attributes: { analytical: 3, publicSpeaking: 3, languageAptitude: 3 } });
    const high = sampleInput({ attributes: { analytical: 18, publicSpeaking: 18, languageAptitude: 18 } });
    const lowResult = legalArgument.autoResolve(low, seeded('compare'));
    const highResult = legalArgument.autoResolve(high, seeded('compare'));
    expect(highResult.score).toBeGreaterThanOrEqual(lowResult.score);
    expect(lowResult.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(highResult.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });

  it('simulates fewer matched pairs as ability falls', () => {
    const input = sampleInput({ targetDurationSec: 150 });
    const skin = resolveLegalSkin(input);
    const weak = simulateArgument(0.1, input, skin);
    const strong = simulateArgument(0.7, input, skin);
    expect(strong.stats.bothMatched).toBeGreaterThanOrEqual(weak.stats.bothMatched);
    expect(strong.qualitySum).toBeGreaterThan(weak.qualitySum);
    expect(strong.stats.answered).toBe(strong.config.plannedRounds);
    expect(strong.stats.bothMatched + strong.stats.lawMatched).toBeGreaterThanOrEqual(0);
    expect(strong.elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it('keeps the stat-based result at or below a strong played session', () => {
    const input = sampleInput({
      targetDurationSec: 75,
      attributes: { analytical: 20, publicSpeaking: 20, languageAptitude: 20 },
      mastery: 20,
      difficulty: 0,
    });
    const result = legalArgument.autoResolve(input, seeded('cap-check'));
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
    expect(AUTO_RESOLVE_SCORE_CAP).toBe(0.7);
  });
});
