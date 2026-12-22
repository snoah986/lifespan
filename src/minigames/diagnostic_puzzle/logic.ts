/**
 * Diagnostic Puzzle — pure fault-finding simulation.
 *
 * Each case hides one of five causes. Four tests split the causes in different ways, so a good
 * diagnostician runs the two or three tests that isolate the fault, then commits. Every test costs
 * time, every wrong diagnosis counts against accuracy, and guessing early lowers care. Pure: no
 * DOM, no clocks, no randomness outside the supplied RNG.
 */
import type { RandomStream } from '../../engine/rng';
import {
  INTENSITIES,
  MinigameResultSchema,
  gradeForScore,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import type { DiagnosticSkin } from './skins';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}
function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export const DIAGNOSTIC_PUZZLE_ID = 'diagnostic_puzzle';
export const MAX_STEP_MS = 100;
export const CAUSE_COUNT = 5;
export const TEST_COUNT = 4;

/**
 * Result table: rows are causes 0–4, columns are tests 0–3. Every row is unique so enough tests
 * always isolate the fault, and each column splits the causes differently.
 */
export const TEST_SIGNATURES: readonly (readonly boolean[])[] = [
  [true, true, true, false],
  [true, false, false, true],
  [false, true, false, true],
  [false, false, true, false],
  [false, false, false, false],
];

export const DIAGNOSTIC_PACING: Readonly<
  Record<Intensity, { testCostMult: number; commitCostMult: number; caseTimeMult: number }>
> = {
  minimal: { testCostMult: 0.85, commitCostMult: 1.1, caseTimeMult: 1.15 },
  standard: { testCostMult: 1, commitCostMult: 1, caseTimeMult: 1 },
  intense: { testCostMult: 1.2, commitCostMult: 0.9, caseTimeMult: 0.85 },
};

export interface DiagnosticConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly testCostMs: number;
  readonly commitCostMs: number;
  readonly expectedCases: number;
}

export interface DiagnosticStats {
  casesSolved: number;
  casesWrong: number;
  testsRun: number;
  qualitySum: number;
  certaintySum: number;
}

export interface DiagnosticState {
  readonly config: DiagnosticConfig;
  readonly skin: DiagnosticSkin;
  elapsedMs: number;
  finished: boolean;
  caseIndex: number;
  faultIndex: number;
  tested: boolean[];
  results: (boolean | null)[];
  candidates: number[];
  focus: 'tests' | 'causes';
  testSelected: number;
  causeSelected: number;
  lastMessage: string;
  stats: DiagnosticStats;
}

export interface DiagnosticTick {
  finished: boolean;
}

export type DiagnosticOutcomeKind = 'tested' | 'already' | 'correct' | 'wrong' | 'idle';

export interface DiagnosticOutcome {
  readonly kind: DiagnosticOutcomeKind;
  readonly message: string;
  readonly finished: boolean;
  readonly certainty?: number;
  readonly causedBy?: string;
}

export interface DiagnosticSummary {
  readonly stats: DiagnosticStats;
  readonly config: DiagnosticConfig;
  readonly skinId: DiagnosticSkin['id'];
  readonly elapsedMs: number;
}

/* ------------------------------------------------------------------ setup */

export function createDiagnosticConfig(input: MinigameInput): DiagnosticConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = DIAGNOSTIC_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const testCostMs = Math.max(
    300,
    Math.round((lerp(950, 700, difficulty) * pacing.testCostMult) / 25) * 25,
  );
  const commitCostMs = Math.max(
    150,
    Math.round((lerp(420, 300, difficulty) * pacing.commitCostMult) / 25) * 25,
  );
  // A person reads two symptoms, runs two or three tests and decides: eight or nine seconds, not a script's two.
  const caseTargetSeconds = Math.max(4, lerp(9.5, 7.5, difficulty) * pacing.caseTimeMult);
  const expectedCases = Math.max(1, Math.floor(sessionSeconds / caseTargetSeconds));

  return {
    difficulty,
    intensity,
    sessionSeconds,
    testCostMs,
    commitCostMs,
    expectedCases,
  };
}

function rollFault(state: DiagnosticState, rng: RandomStream): void {
  let fault = rng.int(0, CAUSE_COUNT - 1);
  if (fault === state.faultIndex) fault = rng.int(0, CAUSE_COUNT - 1);
  state.faultIndex = fault;
}

function resetCase(state: DiagnosticState): void {
  state.tested = [false, false, false, false];
  state.results = [null, null, null, null];
  state.candidates = [0, 1, 2, 3, 4];
  state.focus = 'tests';
  state.testSelected = 0;
  state.causeSelected = 0;
}

export function createDiagnosticState(
  config: DiagnosticConfig,
  skin: DiagnosticSkin,
  rng: RandomStream,
): DiagnosticState {
  const state: DiagnosticState = {
    config,
    skin,
    elapsedMs: 0,
    finished: false,
    caseIndex: 1,
    faultIndex: -1,
    tested: [false, false, false, false],
    results: [null, null, null, null],
    candidates: [0, 1, 2, 3, 4],
    focus: 'tests',
    testSelected: 0,
    causeSelected: 0,
    lastMessage: 'Read the symptoms, then run a test.',
    stats: { casesSolved: 0, casesWrong: 0, testsRun: 0, qualitySum: 0, certaintySum: 0 },
  };
  rollFault(state, rng);
  resetCase(state);
  return state;
}

/* ------------------------------------------------------------------ time */

export function remainingMs(state: DiagnosticState): number {
  return Math.max(0, state.config.sessionSeconds * 1000 - state.elapsedMs);
}

/** Charge time to the shift clock. Returns true when the session is over. */
export function spendTime(state: DiagnosticState, ms: number): boolean {
  if (state.finished) return true;
  const sessionMs = state.config.sessionSeconds * 1000;
  state.elapsedMs = Math.min(sessionMs, state.elapsedMs + Math.max(0, ms));
  if (state.elapsedMs >= sessionMs) state.finished = true;
  return state.finished;
}

export function advanceDiagnostic(state: DiagnosticState, dtMs: number): DiagnosticTick {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return { finished: state.finished };
  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) {
    state.finished = true;
    return { finished: true };
  }
  state.elapsedMs += Math.min(dtMs, MAX_STEP_MS, remaining);
  if (state.elapsedMs >= sessionMs) state.finished = true;
  return { finished: state.finished };
}

/* ------------------------------------------------------------------ actions */

export function currentSymptoms(state: DiagnosticState): readonly [string, string] {
  const cause = state.skin.causes[state.faultIndex];
  return cause?.symptoms ?? ['No symptoms recorded.', 'Report to the supervisor.'];
}

export function activeTestCount(state: DiagnosticState): number {
  return state.tested.filter(Boolean).length;
}

/** Whether a cause index is still consistent with every test result so far. */
export function isCandidate(state: DiagnosticState, causeIndex: number): boolean {
  return state.candidates.includes(causeIndex);
}

export function testResultFor(faultIndex: number, testIndex: number): boolean {
  return TEST_SIGNATURES[faultIndex]?.[testIndex] ?? false;
}

export function certaintyFor(candidateCount: number): number {
  if (candidateCount <= 1) return 1;
  if (candidateCount === 2) return 0.7;
  return 0.4;
}

export function testEfficiencyFor(testsUsed: number): number {
  if (testsUsed <= 2) return 1;
  if (testsUsed === 3) return 0.95;
  return 0.85;
}

export function stepSelection(state: DiagnosticState, direction: -1 | 1): void {
  if (state.finished) return;
  if (state.focus === 'tests') {
    state.testSelected = (state.testSelected + direction + TEST_COUNT) % TEST_COUNT;
  } else {
    state.causeSelected = (state.causeSelected + direction + CAUSE_COUNT) % CAUSE_COUNT;
  }
}

export function switchFocus(state: DiagnosticState, focus: 'tests' | 'causes'): void {
  if (state.finished) return;
  state.focus = focus;
}

/** Run one test. An already-run test costs nothing and changes nothing. */
export function runTest(state: DiagnosticState, testIndex: number): DiagnosticOutcome {
  if (state.finished) return { kind: 'idle', message: 'Session complete', finished: true };
  const index = clamp(Math.round(testIndex), 0, TEST_COUNT - 1);
  const test = state.skin.tests[index];
  if (!test) return { kind: 'idle', message: 'No such test', finished: state.finished };
  if (state.tested[index]) {
    return {
      kind: 'already',
      message: `${test.name} is already on the chart.`,
      finished: state.finished,
    };
  }

  const result = testResultFor(state.faultIndex, index);
  state.tested[index] = true;
  state.results[index] = result;
  state.candidates = state.candidates.filter((causeIndex) => testResultFor(causeIndex, index) === result);
  state.stats.testsRun += 1;
  state.focus = 'tests';
  state.testSelected = index;

  const nextUntested = state.tested.findIndex((done, i) => !done && i > index);
  const firstUntested = state.tested.findIndex((done) => !done);
  if (nextUntested >= 0) state.testSelected = nextUntested;
  else if (firstUntested >= 0) state.testSelected = firstUntested;

  const remaining = state.candidates.length;
  const reading = result ? test.positive : test.negative;
  let message = `${test.name}: ${reading} — ${remaining} cause${remaining === 1 ? '' : 's'} left.`;
  if (remaining === 1) message = `${test.name}: ${reading} — one cause left. Switch to Causes and commit.`;
  state.lastMessage = message;

  spendTime(state, state.config.testCostMs);
  return { kind: 'tested', message, finished: state.finished };
}

/** Commit the selected cause as the diagnosis and move to the next case if time remains. */
export function commitDiagnosis(state: DiagnosticState, causeIndex: number, rng: RandomStream): DiagnosticOutcome {
  if (state.finished) return { kind: 'idle', message: 'Session complete', finished: true };
  const selected = clamp(Math.round(causeIndex), 0, CAUSE_COUNT - 1);
  const actual = state.skin.causes[state.faultIndex];
  const claimed = state.skin.causes[selected];
  const actualName = actual?.name ?? 'Unknown fault';
  const claimedName = claimed?.name ?? 'Unknown fault';
  const testsUsed = activeTestCount(state);
  const certainty = certaintyFor(state.candidates.length) * testEfficiencyFor(testsUsed);
  const correct = selected === state.faultIndex;

  state.stats.certaintySum += certainty;
  let message: string;
  if (correct) {
    state.stats.casesSolved += 1;
    state.stats.qualitySum += certainty;
    message =
      certainty >= 0.99
        ? `Confirmed: ${actualName}. Clean diagnosis.`
        : `Correct: ${actualName}. Good call.`;
  } else {
    state.stats.casesWrong += 1;
    message = `Wrong call. The fault was ${actualName}.`;
  }
  state.lastMessage = message;

  const ended = spendTime(state, state.config.commitCostMs);
  if (!ended) {
    state.caseIndex += 1;
    rollFault(state, rng);
    resetCase(state);
  }
  return {
    kind: correct ? 'correct' : 'wrong',
    message,
    finished: state.finished,
    certainty: round3(certainty),
    causedBy: correct ? undefined : actualName,
  };
}

/* ------------------------------------------------------------------ scoring */

export function summarize(state: DiagnosticState): DiagnosticSummary {
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
  };
}

export function casesClosed(summary: DiagnosticSummary): number {
  return summary.stats.casesSolved + summary.stats.casesWrong;
}

export function timingRate(summary: DiagnosticSummary): number {
  const net = Math.max(0, summary.stats.qualitySum - 0.5 * summary.stats.casesWrong);
  return clamp01(net / Math.max(0.0001, summary.config.expectedCases));
}

export function accuracyOf(summary: DiagnosticSummary): number {
  const closed = casesClosed(summary);
  return closed > 0 ? clamp01(summary.stats.casesSolved / closed) : 0;
}

export function careOf(summary: DiagnosticSummary): number {
  const closed = casesClosed(summary);
  return closed > 0 ? clamp01(summary.stats.certaintySum / closed) : 0;
}

export function computeScore(summary: DiagnosticSummary): number {
  const timing = timingRate(summary);
  const accuracy = accuracyOf(summary);
  const care = careOf(summary);
  const participation = clamp01(casesClosed(summary) / Math.max(1, summary.config.expectedCases * 0.35));
  return clamp01(0.55 * timing + (0.2 * accuracy + 0.25 * care) * participation);
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function metricsFrom(summary: DiagnosticSummary): Record<string, number> {
  const { stats, config } = summary;
  return {
    casesSolved: stats.casesSolved,
    casesWrong: stats.casesWrong,
    casesClosed: casesClosed(summary),
    testsRun: stats.testsRun,
    qualitySum: round3(Math.max(0, stats.qualitySum)),
    timing: round3(timingRate(summary)),
    accuracy: round3(accuracyOf(summary)),
    care: round3(careOf(summary)),
    expectedCases: config.expectedCases,
    testCostMs: config.testCostMs,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

export function attributeGainsFor(score: number, skin: DiagnosticSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: DiagnosticSummary): string[] {
  const { stats } = summary;
  const closed = casesClosed(summary);
  const incidents: string[] = [];
  if (stats.casesSolved >= 3 && stats.casesWrong === 0 && timingRate(summary) >= 0.55) incidents.push('clean_diagnosis');
  if (stats.casesWrong >= 2) incidents.push('misdiagnosis');
  if (closed >= 3 && stats.testsRun >= closed * 3.6) incidents.push('shotgun_testing');
  if (closed >= 3 && stats.casesSolved >= 3 && careOf(summary) >= 0.9) incidents.push('decisive_work');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: DiagnosticSummary,
  skin: DiagnosticSkin,
  options: { autoResolved: boolean; completed?: boolean; durationMs?: number; score?: number },
): MinigameResult {
  const score = round3(clamp01(options.score ?? computeScore(summary)));
  const durationMs = Math.max(0, Math.round(options.durationMs ?? summary.elapsedMs));
  return MinigameResultSchema.parse({
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: gradeForScore(score),
    completed: options.completed ?? true,
    autoResolved: options.autoResolved,
    durationMs,
    attributeGains: options.autoResolved ? {} : attributeGainsFor(score, skin),
    masteryGain: masteryGainFor(score),
    metrics: metricsFrom(summary),
    incidents: incidentsFrom(summary),
  });
}
