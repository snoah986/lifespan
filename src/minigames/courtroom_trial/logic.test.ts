import { describe, expect, it } from 'vitest';
import { MinigameResultSchema } from '../types';
import type { RandomStream } from '../../engine/rng';
import {
  COURTROOM_TRIAL_ID,
  availableCourtActions,
  buildCourtResult,
  courtScore,
  createCourtConfig,
  createCourtState,
  crossWitness,
  enterPlea,
  executeCourtAction,
  objectToClaim,
  presentExhibit,
  selectCourtItem,
  selectPanel,
  selectedWitness,
  summarizeCourt,
  swingChance,
  tickCourt,
  toggleCourtSpeed,
  type CourtClaimState,
} from './logic';
import { COURT_SKINS } from './skins';
import { sampleInput, seeded } from './testFixtures';

function state(overrides: Record<string, unknown> = {}, seed = 1) {
  return createCourtState(sampleInput(overrides), COURT_SKINS.criminal_defense, seeded(seed));
}

/** Stub stream so the swing's single roll is deterministic. */
function roll(value: number): RandomStream {
  return { next: () => value } as unknown as RandomStream;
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
  it('starts from the world case file and deterministic fallbacks', () => {
    const court = state({}, 7);
    expect(court.caseLabel).toBe('CASE-WORLD-0007 · suspect_hale');
    expect(court.context.caseId).toBe('CASE-WORLD-0007');
    expect(court.caseFile.witnessIds).toEqual(['witness_hale', 'witness_voss', 'witness_reed']);
    expect(court.caseFile.forensicClues).toEqual(['cctv clock drift', 'partial fingerprint']);
    expect(court.exhibits.length).toBe(6);
    expect(court.exhibits[4]!.kind).toBe('case_file');
    expect(court.selectedPanel).toBe('exhibits');
    expect(court.selectedIndex).toBe(0);
    expect(court.verdict).toBeNull();
    expect(court.activeClaim?.text).toBeDefined();

    const fallback = createCourtState(
      sampleInput({ context: undefined }),
      COURT_SKINS.civil_regulatory,
      seeded(1),
    );
    expect(fallback.context.caseId).toMatch(/^CASE-\d{4}-/);
    expect(fallback.caseFile.suspectId).toMatch(/^suspect_/);
    expect(fallback.caseLabel.length).toBeGreaterThan(5);
  });

  it('clamps routine and high-stakes clocks and gates speed control', () => {
    const calm = createCourtConfig(sampleInput({ difficulty: 0, intensity: 'minimal' }));
    const hard = createCourtConfig(sampleInput({ difficulty: 1, intensity: 'intense' }));
    expect(calm.claimIntervalMs).toBeGreaterThan(hard.claimIntervalMs);
    expect(calm.objectionWindowMs).toBeGreaterThan(hard.objectionWindowMs);
    expect(calm.sessionSeconds).toBe(30);
    expect(calm.speedEnabled).toBe(false);
    expect(hard.sessionSeconds).toBe(150);
    expect(hard.speedEnabled).toBe(true);
  });

  it('enters a strong exhibit, updates the file, and refuses reuse', () => {
    const court = state();
    const before = court.jurySway;
    const outcome = presentExhibit(court);
    expect(outcome.ok).toBe(true);
    expect(court.exhibits[0]!.used).toBe(true);
    expect(court.jurySway).toBeGreaterThan(before);
    expect(court.caseFile.evidenceStrength).toBeGreaterThan(0);
    expect(presentExhibit(court).ok).toBe(false);
  });

  it('cross-examines witnesses until a concession, then refuses more pressure', () => {
    const court = state();
    selectPanel(court, 'witnesses');
    selectCourtItem(court, 0);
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

  it('enters a plea, sets a verdict and produces multiplier output', () => {
    const court = state();
    court.jurySway = 80;
    expect(enterPlea(court).ok).toBe(true);
    expect(court.finished).toBe(true);
    expect(court.reason).toBe('plea');
    expect(court.verdict).toBe('acquitted');
    expect(court.stats.pleas).toBe(1);
    expect(court.sentenceMultiplier).toBe(0);
    expect(court.payoutMultiplier).toBeGreaterThanOrEqual(1);
    expect(court.reputationDelta).toBeGreaterThan(0);

    const lost = state();
    lost.jurySway = 10;
    enterPlea(lost);
    expect(lost.verdict).toBe('convicted');
    expect(lost.sentenceMultiplier).toBeGreaterThan(1);
    expect(lost.payoutMultiplier).toBeLessThan(1);

    const settled = createCourtState(sampleInput(), COURT_SKINS.civil_regulatory, seeded(3));
    settled.jurySway = 70;
    enterPlea(settled);
    expect(settled.verdict).toBe('settled');
    expect(settled.sentenceMultiplier).toBe(0.55);

    const parole = createCourtState(sampleInput(), COURT_SKINS.prison_parole, seeded(3));
    parole.jurySway = 20;
    enterPlea(parole);
    expect(parole.verdict).toBe('denied');
  });

  it('executes every action through one entry point', () => {
    const court = state();
    expect(executeCourtAction(court, 'present').ok).toBe(true);
    selectPanel(court, 'witnesses');
    selectCourtItem(court, 0);
    expect(executeCourtAction(court, 'cross').ok).toBe(true);
    court.activeClaim = makeClaim();
    expect(executeCourtAction(court, 'swing', roll(0)).ok).toBe(true);
    court.activeClaim = makeClaim();
    expect(executeCourtAction(court, 'object').ok).toBe(true);
    expect(executeCourtAction(court, 'plea').ok).toBe(true);
    expect(court.finished).toBe(true);
  });

  it('enables 2x on long sessions and double-clocks the ticks', () => {
    const long = state();
    expect(long.config.speedEnabled).toBe(true);
    expect(toggleCourtSpeed(long).ok).toBe(true);
    expect(long.speed).toBe(2);
    tickCourt(long, 100, seeded(1));
    expect(long.elapsedMs).toBe(200);
    expect(toggleCourtSpeed(long).ok).toBe(true);
    expect(long.speed).toBe(1);

    const short = createCourtState(
      sampleInput({ targetDurationSec: 30 }),
      COURT_SKINS.criminal_defense,
      seeded(1),
    );
    expect(short.config.speedEnabled).toBe(false);
    expect(toggleCourtSpeed(short).ok).toBe(false);
    expect(short.speed).toBe(1);
  });

  it('ends at the session clock with a valid result and output fields', () => {
    const input = sampleInput({ targetDurationSec: 30 });
    const court = createCourtState(input, COURT_SKINS.criminal_defense, seeded(4));
    let result = tickCourt(court, 30_500, seeded(4));
    for (let index = 0; index < 400 && !result.finished; index++) {
      result = tickCourt(court, 100, seeded(index));
    }
    expect(result.finished).toBe(true);
    expect(court.reason).toBe('verdict');
    const summary = summarizeCourt(court);
    expect(summary.metrics.sessionSeconds).toBe(30);
    expect(summary.verdict).toBe(court.verdict);
    const built = buildCourtResult(court, input, 30_500, false);
    expect(MinigameResultSchema.safeParse(built).success).toBe(true);
    expect(built.score).toBeGreaterThanOrEqual(0);
    expect(built.score).toBeLessThanOrEqual(1);
    expect(built.verdict).toBe(court.verdict);
    expect(built.sentenceMultiplier).toBeGreaterThanOrEqual(0);
    expect(built.payoutMultiplier).toBeGreaterThanOrEqual(0);
    expect(typeof built.reputationDelta).toBe('number');
    expect(built.incidents.length).toBeGreaterThan(0);
  });

  it('records a mistrial when the room is lost', () => {
    const court = state();
    court.jurySway = 0;
    const result = tickCourt(court, 16, seeded(5));
    expect(result.finished).toBe(true);
    expect(result.reason).toBe('mistrial');
    expect(court.finished).toBe(true);
    expect(court.verdict).toBe('convicted');
    expect(court.sentenceMultiplier).toBeGreaterThan(1);
  });

  it('keeps score bounded and gives mastery only to played sessions', () => {
    const court = state();
    court.jurySway = 100;
    court.composure = 100;
    court.caseFile.evidenceStrength = 100;
    expect(courtScore(court)).toBeLessThanOrEqual(1);
    expect(courtScore(court)).toBeGreaterThan(0.5);
    const played = buildCourtResult(court, sampleInput(), 1000, false);
    const auto = buildCourtResult(court, sampleInput(), 1000, true);
    expect(Object.keys(played.attributeGains).length).toBeGreaterThan(0);
    expect(Object.keys(auto.attributeGains).length).toBe(0);
    expect(auto.score).toBeLessThanOrEqual(0.7);
    expect(COURTROOM_TRIAL_ID).toBe('courtroom_trial');
  });

  it('offers four actions whether or not opposing counsel has a live point', () => {
    const court = state();
    expect(availableCourtActions(court)).toHaveLength(4);
    expect(availableCourtActions(court)).not.toContain('swing');
    court.activeClaim = null;
    expect(availableCourtActions(court)).toHaveLength(4);
    expect(availableCourtActions(court)).not.toContain('swing');
    expect(availableCourtActions()).toHaveLength(4);
    expect(executeCourtAction(court, 'swing', roll(0)).ok).toBe(false);
    expect(court.status).toContain('no live point');
  });

  it('lands a swing for a momentum-scaled jury gain and strikes the point', () => {
    const court = state();
    court.activeClaim = makeClaim();
    court.risk.streak = 4;
    court.risk.bestStreak = 4;
    court.risk.momentum = 0.6;
    const before = court.jurySway;
    const outcome = executeCourtAction(court, 'swing', roll(0));
    expect(outcome.ok).toBe(true);
    expect(outcome.action).toBe('swing');
    expect(court.stats.swings).toBe(1);
    expect(court.stats.swingsLanded).toBe(1);
    expect(court.activeClaim).toBeNull();
    expect(court.jurySway).toBeGreaterThan(before);
    expect(court.lastOutcome).toBe('good');
    expect(court.risk.streak).toBe(5);
    expect(court.risk.gambleWins).toBe(1);
    expect(summarizeCourt(court).incidents).toContain('gamble_landed');
  });

  it('sustains a failed swing against the player and breaks the streak', () => {
    const court = state();
    court.activeClaim = makeClaim();
    court.risk.streak = 6;
    court.risk.momentum = 0.8;
    court.risk.bestStreak = 6;
    court.jurySway = 60;
    court.composure = 90;
    const outcome = executeCourtAction(court, 'swing', roll(0.999));
    expect(outcome.ok).toBe(true);
    expect(court.jurySway).toBe(53);
    expect(court.composure).toBe(81);
    expect(court.risk.streak).toBe(0);
    expect(court.risk.gambleLosses).toBe(1);
    const summary = summarizeCourt(court);
    expect(summary.metrics.swings).toBe(1);
    expect(summary.metrics.swingsLanded).toBe(0);
    expect(summary.metrics.gambleLosses).toBe(1);
    expect(summary.incidents).toContain('gamble_missed');
  });

  it('is deterministic for the same seed and swing sequence', () => {
    const play = (seed: number) => {
      const court = state({}, seed);
      for (let index = 0; index < 3; index += 1) {
        court.activeClaim = makeClaim();
        executeCourtAction(court, 'swing', seeded(seed + index));
      }
      return { summary: summarizeCourt(court), risk: court.risk, sway: court.jurySway };
    };
    expect(play(11)).toEqual(play(11));
  });

  it('reports the streak tier, momentum and gamble metrics in the result', () => {
    const court = state();
    court.activeClaim = makeClaim();
    executeCourtAction(court, 'object');
    court.activeClaim = makeClaim();
    executeCourtAction(court, 'object');
    expect(court.risk.streak).toBe(2);
    expect(summarizeCourt(court).metrics.tier).toBe(1);
    court.risk.momentum = 0.5;
    tickCourt(court, 100, seeded(1));
    expect(court.risk.momentum).toBeLessThan(0.5);

    const summary = summarizeCourt(court);
    for (const key of ['streak', 'bestStreak', 'momentum', 'tier', 'gambles', 'gambleWins', 'gambleLosses', 'gambleRate']) {
      expect(typeof summary.metrics[key]).toBe('number');
    }
    const built = buildCourtResult(court, sampleInput(), 12_000, false);
    expect(MinigameResultSchema.safeParse(built).success).toBe(true);
    expect(built.metrics.bestStreak).toBe(2);
    expect(built.metrics.momentum).toBeGreaterThanOrEqual(0);
  });

  it('keeps swing odds inside a gamble band as evidence and difficulty change', () => {
    const easy = state({ difficulty: 0 });
    easy.caseFile.evidenceStrength = 100;
    easy.activeClaim = makeClaim();
    const hard = state({ difficulty: 1 });
    hard.caseFile.evidenceStrength = 0;
    hard.activeClaim = makeClaim();
    expect(swingChance(easy)).toBeGreaterThan(swingChance(hard));
    expect(swingChance(hard)).toBeGreaterThanOrEqual(0.22);
    expect(swingChance(easy)).toBeLessThanOrEqual(0.74);
  });
});
