import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import { autoResolve } from './autoResolve';
import { MARKET_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

const INTENSITIES = ['minimal', 'standard', 'intense'] as const;
const DURATIONS = [30, 75, 150] as const;

describe('market terminal auto-resolve', () => {
  it('is deterministic, valid and capped for every skin, pacing and duration', () => {
    for (const skin of Object.values(MARKET_SKINS)) {
      for (const intensity of INTENSITIES) {
        for (const targetDurationSec of DURATIONS) {
          for (const difficulty of [0, 0.5, 1]) {
            const input = sampleInput({
              intensity,
              difficulty,
              targetDurationSec,
              skin: { id: skin.id, jobId: skin.assets[0]!.id, label: skin.role, palette: '1980s' },
            });
            const seed = `auto-${skin.id}-${intensity}-${targetDurationSec}-${difficulty}`;
            const first = autoResolve(input, seeded(seed));
            const second = autoResolve(input, seeded(seed));
            expect(first).toEqual(second);
            expect(() => MinigameResultSchema.parse(first)).not.toThrow();
            expect(first.autoResolved).toBe(true);
            expect(first.completed).toBe(true);
            expect(first.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
            expect(first.score).toBeGreaterThanOrEqual(0);
            expect(first.sessionId).toBe(input.sessionId);
            expect(first.durationMs).toBe(0);
            expect(first.attributeGains).toEqual({});
            expect(first.metrics.sessionSeconds).toBe(targetDurationSec);
            expect(first.incidents.every((incident) => /^[a-z][a-z0-9_]*$/.test(incident))).toBe(true);
          }
        }
      }
    }
  });
});
