import { describe, expect, it } from 'vitest';
import {
  advanceNode,
  analyzeBoard,
  clearBoard,
  computeScore,
  createNodeConfig,
  createNodeState,
  createNodeStateForBoard,
  cursorNeighbour,
  metricsFrom,
  moveCursor,
  summarize,
  toggleLink,
  linkMidpoint,
  incidentsFrom,
  type BoardLink,
  type BoardLoad,
  type NodeBoard,
  type NodeSummary,
} from './logic';
import { resolveNodeSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function manualBoard(
  loads: readonly { node: number; demand: number }[],
  links: readonly { a: number; b: number; rating: number }[],
): NodeBoard {
  const boardLoads: BoardLoad[] = loads.map((load, index) => ({ ...load, nameIndex: index }));
  const boardLinks: BoardLink[] = links.map((link, id) => ({ id, ...link }));
  return {
    index: 1,
    cols: 4,
    rows: 1,
    nodeCount: 4,
    source: 0,
    links: boardLinks,
    loads: boardLoads,
    solution: [],
    totalDemand: loads.reduce((sum, load) => sum + load.demand, 0),
  };
}

describe('node logic config', () => {
  it('builds a config from the contract input and respects pacing', () => {
    const gentle = createNodeConfig(sampleInput({ difficulty: 0.1, intensity: 'minimal', targetDurationSec: 30 }));
    expect(gentle.intensity).toBe('minimal');
    expect(gentle.sessionSeconds).toBe(30);
    expect(gentle.rows).toBe(3);
    expect(gentle.cols).toBe(4);
    expect(gentle.expectedBoards).toBeGreaterThanOrEqual(1);

    const hard = createNodeConfig(sampleInput({ difficulty: 0.95, intensity: 'intense', targetDurationSec: 150 }));
    expect(hard.intensity).toBe('intense');
    expect(hard.sessionSeconds).toBe(150);
    expect(hard.cols).toBeGreaterThan(gentle.cols);
    expect(hard.loadCount).toBeGreaterThanOrEqual(gentle.loadCount);
    expect(hard.parMs).toBeLessThan(gentle.parMs);
    expect(hard.expectedBoards).toBeGreaterThanOrEqual(gentle.expectedBoards);
    expect(hard.loadCount).toBeLessThanOrEqual(5);
    expect(hard.demandMax).toBeLessThanOrEqual(6);
    expect(hard.demandMin).toBeLessThanOrEqual(hard.demandMax);

    expect(createNodeConfig(sampleInput({ targetDurationSec: 5 })).sessionSeconds).toBe(15);
    expect(createNodeConfig(sampleInput({ targetDurationSec: 900 })).sessionSeconds).toBe(300);
  });
});

describe('node logic boards', () => {
  it('lays out solvable boards whose wires never overload on the stored solution', () => {
    const cases = [
      sampleInput({ difficulty: 0.1, intensity: 'minimal', targetDurationSec: 30 }),
      sampleInput({ difficulty: 0.5, intensity: 'standard' }),
      sampleInput({ difficulty: 0.95, intensity: 'intense', targetDurationSec: 150 }),
    ];
    for (const input of cases) {
      const config = createNodeConfig(input);
      const skin = resolveNodeSkin(input);
      for (let seed = 0; seed < 12; seed++) {
        const state = createNodeState(config, skin, seeded(`gen-${seed}-${config.difficulty}`));
        const board = state.board;
        expect(board.cols).toBe(config.cols);
        expect(board.rows).toBe(config.rows);
        expect(board.nodeCount).toBe(config.cols * config.rows);
        expect(board.loads).toHaveLength(config.loadCount);
        expect(board.source % board.cols).toBe(0);
        expect(board.links.length).toBeGreaterThanOrEqual(board.nodeCount - 1);
        expect(board.solution.length).toBeGreaterThan(0);
        expect(new Set(board.solution).size).toBe(board.solution.length);
        for (const load of board.loads) {
          expect(load.node % board.cols).toBeGreaterThanOrEqual(1);
          expect(load.demand).toBeGreaterThanOrEqual(config.demandMin);
          expect(load.demand).toBeLessThanOrEqual(config.demandMax);
        }
        expect(board.totalDemand).toBe(board.loads.reduce((sum, load) => sum + load.demand, 0));

        let solved = false;
        for (const linkId of board.solution) {
          const outcome = toggleLink(state, linkId);
          expect(outcome.kind, `seed ${seed} link ${linkId}`).toBe('on');
          solved = outcome.solved;
        }
        expect(solved, `seed ${seed} solution should finish the board`).toBe(true);
        expect(state.fedLoads).toBe(board.loads.length);
        expect(state.fedDemand).toBe(board.totalDemand);
        expect(state.stats.solved).toBe(1);
        expect(state.stats.overloads).toBe(0);
        expect(state.stats.boardTimes).toHaveLength(1);
        expect(state.solvedAtMs).not.toBeNull();

        const analysis = analyzeBoard(board, state.on);
        expect(analysis.overloadLink).toBeNull();
        for (let id = 0; id < board.links.length; id++) {
          if (analysis.powered[id]) {
            expect(analysis.current[id] ?? 0).toBeLessThanOrEqual(board.links[id]!.rating);
          }
        }
      }
    }
  });

  it('refuses an overload, explains it, and lets a safer route through', () => {
    const input = sampleInput();
    const config = createNodeConfig(input);
    const skin = resolveNodeSkin(input);
    const board = manualBoard(
      [
        { node: 1, demand: 6 },
        { node: 2, demand: 6 },
      ],
      [
        { a: 0, b: 1, rating: 10 },
        { a: 1, b: 2, rating: 10 },
        { a: 0, b: 2, rating: 16 },
      ],
    );
    const state = createNodeStateForBoard(config, skin, board);

    // A wire inside a component that is not yet on the mains carries nothing: it is allowed.
    const dangling = toggleLink(state, 1);
    expect(dangling.kind).toBe('on');
    expect(state.fedLoads).toBe(0);
    expect(analyzeBoard(board, state.on).powered[1]).toBe(false);

    // Joining that chain to the mains through a 10 A wire would push 12 A through it.
    const overload = toggleLink(state, 0);
    expect(overload.kind).toBe('overload');
    expect(overload.message).toContain('TRIP');
    expect(overload.message).toContain('12 A');
    expect(overload.message).toContain('10 A');
    expect(state.stats.overloads).toBe(1);
    expect(state.on[0]).toBe(false);
    expect(state.fedLoads).toBe(0);

    // Switch the chain off and feed the loads through the 16 A wire instead.
    expect(toggleLink(state, 1).kind).toBe('off');
    const feed = toggleLink(state, 2);
    expect(feed.kind).toBe('on');
    expect(feed.solved).toBe(false);
    expect(state.fedLoads).toBe(1);
    const branch = toggleLink(state, 1);
    expect(branch.kind).toBe('on');
    expect(branch.solved).toBe(true);
    expect(state.fedLoads).toBe(2);
    expect(state.stats.solved).toBe(1);
    expect(state.stats.overloads).toBe(1);
  });

  it('refuses a wire that would close a loop, counts it apart from overloads, and clears on demand', () => {
    const input = sampleInput();
    const config = createNodeConfig(input);
    const skin = resolveNodeSkin(input);
    const board = manualBoard(
      [
        { node: 1, demand: 4 },
        { node: 2, demand: 4 },
        { node: 3, demand: 4 },
      ],
      [
        { a: 0, b: 1, rating: 13 },
        { a: 1, b: 2, rating: 13 },
        { a: 0, b: 2, rating: 13 },
        { a: 2, b: 3, rating: 13 },
      ],
    );
    const state = createNodeStateForBoard(config, skin, board);

    expect(toggleLink(state, 0).kind).toBe('on');
    expect(toggleLink(state, 2).kind).toBe('on');
    const loop = toggleLink(state, 1);
    expect(loop.kind).toBe('loop');
    expect(loop.message).toContain('loop');
    expect(state.stats.loopsRefused).toBe(1);
    expect(state.stats.overloads).toBe(0);
    expect(state.on[1]).toBe(false);
    expect(state.fedLoads).toBe(2);

    expect(clearBoard(state)).toBe(true);
    expect(state.on.every((on) => !on)).toBe(true);
    expect(state.stats.resets).toBe(1);
    expect(state.fedLoads).toBe(0);
    expect(clearBoard(state)).toBe(false);

    expect(toggleLink(state, 0).kind).toBe('on');
    expect(toggleLink(state, 1).kind).toBe('on');
    const finish = toggleLink(state, 3);
    expect(finish.kind).toBe('on');
    expect(finish.solved).toBe(true);
    expect(state.fedLoads).toBe(3);
    // A solved board ignores further switching until the next board is dealt.
    expect(toggleLink(state, 2).kind).toBe('ignored');
    expect(clearBoard(state)).toBe(false);
  });

  it('moves the wire cursor to a neighbouring wire in the pressed direction', () => {
    const input = sampleInput({ difficulty: 0.6 });
    const config = createNodeConfig(input);
    const skin = resolveNodeSkin(input);
    const state = createNodeState(config, skin, seeded('cursor'));
    const board = state.board;
    const start = state.cursor;
    expect(board.links[start]).toBeDefined();

    for (const direction of ['left', 'right', 'up', 'down'] as const) {
      const next = cursorNeighbour(board, start, direction);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(board.links.length);
      if (next !== start) {
        const from = linkMidpoint(board.links[start]!, board.cols);
        const to = linkMidpoint(board.links[next]!, board.cols);
        if (direction === 'left') expect(to.x).toBeLessThan(from.x);
        if (direction === 'right') expect(to.x).toBeGreaterThan(from.x);
        if (direction === 'up') expect(to.y).toBeLessThan(from.y);
        if (direction === 'down') expect(to.y).toBeGreaterThan(from.y);
      }
    }

    const before = state.cursor;
    moveCursor(state, 'right');
    expect(state.cursor).toBe(cursorNeighbour(board, before, 'right'));
    moveCursor(state, 'left');
    expect(state.cursor).toBe(cursorNeighbour(board, state.cursor, 'left'));
  });
});

describe('node logic scoring and advance', () => {
  it('scores boards finished, clean switching and pace, within 0..1', () => {
    const input = sampleInput();
    const config = createNodeConfig(input);
    const skin = resolveNodeSkin(input);
    const base = summarize(createNodeState(config, skin, seeded('score')));
    const expected = base.expected;
    expect(expected).toBeGreaterThanOrEqual(2);

    const perfect: NodeSummary = {
      ...base,
      solved: expected,
      overloads: 0,
      partial: 0,
      stats: {
        ...base.stats,
        solved: expected,
        overloads: 0,
        boardTimes: Array.from({ length: expected }, () => config.parMs),
      },
    };
    expect(computeScore(perfect)).toBe(1);

    const idle: NodeSummary = {
      ...base,
      solved: 0,
      overloads: 0,
      partial: 0,
      stats: { ...base.stats, solved: 0, overloads: 0, boardTimes: [] },
    };
    expect(computeScore(idle)).toBe(0);

    const sloppy: NodeSummary = {
      ...perfect,
      overloads: 4,
      stats: { ...perfect.stats, overloads: 4 },
    };
    expect(computeScore(sloppy)).toBeLessThan(computeScore(perfect));
    expect(computeScore(sloppy)).toBeGreaterThan(0);

    const slow: NodeSummary = {
      ...perfect,
      stats: {
        ...perfect.stats,
        boardTimes: Array.from({ length: expected }, () => config.parMs * 2),
      },
    };
    expect(computeScore(slow)).toBeLessThan(computeScore(perfect));

    const nearly: NodeSummary = {
      ...base,
      solved: expected - 1,
      overloads: 0,
      partial: 0.5,
      stats: {
        ...base.stats,
        solved: expected - 1,
        overloads: 0,
        boardTimes: Array.from({ length: expected - 1 }, () => config.parMs),
      },
    };
    expect(computeScore(nearly)).toBeGreaterThan(0);
    expect(computeScore(nearly)).toBeLessThan(computeScore(perfect));
  });

  it('solves, starts the next board after the short beat, and ends on time', () => {
    const input = sampleInput({ difficulty: 0.5, intensity: 'minimal', targetDurationSec: 30 });
    const config = createNodeConfig(input);
    const skin = resolveNodeSkin(input);
    const rng = seeded('advance');
    const state = createNodeState(config, skin, seeded('advance-board'));
    const firstBoard = state.board;
    for (const linkId of firstBoard.solution) toggleLink(state, linkId);
    expect(state.stats.solved).toBe(1);
    expect(state.board.index).toBe(1);

    // During the short solved-board beat nothing changes.
    advanceNode(state, 100, rng);
    expect(state.board.index).toBe(1);
    expect(state.solvedAtMs).not.toBeNull();

    // After the beat a fresh board is dealt with every wire off.
    for (let i = 0; i < 8; i++) advanceNode(state, 100, rng);
    expect(state.board.index).toBe(2);
    expect(state.on.every((on) => !on)).toBe(true);
    expect(state.solvedAtMs).toBeNull();
    expect(state.fedLoads).toBe(0);
    expect(state.boardStartMs).toBeGreaterThan(0);

    // Run out the clock.
    let finished = false;
    for (let i = 0; i < 400 && !finished; i++) {
      finished = advanceNode(state, 100, rng).finished;
    }
    expect(finished).toBe(true);
    expect(state.finished).toBe(true);
    expect(state.elapsedMs).toBe(30000);
    expect(toggleLink(state, state.cursor).kind).toBe('ignored');
    const after = advanceNode(state, 100, rng);
    expect(after.finished).toBe(true);
    expect(state.elapsedMs).toBe(30000);

    const summary = summarize(state);
    expect(summary.solved).toBe(1);
    expect(summary.elapsedMs).toBe(30000);
    expect(summary.partial).toBe(0);
    const metrics = metricsFrom(summary);
    expect(metrics.boardsSolved).toBe(1);
    expect(metrics.boardsExpected).toBe(config.expectedBoards);
    expect(metrics.averageBoardMs).toBeGreaterThan(0);
    expect(metrics.sessionSeconds).toBe(30);
    expect(metrics.accuracy).toBe(1);
  });

  it('reports incidents from the run without hidden traits', () => {
    const input = sampleInput();
    const config = createNodeConfig(input);
    const skin = resolveNodeSkin(input);
    const state = createNodeState(config, skin, seeded('incidents'));
    for (const linkId of state.board.solution) toggleLink(state, linkId);
    state.stats.overloads = 3;
    state.stats.resets = 3;
    const summary = summarize(state);
    const incidents = incidentsFrom(summary);
    expect(incidents).toContain('tripped_the_breakers');
    expect(incidents).toContain('cleared_the_board');
    for (const incident of incidents) expect(incident).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(metricsFrom(summary).overloads).toBe(3);
  });
});
