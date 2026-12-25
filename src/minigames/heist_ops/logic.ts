/** Heist Ops â€” top-down stealth. Pure simulation, no DOM. */
import type { RandomStream } from '../../engine/rng';
import {
  AUTO_RESOLVE_SCORE_CAP,
  INTENSITIES,
  type Intensity,
  type MinigameInput,
  type MinigameResult,
} from '../types';
import { readWorldContext, type WorldContext } from '../shared/worldContext';
import { resolveHeistSkin, type HeistSkin } from './skins';

export const HEIST_OPS_ID = 'heist_ops';
export const MAX_HEIST_STEP_MS = 1000 / 120;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}
function clamp01(value: number): number {
  return clamp(value, 0, 1);
}
function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface Vec2 { readonly x: number; readonly y: number; }

export interface Guard {
  id: string;
  x: number; y: number;
  targetX: number; targetY: number;
  speed: number;
  coneRange: number;
  coneHalf: number;
  facing: number;
  suspicion: number;
  alert: 'none' | 'curious' | 'sure';
  route: Vec2[];
  routeIndex: number;
  waitMs: number;
  investigateMs: number;
}

export interface Loot {
  id: string;
  x: number; y: number;
  value: number;
  taken: boolean;
  noise: number;
}

export interface HeistConfig {
  readonly difficulty: number;
  readonly intensity: Intensity;
  readonly sessionSeconds: number;
  readonly speedEnabled: boolean;
}

export interface HeistState {
  readonly skin: HeistSkin;
  readonly context: WorldContext;
  readonly config: HeistConfig;
  player: {
    x: number; y: number; vx: number; vy: number;
    facing: number; creeping: boolean; hiding: boolean;
    targetX: number | null; targetY: number | null;
    radius: number;
  };
  guards: Guard[];
  loot: Loot[];
  exit: { x: number; y: number };
  lootTarget: number;
  lootTaken: number;
  noise: number;
  suspicion: number;
  caught: boolean;
  extracted: boolean;
  elapsedMs: number;
  finished: boolean;
  reason: 'success' | 'busted' | 'aborted' | 'timeout' | null;
  status: string;
  keys: Record<string, boolean>;
  whistleMs: number;
  stats: { collected: number; noiseEvents: number; correctCalls: number; badCalls: number };
}

const PACING: Record<Intensity, { response: number; work: number }> = {
  minimal: { response: 1.18, work: 0.9 },
  standard: { response: 1, work: 1 },
  intense: { response: 0.82, work: 1.14 },
};

export function createHeistConfig(input: MinigameInput, skin: HeistSkin): HeistConfig {
  const difficulty = clamp01(Number.isFinite(input.difficulty) ? input.difficulty : 0.5);
  const intensity: Intensity = INTENSITIES.includes(input.intensity as Intensity) ? (input.intensity as Intensity) : 'standard';
  const paced = PACING[intensity];
  // The caller owns the session length. Skin min/max are suggestions, but short jobs and the
  // standard harness still need to honour a requested 30 second session.
  const base = Math.round(clamp(input.targetDurationSec, 30, 300));
  const sessionSeconds = Math.max(30, Math.round(base * paced.work));
  return { difficulty, intensity, sessionSeconds, speedEnabled: sessionSeconds >= 60 };
}

export function createHeistState(input: MinigameInput, skin: HeistSkin): HeistState {
  const context = readWorldContext(input);
  const config = createHeistConfig(input, skin);
  const loot: Loot[] = skin.nodes
    .filter((node) => (node.loot ?? 0) > 0 || (node.evidence ?? 0) > 0)
    .map((node, index) => ({
      id: `loot_${index}`,
      x: clamp(node.x, 0.08, 0.92),
      y: clamp(node.y, 0.12, 0.88),
      value: Math.max(1, node.loot || node.evidence || 100),
      taken: false,
      noise: node.risk ?? 0.2,
    }));
  if (loot.length === 0) {
    loot.push({ id: 'loot_0', x: 0.35, y: 0.35, value: 100, taken: false, noise: 0.2 });
  }
  const lootTarget = Math.max(1, Math.ceil(loot.length / 2));
  const exitNode = skin.nodes.find((node) => node.id === 'exit' || node.id === 'wall_gate' || node.id === 'delivery');
  const exitX = exitNode ? clamp(exitNode.x, 0.08, 0.92) : 0.9;
  const exitY = exitNode ? clamp(exitNode.y, 0.12, 0.88) : 0.5;

  const guardCount = Math.max(2, Math.min(4, Math.round(skin.nodes.length / 3)));
  const guards: Guard[] = [];
  const waypoints = skin.nodes.map((node) => ({ x: clamp(node.x, 0.1, 0.9), y: clamp(node.y, 0.12, 0.88) }));
  if (waypoints.length < 2) waypoints.push({ x: 0.5, y: 0.5 }, { x: 0.7, y: 0.5 });
  for (let i = 0; i < guardCount; i++) {
    const start = waypoints[i % waypoints.length]!;
    const route = [start, waypoints[(i + 2) % waypoints.length]!, waypoints[(i + 4) % waypoints.length]!, start];
    guards.push({
      id: `guard_${i}`,
      x: start.x, y: start.y,
      targetX: route[1]!.x, targetY: route[1]!.y,
      speed: 0.14 + i * 0.03 + (skin.id === 'prison_break' ? 0.04 : 0),
      coneRange: 0.24,
      coneHalf: 0.55,
      facing: 0,
      suspicion: 0,
      alert: 'none',
      route,
      routeIndex: 0,
      waitMs: 0,
      investigateMs: 0,
    });
  }

  return {
    skin,
    context,
    config,
    player: { x: 0.08, y: 0.5, vx: 0, vy: 0, facing: 0, creeping: false, hiding: false, targetX: null, targetY: null, radius: 0.025 },
    guards,
    loot,
    exit: { x: exitX, y: exitY },
    lootTarget,
    lootTaken: 0,
    noise: 0,
    suspicion: 0,
    caught: false,
    extracted: false,
    elapsedMs: 0,
    finished: false,
    reason: null,
    status: `${skin.role} slips into ${context.districts[0] ?? 'the district'}.`,
    keys: {},
    whistleMs: 0,
    stats: { collected: 0, noiseEvents: 0, correctCalls: 0, badCalls: 0 },
  };
}

export function setHeistKey(state: HeistState, action: string, pressed: boolean): void {
  state.keys[action] = pressed;
  if (action === 'alt') state.player.creeping = pressed;
  if (action === 'back') state.player.hiding = pressed;
}

function currentTarget(state: HeistState): { id: string; x: number; y: number } {
  const remaining = state.loot.filter((entry) => !entry.taken);
  if (remaining.length > 0 && state.lootTaken < state.lootTarget) {
    let best = remaining[0]!;
    let bestDist = dist(state.player.x, state.player.y, best.x, best.y);
    for (const entry of remaining.slice(1)) {
      const d = dist(state.player.x, state.player.y, entry.x, entry.y);
      if (d < bestDist) { best = entry; bestDist = d; }
    }
    return { id: best.id, x: best.x, y: best.y };
  }
  return { id: 'exit', x: state.exit.x, y: state.exit.y };
}

export function currentHeistTarget(state: HeistState): { id: string; x: number; y: number } {
  return currentTarget(state);
}

export function heistDesired(state: HeistState): Partial<Record<'up' | 'down' | 'left' | 'right', boolean>> {
  const target = currentTarget(state);
  const dx = target.x - state.player.x;
  const dy = target.y - state.player.y;
  return {
    right: dx > 0.03,
    left: dx < -0.03,
    down: dy > 0.03,
    up: dy < -0.03,
  };
}

export function heistWarnings(state: HeistState): { id: string | number; atMs: number; action?: any; holdMs?: number; alternatives?: any[] }[] {
  const target = currentTarget(state);
  const dx = target.x - state.player.x;
  const dy = target.y - state.player.y;
  const action = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  const warnings: any[] = [
    { id: `move-${target.id}-${Math.floor(state.elapsedMs / 700)}`, atMs: state.elapsedMs, action, holdMs: 120, alternatives: ['up', 'down', 'left', 'right'] },
  ];
  const d = dist(state.player.x, state.player.y, target.x, target.y);
  if (d < 0.1) {
    warnings.push({ id: `interact-${target.id}`, atMs: state.elapsedMs, action: 'confirm', holdMs: 80, alternatives: ['alt'] });
  }
  return warnings;
}

function finish(state: HeistState, reason: HeistState['reason']): void {
  state.finished = true;
  state.reason = reason;
  state.status = reason === 'success' ? state.skin.winLabel : reason === 'aborted' ? 'ABORTED' : state.skin.lossLabel;
}

export function interactHeist(state: HeistState): { ok: boolean; message: string } {

  if (state.finished) return { ok: false, message: 'finished' };
  for (const entry of state.loot) {
    if (entry.taken) continue;
    if (dist(state.player.x, state.player.y, entry.x, entry.y) < 0.085) {
      entry.taken = true;
      state.lootTaken += 1;
      state.stats.collected += 1;
      state.noise = clamp(state.noise + entry.noise * 8, 0, 100);
      state.status = `Taken: ${entry.id.replace('loot_', 'loot ')}.`;
      return { ok: true, message: 'taken' };
    }
  }
  const dExit = dist(state.player.x, state.player.y, state.exit.x, state.exit.y);
  if (dExit < 0.09) {
    if (state.lootTaken >= state.lootTarget) {
      state.extracted = true;
      finish(state, 'success');
      return { ok: true, message: 'extracted' };
    }
    state.status = `Need ${state.lootTarget - state.lootTaken} more.`;
    return { ok: false, message: 'need_loot' };
  }
  state.status = 'Nothing to use here.';
  return { ok: false, message: 'nothing' };
}

export function executeHeistAction(state: HeistState, action: string, _rng: RandomStream): { ok: boolean; message: string } {
  if (state.finished) return { ok: false, message: 'finished' };
  if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
    if (heistDesired(state)[action]) state.stats.correctCalls += 1;
    else state.stats.badCalls += 1;
  }
  switch (action) {
    case 'up':
    case 'down':
    case 'left':
    case 'right':
      setHeistKey(state, action, true);
      return { ok: true, message: 'move' };
    case 'confirm':
      return interactHeist(state);
    case 'alt':
      state.player.creeping = true;
      return { ok: true, message: 'creep' };
    case 'back':
      state.player.hiding = true;
      return { ok: true, message: 'hide' };
    case 'tab_prev':
      state.noise = clamp(state.noise * 0.55, 0, 100);
      state.status = 'Held breath.';
      return { ok: true, message: 'hold' };
    case 'tab_next':
      state.noise = clamp(state.noise + 8, 0, 100);
      state.stats.noiseEvents += 1;
      for (const guard of state.guards) {
        guard.investigateMs = 1800;
        guard.targetX = state.player.x;
        guard.targetY = state.player.y;
      }
      state.status = 'Whistle. They turn.';
      return { ok: true, message: 'whistle' };
    case 'abort':
      if (state.lootTaken >= state.lootTarget && dist(state.player.x, state.player.y, state.exit.x, state.exit.y) < 0.16) {
        state.extracted = true;
        finish(state, 'success');
        return { ok: true, message: 'extracted' };
      }
      state.status = 'No clean exit yet.';
      return { ok: false, message: 'no_exit' };
    default:
      return { ok: true, message: 'ignored' };
  }
}

export function releaseHeistAction(state: HeistState, action: string): void {
  if (action === 'alt') state.player.creeping = false;
  if (action === 'back') state.player.hiding = false;
  if (action === 'up' || action === 'down' || action === 'left' || action === 'right') state.keys[action] = false;
}

export function tickHeist(state: HeistState, dtMs: number): HeistState {
  if (state.finished) return state;
  const dt = clamp(dtMs, 0, 250) / 1000;
  state.elapsedMs += dtMs;

  let mx = 0;
  let my = 0;
  if (state.player.targetX !== null && state.player.targetY !== null) {
    const dx = state.player.targetX - state.player.x;
    const dy = state.player.targetY - state.player.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.012) {
      state.player.targetX = null;
      state.player.targetY = null;
    } else {
      mx = dx / d;
      my = dy / d;
    }
  } else {
    if (state.keys.right) mx += 1;
    if (state.keys.left) mx -= 1;
    if (state.keys.down) my += 1;
    if (state.keys.up) my -= 1;
    const len = Math.sqrt(mx * mx + my * my);
    if (len > 1) { mx /= len; my /= len; }
  }
  const moving = mx !== 0 || my !== 0;
  const speed = state.player.creeping ? 0.16 : 0.34;
  state.player.x = clamp(state.player.x + mx * speed * dt, 0.05, 0.95);
  state.player.y = clamp(state.player.y + my * speed * dt, 0.08, 0.92);
  state.player.vx = mx * speed;
  state.player.vy = my * speed;
  if (moving) state.player.facing = Math.atan2(my, mx);

  const noiseRate = moving ? (state.player.creeping ? 1.2 : 4.2) : 0;
  state.noise = clamp(state.noise + noiseRate * dt - 2.4 * dt, 0, 100);

  for (const guard of state.guards) {
    if (guard.investigateMs > 0) {
      guard.investigateMs = Math.max(0, guard.investigateMs - dtMs);
      const dx = guard.targetX - guard.x;
      const dy = guard.targetY - guard.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 0.008) {
        guard.x += (dx / d) * guard.speed * 1.35 * dt;
        guard.y += (dy / d) * guard.speed * 1.35 * dt;
        guard.facing = Math.atan2(dy, dx);
      }
    } else {
      const target = guard.route[guard.routeIndex]!;
      const dx = target.x - guard.x;
      const dy = target.y - guard.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 0.015) {
        guard.waitMs -= dtMs;
        if (guard.waitMs <= 0) {
          guard.routeIndex = (guard.routeIndex + 1) % guard.route.length;
          guard.targetX = guard.route[guard.routeIndex]!.x;
          guard.targetY = guard.route[guard.routeIndex]!.y;
          guard.waitMs = 350 + guard.routeIndex * 120;
        }
      } else {
        guard.x += (dx / d) * guard.speed * dt;
        guard.y += (dy / d) * guard.speed * dt;
        guard.facing = Math.atan2(dy, dx);
      }
    }
    guard.x = clamp(guard.x, 0.04, 0.96);
    guard.y = clamp(guard.y, 0.06, 0.94);

    const dxp = state.player.x - guard.x;
    const dyp = state.player.y - guard.y;
    const distance = Math.sqrt(dxp * dxp + dyp * dyp);
    const angle = Math.atan2(dyp, dxp);
    const diff = Math.abs(Math.atan2(Math.sin(angle - guard.facing), Math.cos(angle - guard.facing)));
    const inCone = distance < guard.coneRange && diff < guard.coneHalf;
    const visible = inCone && !state.player.hiding;
    const rate = visible ? (state.player.creeping ? 0.35 : 1.15) : 0;
    if (rate > 0) {
      guard.suspicion = clamp(guard.suspicion + rate * dt, 0, 1);
      guard.alert = guard.suspicion > 0.65 ? 'sure' : 'curious';
      state.suspicion = Math.max(state.suspicion, guard.suspicion);
      if (guard.suspicion >= 1) {
        state.caught = true;
        state.noise = 100;
        finish(state, 'busted');
        return state;
      }
    } else {
      guard.suspicion = clamp(guard.suspicion - 0.45 * dt, 0, 1);
      if (guard.suspicion < 0.1) guard.alert = 'none';
      state.suspicion = Math.max(0, state.suspicion - 0.2 * dt);
    }
  }

  if (state.whistleMs > 0) state.whistleMs = Math.max(0, state.whistleMs - dtMs);

  if (state.elapsedMs >= state.config.sessionSeconds * 1000) {
    if (state.lootTaken >= state.lootTarget) {
      state.extracted = true;
      finish(state, 'success');
    } else {
      finish(state, 'timeout');
    }
  }
  return state;
}

export function heistScore(state: HeistState): number {
  if (state.caught) return clamp(0.12 + state.lootTaken * 0.04, 0, 0.3);
  const lootRatio = state.lootTarget > 0 ? state.lootTaken / state.lootTarget : 1;
  const noisePenalty = clamp(state.noise / 100, 0, 1);
  let score = 0.5 * clamp(lootRatio, 0, 1) + 0.3 * (1 - noisePenalty) + (state.extracted ? 0.2 : 0);
  if (state.reason === 'timeout' && state.lootTaken >= state.lootTarget) score += 0.08;
  const calls = state.stats.correctCalls + state.stats.badCalls;
  const precisionBonus = calls > 0 ? 0.25 * (state.stats.correctCalls / calls - 0.5) : 0;
  return clamp(score + precisionBonus, 0, 1);
}

export function summarizeHeist(state: HeistState): { score: number; metrics: Record<string, number>; status: string } {
  return {
    score: heistScore(state),
    metrics: {
      loot: state.lootTaken,
      noise: Math.round(state.noise),
      collected: state.stats.collected,
      target: state.lootTarget,
      extracted: state.extracted ? 1 : 0,
      caught: state.caught ? 1 : 0,
      guards: state.guards.length,
      suspicion: round2(state.suspicion),
      correctCalls: state.stats.correctCalls,
      badCalls: state.stats.badCalls,
      durationMs: Math.round(state.elapsedMs),
    },
    status: state.status,
  };
}

export function buildHeistResult(state: HeistState, input: MinigameInput, _elapsedMs: number, autoResolved: boolean): MinigameResult {
  const rawScore = heistScore(state);
  const score = autoResolved ? Math.min(AUTO_RESOLVE_SCORE_CAP, rawScore) : rawScore;
  const incidents: string[] = [];
  if (state.caught) incidents.push('caught_inside');
  if (state.noise > 60) incidents.push('alarm_tripped');
  if (state.suspicion > 0.55 && !state.caught) incidents.push('spotted_by_witness');
  return {
    sessionId: input.sessionId,
    archetype: input.archetype,
    score,
    grade: score < 0.2 ? 'fail' : score < 0.4 ? 'poor' : score < 0.6 ? 'fair' : score < 0.85 ? 'good' : 'excellent',
    completed: true,
    autoResolved,
    durationMs: Math.round(state.elapsedMs),
    attributeGains: autoResolved ? {} : { coordination: 0.2, stressTolerance: 0.1 },
    masteryGain: autoResolved ? 0 : 0.1,
    metrics: {
      loot: state.lootTaken,
      noise: Math.round(state.noise),
      collected: state.stats.collected,
      target: state.lootTarget,
      extracted: state.extracted ? 1 : 0,
      caught: state.caught ? 1 : 0,
      guards: state.guards.length,
      durationMs: Math.round(state.elapsedMs),
      sessionSeconds: state.config.sessionSeconds,
    },
    incidents,
  } as MinigameResult;
}

export function heistSightlines(state: HeistState): { nodeId: string; range: number; spread: number }[] {
  return state.guards.map((guard, index) => ({
    nodeId: index === 0 ? 'tower' : 'searchlight',
    range: guard.coneRange,
    spread: guard.coneHalf,
  }));
}


/** Header tag: case, witness and clue counts behind the job. */
export function heistTagLine(state: HeistState): string {
  const base = `${state.context.caseId} · WIT ${state.context.witnessIds.length} · CLUE ${state.context.forensicClues.length}`;
  return state.skin.id === 'detective_case' ? `${base} · ${state.context.suspectId}` : base;
}
