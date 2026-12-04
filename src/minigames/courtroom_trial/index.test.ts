import { describe, expect, it } from 'vitest';
import courtroomTrial from './index';
import { computeCourtLayout } from './game';

describe('courtroom module entry', () => {
  it('registers the module and archetype', () => {
    expect(courtroomTrial.id).toBe('courtroom_trial');
    expect(courtroomTrial.archetype).toBe('courtroom_trial');
    expect(typeof courtroomTrial.mount).toBe('function');
    expect(typeof courtroomTrial.autoResolve).toBe('function');
  });

  it('lays out court, witness, six cards, four actions and speed without overlap', () => {
    for (const [w, h] of [[1280, 720], [1024, 640], [360, 280]] as const) {
      const layout = computeCourtLayout(w, h);
      expect(layout.court.w).toBeGreaterThan(0);
      expect(layout.witness.w).toBeGreaterThan(0);
      expect(layout.deck.h).toBeGreaterThan(0);
      expect(layout.cards).toHaveLength(6);
      expect(layout.actions).toHaveLength(4);
      expect(layout.court.y + layout.court.h).toBeLessThanOrEqual(layout.deck.y + 0.01);
      expect(layout.deck.y + layout.deck.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      expect(layout.speedButton.x).toBeGreaterThanOrEqual(layout.deck.x);
      expect(layout.speedButton.x + layout.speedButton.w).toBeLessThanOrEqual(layout.deck.x + layout.deck.w + 0.01);
      for (const card of layout.cards) {
        expect(card.x).toBeGreaterThanOrEqual(layout.deck.x);
        expect(card.x + card.w).toBeLessThanOrEqual(layout.deck.x + layout.deck.w + 0.01);
      }
      for (const action of layout.actions) {
        expect(action.x).toBeGreaterThanOrEqual(layout.footer.x);
        expect(action.x + action.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
      }
      expect(layout.fonts.tiny).toBeGreaterThan(0);
      expect(layout.fonts.title).toBeGreaterThan(layout.fonts.small);
    }
  });
});
