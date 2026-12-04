import { describe, expect, it } from 'vitest';
import livePerformance from './index';
import { computeLiveLayout } from './game';

describe('live performance module entry', () => {
  it('registers the module and archetype', () => {
    expect(livePerformance.id).toBe('live_performance');
    expect(livePerformance.archetype).toBe('live_performance');
    expect(typeof livePerformance.mount).toBe('function');
    expect(typeof livePerformance.autoResolve).toBe('function');
  });

  it('lays out stage, side, cue, four moves and a speed chip without overlap', () => {
    for (const [w, h] of [[1280, 720], [1024, 640], [360, 280]] as const) {
      const layout = computeLiveLayout(w, h);
      expect(layout.stage.w).toBeGreaterThan(0);
      expect(layout.side.w).toBeGreaterThan(0);
      expect(layout.cue.h).toBeGreaterThan(0);
      expect(layout.actions).toHaveLength(4);
      expect(layout.stage.y + layout.stage.h).toBeLessThanOrEqual(layout.cue.y + 0.01);
      expect(layout.side.y + layout.side.h).toBeLessThanOrEqual(layout.cue.y + 0.01);
      expect(layout.cue.y + layout.cue.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      for (const action of layout.actions) {
        expect(action.x).toBeGreaterThanOrEqual(layout.footer.x);
        expect(action.x + action.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
        expect(action.w).toBeGreaterThan(0);
      }
      for (let index = 1; index < layout.actions.length; index++) {
        expect(layout.actions[index - 1]!.x + layout.actions[index - 1]!.w).toBeLessThanOrEqual(
          layout.actions[index]!.x + 0.01,
        );
      }
      expect(layout.actions.at(-1)!.x + layout.actions.at(-1)!.w).toBeLessThanOrEqual(layout.speedButton.x + 0.01);
      expect(layout.speedButton.x + layout.speedButton.w).toBeLessThanOrEqual(
        layout.footer.x + layout.footer.w + 0.01,
      );
      expect(layout.fonts.tiny).toBeGreaterThan(0);
      expect(layout.fonts.title).toBeGreaterThan(layout.fonts.small);
    }
  });
});
