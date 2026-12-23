/**
 * Order Juggling — the running floor.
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
import type { OrderSkin } from './skins';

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

export const RUSH_STEP_MS = 1000 / 120;
export const ORDER_JUGGLING_ID = 'order_juggling';

export const JUGGLE_PACING = {
  minimal: { arrivalMultiplier: 1.25, patienceMultiplier: 1.2, slotBonus: -1, cooldownMultiplier: 1.1 },
  standard: { arrivalMultiplier: 1, patienceMultiplier: 1, slotBonus: 0, cooldownMultiplier: 1 },
  intense: { arrivalMultiplier: 0.82, patienceMultiplier: 0.85, slotBonus: 1, cooldownMultiplier: 0.85 },
} as const;

export interface RushConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly spawnIntervalMs: number;
  readonly patienceMs: number;
  readonly maxActive: number;
  readonly orderSteps: number;
  readonly stationCooldownMs: number;
  readonly baseSpeed: number;
  readonly dashCooldownMs: number;
}

export interface HandItem {
  readonly id: number;
  readonly customerId: number;
  step: number;
  readonly total: number;
  ready: boolean;
}

export interface Customer {
  readonly id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  state: 'entering' | 'waiting' | 'leaving';
  patienceMs: number;
  readonly maxPatienceMs: number;
  readonly steps: readonly number[];
  arrivedMs: number;
  regular: boolean;
  slot: number;
}

export interface Station {
  readonly id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  cooldownMs: number;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  phase: number;
  moveX: number;
  moveY: number;
  dashMs: number;
  dashCooldownMs: number;
  interactCooldownMs: number;
  hands: HandItem[];
  targetQueue: { x: number; y: number }[];
}

export interface RushStats {
  spawned: number;
  served: number;
  lost: number;
  walkedOut: number;
  stepsCompleted: number;
  wrongStation: number;
  stationBlocked: number;
  patienceSum: number;
  bestStreak: number;
  currentStreak: number;
}

export interface RushState {
  readonly config: RushConfig;
  readonly skin: OrderSkin;
  readonly width: number;
  readonly height: number;
  elapsedMs: number;
  player: Player;
  customers: Customer[];
  stations: Station[];
  nextCustomerId: number;
  nextItemId: number;
  nextSpawnMs: number;
  message: string | null;
  messageMs: number;
  shakeMs: number;
  stats: RushStats;
  finished: boolean;
  twistFired: boolean;
  crushFired: boolean;
  act: 1 | 2 | 3;
}

export interface RushSummary {
  readonly stats: RushStats;
  readonly config: RushConfig;
  readonly skinId: OrderSkin['id'];
  readonly mood: number;
  readonly elapsedMs: number;
}

export function createRushConfig(input: MinigameInput): RushConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity as Intensity)
    ? (input.intensity as Intensity)
    : 'standard';
  const pacing = JUGGLE_PACING[intensity];
  const target = Number.isFinite(input.targetDurationSec) ? input.targetDurationSec : 75;
  const sessionSeconds = Math.round(clamp(target, 15, 300));

  return {
    difficulty,
    intensity,
    sessionSeconds,
    spawnIntervalMs: Math.max(900, Math.round((lerp(4200, 1900, difficulty) * pacing.arrivalMultiplier) / 50) * 50),
    patienceMs: Math.max(5000, Math.round((lerp(17000, 9000, difficulty) * pacing.patienceMultiplier) / 500) * 500),
    maxActive: Math.round(clamp(2 + 2 * difficulty + pacing.slotBonus, 1, 6)),
    orderSteps: 2 + (difficulty >= 0.4 ? 1 : 0) + (difficulty >= 0.75 ? 1 : 0),
    stationCooldownMs: Math.max(700, Math.round((lerp(2600, 1300, difficulty) * pacing.cooldownMultiplier) / 100) * 100),
    baseSpeed: lerp(150, 235, (input.attributes?.stamina ?? 10) / 20),
    dashCooldownMs: Math.max(650, Math.round(1350 - (input.attributes?.coordination ?? 10) * 28)),
  };
}

export function expectedTaskCount(config: RushConfig): number {
  const usable = config.sessionSeconds * 1000 - 1200;
  return Math.max(1, Math.floor(usable / config.spawnIntervalMs));
}

function rollSteps(skin: OrderSkin, count: number, rng: RandomStream): number[] {
  const steps: number[] = [];
  let previous = -1;
  for (let i = 0; i < count; i++) {
    let station = rng.int(0, 2);
    if (station === previous) station = (station + rng.int(1, 2)) % 3;
    previous = station;
    steps.push(station);
  }
  return steps;
}

export function createRushState(config: RushConfig, skin: OrderSkin, width: number, height: number): RushState {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const stationY = h * 0.76;
  const stations: Station[] = [];
  for (let i = 0; i < 3; i++) {
    stations.push({
      id: i,
      x: w * (0.2 + i * 0.3),
      y: stationY,
      w: Math.max(90, w * 0.16),
      h: Math.max(58, h * 0.12),
      label: skin.stationLabels[i] ?? `Station ${i + 1}`,
      cooldownMs: 0,
    });
  }

  return {
    config,
    skin,
    width: w,
    height: h,
    elapsedMs: 0,
    player: {
      x: w * 0.5,
      y: h * 0.86,
      vx: 0,
      vy: 0,
      facing: -Math.PI / 2,
      phase: 0,
      moveX: 0,
      moveY: 0,
      dashMs: 0,
      dashCooldownMs: 0,
      interactCooldownMs: 0,
      hands: [],
      targetQueue: [],
    },
    customers: [],
    stations,
    nextCustomerId: 1,
    nextItemId: 1,
    nextSpawnMs: 1200,
    message: 'Take the first order and keep the room moving.',
    messageMs: 2600,
    shakeMs: 0,
    stats: {
      spawned: 0,
      served: 0,
      lost: 0,
      walkedOut: 0,
      stepsCompleted: 0,
      wrongStation: 0,
      stationBlocked: 0,
      patienceSum: 0,
      bestStreak: 0,
      currentStreak: 0,
    },
    finished: false,
    twistFired: false,
    crushFired: false,
    act: 1,
  };
}

function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function currentSpawnInterval(state: RushState): number {
  let interval = state.config.spawnIntervalMs;
  if (state.act >= 2) interval *= 0.86;
  if (state.crushFired) interval *= 0.58;
  return Math.max(650, interval);
}

function spawnCustomer(state: RushState, rng: RandomStream): void {
  if (state.customers.length >= state.config.maxActive) return;
  const steps = rollSteps(state.skin, state.config.orderSteps, rng);
  const patience = Math.round(state.config.patienceMs * (0.88 + rng.next() * 0.24));
  const slot = state.stats.spawned % 5;
  state.customers.push({
    id: state.nextCustomerId++,
    x: state.width * 0.5,
    y: -34,
    vx: 0,
    vy: 0,
    targetX: state.width * (0.18 + slot * 0.16),
    targetY: state.height * 0.34,
    state: 'entering',
    patienceMs: patience,
    maxPatienceMs: patience,
    steps,
    arrivedMs: state.elapsedMs,
    regular: rng.next() < 0.22,
    slot,
  });
  state.stats.spawned += 1;
}

function updateCustomers(state: RushState, dt: number): void {
  const speed = 78 + state.act * 8;
  const leavingSpeed = 118;
  const survivors: Customer[] = [];

  for (const customer of state.customers) {
    if (customer.state === 'entering') {
      const dx = customer.targetX - customer.x;
      const dy = customer.targetY - customer.y;
      const d = Math.hypot(dx, dy);
      if (d < 6) {
        customer.x = customer.targetX;
        customer.y = customer.targetY;
        customer.state = 'waiting';
      } else {
        customer.x += (dx / d) * speed * (dt / 1000);
        customer.y += (dy / d) * speed * (dt / 1000);
      }
    } else if (customer.state === 'waiting') {
      customer.patienceMs -= dt;
      if (customer.patienceMs <= 0) {
        customer.state = 'leaving';
        customer.targetX = state.width * 0.5;
        customer.targetY = -40;
        state.stats.lost += 1;
        state.stats.currentStreak = 0;
        state.message = customer.regular ? 'A regular gave up and left.' : 'Someone gave up and left.';
        state.messageMs = 1500;
        state.shakeMs = Math.max(state.shakeMs, 180);
      }
    } else {
      const dx = customer.targetX - customer.x;
      const dy = customer.targetY - customer.y;
      const d = Math.hypot(dx, dy);
      if (d < 8) continue;
      customer.x += (dx / Math.max(1, d)) * leavingSpeed * (dt / 1000);
      customer.y += (dy / Math.max(1, d)) * leavingSpeed * (dt / 1000);
      survivors.push(customer);
      continue;
    }
    survivors.push(customer);
  }
  state.customers = survivors;
}

function updatePlayer(state: RushState, dt: number): void {
  const player = state.player;
  let dx = player.moveX;
  let dy = player.moveY;

  if (player.targetQueue.length > 0 && dx === 0 && dy === 0) {
    const target = player.targetQueue[0]!;
    const vx = target.x - player.x;
    const vy = target.y - player.y;
    const d = Math.hypot(vx, vy);
    if (d < 10) player.targetQueue.shift();
    else {
      dx = vx / d;
      dy = vy / d;
    }
  }

  const d = Math.hypot(dx, dy);
  if (d > 1) {
    dx /= d;
    dy /= d;
  }

  const speed = (player.dashMs > 0 ? state.config.baseSpeed * 1.85 : state.config.baseSpeed) * (dt / 1000);
  player.x = clamp(player.x + dx * speed, 28, state.width - 28);
  player.y = clamp(player.y + dy * speed, 40, state.height - 28);
  if (d > 0.05) {
    player.facing = Math.atan2(dy, dx);
    player.phase = (player.phase + dt / 180) % 1;
  } else {
    player.phase = 0;
  }
  player.dashMs = Math.max(0, player.dashMs - dt);
  player.dashCooldownMs = Math.max(0, player.dashCooldownMs - dt);
  player.interactCooldownMs = Math.max(0, player.interactCooldownMs - dt);
}

function updateStations(state: RushState, dt: number): void {
  for (const station of state.stations) {
    station.cooldownMs = Math.max(0, station.cooldownMs - dt);
  }
}

function updateAct(state: RushState, rng: RandomStream): void {
  const progress = state.config.sessionSeconds > 0 ? state.elapsedMs / (state.config.sessionSeconds * 1000) : 0;
  state.act = progress < 0.34 ? 1 : progress < 0.68 ? 2 : 3;

  if (state.act >= 2 && !state.twistFired) {
    state.twistFired = true;
    state.message = 'The twist hits: everybody wants something at once.';
    state.messageMs = 2200;
    state.shakeMs = Math.max(state.shakeMs, 260);
    for (let i = 0; i < 2; i++) spawnCustomer(state, rng);
  }

  if (progress >= 0.8 && !state.crushFired) {
    state.crushFired = true;
    state.message = 'The crush: the door stays open and the music doubles.';
    state.messageMs = 2400;
    state.shakeMs = Math.max(state.shakeMs, 320);
  }
}

function stepRush(state: RushState, dt: number, rng: RandomStream): void {
  if (state.finished) return;
  state.elapsedMs = Math.min(state.config.sessionSeconds * 1000, state.elapsedMs + dt);
  state.messageMs = Math.max(0, state.messageMs - dt);
  state.shakeMs = Math.max(0, state.shakeMs - dt);
  updateAct(state, rng);

  if (state.nextSpawnMs <= state.elapsedMs) {
    spawnCustomer(state, rng);
    state.nextSpawnMs += currentSpawnInterval(state);
  }

  updateCustomers(state, dt);
  updatePlayer(state, dt);
  updateStations(state, dt);

  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    state.finished = true;
    state.message = 'Shift over. Count the room.';
    state.messageMs = 3000;
  }
}

export function advanceRush(state: RushState, dtMs: number, rng: RandomStream): void {
  if (state.finished || !Number.isFinite(dtMs) || dtMs <= 0) return;
  const sessionMs = state.config.sessionSeconds * 1000;
  const remaining = sessionMs - state.elapsedMs;
  if (remaining <= 0) return;
  const requested = Math.min(dtMs, remaining);
  let left = requested;
  while (left > 0) {
    const step = Math.min(RUSH_STEP_MS, left);
    stepRush(state, step, rng);
    left -= step;
    if (state.finished) break;
  }
}

export function queueMove(state: RushState, x: number, y: number): void {
  if (state.player.targetQueue.length >= 3) state.player.targetQueue.shift();
  state.player.targetQueue.push({ x: clamp(x, 0, state.width), y: clamp(y, 0, state.height) });
  state.player.moveX = 0;
  state.player.moveY = 0;
}

export function setMove(state: RushState, x: number, y: number): void {
  state.player.moveX = clamp(x, -1, 1);
  state.player.moveY = clamp(y, -1, 1);
  if (x !== 0 || y !== 0) state.player.targetQueue = [];
}

export function dash(state: RushState): void {
  const player = state.player;
  if (player.dashCooldownMs > 0) return;
  player.dashMs = 250;
  player.dashCooldownMs = state.config.dashCooldownMs;
  state.shakeMs = Math.max(state.shakeMs, 90);
}

export function dropHand(state: RushState): void {
  if (state.player.hands.length === 0) return;
  state.player.hands.pop();
  state.message = 'Dropped. Pick it up again if you still need it.';
  state.messageMs = 1200;
}

export function tryInteract(state: RushState): void {
  const player = state.player;
  if (player.interactCooldownMs > 0) return;
  player.interactCooldownMs = 180;

  let nearestCustomer: Customer | null = null;
  let nearestCustomerDistance = 76;
  for (const customer of state.customers) {
    if (customer.state !== 'waiting') continue;
    const d = distance(player.x, player.y, customer.x, customer.y);
    if (d < nearestCustomerDistance) {
      nearestCustomerDistance = d;
      nearestCustomer = customer;
    }
  }

  if (nearestCustomer) {
    const readyIndex = player.hands.findIndex((hand) => hand.customerId === nearestCustomer!.id && hand.ready);
    if (readyIndex >= 0) {
      player.hands.splice(readyIndex, 1);
      state.stats.served += 1;
      state.stats.currentStreak += 1;
      state.stats.bestStreak = Math.max(state.stats.bestStreak, state.stats.currentStreak);
      state.stats.patienceSum += nearestCustomer.patienceMs / nearestCustomer.maxPatienceMs;
      const idx = state.customers.indexOf(nearestCustomer);
      if (idx >= 0) {
        state.customers[idx]!.state = 'leaving';
        state.customers[idx]!.targetX = state.width * 0.5;
        state.customers[idx]!.targetY = -40;
      }
      state.message = nearestCustomer.regular ? 'Regular served. They will forgive one bad shift.' : 'Served. Keep the streak alive.';
      state.messageMs = 1300;
      return;
    }

    if (player.hands.length >= 2) {
      state.message = 'Both hands full. Deliver or drop first.';
      state.messageMs = 1200;
      return;
    }

    player.hands.push({
      id: state.nextItemId++,
      customerId: nearestCustomer.id,
      step: 0,
      total: nearestCustomer.steps.length,
      ready: false,
    });
    state.message = nearestCustomer.regular ? 'Picked up a regular’s order.' : 'Picked up an order.';
    state.messageMs = 1100;
    return;
  }

  let nearestStation: Station | null = null;
  let nearestStationDistance = 86;
  for (const station of state.stations) {
    const d = distance(player.x, player.y, station.x + station.w / 2, station.y + station.h / 2);
    if (d < nearestStationDistance) {
      nearestStationDistance = d;
      nearestStation = station;
    }
  }

  if (nearestStation) {
    const handIndex = player.hands.findIndex((hand) => !hand.ready && hand.step === nearestStation!.id);
    if (handIndex >= 0) {
      if (nearestStation.cooldownMs > 0) {
        state.stats.stationBlocked += 1;
        state.message = `${nearestStation.label} is still running.`;
        state.messageMs = 1100;
        return;
      }
      const hand = player.hands[handIndex]!;
      hand.step += 1;
      state.stats.stepsCompleted += 1;
      nearestStation.cooldownMs = state.config.stationCooldownMs;
      if (hand.step >= hand.total) {
        hand.ready = true;
        state.message = 'Order ready. Take it back to the customer.';
      } else {
        state.message = `${nearestStation.label} done. Next station.`;
      }
      state.messageMs = 1200;
      return;
    }

    const carrying = player.hands.find((hand) => !hand.ready);
    if (carrying) {
      const customer = state.customers.find((entry) => entry.id === carrying.customerId);
      if (customer) customer.patienceMs = Math.max(0, customer.patienceMs - 1500);
      state.stats.wrongStation += 1;
      state.message = `Wrong station. ${nearestStation.label} is not next.`;
      state.messageMs = 1300;
      state.shakeMs = Math.max(state.shakeMs, 150);
      return;
    }

    state.message = `Nothing to process at ${nearestStation.label}.`;
    state.messageMs = 1000;
    return;
  }

  state.message = 'Move closer to a customer or station.';
  state.messageMs = 900;
}

export function rushSummary(state: RushState): RushSummary {
  const served = state.stats.served;
  const mood = served > 0 ? clamp01(state.stats.patienceSum / served) : 0;
  return {
    stats: state.stats,
    config: state.config,
    skinId: state.skin.id,
    mood,
    elapsedMs: state.elapsedMs,
  };
}

export function computeScore(summary: RushSummary): number {
  const expected = expectedTaskCount(summary.config);
  const servedRate = clamp01(summary.stats.served / Math.max(1, expected));
  const streakNorm = clamp01(summary.stats.bestStreak / Math.max(1, expected * summary.config.orderSteps * 0.6));
  return clamp01(0.6 * servedRate + 0.25 * summary.mood + 0.15 * streakNorm);
}

export function masteryGainFor(score: number): number {
  return Math.round(clamp(0.2 + 0.5 * clamp01(score), 0.2, 0.6) * 1000) / 1000;
}

export function metricsFrom(summary: RushSummary): Record<string, number> {
  return {
    served: summary.stats.served,
    lost: summary.stats.lost,
    bestStreak: summary.stats.bestStreak,
    spawned: summary.stats.spawned,
    stepsCompleted: summary.stats.stepsCompleted,
    wrongStation: summary.stats.wrongStation,
    stationBlocked: summary.stats.stationBlocked,
    mood: round3(summary.mood),
    sessionSeconds: round3(summary.elapsedMs / 1000),
    expectedOrders: expectedTaskCount(summary.config),
  };
}

export function incidentsFrom(summary: RushSummary): string[] {
  const incidents: string[] = [];
  if (summary.stats.lost >= 3) incidents.push('orders_walked_out');
  if (summary.stats.lost === 0 && summary.stats.served >= 3 && summary.stats.wrongStation + summary.stats.stationBlocked === 0) {
    incidents.push('clean_service');
  }
  if (summary.stats.served >= 8) incidents.push('ran_off_their_feet');
  return incidents;
}

export function buildResult(
  input: MinigameInput,
  summary: RushSummary,
  skin: OrderSkin,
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

export function attributeGainsFor(score: number, skin: OrderSkin): MinigameResult['attributeGains'] {
  const s = clamp01(score);
  const gains: Record<string, number> = {};
  skin.attributes.forEach((id, index) => {
    gains[id] = round3(0.2 - index * 0.05 + 0.3 * s);
  });
  return gains as MinigameResult['attributeGains'];
}
