/**
 * Route Optimiser — pure street-grid routing.
 *
 * One shift on a small one-way street grid: collect each job, tip it at the right stop, and keep
 * enough fuel in the tank to reach them all. Traffic edges cost extra fuel, blocked streets are
 * shut, and U-turns are not allowed. No DOM and no clocks: the host feeds frames and actions.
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
import type { RouteSkin } from './skins';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export const ROUTE_OPTIMISER_ID = 'route_optimiser' as const;
export type RouteMode = 'bus' | 'delivery' | 'getaway' | 'quiet';
export const MAX_STEP_MS = 100;
/** Delivered work dominates; the tank, the clock and a tidy route fill in the rest. */
export const ROUTE_WEIGHTS = { deliveries: 0.6, fuel: 0.2, time: 0.1, efficiency: 0.1 } as const;

export const ROUTE_PACING: Readonly<
  Record<Intensity, { jobs: number; hazards: number; gridBonus: number; fuelFactor: number }>
> = {
  minimal: { jobs: 0, hazards: 0, gridBonus: -1, fuelFactor: 0.1 },
  standard: { jobs: 1, hazards: 0, gridBonus: 0, fuelFactor: 0 },
  intense: { jobs: 2, hazards: 1, gridBonus: 1, fuelFactor: -0.12 },
};

export interface RouteConfig {
  readonly difficulty: number;
  readonly mode: RouteMode;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly cols: number;
  readonly rows: number;
  readonly jobCount: number;
  readonly urgentCount: number;
  readonly blockedEdges: number;
  readonly oneWayEdges: number;
  readonly trafficEdges: number;
  readonly capacity: number;
  /** Multiplier used to size the tank from the expected route length. */
  readonly fuelFactor: number;
  readonly year: number;
}

export interface RouteEdge {
  /** Lower node index. */
  readonly a: number;
  /** Higher node index. */
  readonly b: number;
  blocked: boolean;
  /** 0 = two-way, 1 = a → b only, -1 = b → a only. */
  oneWay: 0 | 1 | -1;
  traffic: boolean;
}

export interface RouteGraph {
  readonly cols: number;
  readonly rows: number;
  readonly edges: RouteEdge[];
}

export type JobStatus = 'waiting' | 'carried' | 'delivered';

export interface RouteJob {
  readonly id: string;
  readonly pickup: number;
  readonly dropoff: number;
  readonly priority: 'urgent' | 'standard';
  readonly pickupName: string;
  readonly dropoffName: string;
  status: JobStatus;
}

export interface RouteStats {
  crashes: number;
  nearMisses: number;
  blockedAttempts: number;
  oneWayAttempts: number;
  uTurnsPrevented: number;
  trafficMoves: number;
  noFuelAttempts: number;
}

export type ShiftReason = 'delivered' | 'time' | 'fuel' | 'ended';

export interface RouteState {
  readonly config: RouteConfig;
  readonly mode: RouteMode;
  readonly skin: RouteSkin;
  readonly graph: RouteGraph;
  readonly jobs: RouteJob[];
  readonly depot: number;
  readonly fuelStart: number;
  readonly expectedMoves: number;
  current: number;
  previous: number | null;
  cargo: string[];
  fuel: number;
  elapsedMs: number;
  moves: number;
  stats: RouteStats;
  status: string;
  lastOutcome: 'neutral' | 'good' | 'bad';
  finished: boolean;
  reason: ShiftReason | null;
}

export type MoveResult =
  | 'moved'
  | 'picked'
  | 'delivered'
  | 'off_road'
  | 'blocked'
  | 'one_way'
  | 'u_turn'
  | 'no_fuel'
  | 'parked';

export interface RouteTick {
  finished: boolean;
  reason: ShiftReason | null;
}

export function resolveRouteMode(input: MinigameInput): RouteMode {
  const key = `${input.params?.pathAction ?? ''} ${input.params?.mode ?? ''} ${input.params?.sportId ?? ''} ${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/getaway|smuggl|heist|crime|gang|robbery|escape|wheelman|supply/.test(key)) {
    return /smuggl|supply|quiet/.test(key) ? 'quiet' : 'getaway';
  }
  if (/school|sports?_day|varsity|coach|athlete|team_bus|bus/.test(key)) return 'bus';
  return 'delivery';
}

/* ------------------------------------------------------------------ config */

export function createRouteConfig(input: MinigameInput): RouteConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity) ? input.intensity : 'standard';
  const mode = resolveRouteMode(input);
  const pacing = ROUTE_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  const cols = Math.round(clamp(4 + difficulty * 2 + pacing.gridBonus, 4, 8));
  const rows = Math.round(clamp(3 + difficulty * 2 + (pacing.gridBonus > 0 ? 1 : 0), 3, 6));
  const jobCount = Math.round(clamp(1 + difficulty * 2 + pacing.jobs, 1, 5));
  const urgentCount = Math.max(1, Math.ceil(jobCount / 3));
  const blockedEdges = Math.round(clamp(difficulty * 4 + pacing.hazards, 0, 7));
  const oneWayEdges = Math.round(clamp(difficulty * 3 + pacing.hazards, 0, 6));
  const trafficEdges = Math.round(clamp(1 + difficulty * 2, 1, 5));
  const capacity = Math.round(clamp(1 + (intensity === 'intense' ? 1 : 0) + (difficulty >= 0.6 ? 1 : 0), 1, 3));
  const fuelFactor = 1.85 - 0.5 * difficulty + pacing.fuelFactor;

  return {
    difficulty,
    mode,
    intensity,
    sessionSeconds,
    cols,
    rows,
    jobCount,
    urgentCount,
    blockedEdges,
    oneWayEdges,
    trafficEdges,
    capacity,
    fuelFactor,
    year: input.year,
  };
}

/* ------------------------------------------------------------------- graph */

export function nodeIndex(graph: RouteGraph, x: number, y: number): number {
  return y * graph.cols + x;
}

export function nodeXY(graph: RouteGraph, node: number): { x: number; y: number } {
  return { x: node % graph.cols, y: Math.floor(node / graph.cols) };
}

export function edgeBetween(graph: RouteGraph, a: number, b: number): RouteEdge | undefined {
  return graph.edges.find(
    (edge) => (edge.a === a && edge.b === b) || (edge.a === b && edge.b === a),
  );
}

/** Directed travel is allowed from `from` to `to`? Blocked edges never are; one-ways are directional. */
export function canTravel(graph: RouteGraph, from: number, to: number): boolean {
  const edge = edgeBetween(graph, from, to);
  if (!edge || edge.blocked) return false;
  if (edge.oneWay === 0) return true;
  return edge.oneWay === 1 ? from === edge.a && to === edge.b : from === edge.b && to === edge.a;
}

export function travelCost(edge: RouteEdge): number {
  return edge.traffic ? 2 : 1;
}

export function stepToward(graph: RouteGraph, node: number, dx: number, dy: number): number {
  const { x, y } = nodeXY(graph, node);
  const nx = x + dx;
  const ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= graph.cols || ny >= graph.rows) return -1;
  return nodeIndex(graph, nx, ny);
}

/** Shortest directed distances in street steps (traffic still counts as one step). */
export function bfsDistances(graph: RouteGraph, from: number): number[] {
  const dist = new Array<number>(graph.cols * graph.rows).fill(Infinity);
  dist[from] = 0;
  const queue: number[] = [from];
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head]!;
    for (const edge of graph.edges) {
      let next = -1;
      if (edge.blocked) continue;
      if (edge.a === node && (edge.oneWay === 0 || edge.oneWay === 1)) next = edge.b;
      else if (edge.b === node && (edge.oneWay === 0 || edge.oneWay === -1)) next = edge.a;
      if (next < 0 || dist[next] !== Infinity) continue;
      dist[next] = dist[node]! + 1;
      queue.push(next);
    }
  }
  return dist;
}

export function bfsDistance(graph: RouteGraph, from: number, to: number): number {
  return bfsDistances(graph, from)[to] ?? Infinity;
}

export function stronglyConnected(graph: RouteGraph): boolean {
  const nodes = graph.cols * graph.rows;
  for (let start = 0; start < nodes; start++) {
    const seen = bfsDistances(graph, start);
    for (let node = 0; node < nodes; node++) {
      if (seen[node] === Infinity) return false;
    }
  }
  return true;
}

export function buildGraph(config: RouteConfig, rng: RandomStream): RouteGraph {
  const edges: RouteEdge[] = [];
  for (let y = 0; y < config.rows; y++) {
    for (let x = 0; x < config.cols; x++) {
      const node = y * config.cols + x;
      if (x + 1 < config.cols) edges.push({ a: node, b: node + 1, blocked: false, oneWay: 0, traffic: false });
      if (y + 1 < config.rows) edges.push({ a: node, b: node + config.cols, blocked: false, oneWay: 0, traffic: false });
    }
  }

  const order = edges.map((edge, index) => ({ edge, index }));
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const temp = order[i]!;
    order[i] = order[j]!;
    order[j] = temp;
  }

  let blocked = 0;
  let oneWay = 0;
  for (const { edge } of order) {
    if (blocked >= config.blockedEdges && oneWay >= config.oneWayEdges) break;
    if (edge.blocked || edge.oneWay !== 0) continue;
    if (blocked < config.blockedEdges) {
      edge.blocked = true;
      if (!stronglyConnected({ cols: config.cols, rows: config.rows, edges })) edge.blocked = false;
      else {
        blocked++;
        continue;
      }
    }
    if (oneWay < config.oneWayEdges) {
      const previous = edge.oneWay;
      edge.oneWay = rng.chance(0.5) ? 1 : -1;
      if (!stronglyConnected({ cols: config.cols, rows: config.rows, edges })) edge.oneWay = previous;
      else oneWay++;
    }
  }

  const open = edges.filter((edge) => !edge.blocked && !edge.traffic);
  for (let i = 0; i < config.trafficEdges && open.length > 0; i++) {
    const pick = rng.int(0, open.length - 1);
    const edge = open.splice(pick, 1)[0]!;
    edge.traffic = true;
  }

  return { cols: config.cols, rows: config.rows, edges };
}

function shuffledNodes(graph: RouteGraph, rng: RandomStream): number[] {
  const nodes = Array.from({ length: graph.cols * graph.rows }, (_, index) => index);
  for (let i = nodes.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const temp = nodes[i]!;
    nodes[i] = nodes[j]!;
    nodes[j] = temp;
  }
  return nodes;
}

export function generateJobs(
  graph: RouteGraph,
  config: RouteConfig,
  skin: RouteSkin,
  rng: RandomStream,
): RouteJob[] {
  const depot = 0;
  const candidates = shuffledNodes(graph, rng).filter((node) => node !== depot);
  const jobs: RouteJob[] = [];
  let cursor = 0;

  const nextNode = (avoid: Set<number>): number => {
    for (let i = 0; i < candidates.length; i++) {
      const node = candidates[(cursor + i) % candidates.length]!;
      if (!avoid.has(node)) {
        cursor = (cursor + i + 1) % candidates.length;
        return node;
      }
    }
    return candidates[cursor % Math.max(1, candidates.length)] ?? depot;
  };

  for (let index = 0; index < config.jobCount; index++) {
    const used = new Set<number>(jobs.flatMap((job) => [job.pickup, job.dropoff]));
    let pickup = nextNode(used);
    used.add(pickup);
    let dropoff = nextNode(used);
    let guard = 0;
    while (
      (dropoff === pickup || bfsDistance(graph, pickup, dropoff) < 2) &&
      guard++ < 12
    ) {
      dropoff = nextNode(used);
    }
    if (dropoff === pickup) dropoff = (pickup + 1) % candidates.length;
    const urgent = index < config.urgentCount;
    jobs.push({
      id: `job_${index + 1}`,
      pickup,
      dropoff,
      priority: urgent ? 'urgent' : 'standard',
      pickupName: `${skin.pickupLabel.toLowerCase()} · ${skin.stopNames[(index * 2) % skin.stopNames.length]!}`,
      dropoffName: `${skin.dropLabel.toLowerCase()} · ${skin.stopNames[(index * 2 + 3) % skin.stopNames.length]!}`,
      status: 'waiting',
    });
  }
  return jobs;
}

/** Greedy plan length used to size the tank and judge route efficiency. */
export function expectedRouteLength(graph: RouteGraph, depot: number, jobs: readonly RouteJob[]): number {
  let current = depot;
  let total = 0;
  const pending = jobs.map((job) => ({ pickup: job.pickup, dropoff: job.dropoff }));
  while (pending.length > 0) {
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < pending.length; i++) {
      const distance = bfsDistance(graph, current, pending[i]!.pickup);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    const job = pending.splice(best, 1)[0]!;
    total += Number.isFinite(bestDistance) ? bestDistance : 0;
    const leg = bfsDistance(graph, job.pickup, job.dropoff);
    total += Number.isFinite(leg) ? leg : 0;
    current = job.dropoff;
  }
  return total;
}

export function createRouteState(input: MinigameInput, skin: RouteSkin, rng: RandomStream): RouteState {
  const config = createRouteConfig(input);
  const mode = config.mode;
  const graph = buildGraph(config, rng);
  const jobs = generateJobs(graph, config, skin, rng);
  const expected = expectedRouteLength(graph, 0, jobs);
  const fuelStart = Math.max(6, Math.ceil(expected * config.fuelFactor) + 3);

  return {
    config,
    mode,
    skin,
    graph,
    jobs,
    depot: 0,
    fuelStart,
    expectedMoves: Math.max(1, expected),
    current: 0,
    previous: null,
    cargo: [],
    fuel: fuelStart,
    elapsedMs: 0,
    moves: 0,
    stats: {
      crashes: 0,
      nearMisses: 0,
      blockedAttempts: 0,
      oneWayAttempts: 0,
      uTurnsPrevented: 0,
      trafficMoves: 0,
      noFuelAttempts: 0,
    },
    status: `Collect the ${skin.jobNounPlural}. Fuel ${fuelStart} · no U-turns.`,
    lastOutcome: 'neutral',
    finished: false,
    reason: null,
  };
}

/* ----------------------------------------------------------------- movement */

function waitingAt(state: RouteState, node: number): RouteJob | undefined {
  return state.jobs
    .filter((job) => job.status === 'waiting' && job.pickup === node)
    .sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'urgent' ? -1 : 1))[0];
}

function carriedDropoffAt(state: RouteState, node: number): RouteJob | undefined {
  return state.jobs.find(
    (job) => job.status === 'carried' && job.dropoff === node && state.cargo.includes(job.id),
  );
}

export function endShift(state: RouteState, reason: ShiftReason): void {
  if (state.finished) return;
  state.finished = true;
  state.reason = reason;
  const delivered = state.jobs.filter((job) => job.status === 'delivered').length;
  if (reason === 'delivered') {
    state.status = `All ${state.jobs.length} ${state.skin.jobNounPlural} done — back to the ${state.skin.depotLabel.toLowerCase()}.`;
    state.lastOutcome = 'good';
  } else if (reason === 'fuel') {
    state.status = `Tank dry with ${delivered}/${state.jobs.length} delivered.`;
    state.lastOutcome = 'bad';
  } else if (reason === 'time') {
    state.status = `Shift over — ${delivered}/${state.jobs.length} delivered.`;
    state.lastOutcome = delivered > 0 ? 'neutral' : 'bad';
  } else {
    state.status = `Shift ended — ${delivered}/${state.jobs.length} delivered.`;
    state.lastOutcome = 'neutral';
  }
}

export function moveVehicle(state: RouteState, dx: number, dy: number): MoveResult {
  if (state.finished) return 'parked';
  if ((dx === 0 && dy === 0) || (dx !== 0 && dy !== 0)) return 'off_road';

  const target = stepToward(state.graph, state.current, dx, dy);
  if (target < 0) {
    state.status = 'No street that way.';
    state.lastOutcome = 'bad';
    return 'off_road';
  }
  const edge = edgeBetween(state.graph, state.current, target);
  if (!edge) return 'off_road';

  if (edge.blocked) {
    state.stats.blockedAttempts++;
    state.status = 'Road closed — find another way round.';
    state.lastOutcome = 'bad';
    return 'blocked';
  }
  if (!canTravel(state.graph, state.current, target)) {
    state.stats.oneWayAttempts++;
    state.status = 'One-way street — you cannot drive against it.';
    state.lastOutcome = 'bad';
    return 'one_way';
  }
  if (target === state.previous) {
    state.stats.uTurnsPrevented++;
    state.status = 'No U-turns — carry on and come round the block.';
    state.lastOutcome = 'bad';
    return 'u_turn';
  }

  const cost = travelCost(edge);
  if (state.fuel < cost) {
    state.stats.noFuelAttempts++;
    state.status = 'Not enough fuel for that street.';
    state.lastOutcome = 'bad';
    if (state.fuel < 1) endShift(state, 'fuel');
    return 'no_fuel';
  }

  state.fuel -= cost;
  state.moves++;
  state.previous = state.current;
  state.current = target;
  if (edge.traffic) {
    state.stats.trafficMoves++;
    state.status = 'Traffic — that street cost double fuel.';
  }

  const drop = carriedDropoffAt(state, target);
  if (drop) {
    drop.status = 'delivered';
    state.cargo = state.cargo.filter((id) => id !== drop.id);
    state.status = `${state.skin.dropLabel} done — ${drop.dropoffName}.`;
    state.lastOutcome = 'good';
    if (state.jobs.every((job) => job.status === 'delivered')) {
      endShift(state, 'delivered');
      return 'delivered';
    }
    return 'delivered';
  }

  const pickup = waitingAt(state, target);
  if (pickup) {
    if (state.cargo.length < state.config.capacity) {
      pickup.status = 'carried';
      state.cargo.push(pickup.id);
      state.status = `${state.skin.pickupLabel} — ${pickup.pickupName}${
        pickup.priority === 'urgent' ? ` (${state.skin.urgentLabel})` : ''
      }.`;
      state.lastOutcome = pickup.priority === 'urgent' ? 'good' : 'neutral';
      return 'picked';
    }
    state.status = `Full load — ${state.config.capacity} aboard. Tip one before collecting another.`;
    state.lastOutcome = 'bad';
    return 'moved';
  }

  if (state.fuel < 1) {
    endShift(state, 'fuel');
    return 'moved';
  }
  state.status = `Fuel ${state.fuel}/${state.fuelStart} · ${state.skin.jobNounPlural} left ${
    state.jobs.filter((job) => job.status !== 'delivered').length
  }.`;
  state.lastOutcome = 'neutral';
  return 'moved';
}

export function tickRoute(state: RouteState, deltaMs: number): RouteTick {
  if (state.finished) return { finished: true, reason: state.reason };
  const step = clamp(Number.isFinite(deltaMs) ? deltaMs : 0, 0, MAX_STEP_MS);
  state.elapsedMs += step;
  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    endShift(state, 'time');
    return { finished: true, reason: 'time' };
  }
  return { finished: false, reason: null };
}

/* ------------------------------------------------------------------ scoring */

export function jobWeight(job: RouteJob): number {
  return job.priority === 'urgent' ? 2 : 1;
}

export function routeScore(state: RouteState): number {
  const totalWeight = state.jobs.reduce((sum, job) => sum + jobWeight(job), 0);
  const deliveredWeight = state.jobs
    .filter((job) => job.status === 'delivered')
    .reduce((sum, job) => sum + jobWeight(job), 0);
  const delivery = totalWeight === 0 ? 1 : deliveredWeight / totalWeight;
  const fuelLeft = state.fuelStart === 0 ? 0 : clamp01(state.fuel / state.fuelStart);
  const timeLeft = clamp01(1 - state.elapsedMs / (state.config.sessionSeconds * 1000));
  const attempts = state.stats.blockedAttempts + state.stats.oneWayAttempts + state.stats.uTurnsPrevented;
  const allDelivered = delivery >= 0.999;
  const comfort = clamp01(1 - (attempts + state.stats.trafficMoves * 0.35) / Math.max(1, state.jobs.length * 2));
  const escaped = allDelivered ? 1 : 0;
  const nearMiss = clamp01((state.stats.nearMisses + attempts) / Math.max(1, state.jobs.length * 2));
  const unnoticed = state.stats.crashes > 0 ? 0 : state.stats.blockedAttempts > 2 || state.stats.oneWayAttempts > 2 ? 0.4 : 1;
  switch (state.mode) {
    case 'bus':
      return clamp01(delivery * (0.65 + 0.35 * comfort));
    case 'getaway':
      return clamp01(0.6 * escaped + 0.25 * nearMiss + 0.15 * fuelLeft);
    case 'quiet':
      return clamp01(0.5 * delivery + 0.5 * (delivery > 0 ? unnoticed : 0));
    case 'delivery':
    default: {
      const efficiency = state.moves === 0 ? 0 : clamp01(state.expectedMoves / state.moves);
      const bonus = ROUTE_WEIGHTS.fuel * fuelLeft + ROUTE_WEIGHTS.time * timeLeft + ROUTE_WEIGHTS.efficiency * efficiency;
      return clamp01(ROUTE_WEIGHTS.deliveries * delivery + delivery * bonus);
    }
  }
}

export interface RouteSummary {
  score: number;
  metrics: Record<string, number>;
  incidents: string[];
  masteryGain: number;
}

export function summarizeRoute(state: RouteState): RouteSummary {
  const delivered = state.jobs.filter((job) => job.status === 'delivered');
  const urgent = state.jobs.filter((job) => job.priority === 'urgent');
  const urgentDelivered = urgent.filter((job) => job.status === 'delivered').length;
  const allDelivered = delivered.length === state.jobs.length;
  const attempts =
    state.stats.blockedAttempts + state.stats.oneWayAttempts + state.stats.uTurnsPrevented;
  const incidents: string[] = [];
  if (allDelivered) incidents.push('all_jobs_delivered');
  if (state.reason === 'fuel') incidents.push('ran_out_of_fuel');
  if (allDelivered && attempts === 0 && state.stats.trafficMoves === 0) incidents.push('clean_run');
  if (state.stats.trafficMoves >= 3) incidents.push('traffic_jam');
  if (state.mode === 'quiet' || state.mode === 'getaway') {
    if (state.stats.blockedAttempts > 2 || state.stats.oneWayAttempts > 2 || state.stats.crashes > 0) incidents.push('spotted_by_patrol');
  }
  if (state.stats.crashes > 0) incidents.push('crash_injury');
  if (urgent.length > 0 && urgentDelivered === urgent.length && allDelivered) incidents.push('priority_cleared');

  return {
    score: round3(routeScore(state)),
    metrics: {
      jobs: state.jobs.length,
      delivered: delivered.length,
      urgentJobs: urgent.length,
      urgentDelivered,
      moves: state.moves,
      expectedMoves: state.expectedMoves,
      fuelStart: state.fuelStart,
      fuelLeft: state.fuel,
      fuelUsed: state.fuelStart - state.fuel,
      crashes: state.stats.crashes,
      nearMisses: state.stats.nearMisses,
      blockedAttempts: state.stats.blockedAttempts,
      oneWayAttempts: state.stats.oneWayAttempts,
      uTurnsPrevented: state.stats.uTurnsPrevented,
      trafficMoves: state.stats.trafficMoves,
      elapsedSeconds: Math.round(state.elapsedMs / 1000),
      capacity: state.config.capacity,
    },
    incidents,
    masteryGain: allDelivered ? 0.28 : 0.12,
  };
}

export function buildRouteResult(
  state: RouteState,
  input: MinigameInput,
  durationMs: number,
  autoResolved: boolean,
): MinigameResult {
  const summary = summarizeRoute(state);
  const gains: Partial<Record<string, number>> = {};
  if (!autoResolved) {
    for (const attribute of state.skin.attributes) gains[attribute] = round3(0.05 + 0.3 * summary.score);
  }
  const result: MinigameResult = {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score: summary.score,
    grade: gradeForScore(summary.score),
    completed: true,
    autoResolved,
    durationMs: Math.max(0, Math.round(durationMs)),
    attributeGains: gains as MinigameResult['attributeGains'],
    masteryGain: summary.masteryGain,
    metrics: summary.metrics,
    incidents: summary.incidents,
  };
  return MinigameResultSchema.parse(result);
}
