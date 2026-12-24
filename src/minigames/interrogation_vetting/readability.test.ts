import { describe, expect, it } from 'vitest';
import { computeInterrogationLayout } from './game';

describe('interrogation readability', () => {
  it('keeps room, side and footer inside the canvas', () => {
    for (const [w, h] of [[360, 280], [1280, 720], [1920, 1080], [3840, 2160]] as const) {
      const layout = computeInterrogationLayout(w, h);
      expect(layout.room.w).toBeGreaterThan(0);
      expect(layout.side.w).toBeGreaterThan(0);
      expect(layout.footer.w).toBeGreaterThan(0);
      expect(layout.room.y + layout.room.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      expect(layout.side.y + layout.side.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      expect(layout.replies).toHaveLength(5);
      for (const reply of layout.replies) {
        expect(reply.x).toBeGreaterThanOrEqual(layout.footer.x);
        expect(reply.x + reply.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
        expect(reply.w).toBeGreaterThanOrEqual(20);
      }
      expect(layout.callButton.x + layout.callButton.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
      expect(layout.speedButton.x + layout.speedButton.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
      expect(layout.fonts.tiny).toBeGreaterThan(0);
      expect(layout.fonts.title).toBeGreaterThan(layout.fonts.small);
    }
  });
});
