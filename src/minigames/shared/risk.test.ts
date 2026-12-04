import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import {
  awardStreak,
  breakStreak,
  createRiskTrack,
  decayMomentum,
  momentumMultiplier,
  resolveGamble,
  riskIncidents,
  riskLabel,
  riskMetrics,
  riskTier,
} from './risk';

function stream(value: number): RandomStream {
  return { name: 'stub', next: () => value } as unknown as RandomStream;
}

describe('shared risk loop', () => {
  it('steps through the tiers as the streak grows', () => {
    const track = createRiskTrack();
    expect(riskTier(track)).toBe('cold');
    expect(riskLabel(track)).toBe('COLD ×0');
    awardStreak(track);
    expect(riskTier(track)).toBe('cold');
    awardStreak(track);
    expect(riskTier(track)).toBe('warm');
    awardStreak(track);
    awardStreak(track);
    expect(riskTier(track)).toBe('hot');
    for (let i = 0; i < 3; i += 1) awardStreak(track);
    expect(riskTier(track)).toBe('blazing');
    expect(track.bestStreak).toBe(7);
    expect(riskLabel(track)).toBe('BLAZING ×7');
  });

  it('breaks streaks and cools momentum without going negative', () => {
    const track = createRiskTrack();
    for (let i = 0; i < 5; i += 1) awardStreak(track);
    const hot = momentumMultiplier(track);
    breakStreak(track, 2);
    expect(track.streak).toBe(0);
    expect(track.bestStreak).toBe(5);
    expect(momentumMultiplier(track)).toBeLessThan(hot);
    expect(momentumMultiplier(track)).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 20; i += 1) decayMomentum(track, 0.2);
    expect(track.momentum).toBe(0);
    expect(momentumMultiplier(track)).toBe(1);
  });

  it('resolves gambles deterministically inside the safety band', () => {
    const track = createRiskTrack();
    for (let i = 0; i < 6; i += 1) awardStreak(track);
    const win = resolveGamble(track, stream(0), 0.5, { floor: 0.2, ceiling: 0.78 });
    expect(win.win).toBe(true);
    expect(win.multiplier).toBeGreaterThan(1);
    expect(win.chance).toBeGreaterThanOrEqual(0.2);
    expect(win.chance).toBeLessThanOrEqual(0.78);

    const repeatTrack = createRiskTrack();
    for (let i = 0; i < 6; i += 1) awardStreak(repeatTrack);
    expect(resolveGamble(repeatTrack, stream(0), 0.5)).toEqual(win);

    const loss = resolveGamble(createRiskTrack(), stream(0.99), 0.5);
    expect(loss.win).toBe(false);
    expect(loss.multiplier).toBe(1);

    // A gamble is never a certainty, even with a huge base chance.
    const capped = resolveGamble(createRiskTrack(), stream(0), 0.99, { ceiling: 0.6 });
    expect(capped.chance).toBeLessThanOrEqual(0.6);
  });

  it('reports numeric metrics and snake_case incidents', () => {
    const track = createRiskTrack();
    resolveGamble(track, stream(0), 0.5);
    resolveGamble(track, stream(0.99), 0.5);
    const metrics = riskMetrics(track);
    expect(metrics.gambles).toBe(2);
    expect(metrics.gambleWins).toBe(1);
    expect(metrics.gambleLosses).toBe(1);
    expect(metrics.gambleRate).toBe(0.5);
    expect(metrics.tier).toBeGreaterThanOrEqual(0);
    const incidents = riskIncidents(track);
    expect(incidents).toContain('gamble_landed');
    expect(incidents).toContain('gamble_missed');
    for (const incident of incidents) expect(incident).toMatch(/^[a-z][a-z0-9_]*$/);

    const reckless = createRiskTrack();
    for (let i = 0; i < 3; i += 1) resolveGamble(reckless, stream(0.99), 0.5);
    expect(riskIncidents(reckless)).toContain('reckless');
    expect(riskMetrics(createRiskTrack()).gambleRate).toBe(0);
  });
});
