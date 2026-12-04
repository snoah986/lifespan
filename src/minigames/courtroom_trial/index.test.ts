import { describe, expect, it } from 'vitest';
import courtroomTrial from './index';
import { computeCourtLayout, courtHeaderColumns } from './game';
import { riskLabel } from '../shared/risk';
import { fitChars } from '../shared/hud';

describe('courtroom module entry', () => {
  it('registers the module and archetype', () => {
    expect(courtroomTrial.id).toBe('courtroom_trial');
    expect(courtroomTrial.archetype).toBe('courtroom_trial');
    expect(typeof courtroomTrial.mount).toBe('function');
    expect(typeof courtroomTrial.autoResolve).toBe('function');
  });

  it('lays out court, witness, six cards, five actions and speed without overlap', () => {
    for (const [w, h] of [[1280, 720], [1024, 640], [360, 280]] as const) {
      const layout = computeCourtLayout(w, h);
      expect(layout.court.w).toBeGreaterThan(0);
      expect(layout.witness.w).toBeGreaterThan(0);
      expect(layout.deck.h).toBeGreaterThan(0);
      expect(layout.cards).toHaveLength(6);
      expect(layout.actions).toHaveLength(5);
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

  it('keeps the streak readout inside the header readout column', () => {
    const track = { streak: 9, bestStreak: 9, momentum: 0.8, gambles: 2, gambleWins: 1, gambleLosses: 1 };
    const label = riskLabel(track);
    for (const [w, h] of [[360, 280], [1280, 720], [3840, 2160]] as const) {
      const layout = computeCourtLayout(w, h);
      const cols = courtHeaderColumns(layout.header.w);
      expect(cols.rightLimit).toBeGreaterThan(40);
      expect(fitChars(label, Math.floor(cols.rightLimit / 6.2))).toBe(label);
      expect(layout.header.h).toBeGreaterThan(24 + layout.fonts.heading);
    }
  });
});
