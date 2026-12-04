import { describe, expect, it } from 'vitest';
import interrogationVetting from './index';
import { computeInterrogationLayout } from './game';

describe('interrogation module entry', () => {
  it('registers the module and archetype', () => {
    expect(interrogationVetting.id).toBe('interrogation_vetting');
    expect(interrogationVetting.archetype).toBe('interrogation_vetting');
    expect(typeof interrogationVetting.mount).toBe('function');
    expect(typeof interrogationVetting.autoResolve).toBe('function');
  });

  it('lays out room, record, five stances and a speed chip without overlap', () => {
    for (const [w, h] of [[1280, 720], [1024, 640], [360, 280]] as const) {
      const layout = computeInterrogationLayout(w, h);
      expect(layout.room.w).toBeGreaterThan(0);
      expect(layout.side.w).toBeGreaterThan(0);
      expect(layout.room.y + layout.room.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      expect(layout.side.y + layout.side.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      expect(layout.actions).toHaveLength(5);
      for (const action of layout.actions) {
        expect(action.x).toBeGreaterThanOrEqual(layout.footer.x);
        expect(action.x + action.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
        expect(action.w).toBeGreaterThan(0);
      }
      expect(layout.speedButton.x).toBeGreaterThanOrEqual(layout.footer.x);
      expect(layout.speedButton.x + layout.speedButton.w).toBeLessThanOrEqual(
        layout.footer.x + layout.footer.w + 0.01,
      );
      expect(layout.actions.at(-1)!.x + layout.actions.at(-1)!.w).toBeLessThanOrEqual(layout.speedButton.x + 0.01);
      expect(layout.fonts.tiny).toBeGreaterThan(0);
      expect(layout.fonts.title).toBeGreaterThan(layout.fonts.small);
    }
  });
});
