import { describe, expect, it } from 'vitest';
import { computeLayout, type Rect } from './layout';

const RESOLUTIONS: Array<[number, number]> = [
  [1920, 1080],
  [2560, 1440],
  [2560, 1600],
  [3840, 2160],
];

function insideBounds(rect: Rect, width: number, height: number): boolean {
  return rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= width + 0.01 && rect.y + rect.h <= height + 0.01;
}

describe('layout', () => {
  it.each(RESOLUTIONS)('fits every element on a %ix%i screen', (width, height) => {
    const layout = computeLayout(width, height);

    expect(layout.width).toBe(width);
    expect(layout.height).toBe(height);
    for (const rect of [
      layout.hud,
      layout.sign,
      layout.belt,
      layout.gate,
      layout.rejectButton,
      layout.passChute,
      layout.acceptButton,
      layout.timerBar,
    ]) {
      expect(insideBounds(rect, width, height)).toBe(true);
      expect(rect.w).toBeGreaterThan(0);
      expect(rect.h).toBeGreaterThan(0);
    }

    expect(layout.itemSize).toBeGreaterThan(0);
    expect(layout.itemSize).toBeLessThanOrEqual(layout.belt.h);
    expect(layout.fonts.tiny).toBeLessThan(layout.fonts.small);
    expect(layout.fonts.small).toBeLessThan(layout.fonts.body);
    expect(layout.fonts.body).toBeLessThan(layout.fonts.heading);
    expect(layout.fonts.heading).toBeLessThan(layout.fonts.huge);
  });

  it.each(RESOLUTIONS)('keeps the bins clear of each other on a %ix%i screen', (width, height) => {
    const layout = computeLayout(width, height);
    const rejectRight = layout.rejectButton.x + layout.rejectButton.w;
    const chuteRight = layout.passChute.x + layout.passChute.w;
    const acceptLeft = layout.acceptButton.x;

    expect(rejectRight).toBeLessThan(layout.passChute.x);
    expect(chuteRight).toBeLessThan(acceptLeft);
    expect(layout.belt.y + layout.belt.h).toBeLessThan(layout.rejectButton.y);
    expect(layout.hud.y + layout.hud.h).toBeLessThan(layout.gate.y);
    expect(layout.gate.x).toBeGreaterThan(layout.belt.x);
    expect(layout.gate.x + layout.gate.w).toBeLessThan(layout.belt.x + layout.belt.w);
    expect(layout.timerBar.y).toBeGreaterThanOrEqual(layout.hud.y);
    expect(layout.timerBar.y + layout.timerBar.h).toBeLessThanOrEqual(layout.hud.y + layout.hud.h);
  });

  it('survives degenerate host sizes without collapsing', () => {
    const layout = computeLayout(0, 0);
    expect(layout.belt.w).toBeGreaterThan(0);
    expect(layout.itemSize).toBeGreaterThan(0);
    const narrow = computeLayout(360, 640);
    expect(narrow.belt.w).toBeGreaterThan(0);
    expect(narrow.passChute.w).toBeGreaterThan(0);
  });
});
