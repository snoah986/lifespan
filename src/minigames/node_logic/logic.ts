/**
 * Node Logic — pure fuse-board routing simulation.
 *
 * Each board is a small grid of junctions joined by wires of fixed amp ratings. The mains feed
 * sits on the left; loads (lamps, motors, racks) draw a fixed number of amps. The player switches
 * wires on and off to feed every load from the mains without any wire carrying more than its
 * rating. Nothing here touches the DOM or a clock: the host feeds `advanceNode` with real frame
 * times and normalised actions, and the seeded rng only decides each board's layout.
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
import type { NodeSkin } from './skins';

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

export const NODE_LOGIC_ID = 'node_logic';

/** One plain sentence shown on screen for the whole session. */
export const NODE_INSTRUCTION =
  'Switch wires on to feed every load from the mains without overloading any wire.';

/** Largest frame step accepted from the host (survives tab stalls). */
export const MAX_STEP_MS = 100;
/** Short beat after a solved board before the next board is laid out. */
export const BOARD_SOLVED_PAUSE_MS = 700;
/** Standard amp ratings printed on the wires. */
export const RATINGS = [6, 10, 13, 16, 20, 25, 32] as const;

/** How each intensity changes the board. Pay/mastery scaling stays in the contract. */
export const NODE_PACING: Readonly<
  Record<Intensity, { demandMultiplier: number; marginAdd: number; parMultiplier: number }>
> = {
  minimal: { demandMultiplier: 0.85, marginAdd: 0.08, parMultiplier: 1.2 },
  standard: { demandMultiplier: 1, marginAdd: 0, parMultiplier: 1 },
  intense: { demandMultiplier: 1.15, marginAdd: -0.04, parMultiplier: 0.85 },
};

export interface NodeConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  /** Target time for one board; feeds both expected board count and the speed score. */
  readonly parMs: number;
  /** Boards a solid player should finish in the session. */
  readonly expectedBoards: number;
  readonly cols: number;
  readonly rows: number;
  readonly nodeCount: number;
  readonly loadCount: number;
  readonly demandMin: number;
  readonly demandMax: number;
  /** Spare capacity left on each solution wire, as a fraction of the load it carries. */
  readonly ratingMargin: number;
  readonly blockedLinks: number;
}

export interface BoardLink {
  readonly id: number;
  readonly a: number;
  readonly b: number;
  readonly rating: number;
}

export interface BoardLoad {
  readonly node: number;
  readonly demand: number;
  readonly nameIndex: number;
}

export interface NodeBoard {
  /** 1-based board number within the session. */
  readonly index: number;
  readonly cols: number;
  readonly rows: number;
  readonly nodeCount: number;
  readonly source: number;
  readonly links: readonly BoardLink[];
  readonly loads: readonly BoardLoad[];
  /** One known-safe set of wires for this board (stored for tests and balancing only). */
  readonly solution: readonly number[];
  readonly totalDemand: number;
}

export interface BoardAnalysis {
  /** Current in amps through each wire; 0 when the wire is off or not fed from the mains. */
  readonly current: number[];
  /** True when the wire is on and connected to the mains. */
  readonly powered: boolean[];
  /** Nodes connected to the mains through on-wires. */
  readonly fedNode: boolean[];
  readonly fedLoads: number;
  readonly fedDemand: number;
  /** Worst overloaded wire, if any: used to explain a refused switch. */
  readonly overloadLink: number | null;
  readonly overloadCurrent: number;
  readonly overloadRating: number;
}

export interface NodeStats {
  solved: number;
  overloads: number;
  loopsRefused: number;
  resets: number;
  linksSwitched: number;
  /** Time taken on each solved board, ms. */
  boardTimes: number[];
  /** Links left on across solved boards. */
  totalLinksOn: number;
}

export interface NodeState {
  readonly config: NodeConfig;
  readonly skin: NodeSkin;
  elapsedMs: number;
  finished: boolean;
  board: NodeBoard;
  on: boolean[];
  /** Selected wire (index into board.links). */
  cursor: number;
  hover: number | null;
  fedLoads: number;
  fedDemand: number;
  boardStartMs: number;
  /** Elapsed time when the board was solved, until the next board is laid out. */
  solvedAtMs: number | null;
  stats: NodeStats;
  lastMessage: string | null;
}

export interface NodeTick {
  readonly nextBoard: boolean;
  readonly finished: boolean;
}

export type ToggleKind = 'on' | 'off' | 'overload' | 'loop' | 'ignored';

export interface ToggleOutcome {
  readonly kind: ToggleKind;
  readonly linkId: number;
  readonly solved: boolean;
  readonly message: string;
  readonly current: number;
  readonly rating: number;
}

export type CursorDirection = 'up' | 'down' | 'left' | 'right';

export interface NodeSummary {
  readonly stats: NodeStats;
  readonly config: NodeConfig;
  readonly skinId: NodeSkin['id'];
  readonly solved: number;
  readonly expected: number;
  readonly overloads: number;
  /** Fraction of loads fed on the board in progress (0 during a solved-board beat). */
  readonly partial: number;
  readonly elapsedMs: number;
}

/* ------------------------------------------------------------------ setup */

export function createNodeConfig(input: MinigameInput): NodeConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const pacing = NODE_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const parMs = Math.round((lerp(27000, 31000, difficulty) * pacing.parMultiplier) / 500) * 500;
  const expectedBoards = Math.min(20, Math.max(1, Math.round((sessionSeconds * 1000) / parMs)));

  const rows = difficulty < 0.3 ? 3 : 4;
  const cols = difficulty < 0.35 ? 4 : difficulty < 0.72 ? 5 : 6;
  const intensityBonus = intensity === 'intense' ? 0.4 : intensity === 'minimal' ? -0.4 : 0;
  const loadCount = Math.round(clamp(2 + difficulty * 2.2 + intensityBonus, 2, 5));

  const demandMin = difficulty < 0.35 ? 2 : 3;
  const baseMax = difficulty < 0.35 ? 3 : difficulty < 0.7 ? 4 : 5;
  const demandMax = Math.max(demandMin, Math.round(clamp(baseMax * pacing.demandMultiplier, 2, 6)));
  const ratingMargin = clamp(lerp(0.26, 0.1, difficulty) + pacing.marginAdd, 0.04, 0.4);
  const blockedLinks = Math.round(clamp(1 + difficulty * 3, 1, 5));

  return {
    difficulty,
    intensity,
    sessionSeconds,
    parMs,
    expectedBoards,
    cols,
    rows,
    nodeCount: cols * rows,
    loadCount,
    demandMin,
    demandMax,
    ratingMargin,
    blockedLinks,
  };
}

/* -------------------------------------------------------------- geometry */

function gridEdges(cols: number, rows: number): { a: number; b: number }[] {
  const edges: { a: number; b: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * cols + c;
      if (c + 1 < cols) edges.push({ a, b: a + 1 });
      if (r + 1 < rows) edges.push({ a, b: a + cols });
    }
  }
  return edges;
}

function reachableCount(nodeCount: number, edges: readonly { a: number; b: number }[], source: number): number {
  const adj: number[][] = Array.from({ length: nodeCount }, () => []);
  for (const edge of edges) {
    adj[edge.a]!.push(edge.b);
    adj[edge.b]!.push(edge.a);
  }
  const seen = new Array<boolean>(nodeCount).fill(false);
  const stack = [source];
  seen[source] = true;
  let count = 0;
  while (stack.length > 0) {
    const node = stack.pop()!;
    count += 1;
    for (const next of adj[node] ?? []) {
      if (!seen[next]) {
        seen[next] = true;
        stack.push(next);
      }
    }
  }
  return count;
}

/** Midpoint of a wire in grid coordinates (columns and rows, both 0-based). */
export function linkMidpoint(link: BoardLink, cols: number): { x: number; y: number } {
  const ax = link.a % cols;
  const ay = Math.floor(link.a / cols);
  const bx = link.b % cols;
  const by = Math.floor(link.b / cols);
  return { x: (ax + bx) / 2, y: (ay + by) / 2 };
}

/* ------------------------------------------------------------ generation */

/**
 * Lay out one solvable board. A random spanning tree over the grid is pruned to the loads, and
 * every wire on it gets the smallest standard rating that covers the load below it (plus a
 * difficulty-scaled margin). Spare wires get low ratings, so they help light branches only.
 */
export function generateBoard(config: NodeConfig, index: number, rng: RandomStream): NodeBoard {
  const { cols, rows, nodeCount } = config;
  const source = Math.floor(rows / 2) * cols;

  let edges = gridEdges(cols, rows);
  const wantedBlocked = Math.min(config.blockedLinks, Math.max(0, edges.length - (nodeCount - 1)));
  let blocked = 0;
  for (let attempt = 0; attempt < 48 && blocked < wantedBlocked; attempt++) {
    const pick = rng.int(0, edges.length - 1);
    const candidate = edges.filter((_, i) => i !== pick);
    if (reachableCount(nodeCount, candidate, source) === nodeCount) {
      edges = candidate;
      blocked += 1;
    }
  }

  // Load corners: anywhere except the source column, then sorted for a stable side panel.
  const spots: number[] = [];
  for (let node = 0; node < nodeCount; node++) {
    if (node % cols >= 1) spots.push(node);
  }
  for (let i = spots.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = spots[i]!;
    spots[i] = spots[j]!;
    spots[j] = tmp;
  }
  const chosen = spots.slice(0, Math.min(config.loadCount, spots.length)).sort((a, b) => a - b);
  const loads: BoardLoad[] = chosen.map((node, i) => ({
    node,
    demand: rng.int(config.demandMin, config.demandMax),
    nameIndex: i,
  }));

  // Randomised spanning tree from the mains feed.
  const adj: { to: number; edge: number }[][] = Array.from({ length: nodeCount }, () => []);
  edges.forEach((edge, edgeIndex) => {
    adj[edge.a]!.push({ to: edge.b, edge: edgeIndex });
    adj[edge.b]!.push({ to: edge.a, edge: edgeIndex });
  });
  const parentNode = new Array<number>(nodeCount).fill(-1);
  const parentEdge = new Array<number>(nodeCount).fill(-1);
  const visited = new Array<boolean>(nodeCount).fill(false);
  const order: number[] = [];
  const stack = [source];
  visited[source] = true;
  while (stack.length > 0) {
    const node = stack.pop()!;
    order.push(node);
    const neighbours = (adj[node] ?? []).slice();
    for (let i = neighbours.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const tmp = neighbours[i]!;
      neighbours[i] = neighbours[j]!;
      neighbours[j] = tmp;
    }
    for (const next of neighbours) {
      if (!visited[next.to]) {
        visited[next.to] = true;
        parentNode[next.to] = node;
        parentEdge[next.to] = next.edge;
        stack.push(next.to);
      }
    }
  }

  // Prune the tree to the loads and total the demand below every kept wire.
  const subtreeLoad = new Array<number>(nodeCount).fill(0);
  for (const load of loads) subtreeLoad[load.node] = (subtreeLoad[load.node] ?? 0) + load.demand;
  const needed = new Array<boolean>(nodeCount).fill(false);
  for (const load of loads) needed[load.node] = true;
  const treeEdgeLoad = new Map<number, number>();
  for (let i = order.length - 1; i >= 0; i--) {
    const node = order[i]!;
    if (node === source) continue;
    const parent = parentNode[node]!;
    const edge = parentEdge[node]!;
    const below = subtreeLoad[node] ?? 0;
    if (needed[node] || below > 0) {
      treeEdgeLoad.set(edge, below);
      subtreeLoad[parent] = (subtreeLoad[parent] ?? 0) + below;
      needed[parent] = true;
    }
  }

  const links: BoardLink[] = edges.map((edge, id) => {
    const treeLoad = treeEdgeLoad.get(id);
    let rating: number;
    if (treeLoad !== undefined) {
      const target = Math.ceil(treeLoad * (1 + config.ratingMargin));
      rating = RATINGS.find((value) => value >= Math.max(treeLoad, target)) ?? RATINGS[RATINGS.length - 1]!;
    } else {
      const roll = rng.next();
      rating = roll < 0.3 ? 6 : roll < 0.65 ? 10 : roll < 0.9 ? 13 : 16;
    }
    return { id, a: edge.a, b: edge.b, rating };
  });

  const totalDemand = loads.reduce((sum, load) => sum + load.demand, 0);
  return {
    index,
    cols,
    rows,
    nodeCount,
    source,
    links,
    loads,
    solution: Array.from(treeEdgeLoad.keys()).sort((a, b) => a - b),
    totalDemand,
  };
}

/* -------------------------------------------------------------- analysis */

function inSameComponent(board: NodeBoard, on: readonly boolean[], start: number, target: number): boolean {
  if (start === target) return true;
  const adj: number[][] = Array.from({ length: board.nodeCount }, () => []);
  for (const link of board.links) {
    if (on[link.id]) {
      adj[link.a]!.push(link.b);
      adj[link.b]!.push(link.a);
    }
  }
  const seen = new Array<boolean>(board.nodeCount).fill(false);
  const stack = [start];
  seen[start] = true;
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node === target) return true;
    for (const next of adj[node] ?? []) {
      if (!seen[next]) {
        seen[next] = true;
        stack.push(next);
      }
    }
  }
  return false;
}

/** Work out which loads are fed, and how many amps run through each on-wire. */
export function analyzeBoard(board: NodeBoard, on: readonly boolean[]): BoardAnalysis {
  const n = board.nodeCount;
  const adj: { to: number; link: number }[][] = Array.from({ length: n }, () => []);
  board.links.forEach((link) => {
    if (on[link.id]) {
      adj[link.a]!.push({ to: link.b, link: link.id });
      adj[link.b]!.push({ to: link.a, link: link.id });
    }
  });

  const fedNode = new Array<boolean>(n).fill(false);
  const parentNode = new Array<number>(n).fill(-1);
  const parentLink = new Array<number>(n).fill(-1);
  const order: number[] = [];
  const queue: number[] = [board.source];
  fedNode[board.source] = true;
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head]!;
    order.push(node);
    for (const next of adj[node] ?? []) {
      if (!fedNode[next.to]) {
        fedNode[next.to] = true;
        parentNode[next.to] = node;
        parentLink[next.to] = next.link;
        queue.push(next.to);
      }
    }
  }

  const carry = new Array<number>(n).fill(0);
  for (const load of board.loads) carry[load.node] = (carry[load.node] ?? 0) + load.demand;
  const current = new Array<number>(board.links.length).fill(0);
  const powered = new Array<boolean>(board.links.length).fill(false);
  for (let i = order.length - 1; i >= 0; i--) {
    const node = order[i]!;
    if (node === board.source) continue;
    const link = parentLink[node]!;
    const amps = carry[node] ?? 0;
    current[link] = amps;
    powered[link] = true;
    const parent = parentNode[node]!;
    carry[parent] = (carry[parent] ?? 0) + amps;
  }

  let fedLoads = 0;
  let fedDemand = 0;
  for (const load of board.loads) {
    if (fedNode[load.node]) {
      fedLoads += 1;
      fedDemand += load.demand;
    }
  }

  let overloadLink: number | null = null;
  let overloadCurrent = 0;
  let overloadRating = 0;
  for (let id = 0; id < board.links.length; id++) {
    if (!powered[id]) continue;
    const link = board.links[id]!;
    const amps = current[id] ?? 0;
    if (amps > link.rating && overloadLink === null) {
      overloadLink = id;
      overloadCurrent = amps;
      overloadRating = link.rating;
    }
  }

  return { current, powered, fedNode, fedLoads, fedDemand, overloadLink, overloadCurrent, overloadRating };
}

/* --------------------------------------------------------------- state */

function cursorStart(board: NodeBoard): number {
  const sourceCol = board.source % board.cols;
  const sourceRow = Math.floor(board.source / board.cols);
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const link of board.links) {
    const mid = linkMidpoint(link, board.cols);
    const dist = (mid.x - sourceCol) ** 2 + (mid.y - sourceRow) ** 2;
    if (dist < bestDist - 1e-9) {
      bestDist = dist;
      best = link.id;
    }
  }
  return best;
}

function emptyStats(): NodeStats {
  return {
    solved: 0,
    overloads: 0,
    loopsRefused: 0,
    resets: 0,
    linksSwitched: 0,
    boardTimes: [],
    totalLinksOn: 0,
  };
}

function refresh(state: NodeState): BoardAnalysis {
  const analysis = analyzeBoard(state.board, state.on);
  state.fedLoads = analysis.fedLoads;
  state.fedDemand = analysis.fedDemand;
  return analysis;
}

/** Wrap a board in a fresh, nothing-switched-on state. */
export function createNodeStateForBoard(config: NodeConfig, skin: NodeSkin, board: NodeBoard): NodeState {
  const state: NodeState = {
    config,
    skin,
    elapsedMs: 0,
    finished: false,
    board,
    on: board.links.map(() => false),
    cursor: cursorStart(board),
    hover: null,
    fedLoads: 0,
    fedDemand: 0,
    boardStartMs: 0,
    solvedAtMs: null,
    stats: emptyStats(),
    lastMessage: null,
  };
  refresh(state);
  return state;
}

export function createNodeState(config: NodeConfig, skin: NodeSkin, rng: RandomStream): NodeState {
  return createNodeStateForBoard(config, skin, generateBoard(config, 1, rng));
}

/* -------------------------------------------------------------- actions */

export function cursorNeighbour(board: NodeBoard, linkId: number, direction: CursorDirection): number {
  const link = board.links[linkId];
  if (!link) return linkId;
  const from = linkMidpoint(link, board.cols);
  let best = linkId;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const candidate of board.links) {
    if (candidate.id === linkId) continue;
    const mid = linkMidpoint(candidate, board.cols);
    const dx = mid.x - from.x;
    const dy = mid.y - from.y;
    let primary: number;
    let secondary: number;
    if (direction === 'left') {
      if (dx > -0.01) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'right') {
      if (dx < 0.01) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'up') {
      if (dy > -0.01) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    } else {
      if (dy < 0.01) continue;
      primary = dy;
      secondary = Math.abs(dx);
    }
    const score = primary + 2.4 * secondary;
    if (score < bestScore - 1e-9) {
      bestScore = score;
      best = candidate.id;
    }
  }
  return best;
}

export function moveCursor(state: NodeState, direction: CursorDirection): void {
  if (state.finished) return;
  state.cursor = cursorNeighbour(state.board, state.cursor, direction);
}

/**
 * Switch the selected wire on or off. Turning a wire on is refused when it would close a loop or
 * push more amps through any wire than that wire is rated for; both refusals explain themselves
 * and leave the board unchanged (an overload also counts against accuracy).
 */
export function toggleLink(state: NodeState, linkId: number): ToggleOutcome {
  const link = state.board.links[linkId];
  if (!link || state.finished || state.solvedAtMs !== null) {
    return { kind: 'ignored', linkId, solved: false, message: '', current: 0, rating: link?.rating ?? 0 };
  }

  if (state.on[linkId]) {
    state.on[linkId] = false;
    state.stats.linksSwitched += 1;
    refresh(state);
    const message = `${link.rating} A wire switched off`;
    state.lastMessage = message;
    return { kind: 'off', linkId, solved: false, message, current: 0, rating: link.rating };
  }

  if (inSameComponent(state.board, state.on, link.a, link.b)) {
    state.stats.loopsRefused += 1;
    const message = 'That wire would make a loop';
    state.lastMessage = message;
    return { kind: 'loop', linkId, solved: false, message, current: 0, rating: link.rating };
  }

  const tentative = state.on.slice();
  tentative[linkId] = true;
  const trial = analyzeBoard(state.board, tentative);
  if (trial.overloadLink !== null) {
    state.stats.overloads += 1;
    const message = `TRIP — ${trial.overloadCurrent} A would pass a ${trial.overloadRating} A wire`;
    state.lastMessage = message;
    return {
      kind: 'overload',
      linkId,
      solved: false,
      message,
      current: trial.overloadCurrent,
      rating: trial.overloadRating,
    };
  }

  state.on = tentative;
  state.stats.linksSwitched += 1;
  const analysis = refresh(state);
  const solved = state.board.loads.length > 0 && analysis.fedLoads === state.board.loads.length;
  if (solved) {
    state.stats.solved += 1;
    state.stats.totalLinksOn += state.on.filter(Boolean).length;
    const boardMs = Math.max(1, state.elapsedMs - state.boardStartMs);
    state.stats.boardTimes.push(boardMs);
    state.solvedAtMs = state.elapsedMs;
    const message = `Board ${state.board.index} done`;
    state.lastMessage = message;
    return {
      kind: 'on',
      linkId,
      solved: true,
      message,
      current: analysis.current[linkId] ?? 0,
      rating: link.rating,
    };
  }

  const amps = analysis.current[linkId] ?? 0;
  const message = analysis.powered[linkId]
    ? `Wire on — carrying ${amps} A`
    : 'Wire on — not connected to the mains yet';
  state.lastMessage = message;
  return { kind: 'on', linkId, solved: false, message, current: amps, rating: link.rating };
}

/** Switch every wire off in one action (a quick way out of a tangle). */
export function clearBoard(state: NodeState): boolean {
  if (state.finished || state.solvedAtMs !== null) return false;
  if (!state.on.some(Boolean)) return false;
  state.on = state.on.map(() => false);
  state.stats.resets += 1;
  refresh(state);
  state.lastMessage = 'Board cleared';
  return true;
}

/* ------------------------------------------------------------- advance */

export function advanceNode(state: NodeState, dtMs: number, rng: RandomStream): NodeTick {
  const tick = { nextBoard: false, finished: state.finished };
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return tick;

  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) return tick;

  const step = Math.min(dtMs, MAX_STEP_MS, remaining);
  state.elapsedMs += step;

  if (state.solvedAtMs !== null && state.elapsedMs - state.solvedAtMs >= BOARD_SOLVED_PAUSE_MS) {
    if (state.elapsedMs < sessionMs) {
      state.board = generateBoard(state.config, state.board.index + 1, rng);
      state.on = state.board.links.map(() => false);
      state.cursor = cursorStart(state.board);
      state.hover = null;
      state.boardStartMs = state.elapsedMs;
      state.solvedAtMs = null;
      state.lastMessage = null;
      refresh(state);
      tick.nextBoard = true;
    }
  }

  if (state.elapsedMs >= sessionMs) {
    state.finished = true;
    tick.finished = true;
  }
  return tick;
}

/* ------------------------------------------------------------- scoring */

export function summarize(state: NodeState): NodeSummary {
  const partial =
    state.solvedAtMs === null && state.board.loads.length > 0
      ? state.fedLoads / state.board.loads.length
      : 0;
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    solved: state.stats.solved,
    expected: state.config.expectedBoards,
    overloads: state.stats.overloads,
    partial: clamp01(partial),
    elapsedMs: Math.min(state.elapsedMs, state.config.sessionSeconds * 1000),
  };
}

/**
 * Boards finished matter most, then clean switching (few refused overloads), then pace against
 * the board's par time. A partly wired final board earns a small share of one board.
 */
export function computeScore(summary: NodeSummary): number {
  const expected = Math.max(1, summary.expected);
  const solveRate = clamp01((summary.solved + 0.4 * summary.partial) / expected);
  const attempts = summary.solved + summary.overloads;
  const accuracy = summary.solved > 0 ? clamp01(summary.solved / Math.max(1, attempts)) : 0;
  const speed =
    summary.stats.boardTimes.length > 0
      ? clamp01(
          summary.stats.boardTimes.reduce(
            (total, ms) => total + clamp01(summary.config.parMs / Math.max(1, ms)),
            0,
          ) / summary.stats.boardTimes.length,
        )
      : 0;
  return clamp01(0.6 * solveRate + 0.2 * accuracy + 0.2 * speed);
}

export function masteryGainFor(score: number): number {
  return Math.round(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6) * 1000) / 1000;
}

export function metricsFrom(summary: NodeSummary): Record<string, number> {
  const { stats, config } = summary;
  const averageBoardMs =
    stats.boardTimes.length > 0
      ? Math.round(stats.boardTimes.reduce((total, ms) => total + ms, 0) / stats.boardTimes.length)
      : 0;
  const attempts = stats.solved + stats.overloads;
  return {
    boardsSolved: stats.solved,
    boardsExpected: summary.expected,
    overloads: stats.overloads,
    loopsRefused: stats.loopsRefused,
    resets: stats.resets,
    linksSwitched: stats.linksSwitched,
    linksLeftOn: stats.totalLinksOn,
    currentLoadsFed: round3(summary.partial),
    accuracy: round3(stats.solved > 0 ? stats.solved / Math.max(1, attempts) : 0),
    averageBoardMs,
    parMs: config.parMs,
    sessionSeconds: round3(summary.elapsedMs / 1000),
  };
}

export function incidentsFrom(summary: NodeSummary): string[] {
  const { stats, solved, expected } = summary;
  const incidents: string[] = [];
  if (stats.overloads >= 3) incidents.push('tripped_the_breakers');
  if (stats.overloads === 0 && solved >= 2) incidents.push('clean_board_run');
  if (expected >= 2 && solved >= expected) incidents.push('finished_ahead_of_par');
  if (stats.resets >= 3) incidents.push('cleared_the_board');
  return incidents;
}

/** The three visible attributes this skin's work exercises, scaled by performance. */
export function attributeGainsFor(score: number, skin: NodeSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}

export function buildResult(
  input: MinigameInput,
  summary: NodeSummary,
  skin: NodeSkin,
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
