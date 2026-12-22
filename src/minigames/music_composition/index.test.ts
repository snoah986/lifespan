import { describe, expect, it } from 'vitest';
import { AUTO_RESOLVE_SCORE_CAP, MinigameResultSchema } from '../types';
import musicComposition, { MUSIC_COMPOSITION_ID } from './index';
import { computeMusicLayout } from './game';
import { sampleInput, seeded } from './testFixtures';

const sample = sampleInput({ attributes: { creativity: 15, coordination: 14, charisma: 13 } });

describe('music composition module contract', () => {
  it('exposes the archetype the careers data points at', () => {
    expect(musicComposition.id).toBe(MUSIC_COMPOSITION_ID);
    expect(musicComposition.id).toBe('music_composition');
    expect(musicComposition.archetype).toBe('music_composition');
  });

  it('mounts and auto-resolves through the shared contract', () => {
    expect(typeof musicComposition.mount).toBe('function');
    expect(typeof musicComposition.autoResolve).toBe('function');

    const result = musicComposition.autoResolve(sample, seeded(2));
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(AUTO_RESOLVE_SCORE_CAP);
  });

  it('lays out four phrase cards inside the canvas for every target resolution', () => {
    const sizes = [
      [1920, 1080],
      [2560, 1440],
      [2560, 1600],
      [3840, 2160],
      [1024, 640],
    ] as const;
    for (const [width, height] of sizes) {
      const layout = computeMusicLayout(width, height);
      expect(layout.optionRects).toHaveLength(4);
      layout.optionRects.forEach((rect) => {
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.w).toBeLessThanOrEqual(width);
        expect(rect.y).toBeGreaterThan(layout.timeline.y + layout.timeline.h);
        expect(rect.y + rect.h).toBeLessThanOrEqual(layout.hint.y);
      });
      expect(layout.optionRects[0]!.x).toBeLessThan(layout.optionRects[1]!.x);
      expect(layout.nextRect.y + layout.nextRect.h).toBeLessThanOrEqual(layout.hint.y);
      expect(layout.reviewPanel.h).toBeGreaterThan(100);
      expect(layout.fonts.small).toBeGreaterThanOrEqual(10);
      expect(layout.fonts.body).toBeGreaterThan(layout.fonts.small);
    }
  });
});
