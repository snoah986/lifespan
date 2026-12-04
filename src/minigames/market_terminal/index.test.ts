import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MINIGAME_ARCHETYPES, MinigameResultSchema } from '../types';
import marketTerminal, { MARKET_TERMINAL_ID } from './index';
import { computeMarketLayout, marketHeaderColumns } from './game';
import { sampleInput, seeded } from './testFixtures';

describe('market terminal module contract', () => {
  it('exposes a registered archetype and module id', () => {
    expect(marketTerminal.id).toBe(MARKET_TERMINAL_ID);
    expect(marketTerminal.id).toBe('market_terminal');
    expect(marketTerminal.archetype).toBe('market_terminal');
    expect(MINIGAME_ARCHETYPES).toContain(marketTerminal.archetype);
    expect(typeof marketTerminal.mount).toBe('function');
    expect(typeof marketTerminal.autoResolve).toBe('function');
  });

  it('auto-resolves through the shared contract', () => {
    const input = sampleInput();
    const result = marketTerminal.autoResolve(input, seeded('index'));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.sessionId).toBe(input.sessionId);
    expect(result.archetype).toBe(input.archetype);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });

  it('lays out finite, inside-bounds panes from small to 4K', () => {
    for (const [width, height] of [
      [360, 280],
      [1024, 640],
      [1920, 1080],
      [3840, 2160],
    ] as const) {
      const layout = computeMarketLayout(width, height);
      for (const rect of [layout.header, layout.rail, layout.chart, layout.trade, layout.footer]) {
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.w).toBeGreaterThan(0);
        expect(rect.h).toBeGreaterThan(0);
        expect(rect.x + rect.w).toBeLessThanOrEqual(width + 0.01);
        expect(rect.y + rect.h).toBeLessThanOrEqual(height + 0.01);
      }
      expect(layout.tabs).toHaveLength(3);
      expect(layout.actions).toHaveLength(7);
    }
  });

  it('keeps the context tags and readouts in separate header columns', () => {
    for (const width of [360, 420, 520, 760, 1024, 1920, 3840] as const) {
      const cols = marketHeaderColumns(width);
      expect(cols.contextLimit).toBeGreaterThanOrEqual(80);
      expect(cols.valueLimit).toBeGreaterThanOrEqual(60);
      expect(cols.contextLimit + 24).toBeLessThanOrEqual(cols.rightStart + 0.01);
      expect(cols.rightStart + cols.valueLimit).toBeLessThanOrEqual(width - 24 + 0.01);
      expect(cols.compact).toBe(width < 520);
    }
  });

  it('keeps every order row inside the ticket without overlap or clipping', () => {
    for (const [width, height] of [
      [360, 280],
      [1024, 640],
      [1280, 720],
      [1920, 1080],
    ] as const) {
      const layout = computeMarketLayout(width, height);
      let previousBottom = -Infinity;
      for (const rect of layout.actions) {
        expect(rect.x).toBeGreaterThanOrEqual(layout.trade.x);
        expect(rect.x + rect.w).toBeLessThanOrEqual(layout.trade.x + layout.trade.w + 0.01);
        expect(rect.y).toBeGreaterThanOrEqual(layout.trade.y);
        expect(rect.y).toBeGreaterThan(previousBottom);
        expect(rect.h).toBeGreaterThanOrEqual(9);
        previousBottom = rect.y + rect.h;
      }
      expect(previousBottom).toBeLessThanOrEqual(layout.trade.y + layout.trade.h);
    }
  });
});
