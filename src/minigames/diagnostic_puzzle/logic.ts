/**
 * Diagnostic Puzzle — hands-on fault finding.
 *
 * A patient on a bed or an engine on a bench. Move the tool over the signs, read what they
 * say, and fix the culprit with your hands. Every sign narrows the list of possible causes;
 * asking at the right moment brings out the clue people were embarrassed to give.
 */
import type { RandomStream } from '../../engine/rng';
import {
  INTENSITIES,
  autoResolveScore,
  capAutoResolve,
  MinigameResultSchema,
  gradeForScore,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import type { DiagnosticSkin } from './skins';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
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
export const MAX_STEP_MS = 1000 / 120;
export const CAUSE_COUNT = 14;
export const TEST_COUNT = 4;

/** Fourteen distinct cause signatures. A skin may use a prefix of them. */
export const TEST_SIGNATURES: readonly (readonly boolean[])[] = [
  [true, true, true, false],
  [true, false, false, true],
  [false, true, false, true],
  [false, false, true, false],
  [true, true, false, false],
  [true, false, true, false],
  [false, true, true, false],
  [true, false, false, false],
  [false, true, false, false],
  [false, false, true, true],
  [true, true, false, true],
  [true, false, true, true],
  [false, true, true, true],
  [false, false, false, true],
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
  readonly examCostMs: number;
  readonly askCostMs: number;
  readonly fixCostMs: number;
  readonly testCostMs: number;
  readonly commitCostMs: number;
  readonly expectedCases: number;
  readonly toolSpeed: number;
}

export interface DiagnosticStats {
  casesSolved: number;
  casesWrong: number;
  testsRun: number;
  qualitySum: number;
  certaintySum: number;
  handsOn: number;
  bedside: number;
  solved: number;
  missed: number;
  responseQualitySum: number;
  responses: number;
}

export interface DiagnosticSign {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly testIndex: number;
  result: boolean;
  readonly kind: 'obvious' | 'hidden' | 'misleading';
  readonly tool: number;
  readonly label: string;
  discovered: boolean;
  examined: boolean;
}

export interface DiagnosticCase {
  causeIndex: number;
  readonly signs: DiagnosticSign[];
  candidates: number[];
  tested: boolean[];
  results: (boolean | null)[];
  readonly fixSignId: number;
  asked: boolean;
  clue: string;
  kindness: number;
  examinedCount: number;
  fixProgress: number;
  fixing: boolean;
  startedMs: number;
  act: 0 | 1 | 2;
  waiting: number;
  fixed: boolean;
}

export interface DiagnosticState {
  readonly config: DiagnosticConfig;
  readonly skin: DiagnosticSkin;
  readonly mode: 'doctor' | 'mechanic';
  readonly rng: RandomStream;
  elapsedMs: number;
  finished: boolean;
  caseIndex: number;
  currentCase: DiagnosticCase;
  tool: number;
  toolX: number;
  toolY: number;
  toolVX: number;
  toolVY: number;
  solved: number;
  missed: number;
  complaintFiled: boolean;
  stats: DiagnosticStats;
  lastMessage: string;
  // Compatibility with the earlier abstract puzzle.
  faultIndex: number;
  tested: boolean[];
  results: (boolean | null)[];
  candidates: number[];
  focus: 'tests' | 'causes';
  testSelected: number;
  causeSelected: number;
}

export interface DiagnosticTick {
  finished: boolean;
}

export type DiagnosticOutcomeKind = 'tested' | 'already' | 'correct' | 'wrong' | 'idle' | 'asked' | 'fixed';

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

const TOOLS: Readonly<Record<'doctor' | 'mechanic', readonly string[]>> = {
  doctor: ['hands', 'stethoscope', 'light'],
  mechanic: ['ear', 'hands', 'lamp'],
};

export function diagnosticMode(skin: DiagnosticSkin): 'doctor' | 'mechanic' {
  return skin.id === 'hospital' ? 'doctor' : 'mechanic';
}

export function toolNames(skin: DiagnosticSkin): readonly string[] {
  return TOOLS[diagnosticMode(skin)];
}

export function toolCount(skin: DiagnosticSkin): number {
  return toolNames(skin).length;
}

/* ------------------------------------------------------------------ config */

export function createDiagnosticConfig(input: MinigameInput): DiagnosticConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = DIAGNOSTIC_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const examCostMs = Math.max(250, Math.round(lerp(620, 420, difficulty) * pacing.testCostMult));
  const askCostMs = Math.max(180, Math.round(lerp(360, 260, difficulty) * pacing.commitCostMult));
  const fixCostMs = Math.max(900, Math.round(lerp(1350, 1050, difficulty) * pacing.commitCostMult));
  const caseTargetSeconds = Math.max(4, lerp(9.5, 7.5, difficulty) * pacing.caseTimeMult);
  const expectedCases = Math.max(1, Math.floor(sessionSeconds / caseTargetSeconds));

  return {
    difficulty,
    intensity,
    sessionSeconds,
    examCostMs,
    askCostMs,
    fixCostMs,
    testCostMs: examCostMs,
    commitCostMs: askCostMs,
    expectedCases,
    toolSpeed: lerp(0.75, 1, difficulty),
  };
}

/* ------------------------------------------------------------------ case */

function signPositions(mode: 'doctor' | 'mechanic'): readonly { x: number; y: number; r: number; testIndex: number; kind: DiagnosticSign['kind']; tool: number; label: string }[] {
  if (mode === 'doctor') {
    return [
      { x: 0.47, y: 0.24, r: 0.075, testIndex: 0, kind: 'obvious', tool: 0, label: 'Head' },
      { x: 0.52, y: 0.43, r: 0.085, testIndex: 1, kind: 'hidden', tool: 1, label: 'Chest' },
      { x: 0.40, y: 0.56, r: 0.08, testIndex: 2, kind: 'misleading', tool: 0, label: 'Side' },
      { x: 0.56, y: 0.60, r: 0.075, testIndex: 3, kind: 'obvious', tool: 0, label: 'Belly' },
    ];
  }
  return [
    { x: 0.43, y: 0.44, r: 0.09, testIndex: 0, kind: 'obvious', tool: 0, label: 'Block' },
    { x: 0.62, y: 0.34, r: 0.08, testIndex: 1, kind: 'hidden', tool: 1, label: 'Belt' },
    { x: 0.34, y: 0.62, r: 0.08, testIndex: 2, kind: 'misleading', tool: 2, label: 'Leak' },
    { x: 0.72, y: 0.56, r: 0.075, testIndex: 3, kind: 'obvious', tool: 1, label: 'Lead' },
  ];
}

function createCase(skin: DiagnosticSkin, rng: RandomStream, caseIndex: number, elapsedMs: number): DiagnosticCase {
  const mode = diagnosticMode(skin);
  const causeIndex = rng.int(0, Math.max(0, skin.causes.length - 1));
  const signs: DiagnosticSign[] = signPositions(mode).map((pos, index) => ({
    id: index,
    x: pos.x,
    y: pos.y,
    r: pos.r,
    testIndex: pos.testIndex,
    result: TEST_SIGNATURES[causeIndex]?.[pos.testIndex] ?? false,
    kind: pos.kind,
    tool: pos.tool,
    label: pos.label,
    discovered: pos.kind !== 'hidden',
    examined: false,
  }));
  const fixSignId = Math.max(0, signs.findIndex((sign) => sign.result));
  const cause = skin.causes[causeIndex];
  const clue = cause?.symptoms?.[1] ?? 'The real problem is quieter than the first symptom.';
  return {
    causeIndex,
    signs,
    candidates: Array.from({ length: skin.causes.length }, (_, index) => index),
    tested: [false, false, false, false],
    results: [null, null, null, null],
    fixSignId: fixSignId < 0 ? 0 : fixSignId,
    asked: false,
    clue,
    kindness: 0.35,
    examinedCount: 0,
    fixProgress: 0,
    fixing: false,
    startedMs: elapsedMs,
    act: caseIndex <= 1 ? 0 : caseIndex === 2 ? 1 : 2,
    waiting: caseIndex >= 3 ? 1 : 0,
    fixed: false,
  };
}

function syncCase(state: DiagnosticState): void {
  const cs = state.currentCase;
  state.faultIndex = cs.causeIndex;
  state.tested = cs.tested;
  state.results = cs.results;
  state.candidates = cs.candidates;
  state.focus = cs.candidates.length <= 1 ? 'causes' : 'tests';
  state.testSelected = cs.tested.findIndex((done) => !done);
  if (state.testSelected < 0) state.testSelected = 0;
  state.causeSelected = cs.causeIndex;
  state.lastMessage = cs.fixed ? 'Fixed. Move to the next case.' : 'Read the signs, then test and fix.';
}

export function createDiagnosticState(config: DiagnosticConfig, skin: DiagnosticSkin, rng: RandomStream): DiagnosticState {
  const mode = diagnosticMode(skin);
  const state: DiagnosticState = {
    config,
    skin,
    mode,
    rng,
    elapsedMs: 0,
    finished: false,
    caseIndex: 1,
    currentCase: createCase(skin, rng, 1, 0),
    tool: 0,
    toolX: 0.2,
    toolY: 0.5,
    toolVX: 0,
    toolVY: 0,
    solved: 0,
    missed: 0,
    complaintFiled: false,
    stats: {
      casesSolved: 0,
      casesWrong: 0,
      testsRun: 0,
      qualitySum: 0,
      certaintySum: 0,
      handsOn: 0,
      bedside: 0,
      solved: 0,
      missed: 0,
      responseQualitySum: 0,
      responses: 0,
    },
    lastMessage: 'Read the signs, then test and fix.',
    faultIndex: 0,
    tested: [false, false, false, false],
    results: [null, null, null, null],
    candidates: [0, 1, 2, 3, 4],
    focus: 'tests',
    testSelected: 0,
    causeSelected: 0,
  };
  syncCase(state);
  const firstSign = state.currentCase.signs[0];
  if (firstSign) {
    state.toolX = firstSign.x;
    state.toolY = firstSign.y;
  }

  // Keep the older abstract-puzzle fields live for compatibility with earlier tests.
  let current = state.currentCase;
  const define = (name: string, get: () => any, set?: (value: any) => void) => {
    Object.defineProperty(state, name, { get, set, configurable: true, enumerable: true });
  };
  define('currentCase', () => current, (value) => { current = value; });
  define('faultIndex', () => current.causeIndex, (value) => { current.causeIndex = value; });
  define('tested', () => current.tested, (value) => { current.tested = value; });
  define('results', () => current.results, (value) => { current.results = value; });
  define('candidates', () => current.candidates, (value) => { current.candidates = value; });
  return state;
}

/* ------------------------------------------------------------------ time */

export function remainingMs(state: DiagnosticState): number {
  return Math.max(0, state.config.sessionSeconds * 1000 - state.elapsedMs);
}

export function spendTime(state: DiagnosticState, ms: number): boolean {
  if (state.finished) return true;
  const sessionMs = state.config.sessionSeconds * 1000;
  state.elapsedMs = Math.min(sessionMs, state.elapsedMs + Math.max(0, ms));
  if (state.elapsedMs >= sessionMs) state.finished = true;
  return state.finished;
}

export function advanceDiagnostic(state: DiagnosticState, dtMs: number, holding = false): DiagnosticTick {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return { finished: state.finished };
  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) {
    state.finished = true;
    return { finished: true };
  }
  // Keep the session clock tied to wall time. The physics step may be capped for stability,
  // but a normal 30 FPS frame must not make the session run slower than real time.
  const dt = Math.min(dtMs, 50, remaining);
  state.elapsedMs = Math.min(sessionMs, state.elapsedMs + dtMs);

  const speed = state.config.toolSpeed * (dt / 1000);
  state.toolX = clamp(state.toolX + state.toolVX * speed, 0.05, 0.95);
  state.toolY = clamp(state.toolY + state.toolVY * speed, 0.05, 0.95);

  // Auto-equip the tool that reads the sign under the pointer.
  const nearSign = state.currentCase.signs.find((sign) => distance(state, sign) <= 0.1);
  if (nearSign) state.tool = nearSign.tool;

  const cs = state.currentCase;
  const fixSign = cs.signs[cs.fixSignId];
  const nearFix = !!fixSign && distancePoint(state.toolX, state.toolY, fixSign.x, fixSign.y) <= 0.12;
  if (cs.candidates.length === 1 && nearFix && holding && !cs.fixed) {
    cs.fixing = true;
    cs.fixProgress = Math.min(1, cs.fixProgress + dt / state.config.fixCostMs);
    if (cs.fixProgress >= 1) completeFix(state);
  } else {
    cs.fixing = false;
    cs.fixProgress = Math.max(0, cs.fixProgress - dt / (state.config.fixCostMs * 2.5));
  }

  if (state.elapsedMs >= sessionMs) state.finished = true;
  return { finished: state.finished };
}

function completeFix(state: DiagnosticState): void {
  const cs = state.currentCase;
  if (cs.fixed) return;
  recordPromptResponse(state);
  cs.fixed = true;
  cs.fixProgress = 1;
  cs.kindness = Math.min(1, cs.kindness + 0.25);
  state.solved += 1;
  state.stats.casesSolved += 1;
  state.stats.solved = state.solved;
  state.stats.handsOn += 1;
  state.stats.bedside += 0.35;
  state.stats.qualitySum += 0.85;
  state.stats.certaintySum += 0.9;
  state.lastMessage = `Fixed: ${state.skin.causes[cs.causeIndex]?.name ?? 'the fault'}.`;
  syncCase(state);

  const sessionMs = state.config.sessionSeconds * 1000;
  const ended = spendTime(state, state.config.fixCostMs);
  if (!ended && state.elapsedMs < sessionMs - 100) {
    state.caseIndex += 1;
    state.currentCase = createCase(state.skin, state.rng, state.caseIndex, state.elapsedMs);
    syncCase(state);
    const firstSign = state.currentCase.signs[0];
    state.toolX = firstSign ? firstSign.x : 0.2;
    state.toolY = firstSign ? firstSign.y : 0.5;
    state.toolVX = 0;
    state.toolVY = 0;
  } else {
    state.finished = true;
  }
}

/* ------------------------------------------------------------------ actions */

export function currentSymptoms(state: DiagnosticState): readonly [string, string] {
  const cause = state.skin.causes[state.currentCase.causeIndex];
  return cause?.symptoms ?? ['No symptoms recorded.', 'Report to the supervisor.'];
}

export function activeTestCount(state: DiagnosticState): number {
  return state.currentCase.tested.filter(Boolean).length;
}

export function isCandidate(state: DiagnosticState, causeIndex: number): boolean {
  return state.currentCase.candidates.includes(causeIndex);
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
    state.causeSelected = (state.causeSelected + direction + state.skin.causes.length) % state.skin.causes.length;
  }
}

export function switchFocus(state: DiagnosticState, focus: 'tests' | 'causes'): void {
  if (state.finished) return;
  state.focus = focus;
}

export function distance(state: DiagnosticState, sign: DiagnosticSign): number {
  return distancePoint(state.toolX, state.toolY, sign.x, sign.y);
}

function distancePoint(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export function examineSign(state: DiagnosticState, signId: number, force = false): DiagnosticOutcome {
  if (state.finished) return { kind: 'idle', message: 'Session complete', finished: true };
  const cs = state.currentCase;
  const sign = cs.signs.find((entry) => entry.id === signId);
  if (!sign) return { kind: 'idle', message: 'No such sign.', finished: state.finished };
  if (sign.examined) {
    return { kind: 'already', message: `${sign.label} is already noted.`, finished: state.finished };
  }
  if (!force && distance(state, sign) > 0.13) {
    return { kind: 'idle', message: `Move the tool onto ${sign.label}.`, finished: state.finished };
  }
  if (!force && sign.kind === 'hidden' && state.tool !== sign.tool) {
    return { kind: 'idle', message: `${sign.label} needs ${toolNames(state.skin)[sign.tool]}.`, finished: state.finished };
  }

  recordPromptResponse(state);

  sign.examined = true;
  sign.discovered = true;
  cs.examinedCount += 1;
  cs.tested[sign.testIndex] = true;
  cs.results[sign.testIndex] = sign.result;
  cs.candidates = cs.candidates.filter((causeIndex) => testResultFor(causeIndex, sign.testIndex) === sign.result);
  state.stats.testsRun += 1;
  state.stats.handsOn += 0.18;
  cs.kindness = Math.min(1, cs.kindness + (state.tool === 0 ? 0.08 : 0.05));
  state.stats.bedside += 0.2;
  state.focus = cs.candidates.length <= 1 ? 'causes' : 'tests';

  const remaining = cs.candidates.length;
  const reading = sign.result ? state.skin.tests[sign.testIndex]?.positive : state.skin.tests[sign.testIndex]?.negative;
  let message = `${sign.label}: ${reading ?? (sign.result ? 'positive' : 'negative')} - ${remaining} cause${remaining === 1 ? '' : 's'} left.`;
  if (remaining === 1) message = `${sign.label}: ${reading ?? 'noted'} - one cause left. Move to the culprit and hold.`;
  cs.kindness = Math.min(1, cs.kindness);
  state.lastMessage = message;
  syncCase(state);

  const ended = spendTime(state, state.config.examCostMs);
  if (ended && !cs.fixed) state.missed += 0; // timeout is resolved at finish
  return { kind: 'tested', message, finished: state.finished };
}

export function runTest(state: DiagnosticState, testIndex: number): DiagnosticOutcome {
  const sign = state.currentCase.signs.find((entry) => entry.testIndex === testIndex) ?? state.currentCase.signs[0];
  if (!sign) return { kind: 'idle', message: 'No such test.', finished: state.finished };
  return examineSign(state, sign.id, true);
}

export function ask(state: DiagnosticState): DiagnosticOutcome {
  const cs = state.currentCase;
  if (cs.asked) return { kind: 'already', message: 'The clue has already been given.', finished: state.finished };
  cs.asked = true;
  cs.kindness = Math.min(1, cs.kindness + (0.25 + (state.skin.attributes.includes('empathy') ? 0.1 : 0)));
  state.stats.bedside += 0.3;
  state.lastMessage = `Clue: ${cs.clue}`;
  syncCase(state);
  const ended = spendTime(state, state.config.askCostMs);
  return { kind: 'asked', message: state.lastMessage, finished: ended };
}

export function commitDiagnosis(state: DiagnosticState, causeIndex: number, rng: RandomStream): DiagnosticOutcome {
  if (state.finished) return { kind: 'idle', message: 'Session complete', finished: true };
  const cs = state.currentCase;
  const selected = clamp(Math.round(causeIndex), 0, Math.max(0, state.skin.causes.length - 1));
  const actual = cs.causeIndex;
  const testsUsed = activeTestCount(state);
  const certainty = certaintyFor(cs.candidates.length) * testEfficiencyFor(testsUsed);
  const correct = selected === actual;

  cs.kindness = Math.min(1, cs.kindness);
  state.stats.certaintySum += certainty;
  let message: string;
  if (correct) {
    message = certainty >= 0.99 ? `Confirmed: ${state.skin.causes[actual]?.name ?? 'the fault'}. Clean diagnosis.` : `Correct: ${state.skin.causes[actual]?.name ?? 'the fault'}. Good call.`;
    completeFix(state);
  } else {
    state.missed += 1;
    state.stats.casesWrong += 1;
    message = `Wrong call. The fault was ${state.skin.causes[actual]?.name ?? 'the fault'}.`;
    state.lastMessage = message;
    syncCase(state);
    const ended = spendTime(state, state.config.examCostMs);
    if (!ended) {
      state.caseIndex += 1;
      state.currentCase = createCase(state.skin, rng, state.caseIndex, state.elapsedMs);
      syncCase(state);
      const firstSign = state.currentCase.signs[0];
      state.toolX = firstSign ? firstSign.x : 0.2;
      state.toolY = firstSign ? firstSign.y : 0.5;
      state.toolVX = 0;
      state.toolVY = 0;
    }
  }
  state.lastMessage = message;
  return { kind: correct ? 'correct' : 'wrong', message, finished: state.finished, certainty, causedBy: state.skin.causes[actual]?.name };
}

/* ------------------------------------------------------------------ summary */

export function casesClosed(state: DiagnosticState): number {
  return state.solved + state.missed;
}

export function timingRate(summary: DiagnosticSummary): number {
  const net = Math.max(0, summary.stats.qualitySum - 0.5 * (summary.stats.missed || summary.stats.casesWrong));
  return clamp01(net / Math.max(0.0001, summary.config.expectedCases));
}

export function accuracyOf(summary: DiagnosticSummary): number {
  const closed = summary.stats.solved + summary.stats.missed;
  return closed > 0 ? clamp01(summary.stats.solved / closed) : 0;
}

export function careOf(summary: DiagnosticSummary): number {
  const closed = summary.stats.solved + summary.stats.missed;
  return closed > 0 ? clamp01(summary.stats.bedside / closed) : clamp01(summary.stats.bedside);
}

export function computeScore(summary: DiagnosticSummary): number {
  const closed = Math.max(1, summary.stats.solved + summary.stats.missed);
  const right = summary.stats.solved / closed;
  const hands = clamp01(summary.stats.handsOn / Math.max(1, summary.config.expectedCases * 4 + summary.config.expectedCases));
  const bedside = careOf(summary);
  const pace = summary.stats.responses > 0
    ? clamp01(summary.stats.responseQualitySum / summary.stats.responses)
    : 0.5;
  const steadyHands = 0.5 * right + 0.3 * hands + 0.2 * bedside;
  return clamp01(steadyHands + 0.34 * (pace - 0.5));
}

function recordPromptResponse(state: DiagnosticState): void {
  const started = (state as any).__promptAtMs;
  if (!Number.isFinite(started)) return;
  const responseMs = Math.max(0, state.elapsedMs - started);
  state.stats.responseQualitySum += clamp01(1 - responseMs / 450);
  state.stats.responses += 1;
  delete (state as any).__promptAtMs;
  delete (state as any).__promptKey;
}

export function masteryGainFor(score: number): number {
  return round3(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6));
}

export function summarize(state: DiagnosticState): DiagnosticSummary {
  const cs = state.currentCase;
  state.stats.solved = state.solved;
  state.stats.missed = state.missed;
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    elapsedMs: state.elapsedMs,
  };
}

export function metricsFrom(summary: DiagnosticSummary): Record<string, number> {
  const { stats, config } = summary;
  const closed = Math.max(1, stats.solved + stats.missed);
  return {
    solved: stats.solved,
    missed: stats.missed,
    casesSolved: stats.solved,
    casesWrong: stats.missed,
    casesClosed: stats.solved + stats.missed,
    testsRun: stats.testsRun,
    handsOn: round3(clamp01(stats.handsOn / Math.max(1, config.expectedCases * 4 + config.expectedCases))),
    bedside: round3(careOf(summary)),
    timing: round3(timingRate(summary)),
    accuracy: round3(stats.solved / closed),
    care: round3(careOf(summary)),
    pace: round3(stats.responses > 0 ? clamp01(stats.responseQualitySum / stats.responses) : 0.5),
    expectedCases: config.expectedCases,
    examCostMs: config.examCostMs,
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
  const incidents: string[] = [];
  const misses = summary.stats.missed || summary.stats.casesWrong;
  if (misses >= 2) incidents.push('complaint_filed');
  if (summary.stats.solved >= 3 && misses === 0) incidents.push('clean_diagnosis');
  if (misses > 0) incidents.push('misdiagnosis');
  if (summary.stats.testsRun >= Math.max(1, (summary.stats.solved + summary.stats.missed) * 3.5)) incidents.push('shotgun_testing');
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

export function warnings(state: DiagnosticState): { id: string | number; atMs: number; action?: any; withAction?: any; holdMs?: number; alternatives?: any[] }[] {
  if (state.finished) return [];
  const cs = state.currentCase;
  const target = cs.candidates.length <= 1
    ? cs.signs[cs.fixSignId]
    : cs.signs.find((sign) => !sign.examined);
  if (!target) return [];
  const dx = target.x - state.toolX;
  const dy = target.y - state.toolY;
  const desired: Record<string, boolean> = {
    left: dx < -0.03,
    right: dx > 0.03,
    up: dy < -0.03,
    down: dy > 0.03,
  };
  (state as any).__desired = desired;
  if (Math.hypot(dx, dy) > 0.105) return [];
  const holdMs = cs.candidates.length <= 1 && target.id === cs.fixSignId ? 1250 : 90;
  const phase = cs.candidates.length <= 1 ? 'fix' : 'test';
  const key = `case-${state.caseIndex}-${phase}-sign-${target.id}`;
  if ((state as any).__promptKey !== key) {
    (state as any).__promptKey = key;
    (state as any).__promptAttempt = 0;
    (state as any).__promptAtMs = state.elapsedMs;
  } else if (state.elapsedMs - Number((state as any).__promptAtMs ?? state.elapsedMs) >= 1200) {
    (state as any).__promptAttempt = Number((state as any).__promptAttempt ?? 0) + 1;
    (state as any).__promptAtMs = state.elapsedMs;
  }
  const attempt = Number((state as any).__promptAttempt ?? 0);
  return [{ id: `${key}-try-${attempt}`, atMs: Number((state as any).__promptAtMs ?? state.elapsedMs), action: 'confirm', holdMs, alternatives: ['alt'] }];
}

export function desiredMovement(state: DiagnosticState): Partial<Record<'up' | 'down' | 'left' | 'right', boolean>> {
  return ((state as any).__desired ?? {}) as Partial<Record<'up' | 'down' | 'left' | 'right', boolean>>;
}

/* ------------------------------------------------------------------ auto resolve */

export function simulateShift(ability: number, input: MinigameInput): DiagnosticSummary {
  const skin = resolveSkinForSummary(input);
  const config = createDiagnosticConfig(input);
  const skill = clamp01(ability / 0.7);
  const expected = config.expectedCases;
  const closed = Math.max(1, Math.min(expected, Math.round(expected * (0.55 + 0.45 * skill))));
  const accuracy = clamp01(0.45 + 0.5 * skill);
  const solved = Math.min(closed, Math.round(closed * accuracy));
  const missed = closed - solved;
  const hands = clamp01(0.55 + 0.45 * skill);
  const bedside = clamp01(0.5 + 0.4 * skill);
  const testsRun = Math.max(closed, Math.round(closed * (2 + (1 - skill) * 1.5)));
  const stats: DiagnosticStats = {
    casesSolved: solved,
    casesWrong: missed,
    testsRun,
    qualitySum: solved * (0.7 + 0.3 * skill),
    certaintySum: closed * (0.6 + 0.4 * skill),
    handsOn: hands * (closed * 4 + closed),
    bedside: bedside * closed,
    solved,
    missed,
    responseQualitySum: closed * 3 * (0.4 + 0.6 * skill),
    responses: closed * 3,
  };
  return { stats, config, skinId: skin.id, elapsedMs: config.sessionSeconds * 1000 };
}

function resolveSkinForSummary(input: MinigameInput): DiagnosticSkin {
  // Avoid importing skins in logic? Import type only; resolve via dynamic? Use require not. Instead accept skin? AutoResolve imports skins.
  return (require('./skins') as any).resolveDiagnosticSkin(input);
}

export function autoResolve(input: MinigameInput, rng: RandomStream): MinigameResult {
  const skin = (require('./skins') as any).resolveDiagnosticSkin(input);
  const ability = autoResolveScore(input, skin.attributes, rng);
  const summary = simulateShift(ability, input);
  const score = Math.min(0.7, computeScore(summary));
  return capAutoResolve(input, score, {
    metrics: metricsFrom(summary),
    masteryGain: masteryGainFor(score),
  });
}
