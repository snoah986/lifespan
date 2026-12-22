import { describe, expect, it } from 'vitest';
import { MinigameResultSchema, gradeForScore, type MinigameInput } from '../types';
import {
  FEEDBACK_MS,
  FOCUS_COUNT,
  LAW_ROWS,
  LEGAL_PACING,
  MAX_STEP_MS,
  QUALITY_BOTH,
  QUALITY_EVIDENCE_ONLY,
  QUALITY_LAW_ONLY,
  QUALITY_NEITHER,
  SUBMIT_POS,
  advanceFeedback,
  attributeGainsFor,
  buildResult,
  clearChoice,
  computeScore,
  confirmFocus,
  createLegalConfig,
  createLegalState,
  currentRound,
  focusPanel,
  incidentsFrom,
  masteryGainFor,
  metricsFrom,
  moveFocus,
  outcomeFor,
  planRounds,
  qualityFor,
  selectAt,
  submitArgument,
  summarizeLegal,
  switchSide,
  tickLegal,
  type LegalState,
} from './logic';
import { resolveLegalSkin, type LegalSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function makeState(overrides: Partial<MinigameInput> = {}, seed = 'session'): {
  input: MinigameInput;
  skin: LegalSkin;
  state: LegalState;
} {
  const input = sampleInput(overrides);
  const skin = resolveLegalSkin(input);
  const state = createLegalState(input, skin, seeded(seed));
  return { input, skin, state };
}

/** Choose the right or wrong rule and proof for the current round and submit. */
function answerCurrent(state: LegalState, lawRight: boolean, proofRight: boolean) {
  const round = currentRound(state);
  if (!round) throw new Error('no current round');
  const lawIndex = lawRight ? round.lawAnswer : (round.lawAnswer + 1) % 4;
  const proofIndex = proofRight ? round.evidenceAnswer : (round.evidenceAnswer + 1) % 4;
  selectAt(state, lawIndex);
  selectAt(state, LAW_ROWS + proofIndex);
  return confirmFocus(state);
}

function tickFor(state: LegalState, totalMs: number): void {
  let remaining = totalMs;
  while (remaining > 0) {
    const step = Math.min(MAX_STEP_MS, remaining);
    tickLegal(state, step);
    remaining -= step;
  }
}

describe('legal argument configuration', () => {
  it('derives the clock and round count from target duration, difficulty and intensity', () => {
    const input = sampleInput({ targetDurationSec: 75, difficulty: 0.5, intensity: 'standard' });
    const config = createLegalConfig(input, 5);
    expect(config.sessionSeconds).toBe(75);
    expect(config.plannedRounds).toBe(2);
    expect(config.secondsPerRound).toBeCloseTo(40, 5);

    const minimal = createLegalConfig(sampleInput({ intensity: 'minimal', targetDurationSec: 75 }), 5);
    const standard = createLegalConfig(sampleInput({ intensity: 'standard', targetDurationSec: 75 }), 5);
    const intense = createLegalConfig(sampleInput({ intensity: 'intense', targetDurationSec: 75 }), 5);
    expect(minimal.plannedRounds).toBeLessThan(standard.plannedRounds);
    expect(intense.plannedRounds).toBeGreaterThan(standard.plannedRounds);
    expect(LEGAL_PACING.minimal.timeMultiplier).toBeGreaterThan(LEGAL_PACING.intense.timeMultiplier);

    const easy = createLegalConfig(sampleInput({ difficulty: 0, targetDurationSec: 75 }), 5);
    const hard = createLegalConfig(sampleInput({ difficulty: 1, targetDurationSec: 75 }), 5);
    // About forty seconds a case at any difficulty: people have to read them.
    expect(hard.plannedRounds).toBeGreaterThanOrEqual(easy.plannedRounds);
    expect(75 / hard.plannedRounds).toBeGreaterThan(30);
  });

  it('caps rounds to the pool and clamps odd durations', () => {
    const long = createLegalConfig(sampleInput({ targetDurationSec: 300 }), 5);
    expect(long.plannedRounds).toBe(5);
    expect(long.sessionSeconds).toBe(300);
    const short = createLegalConfig(sampleInput({ targetDurationSec: 1 }), 5);
    expect(short.sessionSeconds).toBe(15);
    expect(short.plannedRounds).toBe(1);
    const tinyPool = createLegalConfig(sampleInput({ targetDurationSec: 150 }), 3);
    expect(tinyPool.plannedRounds).toBe(3);
  });
});

describe('legal argument rounds', () => {
  it('plans the same rounds for the same seed and shuffles option order', () => {
    const input = sampleInput({ targetDurationSec: 150 });
    const skin = resolveLegalSkin(input);
    const config = createLegalConfig(input, skin.challenges.length);
    const first = planRounds(skin, config, seeded('plan'));
    const second = planRounds(skin, config, seeded('plan'));
    expect(first).toEqual(second);
    expect(first).toHaveLength(config.plannedRounds);
    expect(new Set(first.map((round) => round.challengeId)).size).toBe(first.length);

    const another = planRounds(skin, config, seeded('different-plan'));
    const signature = (rounds: typeof first) =>
      rounds.map((round) => `${round.challengeId}:${round.lawAnswer}:${round.evidenceAnswer}`).join('|');
    expect(signature(another)).not.toBe(signature(first));
  });

  it('keeps every option and marks exactly one correct rule and proof per round', () => {
    const { skin, state } = makeState({ targetDurationSec: 150 }, 'options');
    for (const round of state.rounds) {
      const source = skin.challenges.find((challenge) => challenge.id === round.challengeId);
      expect(source).toBeDefined();
      expect(round.laws).toHaveLength(4);
      expect(round.proofs).toHaveLength(4);
      expect(new Set(round.laws.map((option) => option.title))).toEqual(
        new Set(source!.laws.map((option) => option.title)),
      );
      expect(new Set(round.proofs.map((option) => option.title))).toEqual(
        new Set(source!.evidence.map((option) => option.title)),
      );
      expect(round.laws[round.lawAnswer]?.correct).toBe(true);
      expect(round.proofs[round.evidenceAnswer]?.correct).toBe(true);
      expect(round.why).toBe(source!.why);
    }
  });

  it('moves focus through both columns, the submit button and back', () => {
    const { state } = makeState();
    expect(focusPanel(state)).toBe('law');
    moveFocus(state, 1);
    expect(state.focus).toBe(1);
    moveFocus(state, -1);
    expect(state.focus).toBe(0);
    moveFocus(state, -1);
    expect(state.focus).toBe(FOCUS_COUNT - 1);
    expect(focusPanel(state)).toBe('submit');
    moveFocus(state, 1);
    expect(state.focus).toBe(0);

    selectAt(state, 2);
    expect(state.lawChoice).toBe(2);
    expect(state.focus).toBe(LAW_ROWS + 2);
    expect(focusPanel(state)).toBe('evidence');
    switchSide(state);
    expect(state.focus).toBe(2);
    switchSide(state);
    expect(state.focus).toBe(LAW_ROWS + 2);

    selectAt(state, LAW_ROWS + 1);
    expect(state.evidenceChoice).toBe(1);
    expect(state.focus).toBe(SUBMIT_POS);
    expect(focusPanel(state)).toBe('submit');
    switchSide(state);
    expect(state.focus).toBe(LAW_ROWS + 1);

    clearChoice(state);
    expect(state.lawChoice).toBeNull();
    expect(state.evidenceChoice).toBeNull();
    expect(state.focus).toBe(0);
  });

  it('moves focus to the other column or to submit as picks are made', () => {
    const { state } = makeState();
    selectAt(state, 3);
    expect(state.lawChoice).toBe(3);
    expect(state.focus).toBe(LAW_ROWS + 3);

    const other = makeState({}, 'other').state;
    selectAt(other, LAW_ROWS + 1);
    expect(other.evidenceChoice).toBe(1);
    expect(other.lawChoice).toBeNull();
    expect(other.focus).toBe(1);
  });

  it('refuses to submit until both a rule and a proof are chosen', () => {
    const { state } = makeState();
    expect(submitArgument(state)).toBeNull();
    expect(state.message).toMatch(/Pick one rule/);
    expect(state.phase).toBe('select');

    selectAt(state, 0);
    expect(submitArgument(state)).toBeNull();
    expect(state.phase).toBe('select');

    selectAt(state, LAW_ROWS + 0);
    expect(state.phase).toBe('select');
    expect(state.focus).toBe(SUBMIT_POS);
    const feedback = submitArgument(state);
    expect(feedback).not.toBeNull();
    expect(state.phase).toBe('feedback');
    expect(state.message).toBeNull();
  });

  it('scores both, rule-only, proof-only and neither as different qualities', () => {
    expect(outcomeFor(true, true)).toBe('both');
    expect(outcomeFor(true, false)).toBe('law_only');
    expect(outcomeFor(false, true)).toBe('evidence_only');
    expect(outcomeFor(false, false)).toBe('neither');
    expect(qualityFor(true, true)).toBe(QUALITY_BOTH);
    expect(qualityFor(true, false)).toBe(QUALITY_LAW_ONLY);
    expect(qualityFor(false, true)).toBe(QUALITY_EVIDENCE_ONLY);
    expect(qualityFor(false, false)).toBe(QUALITY_NEITHER);
    expect(QUALITY_BOTH).toBeGreaterThan(QUALITY_LAW_ONLY);
    expect(QUALITY_LAW_ONLY).toBeGreaterThan(QUALITY_EVIDENCE_ONLY);
    expect(QUALITY_EVIDENCE_ONLY).toBeGreaterThan(QUALITY_NEITHER);
  });
});

describe('legal argument session flow', () => {
  it('records each combination and averages the quality over all planned rounds', () => {
    const { input, skin, state } = makeState({ targetDurationSec: 210, difficulty: 0.5 }, 'score-flow');
    expect(state.rounds).toHaveLength(5);

    const sequence: ReadonlyArray<readonly [boolean, boolean]> = [
      [true, true],
      [true, false],
      [false, true],
      [false, false],
      [true, true],
    ];
    sequence.forEach(([lawRight, proofRight], index) => {
      expect(state.roundIndex).toBe(index);
      expect(state.phase).toBe('select');
      const feedback = answerCurrent(state, lawRight, proofRight);
      expect(feedback).not.toBeNull();
      expect(state.phase).toBe('feedback');
      expect(state.records).toHaveLength(index + 1);
      expect(advanceFeedback(state)).toBe(true);
    });

    expect(state.finished).toBe(true);
    expect(state.phase).toBe('finished');
    expect(state.stats).toEqual({
      answered: 5,
      bothMatched: 2,
      lawMatched: 3,
      evidenceMatched: 3,
      missed: 0,
    });
    const summary = summarizeLegal(state);
    expect(summary.plannedRounds).toBe(5);
    expect(summary.answeredRounds).toBe(5);
    expect(summary.qualitySum).toBeCloseTo(2.75, 5);
    expect(computeScore(summary)).toBeCloseTo(0.55, 5);

    const result = buildResult(input, summary, skin, { autoResolved: false, durationMs: state.elapsedMs });
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.score).toBe(0.55);
    expect(result.grade).toBe(gradeForScore(0.55));
    expect(result.grade).toBe('fair');
    expect(result.completed).toBe(true);
    expect(result.autoResolved).toBe(false);
    expect(result.sessionId).toBe(input.sessionId);
    expect(result.archetype).toBe('legal_argument');
    expect(Object.keys(result.attributeGains).sort()).toEqual([...skin.attributes].sort());
    for (const gain of Object.values(result.attributeGains)) {
      expect(gain).toBeGreaterThanOrEqual(0);
      expect(gain).toBeLessThanOrEqual(1);
    }
    expect(result.masteryGain).toBeGreaterThanOrEqual(0.2);
    expect(result.masteryGain).toBeLessThanOrEqual(0.6);
    expect(result.metrics.roundsPlanned).toBe(5);
    expect(result.metrics.roundsAnswered).toBe(5);
    expect(result.metrics.bothMatched).toBe(2);
    expect(result.metrics.missed).toBe(0);
    expect(result.incidents).toEqual([]);
  });

  it('gives full marks and a clean advocacy incident when every round matches both', () => {
    const { input, skin, state } = makeState({ targetDurationSec: 75 }, 'perfect');
    const planned = state.rounds.length;
    for (let i = 0; i < planned; i++) {
      const feedback = answerCurrent(state, true, true);
      expect(feedback?.outcome).toBe('both');
      advanceFeedback(state);
    }
    expect(state.finished).toBe(true);
    const summary = summarizeLegal(state);
    expect(computeScore(summary)).toBe(1);
    expect(incidentsFrom(summary)).toContain('clean_advocacy');
    expect(metricsFrom(summary).accuracy).toBe(1);
    const result = buildResult(input, summary, skin, { autoResolved: false, durationMs: 1000 });
    expect(result.score).toBe(1);
    expect(result.grade).toBe('excellent');
    expect(result.incidents).toContain('clean_advocacy');
  });

  it('flags a session that got the rules right but the proof wrong', () => {
    const { state } = makeState({ targetDurationSec: 75 }, 'law-only');
    const planned = state.rounds.length;
    for (let i = 0; i < planned; i++) {
      expect(answerCurrent(state, true, false)?.outcome).toBe('law_only');
      advanceFeedback(state);
    }
    const summary = summarizeLegal(state);
    expect(computeScore(summary)).toBeCloseTo(0.45, 5);
    expect(incidentsFrom(summary)).toEqual(['right_rule_wrong_proof']);
    expect(state.stats.lawMatched).toBe(planned);
    expect(state.stats.evidenceMatched).toBe(0);
  });

  it('keeps the clock frozen during feedback and advances after the feedback delay', () => {
    const { state } = makeState({ targetDurationSec: 75 }, 'feedback');
    const feedback = answerCurrent(state, true, true);
    expect(feedback?.outcome).toBe('both');
    const elapsedBefore = state.elapsedMs;

    tickFor(state, FEEDBACK_MS - MAX_STEP_MS);
    expect(state.phase).toBe('feedback');
    expect(state.roundIndex).toBe(0);
    expect(state.elapsedMs).toBe(elapsedBefore);

    tickLegal(state, MAX_STEP_MS);
    expect(state.phase).toBe('select');
    expect(state.roundIndex).toBe(1);
    expect(state.lawChoice).toBeNull();
    expect(state.evidenceChoice).toBeNull();
    expect(state.focus).toBe(0);
    expect(state.feedback).toBeNull();
    expect(state.elapsedMs).toBe(elapsedBefore);

    // Clicking / pressing Enter during feedback moves on early.
    answerCurrent(state, true, true);
    expect(state.phase).toBe('feedback');
    expect(advanceFeedback(state)).toBe(true);
    expect(state.roundIndex).toBe(2);
  });

  it('runs the court clock out, counts remaining challenges as missed and finishes', () => {
    const { state } = makeState({ targetDurationSec: 75 }, 'timeout');
    expect(state.rounds).toHaveLength(2);
    const first = answerCurrent(state, true, true);
    expect(first?.outcome).toBe('both');
    advanceFeedback(state);

    tickFor(state, 74_900);
    expect(state.finished).toBe(false);
    expect(state.elapsedMs).toBe(74_900);
    tickFor(state, 200);
    expect(state.finished).toBe(true);
    expect(state.phase).toBe('finished');
    expect(state.stats.answered).toBe(1);
    expect(state.stats.bothMatched).toBe(1);
    expect(state.stats.missed).toBe(1);
    expect(state.records).toHaveLength(1);

    const summary = summarizeLegal(state);
    expect(summary.elapsedMs).toBe(75_000);
    expect(computeScore(summary)).toBeCloseTo(0.5, 5);
    expect(metricsFrom(summary).resolvedRate).toBe(1);
    expect(metricsFrom(summary).timeUsedSec).toBe(75);

    const after = tickLegal(state, 100);
    expect(after.finished).toBe(true);
    expect(state.elapsedMs).toBe(75_000);
  });

  it('marks every unanswered challenge missed when the clock expires immediately', () => {
    const { state } = makeState({ targetDurationSec: 30 }, 'stall');
    const planned = state.rounds.length;
    tickFor(state, 30_200);
    expect(state.finished).toBe(true);
    expect(state.stats.missed).toBe(planned);
    expect(state.stats.answered).toBe(0);
    const summary = summarizeLegal(state);
    expect(computeScore(summary)).toBe(0);
    expect(incidentsFrom(summary)).toContain('let_the_clock_run_out');
    expect(metricsFrom(summary).bothMatched).toBe(0);
    expect(metricsFrom(summary).roundsPlanned).toBe(planned);
  });

  it('ignores input after the session is finished', () => {
    const { state } = makeState({ targetDurationSec: 30 }, 'closed');
    tickFor(state, 31_000);
    expect(state.finished).toBe(true);
    const elapsed = state.elapsedMs;
    expect(selectAt(state, 0)).toBeNull();
    expect(submitArgument(state)).toBeNull();
    expect(confirmFocus(state)).toBeNull();
    moveFocus(state, 1);
    switchSide(state);
    clearChoice(state);
    tickLegal(state, 100);
    expect(state.elapsedMs).toBe(elapsed);
  });

  it('scales mastery gain and attribute gains sensibly', () => {
    expect(masteryGainFor(0)).toBeCloseTo(0.2, 5);
    expect(masteryGainFor(1)).toBeCloseTo(0.6, 5);
    const skin = resolveLegalSkin(sampleInput());
    const low = attributeGainsFor(0.2, skin);
    const high = attributeGainsFor(0.9, skin);
    for (const id of skin.attributes) {
      expect(high[id] ?? 0).toBeGreaterThan(low[id] ?? 0);
    }
  });
});
