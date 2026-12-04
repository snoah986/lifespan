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

  it('reads the business context into its score and summary metrics', () => {
    const base = sampleInput({
      skin: { id: 'venture_deal_2010s', jobId: 'private_equity_scout', label: 'Private equity', palette: '2010s' },
    });
    const trusted = autoResolve(
      {
        ...base,
        context: {
          companyName: 'Camden Coffee Roasters',
          ticker: 'CDN',
          valuation: 900_000,
          revenue: 700_000,
          debt: 30_000,
          partnerTrust: 92,
          dueDiligence: ['the partner has opened the accounts'],
          marketRegime: 'stagnant',
        },
      },
      seeded('trusted'),
    );
    const levered = autoResolve(
      {
        ...base,
        context: {
          companyName: 'Harbour & Finch',
          valuation: 900_000,
          revenue: 200_000,
          debt: 700_000,
          partnerTrust: 12,
          dueDiligence: ['heavy leverage against the valuation', 'a soft quarter was booked as a one-off'],
          marketRegime: 'volatile',
        },
      },
      seeded('trusted'),
    );
    expect(trusted.score).toBeGreaterThan(levered.score);
    expect(trusted.metrics.leveragePct).toBeCloseTo(3.3, 1);
    expect(levered.metrics.leveragePct).toBeCloseTo(77.8, 1);
    expect(trusted.metrics.partnerTrust).toBe(92);
    expect(trusted.metrics.clueCount).toBe(1);
    expect(trusted.metrics.regime).toBe(4);
    expect(levered.metrics.regime).toBe(2);
    expect(trusted.metrics.valuation).toBeGreaterThan(0);
    expect(trusted.metrics.stakePct).toBeGreaterThan(0);
    expect(Number.isFinite(trusted.metrics.payout)).toBe(true);
    expect(levered.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });
});
