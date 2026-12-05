import { describe, expect, it } from 'vitest';
import liveArena from './index';
import { computeLiveArenaLayout } from './game';
import { createLiveState, LIVE_ASSIST_SECONDS } from './logic';
import { LIVE_ARENA_SKINS, liveArenaSkinId, resolveLiveArenaSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

describe('live arena module entry', () => {
  it('registers the module and archetype', () => {
    expect(liveArena.id).toBe('live_arena');
    expect(liveArena.archetype).toBe('live_arena');
    expect(typeof liveArena.mount).toBe('function');
    expect(typeof liveArena.autoResolve).toBe('function');
  });

  it('publishes the four arena bookings and resolves each onto its crowd', () => {
    expect(Object.keys(LIVE_ARENA_SKINS).sort()).toEqual([
      'concert_tour',
      'election_debate',
      'film_broadcast',
      'pro_match',
    ]);
    for (const skin of Object.values(LIVE_ARENA_SKINS)) {
      const input = sampleInput({
        skin: { id: skin.id, jobId: skin.jobId, label: skin.label, palette: '2020s' },
      });
      expect(liveArenaSkinId(input)).toBe(skin.id);
      expect(resolveLiveArenaSkin(input).id).toBe(skin.base);
    }
    expect(resolveLiveArenaSkin(sampleInput({
      skin: { id: 'pro_match_1980s', jobId: 'athlete', label: 'Playmaker', palette: '1980s' },
    })).id).toBe('championship_match');
  });

  it('lays out stage, side, cue, four moves and a speed chip without overlap', () => {
    for (const [w, h] of [[1280, 720], [1024, 640], [360, 280]] as const) {
      const layout = computeLiveArenaLayout(w, h);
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
      expect(layout.actions.at(-1)!.x + layout.actions.at(-1)!.w).toBeLessThanOrEqual(layout.speedButton.x + 0.01);
      expect(layout.speedButton.x + layout.speedButton.w).toBeLessThanOrEqual(
        layout.footer.x + layout.footer.w + 0.01,
      );
    }
  });

  it('opens speed controls only on long arena sessions', () => {
    const short = createLiveState(sampleInput({ targetDurationSec: 30 }), resolveLiveArenaSkin(sampleInput()), seeded('short'));
    const long = createLiveState(sampleInput({ targetDurationSec: 150 }), resolveLiveArenaSkin(sampleInput()), seeded('long'));
    expect(short.config.speedEnabled).toBe(false);
    expect(long.config.speedEnabled).toBe(true);
    expect(long.config.sessionSeconds).toBeGreaterThanOrEqual(LIVE_ASSIST_SECONDS);
  });
});
