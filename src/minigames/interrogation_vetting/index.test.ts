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

  it('lays out room, side and replies without overlap', () => {
    for (const [w, h] of [[1280, 720], [1024, 640], [360, 280]] as const) {
      const layout = computeInterrogationLayout(w, h);
      expect(layout.room.w).toBeGreaterThan(0);
      expect(layout.side.w).toBeGreaterThan(0);
      expect(layout.room.y + layout.room.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      expect(layout.side.y + layout.side.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      expect(layout.replies).toHaveLength(5);
      for (const reply of layout.replies) {
        expect(reply.x).toBeGreaterThanOrEqual(layout.footer.x);
        expect(reply.x + reply.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
        expect(reply.w).toBeGreaterThanOrEqual(20);
      }
      expect(layout.speedButton.x + layout.speedButton.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
      expect(layout.fonts.tiny).toBeGreaterThan(0);
      expect(layout.fonts.title).toBeGreaterThan(layout.fonts.small);
    }
  });
});
