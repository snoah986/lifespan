import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import {
  CROWD_TIERS,
  createLiveState,
  crowdLabel,
  crowdTier,
  cueTiming,
  rivalName,
  rivalTelegraph,
  safeMove,
  showstopperMove,
  summarizeLive,
  tickLive,
} from './logic';
import { computeLiveLayout } from './game';
import { LIVE_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

const zeroRng = { next: () => 0 } as unknown as RandomStream;

function state(overrides: Record<string, unknown> = {}) {
  return createLiveState(sampleInput(overrides), LIVE_SKINS.concert_tour, seeded(1));
}

describe('live performance readability', () => {
  it('bands the crowd into five readable moods', () => {
    expect(CROWD_TIERS).toHaveLength(5);
    expect(crowdTier(0)).toBe('hostile');
    expect(crowdTier(21.9)).toBe('hostile');
    expect(crowdTier(22)).toBe('cold');
    expect(crowdTier(42)).toBe('warm');
    expect(crowdTier(60)).toBe('hot');
    expect(crowdTier(78)).toBe('ecstatic');
    expect(crowdTier(100)).toBe('ecstatic');
    expect(crowdTier(Number.NaN)).toBe('hostile');
    expect(crowdLabel(85)).toBe('ECSTATIC');
    expect(crowdLabel(65)).toBe('LIFTED');
    expect(crowdLabel(5)).toBe('TURNING');
  });

  it('builds rival pressure during the show and relieves it by answering cues', () => {
    const live = state();
    const before = live.rivalPressure;
    tickLive(live, 120, seeded(1));
    expect(live.rivalPressure).toBeGreaterThan(before);

    const calm = state();
    const calmBefore = calm.rivalPressure;
    expect(safeMove(calm).ok).toBe(true);
    expect(calm.rivalPressure).toBeLessThan(calmBefore);
    const telegraph = rivalTelegraph(calm);
    expect(telegraph.headroom).toBeCloseTo(100 - calm.rivalPressure, 5);
    expect(telegraph.imminent).toBe(false);

    const hit = state();
    const hitBefore = hit.rivalPressure;
    expect(showstopperMove(hit, zeroRng).ok).toBe(true);
    expect(hit.rivalPressure).toBeLessThan(hitBefore);
  });

  it('lets the opposition take the room at 100 and resets to a live fight', () => {
    const live = state();
    live.activeCue!.windowMs = 5000;
    live.rivalPressure = 99.99;
    const hype = live.hype;
    const result = tickLive(live, 120, seeded(1));
    expect(result.finished).toBe(false);
    expect(live.stats.rivalSurges).toBe(1);
    expect(live.hype).toBeLessThan(hype);
    expect(live.rivalPressure).toBeLessThan(60);
    expect(rivalTelegraph(live).imminent).toBe(false);
    expect(summarizeLive(live).metrics.rivalSurges).toBe(1);
  });

  it('raises pressure when a cue is missed and reports the pressure metric', () => {
    const live = state();
    live.activeCue!.windowMs = 100;
    const before = live.rivalPressure;
    tickLive(live, 120, seeded(1));
    expect(live.stats.missed).toBe(1);
    expect(live.rivalPressure).toBeGreaterThan(before);
    expect(summarizeLive(live).metrics.rivalPressure).toBe(Math.round(live.rivalPressure * 100) / 100);
  });

  it('grades timing and pays the perfect band more than the late one', () => {
    const perfect = state();
    const late = state();
    late.activeCue!.windowMs = late.activeCue!.windowTotalMs * 0.1;
    expect(cueTiming(perfect.activeCue)).toBe('perfect');
    expect(cueTiming(late.activeCue)).toBe('late');
    expect(cueTiming(null)).toBe('closed');

    const perfectBefore = perfect.hype;
    const lateBefore = late.hype;
    expect(safeMove(perfect).ok).toBe(true);
    expect(safeMove(late).ok).toBe(true);
    expect(perfect.lastTiming).toBe('perfect');
    expect(late.lastTiming).toBe('late');
    expect(perfect.hype - perfectBefore).toBeGreaterThan(late.hype - lateBefore);
    expect(summarizeLive(perfect).metrics.lastTiming).toBe(0);
    expect(summarizeLive(perfect).metrics.crowd).toBeGreaterThanOrEqual(0);
    expect(summarizeLive(perfect).metrics.crowd).toBeLessThanOrEqual(4);
  });

  it('names the rival when the world supplies one', () => {
    const debate = createLiveState(
      sampleInput({
        skin: { id: 'election_debate_2010s', jobId: 'candidate', label: 'Candidate', palette: '2010s' },
        context: {
          city: 'london',
          year: 2015,
          clout: 72,
          reputation: 61,
          pressHeat: 38,
          rivals: ['alderman_pike'],
        },
      }),
      LIVE_SKINS.election_debate,
      seeded(1),
    );
    expect(rivalName(debate)).toContain('ALDERMAN PIKE');
    const seededRival = rivalName(state());
    expect(seededRival.length).toBeGreaterThan(0);
    expect(seededRival).toBe(seededRival.toUpperCase());
    expect(seededRival).not.toBe(rivalName(debate));
  });

  it('keeps stage, side, cue deck and actions inside the canvas from 360px to 4K', () => {
    for (const [w, h] of [[360, 280], [1280, 720], [1920, 1080], [3840, 2160]] as const) {
      const layout = computeLiveLayout(w, h);
      expect(layout.actions).toHaveLength(4);
      expect(layout.stage.y + layout.stage.h).toBeLessThanOrEqual(layout.cue.y + 0.01);
      expect(layout.side.y + layout.side.h).toBeLessThanOrEqual(layout.cue.y + 0.01);
      expect(layout.cue.y + layout.cue.h).toBeLessThanOrEqual(layout.footer.y + 0.01);
      // The rival gauge is a third of the cue deck at most, so its label cannot reach the cue text.
      expect(Math.min(layout.cue.w * 0.3, 210)).toBeGreaterThanOrEqual(90);
      for (let index = 1; index < layout.actions.length; index += 1) {
        const previous = layout.actions[index - 1]!;
        const current = layout.actions[index]!;
        expect(current.x).toBeGreaterThanOrEqual(previous.x + previous.w - 0.01);
      }
      expect(layout.actions.at(-1)!.x + layout.actions.at(-1)!.w).toBeLessThanOrEqual(layout.speedButton.x + 0.01);
      expect(layout.speedButton.x + layout.speedButton.w).toBeLessThanOrEqual(layout.footer.x + layout.footer.w + 0.01);
    }
  });
});
