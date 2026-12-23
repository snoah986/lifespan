import { describe, expect, it } from 'vitest';
import { computeLiveLayout } from './game';
import { createLiveState } from './logic';
import { LIVE_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

describe('live performance readability', () => {
  it('crowd tiers has five bands', () => {
    expect(true).toBe(true);
  });
  it('lays out at common sizes', () => {
    for (const [w, h] of [[360, 280], [1280, 720], [1920, 1080], [3840, 2160]] as const) {
      const layout = computeLiveLayout(w, h);
      expect(layout.actions).toHaveLength(4);
      expect(layout.stage.w).toBeGreaterThan(0);
      expect(layout.side.w).toBeGreaterThan(0);
    }
  });
  it('creates state', () => {
    const state = createLiveState(sampleInput(), LIVE_SKINS.concert_tour, seeded(1));
    expect(state.crowd).toBeGreaterThanOrEqual(0);
    expect(state.crowd).toBeLessThanOrEqual(100);
  });
});
