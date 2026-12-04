import { describe, expect, it } from 'vitest';
import { courtHeaderColumns } from '../courtroom_trial/game';
import { heistHeaderColumns } from '../heist_ops/game';
import { interrogationHeaderColumns } from '../interrogation_vetting/game';
import { liveHeaderColumns } from '../live_performance/game';
import { marketHeaderColumns } from '../market_terminal/game';
import { fitChars, splitHudColumns, tagLine } from './hud';

const WIDTHS = [360, 420, 520, 760, 1024, 1440, 1920, 3840] as const;

/** Simulated canvas advance for the smallest mono/sans sizes the layouts use. */
const CHAR_WIDTH = 6.2;
const EDGE = 11;
const GUTTER = 8;

describe('hud column budgets', () => {
  it('never lets the left title block meet the right readout', () => {
    for (const width of WIDTHS) {
      for (const inset of [11, 138]) {
        const cols = splitHudColumns(width, { rightInset: inset });
        expect(cols.leftLimit).toBeGreaterThanOrEqual(48);
        expect(cols.rightLimit).toBeGreaterThanOrEqual(40);
        expect(EDGE + cols.leftLimit + GUTTER).toBeLessThanOrEqual(cols.rightStart + 0.01);
        expect(cols.rightStart + cols.rightLimit).toBeLessThanOrEqual(width - inset + 0.01);
      }
    }
  });

  it('switches to compact readouts below 520px and shares more width when wide', () => {
    expect(splitHudColumns(360).compact).toBe(true);
    expect(splitHudColumns(519).compact).toBe(true);
    expect(splitHudColumns(520).compact).toBe(false);
    expect(splitHudColumns(1920).rightLimit).toBeGreaterThan(splitHudColumns(760).rightLimit);
  });

  it('keeps every game header inside its own column budget', () => {
    for (const width of WIDTHS) {
      const market = marketHeaderColumns(width);
      expect(market.contextLimit).toBeGreaterThan(0);
      expect(market.valueLimit).toBeGreaterThan(0);
      expect(market.contextLimit + 24).toBeLessThanOrEqual(market.rightStart + 0.01);
      expect(market.rightStart + market.valueLimit).toBeLessThanOrEqual(width - 24 + 0.01);

      for (const cols of [
        heistHeaderColumns(width),
        courtHeaderColumns(width),
        interrogationHeaderColumns(width),
        liveHeaderColumns(width),
      ]) {
        expect(EDGE + cols.leftLimit + GUTTER).toBeLessThanOrEqual(cols.rightStart + 0.01);
        expect(cols.rightStart + cols.rightLimit).toBeLessThanOrEqual(width - cols.rightInset + 0.01);
        // A full readout line must fit its budget at the compact font size.
        expect(cols.rightLimit / CHAR_WIDTH).toBeGreaterThanOrEqual(6);
        expect(cols.leftLimit / CHAR_WIDTH).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it('bounds long context tags at compact and standard sizes', () => {
    const company = 'Harbour and Finch Consolidated Holdings (Bermondsey)';
    const tag = tagLine([company, 'HFN', 'HOSPITALITY', 'VOLATILE', null, '', false]);
    expect(tag).toBe(`${company} · HFN · HOSPITALITY · VOLATILE`);

    for (const width of [360, 1280, 3840]) {
      const cols = splitHudColumns(width);
      const budget = Math.floor(cols.leftLimit / CHAR_WIDTH);
      const fitted = fitChars(tag, budget);
      expect(fitted.length).toBeLessThanOrEqual(budget);
      expect(fitted.length * CHAR_WIDTH).toBeLessThanOrEqual(cols.leftLimit + 0.01);
    }
    expect(fitChars('short', 10)).toBe('short');
    expect(fitChars('a'.repeat(50), 10)).toHaveLength(10);
    expect(fitChars('a'.repeat(50), 10).endsWith('…')).toBe(true);
  });
});
