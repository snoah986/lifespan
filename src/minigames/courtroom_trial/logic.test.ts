import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import {
  COURTROOM_TRIAL_ID,
  buildCourtResult,
  courtScore,
  createCourtState,
  createCourtConfig,
  crossWitness,
  executeCourtAction,
  objectToClaim,
  presentExhibit,
  rebutClaim,
  selectPanel,
  selectedWitness,
  summarizeCourt,
  tickCourt,
  type CourtClaimState,
} from './logic';
import { COURT_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

function state(overrides: Record<string, unknown> = {}, seed = 1) {
  return createCourtState(sampleInput(overrides), COURT_SKINS.criminal_defense, seeded(seed));
}

function makeClaim(overrides: Partial<CourtClaimState> = {}): CourtClaimState {
  return {
    id: 99,
    text: 'The Crown says the CCTV clock was accurate.',
    impact: -8,
    objectionable: true,
    kind: 'timeline',
    windowTotalMs: 2000,
    windowMs: 1800,
    resolved: false,
    ...overrides,
  };
}

describe('courtroom logic', () => {
  it('starts deterministically with a live claim and selected exhibit', () => {
    const a = state({}, 7);
    const b = state({}, 7);
    expect(a.activeClaim?.text).toBe(b.activeClaim?.text);
    expect(a.jurySway).toBe(50);
    expect(a.composure).toBe(100);
    expect(a.selectedPanel).toBe('exhibits');
    expect(a.selectedIndex).toBe(0);
    expect(a.config.sessionSeconds).toBe(75);
  });

  it('scales claim cadence and objection windows with difficulty and intensity', () => {
    const calm = createCourtConfig(sampleInput({ difficulty: 0, intensity: 'minimal' }));
    const hard = createCourtConfig(sampleInput({ difficulty: 1, intensity: 'intense' }));
    expect(calm.claimIntervalMs).toBeGreaterThan(hard.claimIntervalMs);
    expect(calm.objectionWindowMs).toBeGreaterThan(hard.objectionWindowMs);
    expect(calm.sessionSeconds).toBe(30);
    expect(hard.sessionSeconds).toBe(150);
  });

  it('enters a strong exhibit and refuses to reuse it', () => {
    const court = state();
    const before = court.jurySway;
    const outcome = presentExhibit(court);
    expect(outcome.ok).toBe(true);
    expect(court.exhibits[0]!.used).toBe(true);
    expect(court.jurySway).toBeGreaterThan(before);
    expect(presentExhibit(court).ok).toBe(false);
  });

  it('cross-examines witnesses until a concession, then refuses more pressure', () => {
    const court = state();
    selectPanel(court, 'witnesses');
    court.selectedIndex = 0;
    const witness = selectedWitness(court);
    for (let index = 0; index < 8; index++) crossWitness(court);
    expect(witness.broken).toBe(true);
    expect(witness.pressure).toBeGreaterThanOrEqual(witness.resistance);
    expect(court.stats.witnessBreaks).toBe(1);
    expect(court.jurySway).toBeGreaterThan(50);
    expect(crossWitness(court).ok).toBe(false);
  });

  it('sustains a timely objection and overrules a bad one', () => {
    const court = state();
    court.activeClaim = makeClaim();
    const before = court.jurySway;
    expect(objectToClaim(court).ok).toBe(true);
    expect(court.stats.sustained).toBe(1);
    expect(court.jurySway).toBeGreaterThan(before);

    court.activeClaim = makeClaim({ objectionable: false, text: 'The Crown accepts service was proper.' });
    const after = court.jurySway;
    expect(objectToClaim(court).ok).toBe(true);
    expect(court.stats.overruled).toBe(1);
    expect(court.jurySway).toBeLessThan(after);
  });

  it('lets an unanswered claim land when its window closes', () => {
    const court = state();
    court.activeClaim = makeClaim({ windowMs: 100, windowTotalMs: 100 });
    const before = court.jurySway;
    tickCourt(court, 120, seeded(2));
    expect(court.stats.claimsLanded).toBe(1);
    expect(court.stats.claimsMissed).toBe(1);
    expect(court.jurySway).toBeLessThan(before);
    expect(court.activeClaim).toBeNull();
  });

  it('rebuts a live claim for less than a sustained objection', () => {
    const court = state();
    court.activeClaim = makeClaim({ impact: -10 });
    const before = court.jurySway;
    expect(rebutClaim(court).ok).toBe(true);
    expect(court.stats.rebuttals).toBe(1);
    expect(court.jurySway).toBeLessThan(before);
    expect(court.composure).toBeLessThan(100);
    expect(rebutClaim(court).ok).toBe(true);
  });

  it('executes all four actions through one entry point', () => {
    const court = state();
    expect(executeCourtAction(court, 'present').ok).toBe(true);
    court.selectedIndex = 0;
    expect(executeCourtAction(court, 'cross').ok).toBe(true);
    court.activeClaim = makeClaim();
    expect(executeCourtAction(court, 'object').ok).toBe(true);
    expect(executeCourtAction(court, 'rebut').ok).toBe(true);
  });

  it('ends at the session clock with a valid result', () => {
    const input = sampleInput({ targetDurationSec: 20 });
    const court = createCourtState(input, COURT_SKINS.criminal_defense, seeded(4));
    let result = tickCourt(court, 20_500, seeded(4));
    // tickCourt clamps one frame; drive the clock in realistic frames.
    for (let index = 0; index < 220 && !result.finished; index++) {
      result = tickCourt(court, 100, seeded(index));
    }
    expect(result.finished).toBe(true);
    expect(court.reason).toBe('verdict');
    const summary = summarizeCourt(court);
    expect(summary.metrics.sessionSeconds).toBe(20);
    const built = buildCourtResult(court, input, 20_500, false);
    expect(MinigameResultSchema.safeParse(built).success).toBe(true);
    expect(built.score).toBeGreaterThanOrEqual(0);
    expect(built.score).toBeLessThanOrEqual(1);
    expect(built.incidents.length).toBeGreaterThan(0);
  });

  it('records a mistrial when the room is lost', () => {
    const court = state();
    court.jurySway = 0;
    const result = tickCourt(court, 16, seeded(5));
    expect(result.finished).toBe(true);
    expect(result.reason).toBe('mistrial');
    expect(court.finished).toBe(true);
  });

  it('keeps score bounded and gives mastery only to played sessions', () => {
    const court = state();
    court.jurySway = 100;
    court.composure = 100;
    expect(courtScore(court)).toBeLessThanOrEqual(1);
    expect(courtScore(court)).toBeGreaterThan(0.5);
    const played = buildCourtResult(court, sampleInput(), 1000, false);
    const auto = buildCourtResult(court, sampleInput(), 1000, true);
    expect(Object.keys(played.attributeGains).length).toBeGreaterThan(0);
    expect(Object.keys(auto.attributeGains).length).toBe(0);
    expect(COURTROOM_TRIAL_ID).toBe('courtroom_trial');
  });
});
