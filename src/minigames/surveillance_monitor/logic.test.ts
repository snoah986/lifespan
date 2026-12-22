import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import {
  LEAD_IN_MS,
  MAX_STEP_MS,
  SURVEILLANCE_MONITOR_ID,
  advanceMonitor,
  buildResult,
  computeScore,
  createMonitorState,
  createSurveillanceConfig,
  cycleFeed,
  resolveSelected,
  selectFeed,
  spawnEvent,
  summarize,
  type MonitorState,
  type MonitorStats,
} from './logic';
import { SURVEILLANCE_SKINS, resolveSurveillanceSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function run(state: MonitorState, rng: RandomStream, ms: number): void {
  let left = ms;
  while (left > 0) {
    const dt = Math.min(MAX_STEP_MS, left);
    advanceMonitor(state, rng, dt);
    left -= dt;
  }
}

function makeState(input = sampleInput(), seed: number | string = 1) {
  const skin = resolveSurveillanceSkin(input);
  return { state: createMonitorState(createSurveillanceConfig(input), skin), rng: seeded(seed), skin };
}

function placeEvent(state: MonitorState, feedIndex: number, genuine: boolean, label = 'Test event'): void {
  state.feeds[feedIndex]!.event = {
    id: state.nextEventId++,
    genuine,
    label,
    detail: 'Fixture detail.',
    remainingMs: state.config.patienceMs,
    patienceMs: state.config.patienceMs,
  };
}

function play(state: MonitorState, rng: RandomStream, policy: 'good' | 'spam'): void {
  let guard = 0;
  while (!state.finished && guard++ < 5000) {
    advanceMonitor(state, rng, 50);
    if (state.finished) break;
    const feed = state.feeds[state.selected]!;
    if (!feed.event) {
      // Scan the next feed; a careful operator checks one feed per tick.
      if (policy === 'good' || state.feeds.some((candidate) => candidate.event)) cycleFeed(state, 1);
      continue;
    }
    if (policy === 'good') resolveSelected(state, feed.event.genuine ? 'flag' : 'dismiss');
    else resolveSelected(state, 'flag');
  }
}

describe('surveillance monitor config', () => {
  it('scales spawn rate and patience with difficulty', () => {
    const easy = createSurveillanceConfig(sampleInput({ difficulty: 0.1 }));
    const hard = createSurveillanceConfig(sampleInput({ difficulty: 0.95 }));
    expect(hard.spawnIntervalMs).toBeLessThan(easy.spawnIntervalMs);
    expect(hard.patienceMs).toBeLessThan(easy.patienceMs);
    expect(hard.expectedEvents).toBeGreaterThan(easy.expectedEvents);
  });

  it('scales the watch with intensity and honours the target duration', () => {
    const minimal = createSurveillanceConfig(sampleInput({ intensity: 'minimal' }));
    const standard = createSurveillanceConfig(sampleInput({ intensity: 'standard' }));
    const intense = createSurveillanceConfig(sampleInput({ intensity: 'intense' }));
    expect(minimal.spawnIntervalMs).toBeGreaterThan(standard.spawnIntervalMs);
    expect(intense.spawnIntervalMs).toBeLessThan(standard.spawnIntervalMs);
    expect(minimal.patienceMs).toBeGreaterThan(standard.patienceMs);
    expect(intense.patienceMs).toBeLessThan(standard.patienceMs);
    expect(createSurveillanceConfig(sampleInput({ targetDurationSec: 30 })).sessionSeconds).toBe(30);
    expect(createSurveillanceConfig(sampleInput({ targetDurationSec: 150 })).expectedEvents).toBeGreaterThan(
      standard.expectedEvents,
    );
  });

  it('clamps session length into a playable window', () => {
    expect(createSurveillanceConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createSurveillanceConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });
});

describe('feed flow', () => {
  it('waits out the lead-in before the first event arrives', () => {
    const { state, rng } = makeState();
    run(state, rng, 300);
    expect(state.stats.spawned).toBe(0);
    expect(state.feeds.every((feed) => feed.event === null)).toBe(true);
    run(state, rng, LEAD_IN_MS);
    expect(state.stats.spawned).toBe(1);
    expect(state.feeds.filter((feed) => feed.event !== null)).toHaveLength(1);
    expect(state.stats.incidents + state.stats.noise).toBe(1);
  });

  it('is deterministic for a seed', () => {
    const a = makeState(sampleInput(), 7);
    const b = makeState(sampleInput(), 7);
    run(a.state, a.rng, 15000);
    run(b.state, b.rng, 15000);
    const snapshot = (state: MonitorState) =>
      state.feeds.map((feed) => (feed.event ? `${feed.event.id}:${feed.event.label}:${feed.event.detail}` : null));
    expect(snapshot(a.state)).toEqual(snapshot(b.state));
    expect(a.state.stats).toEqual(b.state.stats);
  });

  it('only spawns on empty feeds and skips when all four are busy', () => {
    const { state, rng } = makeState();
    placeEvent(state, 0, true);
    const before = state.stats.spawned;
    for (let i = 0; i < 3; i++) {
      const event = spawnEvent(state, rng);
      expect(event).not.toBeNull();
      expect(state.feeds[0]!.event!.label).toBe('Test event');
      const index = state.feeds.findIndex((feed) => feed.event === event);
      expect(index).toBeGreaterThan(0);
    }
    expect(state.stats.spawned).toBe(before + 3);
    for (let i = 0; i < 4; i++) placeEvent(state, i, false);
    const full = state.stats.spawned;
    expect(spawnEvent(state, rng)).toBeNull();
    expect(state.stats.spawned).toBe(full);
  });

  it('records a missed incident and ignores routine activity when events expire', () => {
    const { state, rng } = makeState();
    state.feeds[0]!.event = {
      id: 1,
      genuine: true,
      label: 'Door held open',
      detail: 'Fixture.',
      remainingMs: 20,
      patienceMs: 1000,
    };
    state.feeds[1]!.event = {
      id: 2,
      genuine: false,
      label: 'Cleaner on round',
      detail: 'Fixture.',
      remainingMs: 20,
      patienceMs: 1000,
    };
    run(state, rng, 100);
    expect(state.stats.missed).toBe(1);
    expect(state.stats.ignored).toBe(1);
    expect(state.feeds[0]!.event).toBeNull();
    expect(state.feeds[1]!.event).toBeNull();
    expect(state.lastMessage).toContain('Missed incident');
  });

  it('selects feeds with wrap-around and ignores invalid or finished input', () => {
    const { state, rng } = makeState(sampleInput({ targetDurationSec: 15 }));
    expect(state.selected).toBe(0);
    expect(cycleFeed(state, -1)).toBe(3);
    expect(cycleFeed(state, 1)).toBe(0);
    expect(selectFeed(state, 2)).toBe(2);
    expect(selectFeed(state, 9)).toBe(2);
    run(state, rng, 16000);
    expect(state.finished).toBe(true);
    expect(cycleFeed(state, 1)).toBe(2);
  });

  it('ends the shift at the session length and stops accepting actions', () => {
    const { state, rng } = makeState(sampleInput({ targetDurationSec: 15 }));
    run(state, rng, 16000);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(15000);
    expect(resolveSelected(state, 'flag').kind).toBe('idle');
    expect(resolveSelected(state, 'dismiss').kind).toBe('idle');
  });
});

describe('decisions and scoring', () => {
  it('rewards a caught incident, clears routine activity and penalises mistakes', () => {
    const { state } = makeState();
    expect(resolveSelected(state, 'flag').kind).toBe('quiet');

    placeEvent(state, 0, true, 'Camera tampered');
    const caught = resolveSelected(state, 'flag');
    expect(caught.kind).toBe('caught');
    expect(state.stats.caught).toBe(1);
    expect(state.stats.flagged).toBe(1);
    expect(state.feeds[0]!.event).toBeNull();

    placeEvent(state, 0, false, 'Fox by the bins');
    const falseAlarm = resolveSelected(state, 'flag');
    expect(falseAlarm.kind).toBe('false_alarm');
    expect(state.stats.falseAlarms).toBe(1);

    placeEvent(state, 0, false, 'Cat on the fence');
    const cleared = resolveSelected(state, 'dismiss');
    expect(cleared.kind).toBe('cleared');
    expect(state.stats.cleared).toBe(1);
    expect(state.stats.dismissed).toBe(1);

    placeEvent(state, 0, true, 'Tailgate at barrier');
    const missed = resolveSelected(state, 'dismiss');
    expect(missed.kind).toBe('missed');
    expect(state.stats.missed).toBe(1);
    expect(state.feeds[0]!.event).toBeNull();
  });

  it('scores a careful operator above a spam flagger and an idle desk', () => {
    const input = sampleInput({ intensity: 'minimal', targetDurationSec: 30 });
    const idle = makeState(input, 2).state;
    run(idle, seeded(2), 31000);
    expect(computeScore(summarize(idle))).toBe(0);

    const good = makeState(input, 3);
    play(good.state, good.rng, 'good');
    const spam = makeState(input, 3);
    play(spam.state, spam.rng, 'spam');
    expect(good.state.finished).toBe(true);
    expect(spam.state.finished).toBe(true);

    const goodScore = computeScore(summarize(good.state));
    const spamScore = computeScore(summarize(spam.state));
    expect(goodScore).toBeGreaterThan(0.8);
    expect(goodScore).toBeGreaterThan(spamScore + 0.25);
    expect(spamScore).toBeLessThan(0.6);
    expect(good.state.stats.caught).toBeGreaterThan(spam.state.stats.caught - 1);
    expect(good.state.stats.falseAlarms).toBe(0);
    expect(spam.state.stats.falseAlarms).toBeGreaterThan(0);
  });

  it('keeps scores inside 0…1 and rewards decisions over idleness', () => {
    const base = makeState().state;
    const summaryWith = (stats: Partial<MonitorStats>) => ({
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.sessionSeconds * 1000,
    });
    const good = computeScore(
      summaryWith({ spawned: 42, incidents: 19, noise: 23, caught: 18, missed: 1, flagged: 18, dismissed: 15, cleared: 14, ignored: 9 }),
    );
    const spam = computeScore(
      summaryWith({ spawned: 42, incidents: 19, noise: 23, flagged: 42, dismissed: 0, caught: 19, falseAlarms: 23 }),
    );
    const single = computeScore(summaryWith({ caught: 1, flagged: 1 }));
    expect(good).toBeGreaterThan(0.85);
    expect(good).toBeGreaterThan(spam);
    expect(spam).toBeLessThan(0.5);
    expect(single).toBeLessThan(0.2);
    expect(computeScore(summaryWith({ caught: 500, flagged: 500, spawned: 999 }))).toBeLessThanOrEqual(1);
  });

  it('builds a schema-valid result with skin attributes and incidents', () => {
    const input = sampleInput();
    const { state, rng, skin } = makeState(input);
    run(state, rng, 900);
    const event = state.feeds.find((feed) => feed.event)?.event;
    if (event) {
      state.selected = state.feeds.findIndex((feed) => feed.event !== null);
      resolveSelected(state, event.genuine ? 'flag' : 'dismiss');
    }
    const result = buildResult(input, summarize(state), skin, {
      autoResolved: false,
      durationMs: state.elapsedMs,
    });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.completed).toBe(true);
    expect(result.autoResolved).toBe(false);
    expect(Object.keys(result.attributeGains)).toEqual([...skin.attributes]);
    expect(result.metrics.expectedEvents).toBe(state.config.expectedEvents);
    expect(result.metrics.caught).toBe(state.stats.caught);
    expect(SURVEILLANCE_MONITOR_ID).toBe('surveillance_monitor');
  });

  it('names incidents for sharp clean watches and noisy desks', () => {
    const base = makeState().state;
    const summaryWith = (stats: Partial<MonitorStats>) => ({
      stats: { ...base.stats, ...stats },
      config: base.config,
      skinId: base.skin.id,
      elapsedMs: base.config.sessionSeconds * 1000,
      selected: 0,
    });
    const sharp = buildResult(
      sampleInput(),
      summaryWith({ caught: base.config.expectedIncidents, flagged: base.config.expectedIncidents }),
      SURVEILLANCE_SKINS.cctv,
      { autoResolved: false },
    );
    expect(sharp.incidents).toContain('sharp_eye');
    expect(sharp.incidents).toContain('clean_watch');

    const noisy = buildResult(sampleInput(), summaryWith({ falseAlarms: 5, flagged: 5 }), SURVEILLANCE_SKINS.cctv, {
      autoResolved: false,
    });
    expect(noisy.incidents).toContain('false_alarm_run');

    const quiet = buildResult(sampleInput(), summaryWith({}), SURVEILLANCE_SKINS.cctv, { autoResolved: false });
    expect(quiet.incidents).toContain('quiet_shift');
  });
});

describe('job skins', () => {
  const skinFor = (id: string, jobId: string, palette = '1980s') =>
    resolveSurveillanceSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette } }));

  it('routes each post to its own board and wording', () => {
    expect(skinFor('factory_line_1950s', 'foreman', '1950s').id).toBe('factory');
    expect(skinFor('signal_box_1960s', 'signal_operator', '1960s').id).toBe('transit');
    expect(skinFor('cctv_room_1980s', 'security_guard', '1980s').id).toBe('cctv');
    expect(skinFor('customs_desk_1990s', 'customs_officer', '1990s').id).toBe('checkpoint');
    expect(skinFor('network_ops_2000s', 'operations_analyst', '2000s').id).toBe('network');

    const factory = skinFor('factory_line_1950s', 'foreman', '1950s');
    expect(factory.venue).toBe('THE LINE MONITOR');
    expect(factory.feeds.join(' ')).not.toMatch(/gate|camera|router/i);
    expect(factory.incidents.every((entry) => /press|boiler|belt|oil|guard|motor|crate|stack/i.test(`${entry.label} ${entry.detail}`))).toBe(true);
    expect(factory.hint).toMatch(/Watch/);
  });

  it('varies the palette by decade and falls back to the watch room', () => {
    const fifties = skinFor('factory_line_1950s', 'foreman', '1950s');
    const modern = skinFor('security_desk_2020s', 'security_officer', '2020s');
    expect(fifties.palette.bg).not.toBe(modern.palette.bg);
    expect(skinFor('unknown_skin', 'unknown_job').id).toBe('cctv');
  });

  it('ships five internal skins covering the decades', () => {
    expect(Object.keys(SURVEILLANCE_SKINS).sort()).toEqual(['cctv', 'checkpoint', 'factory', 'network', 'transit']);
    for (const skin of Object.values(SURVEILLANCE_SKINS)) {
      expect(skin.feeds).toHaveLength(4);
      expect(skin.incidents.length).toBeGreaterThanOrEqual(4);
      expect(skin.noise.length).toBeGreaterThanOrEqual(4);
    }
  });
});
