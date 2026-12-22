/**
 * Code Puzzle — pure instruction-ordering simulation.
 *
 * The machine is a tiny accumulator and a store register. Each line is plain data: LOAD, ADD,
 * SUB, TIMES, STORE, RECALL or OUT. Nothing is evaluated as JavaScript. The player reorders the
 * lines, runs the order, and sees what it prints; the target output is fixed for the puzzle.
 * Nothing here touches the DOM or a clock, and the seeded rng is the only source of randomness.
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
import type { CodeSkin } from './skins';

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

export const CODE_PUZZLE_ID = 'code_puzzle';
/** Largest frame step accepted from the host (survives tab stalls). */
export const MAX_STEP_MS = 100;
/** Hard ceiling on instructions the interpreter will run. */
export const MAX_PROGRAM_STEPS = 64;

/** How each intensity changes the pile of work. Pay/mastery scaling stays in the contract. */
export const CODE_PACING: Readonly<Record<Intensity, { perPuzzleMultiplier: number; lineBonus: number }>> = {
  minimal: { perPuzzleMultiplier: 1.05, lineBonus: -1 },
  standard: { perPuzzleMultiplier: 1, lineBonus: 0 },
  intense: { perPuzzleMultiplier: 0.9, lineBonus: 1 },
};

export type CodeOp = 'load' | 'add' | 'sub' | 'times' | 'store' | 'recall' | 'out';

export interface Instruction {
  readonly id: string;
  readonly op: CodeOp;
  readonly arg: number;
  /** Display text, e.g. "LOAD 5", "ADD 2", "OUT". */
  readonly text: string;
}

export interface ProgramResult {
  readonly output: readonly number[];
  readonly acc: number;
  readonly store: number;
}

/** Plain word for each instruction kind. Data only — never passed to eval or Function. */
export function instructionText(op: CodeOp, arg: number): string {
  switch (op) {
    case 'load':
      return `LOAD ${arg}`;
    case 'add':
      return `ADD ${arg}`;
    case 'sub':
      return `SUB ${arg}`;
    case 'times':
      return `TIMES ${arg}`;
    case 'store':
      return 'STORE';
    case 'recall':
      return 'RECALL';
    case 'out':
      return 'OUT';
  }
}

/** Run an ordered list of lines. Pure, total and bounded: no line can throw or loop forever. */
export function executeProgram(lines: readonly Instruction[]): ProgramResult {
  let acc = 0;
  let store = 0;
  const output: number[] = [];
  const limit = Math.min(lines.length, MAX_PROGRAM_STEPS);
  for (let i = 0; i < limit; i++) {
    const line = lines[i];
    if (!line) continue;
    switch (line.op) {
      case 'load':
        acc = line.arg;
        break;
      case 'add':
        acc += line.arg;
        break;
      case 'sub':
        acc -= line.arg;
        break;
      case 'times':
        acc *= line.arg;
        break;
      case 'store':
        store = acc;
        break;
      case 'recall':
        acc = store;
        break;
      case 'out':
        output.push(acc);
        break;
      default:
        break;
    }
  }
  return { output, acc, store };
}

export function outputsEqual(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/** Plain rendering of a machine output, e.g. "7, 14" or "no output". */
export function formatOutput(values: readonly number[]): string {
  return values.length === 0 ? 'no output' : values.join(', ');
}

/* ------------------------------------------------------------------ puzzles */

export interface CodePuzzle {
  readonly id: number;
  /** Lines in the order they start on screen (shuffled, never already correct). */
  readonly instructions: readonly Instruction[];
  /** Line ids in the order that prints the target. */
  readonly solutionIds: readonly string[];
  /** What the solution prints, one or two numbers. */
  readonly target: readonly number[];
  /** Identifies the puzzle's target and instruction set, to avoid immediate repeats. */
  readonly signature: string;
}

interface Draft {
  readonly op: CodeOp;
  readonly arg: number;
}

function shuffleIndices(count: number, rng: RandomStream): number[] {
  const order = Array.from({ length: count }, (_, index) => index);
  for (let i = count - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = order[i]!;
    order[i] = order[j]!;
    order[j] = tmp;
  }
  return order;
}

/** Pick `count` distinct arithmetic lines (texts differ) from a small pool. */
function pickArith(count: number, rng: RandomStream): Draft[] | null {
  const pool: Draft[] = [];
  for (let arg = 1; arg <= 6; arg++) pool.push({ op: 'add', arg });
  for (let arg = 1; arg <= 5; arg++) pool.push({ op: 'sub', arg });
  for (let arg = 2; arg <= 3; arg++) pool.push({ op: 'times', arg });
  if (count > pool.length) return null;
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return pool.slice(0, count);
}

/** LOAD a, arithmetic lines, OUT. */
function arithmeticTemplate(n: number, rng: RandomStream): Draft[] | null {
  const ops = pickArith(n - 2, rng);
  if (!ops) return null;
  return [{ op: 'load', arg: rng.int(1, 9) }, ...ops, { op: 'out', arg: 0 }];
}

/** LOAD a, some arithmetic, OUT, more arithmetic, OUT — prints two numbers. */
function twoOutTemplate(n: number, rng: RandomStream): Draft[] | null {
  const total = n - 3;
  if (total < 2) return null;
  const first = rng.int(1, total - 1);
  const ops = pickArith(total, rng);
  if (!ops) return null;
  return [
    { op: 'load', arg: rng.int(1, 9) },
    ...ops.slice(0, first),
    { op: 'out', arg: 0 },
    ...ops.slice(first),
    { op: 'out', arg: 0 },
  ];
}

/** LOAD a, STORE, arithmetic, OUT, RECALL, arithmetic, OUT — prints the stored run too. */
function memoryTemplate(n: number, rng: RandomStream): Draft[] | null {
  const total = n - 4;
  if (total < 2) return null;
  const first = rng.int(1, total - 1);
  const ops = pickArith(total, rng);
  if (!ops) return null;
  return [
    { op: 'load', arg: rng.int(1, 9) },
    { op: 'store', arg: 0 },
    ...ops.slice(0, first),
    { op: 'out', arg: 0 },
    { op: 'recall', arg: 0 },
    ...ops.slice(first),
    { op: 'out', arg: 0 },
  ];
}

function buildSolutionDrafts(n: number, rng: RandomStream): Draft[] | null {
  if (n < 3) return null;
  const roll = rng.next();
  if (n >= 6 && roll < 0.32) return memoryTemplate(n, rng);
  if (n >= 5 && roll < 0.66) return twoOutTemplate(n, rng);
  return arithmeticTemplate(n, rng);
}

export function puzzleSignature(puzzle: CodePuzzle): string {
  const byId = new Map(puzzle.instructions.map((line) => [line.id, line]));
  const texts = puzzle.solutionIds.map((lineId) => byId.get(lineId)?.text ?? '');
  return `${puzzle.target.join(',')}#${texts.join('|')}`;
}

function makePuzzle(
  id: number,
  drafts: readonly Draft[],
  rng: RandomStream,
  previous: string,
): CodePuzzle | null {
  const n = drafts.length;
  if (n < 3) return null;
  const solutionTexts = drafts.map((draft) => instructionText(draft.op, draft.arg));
  if (new Set(solutionTexts).size !== solutionTexts.length) return null;

  const solutionLines: Instruction[] = drafts.map((draft, index) => ({
    id: `s${index}`,
    op: draft.op,
    arg: draft.arg,
    text: solutionTexts[index]!,
  }));
  const target = executeProgram(solutionLines).output;
  if (target.length < 1 || target.length > 2) return null;
  if (target.some((value) => !Number.isInteger(value) || value < 0 || value > 500)) return null;
  if (target.every((value) => value === 0)) return null;

  const signature = `${target.join(',')}#${solutionTexts.join('|')}`;
  if (signature === previous) return null;

  let shuffled: number[] | null = null;
  for (let attempt = 0; attempt < 30; attempt++) {
    const candidate = shuffleIndices(n, rng);
    const lines: Instruction[] = candidate.map((draftIndex, position) => {
      const draft = drafts[draftIndex]!;
      return { id: `t${position}`, op: draft.op, arg: draft.arg, text: solutionTexts[draftIndex]! };
    });
    if (outputsEqual(executeProgram(lines).output, target)) continue;
    shuffled = candidate;
    break;
  }
  if (!shuffled) return null;

  const instructions: Instruction[] = shuffled.map((draftIndex, position) => {
    const draft = drafts[draftIndex]!;
    return {
      id: `p${id}_${position + 1}`,
      op: draft.op,
      arg: draft.arg,
      text: instructionText(draft.op, draft.arg),
    };
  });
  const solutionIds: string[] = [];
  for (let solutionIndex = 0; solutionIndex < n; solutionIndex++) {
    const position = shuffled.indexOf(solutionIndex);
    solutionIds.push(instructions[position]!.id);
  }
  return { id, instructions, solutionIds, target, signature };
}

function fallbackPuzzle(id: number): CodePuzzle {
  const instructions: Instruction[] = [
    { id: `p${id}_1`, op: 'add', arg: 2, text: 'ADD 2' },
    { id: `p${id}_2`, op: 'out', arg: 0, text: 'OUT' },
    { id: `p${id}_3`, op: 'load', arg: 3, text: 'LOAD 3' },
  ];
  return {
    id,
    instructions,
    solutionIds: [`p${id}_3`, `p${id}_1`, `p${id}_2`],
    target: [5],
    signature: '5#LOAD 3|ADD 2|OUT',
  };
}

/** Roll a fresh puzzle: solution lines from a template, then a shuffle that is not already correct. */
export function generatePuzzle(
  id: number,
  config: CodeConfig,
  rng: RandomStream,
  previous = '',
): CodePuzzle {
  for (let attempt = 0; attempt < 80; attempt++) {
    const n = rng.int(config.minLines, config.maxLines);
    const drafts = buildSolutionDrafts(n, rng);
    if (!drafts) continue;
    const puzzle = makePuzzle(id, drafts, rng, previous);
    if (puzzle) return puzzle;
  }
  return fallbackPuzzle(id);
}

/* ------------------------------------------------------------------ config */

export interface CodeConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  /** Fewest lines a puzzle may have. */
  readonly minLines: number;
  /** Most lines a puzzle may have. */
  readonly maxLines: number;
  /** Time the game budgets for one puzzle; sets the expected total and the pace score. */
  readonly perPuzzleMs: number;
  /** Puzzles to solve for full marks (and an early finish). */
  readonly expectedPuzzles: number;
  /** Time lost when a test run prints the wrong output. */
  readonly wrongRunPenaltyMs: number;
}

export function createCodeConfig(input: MinigameInput): CodeConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));
  const pacing = CODE_PACING[intensity];

  const rawMin = 3 + (difficulty >= 0.45 ? 1 : 0) + pacing.lineBonus;
  const rawMax = 4 + (difficulty >= 0.35 ? 1 : 0) + (difficulty >= 0.78 ? 1 : 0) + pacing.lineBonus;
  const minLines = Math.round(clamp(rawMin, 3, 5));
  const maxLines = Math.round(clamp(Math.max(rawMax, minLines + 1), minLines + 1, 6));

  const perPuzzleMs = Math.max(
    6000,
    Math.round((lerp(22000, 34000, difficulty) * pacing.perPuzzleMultiplier) / 100) * 100,
  );
  const expectedPuzzles = Math.max(1, Math.floor((sessionSeconds * 1000) / perPuzzleMs));
  const wrongRunPenaltyMs = Math.max(500, Math.round(lerp(2500, 1200, difficulty) / 50) * 50);

  return {
    difficulty,
    intensity,
    sessionSeconds,
    minLines,
    maxLines,
    perPuzzleMs,
    expectedPuzzles,
    wrongRunPenaltyMs,
  };
}

/* ------------------------------------------------------------------- state */

export interface CodeStats {
  solved: number;
  skipped: number;
  runs: number;
  wrongRuns: number;
  moves: number;
  puzzlesSeen: number;
}

export interface CodeState {
  readonly config: CodeConfig;
  elapsedMs: number;
  puzzle: CodePuzzle;
  /** Current display order of line ids. */
  order: string[];
  selectedIndex: number;
  stats: CodeStats;
  /** Output of the last run on the current puzzle, or null before a run. */
  lastRun: readonly number[] | null;
  lastMessage: string | null;
  finished: boolean;
  /** True when every expected puzzle was solved (early finish). */
  completedAll: boolean;
  nextPuzzleId: number;
  lastSignature: string;
}

export interface CodeTick {
  readonly finished: boolean;
  readonly byTime: boolean;
}

export interface RunOutcome {
  readonly kind: 'solved' | 'wrong' | 'idle';
  readonly output: readonly number[];
  readonly target: readonly number[];
  /** True when the run solved a puzzle and a new one was dealt. */
  readonly advanced: boolean;
  readonly finished: boolean;
}

export interface CodeSummary {
  readonly stats: CodeStats;
  readonly config: CodeConfig;
  readonly elapsedMs: number;
}

export function createCodeState(config: CodeConfig, rng: RandomStream): CodeState {
  const puzzle = generatePuzzle(1, config, rng, '');
  return {
    config,
    elapsedMs: 0,
    puzzle,
    order: puzzle.instructions.map((line) => line.id),
    selectedIndex: 0,
    stats: { solved: 0, skipped: 0, runs: 0, wrongRuns: 0, moves: 0, puzzlesSeen: 0 },
    lastRun: null,
    lastMessage: null,
    finished: false,
    completedAll: false,
    nextPuzzleId: 2,
    lastSignature: puzzleSignature(puzzle),
  };
}

/** Lines in their current display order. */
export function currentInstructions(state: CodeState): Instruction[] {
  const byId = new Map(state.puzzle.instructions.map((line) => [line.id, line]));
  const lines: Instruction[] = [];
  for (const id of state.order) {
    const line = byId.get(id);
    if (line) lines.push(line);
  }
  return lines;
}

/* ----------------------------------------------------------------- advance */

/** Advance the session clock by one host frame, clamped so a stalled tab cannot skip time. */
export function advanceCode(state: CodeState, dtMs: number): CodeTick {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) {
    return { finished: state.finished, byTime: false };
  }
  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) {
    state.elapsedMs = sessionMs;
    state.finished = true;
    return { finished: true, byTime: true };
  }
  const step = Math.min(dtMs, MAX_STEP_MS, remaining);
  state.elapsedMs += step;
  if (state.elapsedMs >= sessionMs) {
    state.elapsedMs = sessionMs;
    state.finished = true;
    return { finished: true, byTime: true };
  }
  return { finished: false, byTime: false };
}

/* ----------------------------------------------------------------- actions */

export function selectLine(state: CodeState, index: number): void {
  if (state.finished) return;
  const count = state.order.length;
  if (count === 0) {
    state.selectedIndex = 0;
    return;
  }
  state.selectedIndex = clamp(Math.round(index), 0, count - 1);
}

/** Move the highlight up or down the list, wrapping at the ends. */
export function pickLine(state: CodeState, delta: 1 | -1): void {
  if (state.finished) return;
  const count = state.order.length;
  if (count === 0) return;
  state.selectedIndex = (((state.selectedIndex + delta) % count) + count) % count;
}

/** Swap the picked line with its neighbour (-1 up, +1 down). The highlight follows the line. */
export function moveSelected(state: CodeState, delta: 1 | -1): boolean {
  if (state.finished) return false;
  const from = state.selectedIndex;
  const to = from + delta;
  if (from < 0 || to < 0 || to >= state.order.length) return false;
  const current = state.order[from]!;
  state.order[from] = state.order[to]!;
  state.order[to] = current;
  state.selectedIndex = to;
  state.stats.moves += 1;
  state.lastMessage = delta < 0 ? 'Line moved up' : 'Line moved down';
  return true;
}

function dealNextPuzzle(state: CodeState, rng: RandomStream): void {
  const next = generatePuzzle(state.nextPuzzleId, state.config, rng, state.lastSignature);
  state.nextPuzzleId += 1;
  state.puzzle = next;
  state.lastSignature = puzzleSignature(next);
  state.order = next.instructions.map((line) => line.id);
  state.selectedIndex = 0;
  state.lastRun = null;
}

/** Test the current order. A match scores the puzzle; a wrong output costs time. */
export function runCurrent(state: CodeState, rng: RandomStream): RunOutcome {
  if (state.finished) {
    return { kind: 'idle', output: [], target: state.puzzle.target, advanced: false, finished: true };
  }
  const result = executeProgram(currentInstructions(state));
  state.stats.runs += 1;

  if (outputsEqual(result.output, state.puzzle.target)) {
    const solvedTarget = state.puzzle.target;
    state.stats.solved += 1;
    state.stats.puzzlesSeen += 1;
    state.lastRun = result.output;
    state.lastMessage = `Correct — it prints ${formatOutput(result.output)}`;
    if (state.stats.solved >= state.config.expectedPuzzles) {
      state.finished = true;
      state.completedAll = true;
      state.lastMessage = 'All puzzles solved';
      return { kind: 'solved', output: result.output, target: solvedTarget, advanced: false, finished: true };
    }
    dealNextPuzzle(state, rng);
    return { kind: 'solved', output: result.output, target: solvedTarget, advanced: true, finished: false };
  }

  state.stats.wrongRuns += 1;
  state.lastRun = result.output;
  const sessionMs = state.config.sessionSeconds * 1000;
  state.elapsedMs = Math.min(sessionMs, state.elapsedMs + state.config.wrongRunPenaltyMs);
  state.lastMessage = `Not quite — it prints ${formatOutput(result.output)}`;
  if (state.elapsedMs >= sessionMs) {
    state.elapsedMs = sessionMs;
    state.finished = true;
    return { kind: 'wrong', output: result.output, target: state.puzzle.target, advanced: false, finished: true };
  }
  return { kind: 'wrong', output: result.output, target: state.puzzle.target, advanced: false, finished: false };
}

/** Send the current puzzle away and deal another. Costs a puzzle's worth of credit, not extra time. */
export function skipPuzzle(state: CodeState, rng: RandomStream): boolean {
  if (state.finished) return false;
  state.stats.skipped += 1;
  state.stats.puzzlesSeen += 1;
  state.lastMessage = 'Puzzle skipped';
  dealNextPuzzle(state, rng);
  return true;
}

/* ----------------------------------------------------------------- scoring */

export function summarize(state: CodeState): CodeSummary {
  return {
    stats: state.stats,
    config: state.config,
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
  };
}

function paceOf(summary: CodeSummary): number {
  if (summary.stats.solved <= 0) return 0;
  return clamp01((summary.stats.solved * summary.config.perPuzzleMs) / Math.max(1, summary.elapsedMs));
}

/**
 * Solving the expected number of puzzles matters most, then how many test runs were correct,
 * then how quickly puzzles were solved. Skipping scores nothing.
 */
export function computeScore(summary: CodeSummary): number {
  const { stats, config } = summary;
  const expected = Math.max(1, config.expectedPuzzles);
  const solvedRate = clamp01(stats.solved / expected);
  const precision = stats.runs > 0 ? clamp01(stats.solved / stats.runs) : 0;
  const pace = paceOf(summary);
  return clamp01(0.62 * solvedRate + 0.23 * precision + 0.15 * pace);
}

export function masteryGainFor(score: number): number {
  return Math.round(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6) * 1000) / 1000;
}

export function metricsFrom(summary: CodeSummary): Record<string, number> {
  const { stats, config } = summary;
  return {
    puzzlesSolved: stats.solved,
    puzzlesSkipped: stats.skipped,
    puzzlesSeen: stats.puzzlesSeen,
    expectedPuzzles: config.expectedPuzzles,
    testRuns: stats.runs,
    wrongRuns: stats.wrongRuns,
    linesMoved: stats.moves,
    accuracy: round3(stats.runs > 0 ? stats.solved / stats.runs : 0),
    pace: round3(paceOf(summary)),
    linesMin: config.minLines,
    linesMax: config.maxLines,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

/** The three visible attributes this skin's work exercises, scaled by performance. */
export function attributeGainsFor(score: number, skin: CodeSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function incidentsFrom(summary: CodeSummary): string[] {
  const { stats, config } = summary;
  const incidents: string[] = [];
  if (stats.solved > 0 && stats.wrongRuns === 0 && stats.solved >= Math.min(3, config.expectedPuzzles)) {
    incidents.push('clean_run');
  }
  if (stats.solved >= config.expectedPuzzles && stats.wrongRuns === 0) incidents.push('all_puzzles_clean');
  if (stats.wrongRuns >= 4) incidents.push('debugging_spiral');
  if (stats.skipped >= 3) incidents.push('skipped_ahead');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: CodeSummary,
  skin: CodeSkin,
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
