import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  LIVE_PERFORMANCE_ID,
  buildLiveResult,
  createLiveConfig,
  createLiveState,
  executeLiveMove,
  liveScore,
  recoverMove,
  safeMove,
  showstopperMove,
  summarizeLive,
  tickLive,
} from './logic';
import { LIVE_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

function state(overrides: Record<string, unknown> = {}, seed = 1) {
  return createLiveState(sampleInput(overrides), LIVE_SKINS.concert_tour, seeded(seed));
}

describe('live performance logic', () => {
  it('starts deterministically with a live cue and full meters', () => {
    const a = state({}, 7);
    const b = state({}, 7);
    expect(a.activeCue?.label).toBe(b.activeCue?.label);
    expect(a.hype).toBe(42);
    expect(a.composure).toBe(78);
    expect(a.stamina).toBe(88);
    expect(a.stats.safe).toBe(0);
    expect(a.config.sessionSeconds).toBe(75);
  });

  it('scales cue cadence and window with difficulty and intensity', () => {
    const calm = createLiveConfig(sampleInput({ difficulty: 0, intensity: 'minimal' }));
    const hard = createLiveConfig(sampleInput({ difficulty: 1, intensity: 'intense' }));
    expect(calm.cueIntervalMs).toBeGreaterThan(hard.cueIntervalMs);
    expect(calm.cueWindowMs).toBeGreaterThan(hard.cueWindowMs);
    expect(calm.sessionSeconds).toBe(30);
    expect(hard.sessionSeconds).toBe(150);
  });

  it('takes the safe option for reliable hype and a stamina cost', () => {
    const live = state();
    const before = live.hype;
    const outcome = safeMove(live);
    expect(outcome.ok).toBe(true);
    expect(live.hype).toBeGreaterThan(before);
    expect(live.stamina).toBeLessThan(88);
    expect(live.stats.safe).toBe(1);
    expect(live.activeCue).toBeNull();
    expect(safeMove(live).ok).toBe(false);
  });

  it('resolves a showstopper into exactly one hit or miss', () => {
    const live = state({}, 4);
    const before = live.hype;
    const outcome = showstopperMove(live, seeded(9));
    expect(outcome.ok).toBe(true);
    expect(live.stats.showstoppers).toBe(1);
    expect(live.stats.showstopperHits + live.stats.showstopperMisses).toBe(1);
    expect(live.stats.showstopperHits === 1 ? live.hype > before : live.hype < before).toBe(true);
    expect(live.composure).toBeLessThan(78);
    expect(live.activeCue).toBeNull();
  });

  it('recovers composure and stamina at the cost of room heat', () => {
    const live = state();
    live.composure = 40;
    live.stamina = 40;
    const hype = live.hype;
    expect(recoverMove(live).ok).toBe(true);
    expect(live.composure).toBeGreaterThan(40);
    expect(live.stamina).toBeGreaterThan(40);
    expect(live.hype).toBeLessThan(hype);
    expect(live.stats.recovered).toBe(1);
  });

  it('lets an unanswered cue cool the room', () => {
    const live = state();
    live.activeCue!.windowMs = 100;
    const hype = live.hype;
    const composure = live.composure;
    tickLive(live, 120, seeded(2));
    expect(live.stats.missed).toBe(1);
    expect(live.hype).toBeLessThan(hype);
    expect(live.composure).toBeLessThan(composure);
    expect(live.activeCue).toBeNull();
  });

  it('executes all three moves through one entry point', () => {
    const live = state();
    expect(executeLiveMove(live, 'safe', seeded(1)).ok).toBe(true);
    live.activeCue = { ...LIVE_SKINS.concert_tour.cues[0]!, instanceId: 50, windowTotalMs: 2000, windowMs: 2000 };
    expect(executeLiveMove(live, 'showstopper', seeded(1)).ok).toBe(true);
    expect(executeLiveMove(live, 'recover', seeded(1)).ok).toBe(true);
  });

  it('ends at the session clock with a valid result', () => {
    const input = sampleInput({ targetDurationSec: 20 });
    const live = createLiveState(input, LIVE_SKINS.concert_tour, seeded(4));
    let result = tickLive(live, 20_500, seeded(4));
    for (let index = 0; index < 220 && !result.finished; index++) result = tickLive(live, 100, seeded(index));
    expect(result.finished).toBe(true);
    expect(live.reason).toBe('finale');
    const summary = summarizeLive(live);
    expect(summary.metrics.sessionSeconds).toBe(20);
    const built = buildLiveResult(live, input, 20_500, false);
    expect(MinigameResultSchema.safeParse(built).success).toBe(true);
    expect(built.score).toBeGreaterThanOrEqual(0);
    expect(built.score).toBeLessThanOrEqual(1);
    expect(built.incidents.length).toBeGreaterThan(0);
  });

  it('records a walkout when the performer is empty', () => {
    const live = state();
    live.stamina = 0;
    const result = tickLive(live, 16, seeded(5));
    expect(result.finished).toBe(true);
    expect(result.reason).toBe('walkout');
    expect(live.finished).toBe(true);
  });

  it('keeps score bounded and gives mastery only to played sessions', () => {
    const live = state();
    live.hype = 100;
    live.composure = 100;
    live.stamina = 100;
    expect(liveScore(live)).toBeLessThanOrEqual(1);
    expect(liveScore(live)).toBeGreaterThan(0.5);
    const played = buildLiveResult(live, sampleInput(), 1000, false);
    const auto = buildLiveResult(live, sampleInput(), 1000, true);
    expect(Object.keys(played.attributeGains).length).toBeGreaterThan(0);
    expect(Object.keys(auto.attributeGains).length).toBe(0);
    expect(auto.score).toBeLessThanOrEqual(0.7);
    expect(LIVE_PERFORMANCE_ID).toBe('live_performance');
  });
});
