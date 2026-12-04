import { describe, expect, it } from 'vitest';
import type { RandomStream } from '../../engine/rng';
import { MinigameResultSchema } from '../types';
import {
  MAX_STEP_MS,
  bfsDistance,
  bfsDistances,
  buildRouteResult,
  canTravel,
  createRouteConfig,
  createRouteState,
  edgeBetween,
  endShift,
  expectedRouteLength,
  moveVehicle,
  nodeXY,
  routeScore,
  stronglyConnected,
  summarizeRoute,
  tickRoute,
  type RouteState,
} from './logic';
import { ROUTE_SKINS, resolveRouteSkin, type RouteSkin } from './skins';
import { sampleInput, seeded } from './testFixtures';

function setup(overrides: Parameters<typeof sampleInput>[0] = {}, seed: number | string = 7) {
  const input = sampleInput(overrides);
  const skin = resolveRouteSkin(input);
  const rng = seeded(seed);
  return { input, skin, rng, state: createRouteState(input, skin, rng) };
}

/** Put the vehicle next to `target` (from any allowed neighbour) and drive into it. */
function approach(state: RouteState, target: number): ReturnType<typeof moveVehicle> {
  const targetXY = nodeXY(state.graph, target);
  for (const edge of state.graph.edges) {
    const other = edge.a === target ? edge.b : edge.b === target ? edge.a : -1;
    if (other < 0 || !canTravel(state.graph, other, target)) continue;
    state.current = other;
    state.previous = null;
    state.fuel = Math.max(state.fuel, 50);
    const xy = nodeXY(state.graph, other);
    const dx = Math.sign(targetXY.x - xy.x);
    const dy = Math.sign(targetXY.y - xy.y);
    return moveVehicle(state, dx, dy);
  }
  return 'off_road';
}

function run(state: RouteState, ms: number): void {
  let left = ms;
  while (left > 0) {
    tickRoute(state, Math.min(MAX_STEP_MS, left));
    left -= MAX_STEP_MS;
  }
}

describe('route optimiser scaling', () => {
  it('adds streets, jobs and hazards with difficulty and intensity', () => {
    const easy = createRouteConfig(sampleInput({ difficulty: 0.05, intensity: 'minimal' }));
    const hard = createRouteConfig(sampleInput({ difficulty: 0.95, intensity: 'intense' }));

    expect(hard.cols).toBeGreaterThanOrEqual(easy.cols);
    expect(hard.rows).toBeGreaterThanOrEqual(easy.rows);
    expect(hard.jobCount).toBeGreaterThanOrEqual(easy.jobCount);
    expect(hard.blockedEdges).toBeGreaterThanOrEqual(easy.blockedEdges);
    expect(hard.oneWayEdges).toBeGreaterThanOrEqual(easy.oneWayEdges);
    expect(hard.trafficEdges).toBeGreaterThanOrEqual(easy.trafficEdges);
    expect(hard.capacity).toBeGreaterThanOrEqual(easy.capacity);
    expect(hard.fuelFactor).toBeLessThan(easy.fuelFactor);
    expect(hard.urgentCount).toBeLessThanOrEqual(hard.jobCount);
  });
});

describe('route optimiser graph', () => {
  it('is deterministic per seed, connected, and respects hazard budgets', () => {
    const { skin } = setup({ intensity: 'intense', difficulty: 0.7 }, 3);
    const config = createRouteConfig(sampleInput({ intensity: 'intense', difficulty: 0.7 }));
    const a = createRouteState(sampleInput({ intensity: 'intense', difficulty: 0.7 }), skin, seeded(3));
    const b = createRouteState(sampleInput({ intensity: 'intense', difficulty: 0.7 }), skin, seeded(3));
    expect(a.graph).toEqual(b.graph);
    expect(a.jobs).toEqual(b.jobs);

    expect(a.graph.edges.filter((edge) => edge.blocked).length).toBeLessThanOrEqual(config.blockedEdges);
    expect(a.graph.edges.filter((edge) => edge.oneWay !== 0).length).toBeLessThanOrEqual(config.oneWayEdges);
    expect(a.graph.edges.filter((edge) => edge.traffic).length).toBeLessThanOrEqual(config.trafficEdges);
    expect(stronglyConnected(a.graph)).toBe(true);
  });

  it('finds finite routes between every junction', () => {
    const { state } = setup({ intensity: 'intense', difficulty: 0.8 }, 5);
    const nodes = state.graph.cols * state.graph.rows;
    for (let node = 0; node < nodes; node++) {
      expect(bfsDistance(state.graph, 0, node)).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(bfsDistance(state.graph, node, 0))).toBe(true);
    }
    const distances = bfsDistances(state.graph, 0);
    expect(distances[0]).toBe(0);
  });

  it('places pickups and drop-offs apart and sizes the tank for the plan', () => {
    const { state } = setup({ intensity: 'standard', difficulty: 0.4 }, 9);
    expect(state.jobs).toHaveLength(state.config.jobCount);
    const urgent = state.jobs.filter((job) => job.priority === 'urgent');
    expect(urgent.length).toBe(state.config.urgentCount);
    for (const job of state.jobs) {
      expect(job.pickup).not.toBe(job.dropoff);
      expect(bfsDistance(state.graph, job.pickup, job.dropoff)).toBeGreaterThanOrEqual(2);
    }
    expect(state.expectedMoves).toBe(expectedRouteLength(state.graph, state.depot, state.jobs));
    expect(state.fuelStart).toBeGreaterThan(state.expectedMoves);
  });
});

describe('route optimiser driving rules', () => {
  it('refuses blocked roads and counts the attempt', () => {
    const { state } = setup({ intensity: 'intense', difficulty: 0.9 }, 4);
    const edge = state.graph.edges.find((candidate) => candidate.blocked);
    expect(edge).toBeDefined();
    const from = edge!.a;
    const to = edge!.b;
    state.current = from;
    state.previous = null;
    const a = nodeXY(state.graph, from);
    const b = nodeXY(state.graph, to);
    expect(moveVehicle(state, b.x - a.x, b.y - a.y)).toBe('blocked');
    expect(state.stats.blockedAttempts).toBe(1);
    expect(state.current).toBe(from);
  });

  it('refuses driving against a one-way street', () => {
    const { state } = setup({ intensity: 'intense', difficulty: 0.9 }, 11);
    const edge = state.graph.edges.find((candidate) => candidate.oneWay !== 0 && !candidate.blocked);
    expect(edge).toBeDefined();
    const from = edge!.oneWay === 1 ? edge!.b : edge!.a;
    const to = edge!.oneWay === 1 ? edge!.a : edge!.b;
    state.current = from;
    state.previous = null;
    const a = nodeXY(state.graph, from);
    const b = nodeXY(state.graph, to);
    expect(moveVehicle(state, b.x - a.x, b.y - a.y)).toBe('one_way');
    expect(state.stats.oneWayAttempts).toBe(1);
  });

  it('forbids U-turns', () => {
    const { state } = setup({ intensity: 'standard', difficulty: 0.4 }, 6);
    const edge = state.graph.edges.find((candidate) => !candidate.blocked && candidate.oneWay === 0);
    expect(edge).toBeDefined();
    const a = nodeXY(state.graph, edge!.a);
    const b = nodeXY(state.graph, edge!.b);
    state.current = edge!.a;
    state.previous = null;
    state.fuel = 40;
    expect(['moved', 'picked', 'delivered']).toContain(moveVehicle(state, b.x - a.x, b.y - a.y));
    expect(moveVehicle(state, a.x - b.x, a.y - b.y)).toBe('u_turn');
    expect(state.stats.uTurnsPrevented).toBe(1);
    expect(state.current).toBe(edge!.b);
  });

  it('strands the shift when the tank is empty', () => {
    const { state } = setup({ seed: 1 } as Parameters<typeof sampleInput>[0], 8);
    const edge = state.graph.edges.find((candidate) => !candidate.blocked);
    expect(edge).toBeDefined();
    state.current = edge!.a;
    state.previous = null;
    state.fuel = 0;
    const a = nodeXY(state.graph, edge!.a);
    const b = nodeXY(state.graph, edge!.b);
    expect(moveVehicle(state, b.x - a.x, b.y - a.y)).toBe('no_fuel');
    expect(state.finished).toBe(true);
    expect(state.reason).toBe('fuel');
  });

  it('does not leave the grid', () => {
    const { state } = setup();
    state.current = 0;
    expect(moveVehicle(state, -1, 0)).toBe('off_road');
    expect(moveVehicle(state, 0, -1)).toBe('off_road');
  });
});

describe('route optimiser jobs and shift end', () => {
  it('collects and delivers every job, then ends the shift', () => {
    const { state, input, rng } = setup({ intensity: 'standard', difficulty: 0.35 }, 12);
    for (const job of state.jobs) {
      expect(approach(state, job.pickup)).toBe('picked');
      expect(approach(state, job.dropoff)).toBe('delivered');
    }
    expect(state.finished).toBe(true);
    expect(state.reason).toBe('delivered');
    const summary = summarizeRoute(state);
    expect(summary.metrics.delivered).toBe(state.jobs.length);
    expect(summary.score).toBeGreaterThan(0.7);
    expect(summary.incidents).toContain('all_jobs_delivered');

    const result = buildRouteResult(state, input, state.elapsedMs, false);
    expect(() => MinigameResultSchema.parse(result)).not.toThrow();
    expect(result.grade).toBe('excellent');
    expect(result.attributeGains.coordination).toBeGreaterThan(0);
    void rng;
  });

  it('ends the shift when the clock runs out', () => {
    const { state } = setup({ targetDurationSec: 30, intensity: 'minimal' }, 2);
    run(state, 31_000);
    expect(state.finished).toBe(true);
    expect(state.reason).toBe('time');
    expect(summarizeRoute(state).metrics.elapsedSeconds).toBeGreaterThanOrEqual(30);
  });

  it('lets the player end early without losing delivered work', () => {
    const { state } = setup();
    const job = state.jobs[0]!;
    approach(state, job.pickup);
    approach(state, job.dropoff);
    if (!state.finished) endShift(state, 'ended');
    expect(state.finished).toBe(true);
    expect(summarizeRoute(state).metrics.delivered).toBeGreaterThanOrEqual(1);
  });

  it('scores nothing for doing nothing and bounds every score', () => {
    const { state } = setup();
    expect(routeScore(state)).toBe(0);
    const job = state.jobs[0]!;
    approach(state, job.pickup);
    approach(state, job.dropoff);
    const score = routeScore(state);
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThanOrEqual(1);
  });
});

describe('route optimiser job skins', () => {
  it('routes cab, courier, emergency and freight desks', () => {
    const pick = (skinId: string, jobId: string) =>
      resolveRouteSkin(sampleInput({ skin: { id: skinId, jobId, label: 'Job', palette: '1950s' } })).id;
    expect(pick('taxi_rank_1950s', 'taxi_driver')).toBe('taxi');
    expect(pick('courier_run_1950s', 'courier')).toBe('courier');
    expect(pick('ambulance_control_1950s', 'paramedic')).toBe('emergency');
    expect(pick('freight_yard_1950s', 'lorry_driver')).toBe('freight');
    expect(pick('london_bus_1950s', 'bus_driver')).toBe('taxi');
  });

  it('gives every desk its own wording and palette', () => {
    const skins = Object.values(ROUTE_SKINS);
    expect(new Set(skins.map((skin) => skin.venue)).size).toBe(skins.length);
    for (const skin of skins as RouteSkin[]) {
      expect(skin.jobNounPlural.length).toBeGreaterThan(0);
      expect(skin.stopNames.length).toBeGreaterThanOrEqual(4);
      expect(skin.palette.road).toMatch(/^#[0-9a-f]{6}$/i);
      expect(skin.attributes.length).toBeGreaterThan(0);
    }
  });
});
