import { describe, expect, it } from 'vitest';
import {
  FLASH_DEFAULT_MS,
  createFlash,
  flashActive,
  flashEnvelope,
  flashProgress,
  flashRise,
  streakGlow,
  tickFlash,
  timingBonus,
  timingGrade,
  timingLabel,
  triggerFlash,
} from './flash';

describe('shared flash feedback', () => {
  it('starts quiet and only reports active while a pulse is alive', () => {
    const flash = createFlash();
    expect(flash.kind).toBe('neutral');
    expect(flash.life).toBe(0);
    expect(flashActive(flash)).toBe(false);
    expect(flashEnvelope(flash)).toBe(0);
    expect(flashRise(flash)).toBe(0);

    triggerFlash(flash, 'good');
    expect(flashActive(flash)).toBe(true);
    expect(flash.life).toBe(FLASH_DEFAULT_MS);
    tickFlash(flash, FLASH_DEFAULT_MS);
    expect(flashActive(flash)).toBe(false);
    expect(flashProgress(flash)).toBe(1);
    expect(flashEnvelope(flash)).toBe(0);
  });

  it('retriggers, clamps and never rewinds', () => {
    const flash = createFlash();
    triggerFlash(flash, 'bad', 400);
    expect(flash.kind).toBe('bad');
    tickFlash(flash, 200);
    expect(flashProgress(flash)).toBeCloseTo(0.5, 5);
    triggerFlash(flash, 'good', 1000);
    expect(flash.life).toBe(1000);
    expect(flashProgress(flash)).toBe(0);
    tickFlash(flash, Number.NaN);
    expect(flashProgress(flash)).toBe(0);
    tickFlash(flash, -50);
    expect(flashProgress(flash)).toBe(0);
    tickFlash(flash, 5000);
    expect(flash.life).toBe(0);
    expect(flashProgress(flash)).toBe(1);
  });

  it('holds the envelope at full for the first beats, then fades and pops in the middle', () => {
    const flash = createFlash();
    triggerFlash(flash, 'good', 1000);
    expect(flashEnvelope(flash)).toBe(1);
    tickFlash(flash, 140);
    expect(flashEnvelope(flash)).toBe(1);
    tickFlash(flash, 360);
    expect(flashEnvelope(flash)).toBeLessThan(1);
    const peak = createFlash();
    triggerFlash(peak, 'good', 1000);
    tickFlash(peak, 500);
    expect(flashRise(peak)).toBeCloseTo(1, 5);
    tickFlash(peak, 490);
    expect(flashRise(peak)).toBeLessThan(0.1);
  });

  it('glows only once a streak is worth showing and stays bounded', () => {
    expect(streakGlow(0, 0)).toBe(0);
    expect(streakGlow(1, 500)).toBe(0);
    for (const streak of [2, 4, 7, 12]) {
      for (const elapsed of [0, 250, 900, 5000]) {
        const glow = streakGlow(streak, elapsed);
        expect(glow).toBeGreaterThanOrEqual(0);
        expect(glow).toBeLessThanOrEqual(1);
      }
    }
    const warm = Math.max(...[0, 300, 600, 900].map((t) => streakGlow(2, t)));
    const blazing = Math.max(...[0, 300, 600, 900].map((t) => streakGlow(9, t)));
    expect(blazing).toBeGreaterThan(warm);
    expect(streakGlow(9, Number.NaN)).toBeGreaterThanOrEqual(0);
  });

  it('grades timing into four readable bands', () => {
    expect(timingGrade(1)).toBe('perfect');
    expect(timingGrade(0.72)).toBe('perfect');
    expect(timingGrade(0.71)).toBe('clean');
    expect(timingGrade(0.4)).toBe('clean');
    expect(timingGrade(0.39)).toBe('late');
    expect(timingGrade(0.01)).toBe('late');
    expect(timingGrade(0)).toBe('closed');
    expect(timingGrade(Number.NaN)).toBe('closed');
    expect(timingGrade(9)).toBe('perfect');

    expect(timingBonus('perfect')).toBe(2);
    expect(timingBonus('clean')).toBe(1);
    expect(timingBonus('late')).toBe(0);
    expect(timingBonus('closed')).toBe(0);

    expect(timingLabel('perfect')).toBe('PERFECT');
    expect(timingLabel('clean')).toBe('CLEAN');
    expect(timingLabel('late')).toBe('LATE');
    expect(timingLabel('closed')).toBe('MISSED');
  });
});
