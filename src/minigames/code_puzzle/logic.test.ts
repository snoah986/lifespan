import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VISIBLE_ATTRIBUTE_IDS } from '../../engine/attributes';
import { MinigameResultSchema, gradeForScore } from '../types';
import {
  CODE_PACING,
  CODE_PUZZLE_ID,
  MAX_STEP_MS,
  advanceCode,
  attributeGainsFor,
  buildResult,
  computeScore,
  createCodeConfig,
  createCodeState,
  currentInstructions,
  executeProgram,
  formatOutput,
  generatePuzzle,
  incidentsFrom,
  instructionText,
  masteryGainFor,
  metricsFrom,
  moveSelected,
  outputsEqual,
  pickLine,
  puzzleSignature,
  runCurrent,
  selectLine,
  skipPuzzle,
  summarize,
  type CodeOp,
  type CodeState,
  type CodeStats,
  type CodeSummary,
  type Instruction,
} from './logic';
import { CODE_SKINS, resolveCodeSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function line(id: string, op: CodeOp, arg = 0): Instruction {
  return { id, op, arg, text: instructionText(op, arg) };
}

function arrangeSolution(state: CodeState): void {
  state.order = [...state.puzzle.solutionIds];
  state.selectedIndex = 0;
}

function statsSummary(base: CodeState, overrides: Partial<CodeStats>, elapsedMs: number): CodeSummary {
  return {
    stats: { ...base.stats, ...overrides },
    config: base.config,
    elapsedMs,
  };
}

describe('code puzzle config', () => {
  it('scales line count, expected puzzles and run penalty with difficulty', () => {
    const easy = createCodeConfig(sampleInput({ difficulty: 0.05 }));
    const hard = createCodeConfig(sampleInput({ difficulty: 0.95 }));

    expect(hard.minLines).toBeGreaterThan(easy.minLines);
    expect(hard.maxLines).toBeGreaterThan(easy.maxLines);
    expect(hard.expectedPuzzles).toBeLessThan(easy.expectedPuzzles);
    expect(hard.wrongRunPenaltyMs).toBeLessThan(easy.wrongRunPenaltyMs);
    expect(hard.minLines).toBeGreaterThanOrEqual(3);
    expect(hard.maxLines).toBeLessThanOrEqual(6);
  });

  it('scales the pile of work with intensity', () => {
    const minimal = createCodeConfig(sampleInput({ intensity: 'minimal' }));
    const standard = createCodeConfig(sampleInput({ intensity: 'standard' }));
    const intense = createCodeConfig(sampleInput({ intensity: 'intense' }));

    expect(minimal.sessionSeconds).toBe(30);
    expect(standard.sessionSeconds).toBe(75);
    expect(intense.sessionSeconds).toBe(150);
    expect(minimal.maxLines).toBeLessThan(standard.maxLines);
    expect(standard.maxLines).toBeLessThan(intense.maxLines);
    expect(minimal.expectedPuzzles).toBeLessThan(standard.expectedPuzzles);
    expect(standard.expectedPuzzles).toBeLessThan(intense.expectedPuzzles);
    expect(CODE_PACING.intense.lineBonus).toBe(1);
  });

  it('honours the host session length and clamps it into a playable window', () => {
    const short = createCodeConfig(sampleInput({ targetDurationSec: 30 }));
    const long = createCodeConfig(sampleInput({ targetDurationSec: 150 }));
    expect(short.sessionSeconds).toBe(30);
    expect(long.sessionSeconds).toBe(150);
    expect(long.expectedPuzzles).toBeGreaterThan(short.expectedPuzzles);

    expect(createCodeConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createCodeConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });
});

describe('instruction interpreter', () => {
  it('runs arithmetic lines and prints the accumulator', () => {
    const result = executeProgram([
      line('a', 'load', 4),
      line('b', 'add', 3),
      line('c', 'times', 2),
      line('d', 'sub', 5),
      line('e', 'out'),
    ]);
    expect(result.output).toEqual([9]);
    expect(result.acc).toBe(9);
  });

  it('stores the accumulator and recalls it later', () => {
    const result = executeProgram([
      line('a', 'load', 5),
      line('b', 'store'),
      line('c', 'add', 2),
      line('d', 'out'),
      line('e', 'recall'),
      line('f', 'out'),
    ]);
    expect(result.output).toEqual([7, 5]);
  });

  it('prints nothing for an empty program and is bounded', () => {
    expect(executeProgram([]).output).toEqual([]);
    expect(formatOutput([])).toBe('no output');
    expect(formatOutput([7, 14])).toBe('7, 14');
    expect(outputsEqual([1, 2], [1, 2])).toBe(true);
    expect(outputsEqual([1, 2], [1])).toBe(false);
  });

  it('keeps every instruction as data: logic.ts never calls eval or Function', () => {
    const source = readFileSync(new URL('./logic.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/\beval\s*\(/);
    expect(source).not.toMatch(/\bnew\s+Function\b/);
    expect(instructionText('out', 0)).toBe('OUT');
    expect(instructionText('recall', 0)).toBe('RECALL');
  });
});

describe('puzzle generation', () => {
  const configs = [
    createCodeConfig(sampleInput({ difficulty: 0.05 })),
    createCodeConfig(sampleInput()),
    createCodeConfig(sampleInput({ difficulty: 0.95 })),
    createCodeConfig(sampleInput({ intensity: 'minimal' })),
    createCodeConfig(sampleInput({ intensity: 'intense' })),
  ];

  it('is deterministic for the same seed', () => {
    const config = createCodeConfig(sampleInput());
    expect(generatePuzzle(1, config, seeded(42))).toEqual(generatePuzzle(1, config, seeded(42)));
  });

  it('rolls shuffled, solvable puzzles inside the line limits for every pacing', () => {
    for (const config of configs) {
      for (let seed = 1; seed <= 20; seed++) {
        const puzzle = generatePuzzle(seed, config, seeded(`gen-${config.intensity}-${config.difficulty}-${seed}`));
        expect(puzzle.instructions.length).toBeGreaterThanOrEqual(config.minLines);
        expect(puzzle.instructions.length).toBeLessThanOrEqual(config.maxLines);
        expect(new Set(puzzle.instructions.map((entry) => entry.text)).size).toBe(puzzle.instructions.length);
        expect(new Set(puzzle.solutionIds).size).toBe(puzzle.instructions.length);
        expect([...puzzle.solutionIds].sort()).toEqual(puzzle.instructions.map((entry) => entry.id).sort());
        expect(puzzle.target.length).toBeGreaterThanOrEqual(1);
        expect(puzzle.target.length).toBeLessThanOrEqual(2);
        expect(puzzle.target.every((value) => Number.isInteger(value) && value >= 0 && value <= 500)).toBe(true);
        expect(puzzle.target.some((value) => value > 0)).toBe(true);

        const byId = new Map(puzzle.instructions.map((entry) => [entry.id, entry]));
        const solutionLines = puzzle.solutionIds.map((id) => byId.get(id)!);
        expect(executeProgram(solutionLines).output).toEqual(puzzle.target);
        expect(outputsEqual(executeProgram(puzzle.instructions).output, puzzle.target)).toBe(false);
        expect(puzzleSignature(puzzle)).toContain(puzzle.target.join(','));
      }
    }
  });

  it('never deals the same puzzle back straight away', () => {
    const config = createCodeConfig(sampleInput());
    for (let seed = 1; seed <= 12; seed++) {
      const rng = seeded(`repeat-${seed}`);
      const first = generatePuzzle(1, config, rng);
      const second = generatePuzzle(2, config, rng, first.signature);
      expect(second.signature).not.toBe(first.signature);
      expect(outputsEqual(executeProgram(second.instructions).output, second.target)).toBe(false);
    }
  });
});

describe('session flow', () => {
  it('starts on a fresh, unsolved puzzle with nothing run yet', () => {
    const state = createCodeState(createCodeConfig(sampleInput()), seeded(1));
    expect(state.puzzle.id).toBe(1);
    expect(state.order).toEqual(state.puzzle.instructions.map((entry) => entry.id));
    expect(state.selectedIndex).toBe(0);
    expect(state.elapsedMs).toBe(0);
    expect(state.finished).toBe(false);
    expect(state.lastRun).toBeNull();
    expect(state.stats).toEqual({ solved: 0, skipped: 0, runs: 0, wrongRuns: 0, moves: 0, puzzlesSeen: 0 });
    expect(currentInstructions(state).map((entry) => entry.text)).toEqual(
      state.puzzle.instructions.map((entry) => entry.text),
    );
  });

  it('picks lines with wrapping and moves the picked line with clamping', () => {
    const state = createCodeState(createCodeConfig(sampleInput()), seeded(2));
    const count = state.order.length;
    expect(count).toBeGreaterThanOrEqual(4);

    pickLine(state, -1);
    expect(state.selectedIndex).toBe(count - 1);
    pickLine(state, 1);
    expect(state.selectedIndex).toBe(0);

    selectLine(state, 1);
    const first = state.order[0]!;
    const second = state.order[1]!;
    expect(moveSelected(state, -1)).toBe(true);
    expect(state.selectedIndex).toBe(0);
    expect(state.order[0]).toBe(second);
    expect(state.order[1]).toBe(first);
    expect(state.stats.moves).toBe(1);
    expect(moveSelected(state, -1)).toBe(false);

    selectLine(state, count - 1);
    expect(moveSelected(state, 1)).toBe(false);
    expect(moveSelected(state, -1)).toBe(true);
    expect(state.selectedIndex).toBe(count - 2);
    selectLine(state, 999);
    expect(state.selectedIndex).toBe(count - 1);
  });

  it('scores a correct order, deals the next puzzle and keeps the clock honest', () => {
    const config = createCodeConfig(sampleInput());
    const rng = seeded(5);
    const state = createCodeState(config, rng);
    arrangeSolution(state);
    const outcome = runCurrent(state, rng);

    expect(outcome.kind).toBe('solved');
    expect(outcome.output).toEqual(outcome.target);
    expect(outcome.advanced).toBe(true);
    expect(outcome.finished).toBe(false);
    expect(state.stats.solved).toBe(1);
    expect(state.stats.runs).toBe(1);
    expect(state.stats.wrongRuns).toBe(0);
    expect(state.stats.puzzlesSeen).toBe(1);
    expect(state.puzzle.id).toBe(2);
    expect(state.nextPuzzleId).toBe(3);
    expect(state.order).toEqual(state.puzzle.instructions.map((entry) => entry.id));
    expect(state.selectedIndex).toBe(0);
    expect(state.lastRun).toBeNull();
    expect(state.finished).toBe(false);
    expect(state.lastSignature).toBe(puzzleSignature(state.puzzle));
    expect(outputsEqual(executeProgram(currentInstructions(state)).output, state.puzzle.target)).toBe(false);
  });

  it('rejects a wrong order, records what it printed and costs time', () => {
    const rng = seeded(7);
    const state = createCodeState(createCodeConfig(sampleInput()), rng);
    const puzzleBefore = state.puzzle;
    const orderBefore = [...state.order];
    const outcome = runCurrent(state, rng);

    expect(outcome.kind).toBe('wrong');
    expect(outputsEqual(outcome.output, outcome.target)).toBe(false);
    expect(state.stats.wrongRuns).toBe(1);
    expect(state.stats.runs).toBe(1);
    expect(state.stats.solved).toBe(0);
    expect(state.puzzle).toBe(puzzleBefore);
    expect(state.order).toEqual(orderBefore);
    expect(state.lastRun).toEqual(outcome.output);
    expect(state.elapsedMs).toBe(state.config.wrongRunPenaltyMs);
    expect(state.finished).toBe(false);
    expect(state.lastMessage).toContain('Not quite');
  });

  it('skips a puzzle without credit and deals another', () => {
    const rng = seeded(8);
    const state = createCodeState(createCodeConfig(sampleInput()), rng);
    const previousSignature = state.lastSignature;
    expect(skipPuzzle(state, rng)).toBe(true);
    expect(state.stats.skipped).toBe(1);
    expect(state.stats.solved).toBe(0);
    expect(state.stats.puzzlesSeen).toBe(1);
    expect(state.puzzle.id).toBe(2);
    expect(state.order).toEqual(state.puzzle.instructions.map((entry) => entry.id));
    expect(state.selectedIndex).toBe(0);
    expect(state.lastRun).toBeNull();
    expect(state.lastSignature).not.toBe(previousSignature);
  });

  it('finishes early once every expected puzzle is solved', () => {
    const input = sampleInput({ intensity: 'minimal', difficulty: 1, targetDurationSec: 15 });
    const config = createCodeConfig(input);
    expect(config.expectedPuzzles).toBe(1);
    const rng = seeded(9);
    const state = createCodeState(config, rng);
    arrangeSolution(state);
    const outcome = runCurrent(state, rng);

    expect(outcome.kind).toBe('solved');
    expect(outcome.finished).toBe(true);
    expect(outcome.advanced).toBe(false);
    expect(state.finished).toBe(true);
    expect(state.completedAll).toBe(true);
    expect(state.stats.solved).toBe(1);
    expect(runCurrent(state, rng).kind).toBe('idle');
    expect(skipPuzzle(state, rng)).toBe(false);
  });

  it('ends on time when wrong runs eat the clock', () => {
    const input = sampleInput({ intensity: 'minimal', difficulty: 1, targetDurationSec: 15 });
    const config = createCodeConfig(input);
    const rng = seeded(13);
    const state = createCodeState(config, rng);
    let last = runCurrent(state, rng);
    for (let i = 0; i < 30 && !state.finished; i++) {
      last = runCurrent(state, rng);
      if (state.finished) break;
    }
    expect(state.finished).toBe(true);
    expect(state.completedAll).toBe(false);
    expect(last.kind).toBe('wrong');
    expect(last.finished).toBe(true);
    expect(state.elapsedMs).toBe(15000);
    expect(state.stats.wrongRuns).toBeGreaterThan(1);
  });

  it('advances the clock in clamped host frames and stops at the session end', () => {
    const config = createCodeConfig(sampleInput({ targetDurationSec: 15 }));
    const state = createCodeState(config, seeded(15));
    expect(MAX_STEP_MS).toBe(100);

    advanceCode(state, 250);
    expect(state.elapsedMs).toBe(100);
    advanceCode(state, 0);
    advanceCode(state, Number.NaN);
    expect(state.elapsedMs).toBe(100);

    let tick = advanceCode(state, 100);
    for (let i = 0; i < 400 && !state.finished; i++) tick = advanceCode(state, 100);
    expect(state.finished).toBe(true);
    expect(tick.byTime).toBe(true);
    expect(state.elapsedMs).toBe(15000);

    const after = advanceCode(state, 500);
    expect(after.finished).toBe(true);
    expect(after.byTime).toBe(false);
    expect(state.elapsedMs).toBe(15000);
  });
});

describe('scoring', () => {
  const base = createCodeState(createCodeConfig(sampleInput()), seeded(1));
  const expected = base.config.expectedPuzzles;
  const per = base.config.perPuzzleMs;

  it('rewards solved puzzles and punishes idle or skipped sessions', () => {
    const idle = computeScore(statsSummary(base, {}, 0));
    const perfect = computeScore(
      statsSummary(base, { solved: expected, runs: expected, puzzlesSeen: expected }, expected * per),
    );
    const fast = computeScore(
      statsSummary(base, { solved: expected, runs: expected, puzzlesSeen: expected }, Math.round(expected * per * 0.6)),
    );
    const skipped = computeScore(statsSummary(base, { skipped: expected, puzzlesSeen: expected }, 30000));

    expect(idle).toBe(0);
    expect(skipped).toBe(0);
    expect(perfect).toBeCloseTo(1, 5);
    expect(fast).toBeCloseTo(1, 5);
  });

  it('prefers fewer wrong runs and more time left, and stays inside 0..1', () => {
    const clean = statsSummary(base, { solved: 2, runs: 2, puzzlesSeen: 2 }, 40000);
    const noisy = statsSummary(base, { solved: 2, runs: 5, wrongRuns: 3, puzzlesSeen: 2 }, 40000);
    const slow = statsSummary(base, { solved: 2, runs: 2, puzzlesSeen: 2 }, 75000);

    expect(computeScore(clean)).toBeGreaterThan(computeScore(noisy));
    expect(computeScore(clean)).toBeGreaterThan(computeScore(slow));
    expect(computeScore(noisy)).toBeGreaterThan(0);
    expect(computeScore(noisy)).toBeLessThan(0.6);

    const absurd = statsSummary(
      base,
      { solved: 500, runs: 500, skipped: 50, wrongRuns: 0, puzzlesSeen: 550 },
      1,
    );
    expect(computeScore(absurd)).toBeLessThanOrEqual(1);
    expect(masteryGainFor(0)).toBe(0.2);
    expect(masteryGainFor(1)).toBe(0.6);
    expect(masteryGainFor(0.5)).toBeGreaterThan(0.4);
  });

  it('reports metrics and incidents that match the session', () => {
    const solved = statsSummary(base, { solved: expected, runs: expected, puzzlesSeen: expected }, expected * per);
    const metrics = metricsFrom(solved);
    expect(metrics.puzzlesSolved).toBe(expected);
    expect(metrics.expectedPuzzles).toBe(expected);
    expect(metrics.testRuns).toBe(expected);
    expect(metrics.wrongRuns).toBe(0);
    expect(metrics.accuracy).toBe(1);
    expect(metrics.pace).toBe(1);
    expect(metrics.sessionSeconds).toBe(Math.round((expected * per) / 100) / 10);
    expect(Object.values(metrics).every((value) => Number.isFinite(value))).toBe(true);

    expect(incidentsFrom(solved)).toContain('clean_run');
    expect(incidentsFrom(solved)).toContain('all_puzzles_clean');
    const spiral = statsSummary(base, { solved: 1, runs: 6, wrongRuns: 5, puzzlesSeen: 1 }, 60000);
    expect(incidentsFrom(spiral)).toContain('debugging_spiral');
    expect(incidentsFrom(spiral)).not.toContain('clean_run');
    const skipper = statsSummary(base, { skipped: 3, puzzlesSeen: 3 }, 30000);
    expect(incidentsFrom(skipper)).toContain('skipped_ahead');
    expect(incidentsFrom(statsSummary(base, {}, 0))).toEqual([]);
  });

  it('builds a schema-valid result with skin-specific attribute gains', () => {
    const input = sampleInput();
    const rng = seeded(21);
    const state = createCodeState(createCodeConfig(input), rng);
    arrangeSolution(state);
    runCurrent(state, rng);
    const skin = resolveCodeSkin(input);
    const result = buildResult(input, summarize(state), skin, { autoResolved: false, durationMs: 3200 });

    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.autoResolved).toBe(false);
    expect(result.completed).toBe(true);
    expect(result.durationMs).toBe(3200);
    expect(result.score).toBeGreaterThan(0);
    expect(result.grade).toBe(gradeForScore(result.score));
    expect(Object.keys(result.attributeGains)).toEqual([...skin.attributes]);
    expect(result.attributeGains).toEqual(attributeGainsFor(result.score, skin));
    expect(result.metrics.puzzlesSolved).toBe(1);
    expect(result.metrics.expectedPuzzles).toBe(5);
    expect(result.masteryGain).toBeGreaterThanOrEqual(0.2);
    expect(CODE_PUZZLE_ID).toBe('code_puzzle');

    const auto = buildResult(input, summarize(state), skin, { autoResolved: true });
    expect(auto.autoResolved).toBe(true);
    expect(auto.attributeGains).toEqual({});
    expect(() => MinigameResultSchema.parse(auto)).not.toThrow();
  });
});

describe('job and era skins', () => {
  const list = Object.values(CODE_SKINS);
  const skinFor = (id: string, jobId: string, palette = '1950s', year = 1950) =>
    resolveCodeSkin(sampleInput({ skin: { id, jobId, label: 'Job', palette }, year }));

  function luminance(hex: string): number {
    const clean = hex.replace('#', '');
    const channels = [0, 2, 4].map((index) => Number.parseInt(clean.slice(index, index + 2), 16) / 255);
    const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
  }
  function contrast(a: string, b: string): number {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  it('offers at least four distinct skins with plain hints and visible attributes', () => {
    expect(list.length).toBeGreaterThanOrEqual(4);
    expect(new Set(list.map((skin) => skin.id)).size).toBe(list.length);
    expect(new Set(list.map((skin) => skin.venue)).size).toBe(list.length);
    expect(new Set(list.map((skin) => skin.palette.bg)).size).toBe(list.length);
    for (const skin of list) {
      expect(skin.hint).toBe('Put the lines in order so the machine prints the target output.');
      expect(skin.attributes.length).toBe(3);
      expect(new Set(skin.attributes).size).toBe(3);
      for (const attribute of skin.attributes) {
        expect(VISIBLE_ATTRIBUTE_IDS).toContain(attribute);
      }
    }
  });

  it('keeps text readable on every palette', () => {
    for (const skin of list) {
      const p = skin.palette;
      expect(contrast(p.ink, p.bg), `${skin.id} heading`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.text, p.card), `${skin.id} card text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.text, p.panel), `${skin.id} panel text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.onAccent, p.accent), `${skin.id} run button`).toBeGreaterThanOrEqual(3);
      expect(contrast(p.dim, p.bg), `${skin.id} dim label`).toBeGreaterThanOrEqual(3.5);
    }
  });

  it('routes each decade skin id to its own desk', () => {
    expect(skinFor('punch_room_1950s', 'key_punch_operator', '1950s', 1958).id).toBe('punch_room');
    expect(skinFor('mainframe_terminal_1960s', 'computer_operator', '1960s', 1966).id).toBe('mainframe');
    expect(skinFor('micro_desk_1980s', 'programmer', '1980s', 1984).id).toBe('micro_desk');
    expect(skinFor('office_pc_1990s', 'it_support', '1990s', 1996).id).toBe('office_pc');
    expect(skinFor('web_studio_2000s', 'web_developer', '2000s', 2003).id).toBe('web_studio');
    expect(skinFor('laptop_2020s', 'software_engineer', '2020s', 2023).id).toBe('laptop');
  });

  it('falls back to the decade when the id has no era keyword', () => {
    expect(skinFor('unknown', 'unknown', '1950s', 1955).id).toBe('punch_room');
    expect(skinFor('programmer_1960s', 'programmer', '1960s', 1965).id).toBe('mainframe');
    expect(skinFor('programmer_1970s', 'programmer', '1970s', 1975).id).toBe('mainframe');
    expect(skinFor('programmer_1980s', 'programmer', '1980s', 1985).id).toBe('micro_desk');
    expect(skinFor('programmer_1990s', 'programmer', '1990s', 1995).id).toBe('office_pc');
    expect(skinFor('programmer_2000s', 'programmer', '2000s', 2005).id).toBe('web_studio');
    expect(skinFor('software_engineer_2020s', 'software_engineer', '2020s', 2024).id).toBe('laptop');
    expect(skinFor('unknown', 'unknown', '1970s', 1950).id).toBe('mainframe');
  });
});
