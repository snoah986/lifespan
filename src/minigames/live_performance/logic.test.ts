import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import { readWorldContext } from '../shared/worldContext';
import {
  LIVE_ASSIST_SECONDS,
  LIVE_PERFORMANCE_ID,
  MAX_LIVE_SECONDS,
  MIN_LIVE_SECONDS,
  buildCues,
  buildLiveResult,
  createLiveConfig,
  createLiveState,
  executeLiveMove,
  liveScore,
  openingMeters,
  recoverMove,
  safeMove,
  showstopperMove,
  summarizeLive,
  tickLive,
  toggleLiveSpeed,
  voterSwing,
} from './logic';
import { LIVE_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

const zeroRng = { next: () => 0 } as unknown as RandomStream;

function state(overrides: Record<string, unknown> = {}, seed = 1) {
  return createLiveState(sampleInput(overrides), LIVE_SKINS.concert_tour, seeded(seed));
}

function debate(overrides: Record<string, unknown> = {}, seed = 1) {
  return createLiveState(sampleInput(overrides), LIVE_SKINS.election_debate, seeded(seed));
}

function cueOf(skin: typeof LIVE_SKINS.concert_tour, kind: string) {
  return { ...skin.cues.find((cue) => cue.kind === kind)!, instanceId: 50, windowTotalMs: 2000, windowMs: 2000 };
}

describe('live performance logic', () => {
  it('starts deterministically with a live cue and context-seeded meters', () => {
    const a = state({}, 7);
    const b = state({}, 7);
    const expected = openingMeters(readWorldContext(sampleInput()), LIVE_SKINS.concert_tour);
    expect(a.activeCue?.label).toBe(b.activeCue?.label);
    expect(a.hype).toBe(expected.hype);
    expect(a.composure).toBe(expected.composure);
    expect(a.stamina).toBe(88);
    expect(a.budgetRisk).toBe(0);
    expect(a.speed).toBe(1);
    expect(a.stats.safe).toBe(0);
    expect(a.config.sessionSeconds).toBe(75);
    expect(a.config.speedEnabled).toBe(true);
  });

  it('scales cue cadence and window with difficulty and intensity', () => {
    const calm = createLiveConfig(sampleInput({ difficulty: 0, intensity: 'minimal' }));
    const hard = createLiveConfig(sampleInput({ difficulty: 1, intensity: 'intense' }));
    expect(calm.cueIntervalMs).toBeGreaterThan(hard.cueIntervalMs);
    expect(calm.cueWindowMs).toBeGreaterThan(hard.cueWindowMs);
    expect(calm.sessionSeconds).toBe(30);
    expect(hard.sessionSeconds).toBe(150);
  });

  it('clamps every show into 30–150s and unlocks speed at a minute', () => {
    const short = createLiveConfig(sampleInput({ targetDurationSec: 15 }));
    const routine = createLiveConfig(sampleInput({ targetDurationSec: 45 }));
    const assisted = createLiveConfig(sampleInput({ targetDurationSec: LIVE_ASSIST_SECONDS }));
    const epic = createLiveConfig(sampleInput({ targetDurationSec: 900 }));
    expect(short.sessionSeconds).toBe(MIN_LIVE_SECONDS);
    expect(routine.speedEnabled).toBe(false);
    expect(assisted.sessionSeconds).toBe(60);
    expect(assisted.speedEnabled).toBe(true);
    expect(epic.sessionSeconds).toBe(MAX_LIVE_SECONDS);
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
    const composure = live.composure;
    const outcome = showstopperMove(live, seeded(9));
    expect(outcome.ok).toBe(true);
    expect(live.stats.showstoppers).toBe(1);
    expect(live.stats.showstopperHits + live.stats.showstopperMisses).toBe(1);
    expect(live.stats.showstopperHits === 1 ? live.hype > before : live.hype < before).toBe(true);
    expect(live.composure).toBeLessThan(composure);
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

  it('executes every move through one entry point', () => {
    const live = state();
    expect(executeLiveMove(live, 'safe', seeded(1)).ok).toBe(true);
    live.activeCue = cueOf(LIVE_SKINS.concert_tour, 'vocal');
    expect(executeLiveMove(live, 'showstopper', seeded(1)).ok).toBe(true);
    live.activeCue = cueOf(LIVE_SKINS.concert_tour, 'vocal');
    live.stamina = 80;
    expect(executeLiveMove(live, 'gamble', seeded(1)).ok).toBe(true);
    expect(executeLiveMove(live, 'recover', seeded(1)).ok).toBe(true);
  });

  it('lands a big swing on a winning roll and rides the streak multiplier', () => {
    const live = state({}, 3);
    live.risk.streak = 6;
    live.risk.momentum = 0.6;
    live.hype = 60;
    live.composure = 70;
    live.stamina = 80;
    const before = live.hype;
    const outcome = executeLiveMove(live, 'gamble', zeroRng);
    expect(outcome.ok).toBe(true);
    expect(live.risk.gambles).toBe(1);
    expect(live.risk.gambleWins).toBe(1);
    expect(live.hype).toBeGreaterThan(before);
    expect(live.risk.streak).toBe(7);
    expect(live.stats.showstopperHits).toBe(1);
    expect(live.activeCue).toBeNull();

    const summary = summarizeLive(live);
    expect(summary.metrics.gambleWins).toBe(1);
    expect(summary.metrics.gambleRate).toBe(1);
    expect(summary.metrics.tier).toBeGreaterThanOrEqual(2);
    expect(summary.incidents).toContain('gamble_landed');
    expect(summary.incidents).toContain('blazing_streak');
  });

  it('breaks the room on a losing big swing', () => {
    const live = state({}, 3);
    live.risk.streak = 4;
    live.risk.momentum = 0.5;
    live.hype = 60;
    live.composure = 70;
    live.stamina = 80;
    const before = live.hype;
    const missRng = { next: () => 0.999 } as unknown as RandomStream;
    const outcome = executeLiveMove(live, 'gamble', missRng);
    expect(outcome.ok).toBe(true);
    expect(live.risk.gambleLosses).toBe(1);
    expect(live.risk.streak).toBe(0);
    expect(live.hype).toBeLessThan(before);
    expect(live.composure).toBeLessThan(70);
    expect(live.stamina).toBeLessThan(80);
    expect(summarizeLive(live).incidents).toContain('gamble_missed');
  });

  it('rejects a big swing with no cue, no stamina or no composure', () => {
    const live = state();
    live.activeCue = null;
    expect(executeLiveMove(live, 'gamble', seeded(1)).ok).toBe(false);
    live.activeCue = cueOf(LIVE_SKINS.concert_tour, 'vocal');
    live.stamina = 10;
    expect(executeLiveMove(live, 'gamble', seeded(1)).ok).toBe(false);
    live.stamina = 80;
    live.composure = 5;
    expect(executeLiveMove(live, 'gamble', seeded(1)).ok).toBe(false);
    expect(live.risk.gambles).toBe(0);
  });

  it('awards and breaks the shared risk track from normal beats', () => {
    const live = state();
    live.activeCue = cueOf(LIVE_SKINS.concert_tour, 'vocal');
    safeMove(live);
    expect(live.risk.streak).toBe(1);
    expect(live.risk.momentum).toBeGreaterThan(0);
    tickLive(live, 120, seeded(1));
    live.activeCue = cueOf(LIVE_SKINS.concert_tour, 'vocal');
    live.activeCue.windowMs = 100;
    tickLive(live, 120, seeded(1));
    expect(live.risk.streak).toBe(0);
    expect(live.risk.momentum).toBeGreaterThanOrEqual(0);
    expect(summarizeLive(live).metrics.streak).toBe(0);
  });

  it('locks the speed toggle on short sets and doubles the clock on long ones', () => {
    const routine = state({ targetDurationSec: 40 });
    expect(toggleLiveSpeed(routine).ok).toBe(false);
    expect(routine.speed).toBe(1);

    const long = state({ targetDurationSec: 120 });
    expect(toggleLiveSpeed(long).ok).toBe(true);
    expect(long.speed).toBe(2);
    tickLive(long, 100, seeded(1));
    expect(Math.round(long.elapsedMs)).toBe(200);
    toggleLiveSpeed(long);
    tickLive(long, 100, seeded(1));
    expect(Math.round(long.elapsedMs)).toBe(300);
  });

  it('ends at the session clock with a valid result', () => {
    const input = sampleInput({ targetDurationSec: 20 });
    const live = createLiveState(input, LIVE_SKINS.concert_tour, seeded(4));
    let result = tickLive(live, 120, seeded(4));
    for (let index = 0; index < 400 && !result.finished; index++) result = tickLive(live, 120, seeded(index));
    expect(result.finished).toBe(true);
    const summary = summarizeLive(live);
    expect(summary.metrics.sessionSeconds).toBe(MIN_LIVE_SECONDS);
    expect(summary.metrics.speed).toBe(1);
    const built = buildLiveResult(live, input, 30_500, false);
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

  it('pulls policy planks and opponents into the debate cue pool', () => {
    const input = sampleInput({
      skin: { id: 'election_debate_2010s', jobId: 'candidate', label: 'Candidate', palette: '2010s' },
      context: {
        city: 'london',
        year: 2015,
        clout: 72,
        reputation: 61,
        pressHeat: 38,
        rivals: ['Alderman Pike'],
      },
      seedPayload: { policyPlanks: ['homes before speculation', 'fund the clinics'], constituency: 'Camden North' },
    });
    const live = createLiveState(input, LIVE_SKINS.election_debate, seeded(5));
    expect(live.cues.length).toBeGreaterThan(LIVE_SKINS.election_debate.cues.length);
    expect(live.cues.map((cue) => cue.label).join(' ')).toContain('homes before speculation');
    expect(live.cues.map((cue) => cue.label).join(' ')).toContain('Alderman Pike');
    expect(live.showLabel).toContain('CAMDEN NORTH');
    expect(live.context.policyPlanks).toHaveLength(2);
    expect(buildCues(LIVE_SKINS.concert_tour, live.context)).toHaveLength(LIVE_SKINS.concert_tour.cues.length);
  });

  it('charges every debate promise against the budget and swings voters away', () => {
    const live = debate();
    live.activeCue = cueOf(LIVE_SKINS.election_debate, 'budget');
    expect(safeMove(live).ok).toBe(true);
    expect(live.budgetRisk).toBeGreaterThan(0);
    expect(live.stats.promised).toBe(1);

    live.activeCue = cueOf(LIVE_SKINS.election_debate, 'budget');
    const risk = live.budgetRisk;
    showstopperMove(live, zeroRng);
    expect(live.budgetRisk).toBeGreaterThan(risk);

    const calmVoters = debate();
    calmVoters.hype = 60;
    calmVoters.composure = 70;
    calmVoters.budgetRisk = 0;
    const spentVoters = debate();
    spentVoters.hype = 60;
    spentVoters.composure = 70;
    spentVoters.budgetRisk = 90;
    expect(voterSwing(calmVoters)).toBeGreaterThan(voterSwing(spentVoters));
    expect(summarizeLive(spentVoters).metrics.voterSwing).toBe(voterSwing(spentVoters));
    expect(liveScore(spentVoters)).toBeLessThan(liveScore(calmVoters));
    expect(summarizeLive(spentVoters).incidents).toContain('budget_overrun');
  });

  it('leaves the budget untouched outside the debate', () => {
    const live = state();
    safeMove(live);
    showstopperMove(live, zeroRng);
    expect(live.budgetRisk).toBe(0);
    expect(live.stats.promised).toBe(0);
    expect(summarizeLive(live).metrics.voterSwing).toBe(0);
  });
});
