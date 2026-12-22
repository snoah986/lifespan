/**
 * Swipe Moment — rules. One chance in a match: draw where the ball goes, and everybody else reacts.
 *
 * The pitch is measured in metres: x runs across (0 is the middle of the goal), y is the distance from the goal line.
 * Skill never aims for the player. It decides how much the ball strays from the line they drew, how far it can bend,
 * and how forgiving a team-mate's run is. Pure: the only randomness is the session's own stream, used once per kick.
 */
import { SwipeMomentContextSchema, type SwipeMomentContext } from '../../contracts/sport';
import type { RandomStream } from '../../engine/rng';
import { gradeForScore, type MinigameInput, type MinigameResult } from '../types';
import { skillLevel } from './odds';

export interface Point { x: number; y: number }
export interface Runner extends Point { vx: number; vy: number }
export type SwipePhase = 'aim' | 'flight' | 'over';
export type SwipeEnd = 'goal' | 'found' | 'saved' | 'blocked' | 'wide' | 'over_bar' | 'cut_out' | 'stray' | 'safe' | 'too_slow';

export const GOAL_HALF = 3.66;
export const PITCH = { halfWidth: 17, depth: 34 } as const;
export const MAX_STEP = 0.05;
/** Seconds the picture stays up after it is decided. */
export const AFTERMATH = 1.5;
/** Seconds of holding "confirm" for a full-blooded strike. */
export const CHARGE_TIME = 0.9;
/** How hard each kind of kick is to hit true. */
const STRAY: Partial<Record<SwipeMomentContext['kind'], number>> = { penalty: 1.05, free_kick: 1.55, shot: 1.25, pass: 1.35, cross: 1.5 };
const BLOCK_RADIUS = 0.62;

export interface SwipeState {
  readonly ctx: SwipeMomentContext;
  readonly skill: number;
  readonly difficulty: number;
  readonly deadBall: boolean;
  readonly shot: boolean;
  phase: SwipePhase;
  /** Seconds since the moment began, and seconds left to act. */
  t: number;
  left: number;
  readonly limit: number;
  ball: Point;
  start: Point;
  defenders: Point[];
  mates: Runner[];
  keeper?: Point;
  /** What the player is drawing, in metres. */
  drawing: Point[];
  /** Gamepad and keyboard: where the marker is, how much the ball bends, and how long confirm has been held. */
  aim: Point;
  bend: number;
  charge?: number;
  held: { up: boolean; down: boolean; left: boolean; right: boolean };
  flight?: { path: Point[]; length: number; speed: number; gone: number; waited: number; line: number; stray: Point; power: number; lofted: boolean; overBar: boolean; keeperGuess?: number };
  end?: SwipeEnd;
  endAt?: number;
  accuracy: number;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The harness and older callers may send no context: an ordinary chance from the edge of the box. */
export function contextOf(input: MinigameInput): SwipeMomentContext {
  const parsed = SwipeMomentContextSchema.safeParse(input.context ?? input.seedPayload);
  if (parsed.success) return parsed.data;
  const level = input.attributes.coordination ?? 10;
  return { sportId: 'football', momentId: 'edge_of_box', kind: 'shot', skills: { finishing: level }, defenders: 3, keeper: true, pressure: 0.5, chainIndex: 0, chainLength: 1 };
}

export function createSwipe(input: MinigameInput, rng: RandomStream): SwipeState {
  const ctx = contextOf(input);
  const side = rng.chance(0.5) ? 1 : -1;
  const jitter = (n: number) => (rng.next() - 0.5) * n;
  const deadBall = ctx.kind === 'penalty' || ctx.kind === 'free_kick';
  const shot = deadBall || ctx.kind === 'shot';
  let ball: Point;
  const mates: Runner[] = [];
  const defenders: Point[] = [];
  if (ctx.kind === 'penalty') ball = { x: 0, y: 11 };
  else if (ctx.kind === 'free_kick') {
    ball = { x: side * (3 + rng.next() * 6), y: 21 + rng.next() * 3 };
    // The wall stands ten yards off, on the line to the near post, shoulder to shoulder.
    const post = { x: side * GOAL_HALF * 0.55, y: 0 };
    const d = dist(ball, post);
    const u = { x: (post.x - ball.x) / d, y: (post.y - ball.y) / d };
    const at = { x: ball.x + u.x * 9.15, y: ball.y + u.y * 9.15 };
    for (let i = 0; i < ctx.defenders; i++) {
      const k = (i - (ctx.defenders - 1) / 2) * 0.72;
      defenders.push({ x: at.x - u.y * k, y: at.y + u.x * k });
    }
  } else if (ctx.kind === 'shot') {
    ball = ctx.defenders <= 1 ? { x: side * (1.5 + rng.next() * 3.5), y: 15 + rng.next() * 2 } : { x: side * (2 + rng.next() * 5), y: 19 + rng.next() * 2.5 };
    for (let i = 0; i < ctx.defenders; i++) {
      const deep = ctx.defenders <= 1;
      defenders.push(deep ? { x: ball.x - side * 4, y: ball.y + 1.5 } : { x: ball.x * 0.5 + (i - (ctx.defenders - 1) / 2) * 3.6 + jitter(1), y: ball.y - 6 - (i % 2) * 3 + jitter(1) });
    }
  } else if (ctx.kind === 'cross') {
    ball = { x: side * 14, y: 9 + rng.next() * 4 };
    mates.push({ x: side * 1.5, y: 13, vx: side * 0.4, vy: -2.6 }, { x: -side * 5, y: 14, vx: side * 0.5, vy: -2.2 });
    for (let i = 0; i < ctx.defenders; i++) defenders.push({ x: side * (3.6 - i * 3.6) + jitter(0.8), y: 7.5 + (i % 2) * 2 + jitter(0.8) });
  } else {
    ball = { x: side * (1 + rng.next() * 3), y: 30 };
    mates.push({ x: -side * 7, y: 20, vx: side * 0.7, vy: -3 }, { x: side * 9, y: 21, vx: -side * 0.4, vy: -2.4 });
    for (let i = 0; i < ctx.defenders; i++) defenders.push({ x: (i - (ctx.defenders - 1) / 2) * 5.6 + jitter(1), y: 17 + (i % 2) * 2.5 + jitter(1) });
  }
  const limit = deadBall ? 14 : 9 - ctx.pressure * 3;
  const first = mates[0];
  return {
    ctx, skill: skillLevel(ctx), difficulty: input.difficulty, deadBall, shot, phase: 'aim', t: 0, left: limit, limit,
    ball: { ...ball }, start: { ...ball }, defenders, mates,
    ...(ctx.keeper ? { keeper: { x: ctx.kind === 'shot' ? ball.x * 0.18 : 0, y: ctx.kind === 'shot' && ctx.defenders <= 1 ? 2.2 : 0.5 } } : {}),
    drawing: [], aim: first ? { x: first.x, y: first.y - 4 } : { x: 0, y: 0 }, bend: 0, held: { up: false, down: false, left: false, right: false }, accuracy: 0,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Drawing and striking

export function pathLength(path: readonly Point[]): number {
  let n = 0;
  for (let i = 1; i < path.length; i++) n += dist(path[i - 1]!, path[i]!);
  return n;
}

export function pointAlong(path: readonly Point[], at: number): Point {
  let left = at;
  for (let i = 1; i < path.length; i++) {
    const d = dist(path[i - 1]!, path[i]!);
    if (left <= d && d > 0) {
      const k = left / d;
      return { x: path[i - 1]!.x + (path[i]!.x - path[i - 1]!.x) * k, y: path[i - 1]!.y + (path[i]!.y - path[i - 1]!.y) * k };
    }
    left -= d;
  }
  return { ...path.at(-1)! };
}

/** The curve a gamepad or keyboard aims: ball to marker, bent sideways. */
export function aimedPath(state: SwipeState): Point[] {
  const a = state.start;
  const b = state.aim;
  const d = dist(a, b) || 1;
  const n = { x: -(b.y - a.y) / d, y: (b.x - a.x) / d };
  const c = { x: (a.x + b.x) / 2 + n.x * state.bend * d * 0.5, y: (a.y + b.y) / 2 + n.y * state.bend * d * 0.5 };
  return Array.from({ length: 17 }, (_, i) => {
    const t = i / 16;
    return { x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * c.y + t * t * b.y };
  });
}

/** Turn whatever was drawn into a line a ball can follow: even points from the ball, no more bend than the player has. */
function playable(state: SwipeState, raw: readonly Point[]): Point[] | undefined {
  const pts = [state.start, ...raw.filter((p) => dist(p, state.start) > 0.6)];
  const total = pathLength(pts);
  if (total < 2.5) return undefined;
  const n = 16;
  let line = Array.from({ length: n + 1 }, (_, i) => pointAlong(pts, (total * i) / n));
  // A wobbly hand is smoothed; a curve is kept.
  for (let k = 0; k < 3; k++) line = line.map((p, i) => (i === 0 || i === n ? p : { x: (line[i - 1]!.x + p.x * 2 + line[i + 1]!.x) / 4, y: (line[i - 1]!.y + p.y * 2 + line[i + 1]!.y) / 4 }));
  const end = line[n]!;
  const chord = dist(state.start, end);
  if (chord < 2.5) return undefined;
  const off = line.map((p, i) => ({ x: p.x - (state.start.x + ((end.x - state.start.x) * i) / n), y: p.y - (state.start.y + ((end.y - state.start.y) * i) / n) }));
  const most = Math.max(...off.map((o) => Math.hypot(o.x, o.y)));
  const allowed = chord * (0.1 + state.skill * 0.16);
  const keep = most > allowed ? allowed / most : 1;
  line = line.map((p, i) => ({ x: p.x - off[i]!.x * (1 - keep), y: p.y - off[i]!.y * (1 - keep) }));
  // A shot does not stop where the pen did: it carries on to the goal line.
  const last = line[n]!;
  const before = line[n - 2]!;
  if (state.shot && last.y > -0.6 && last.y < before.y) {
    const k = (last.y + 0.8) / (before.y - last.y);
    line.push({ x: last.x + (last.x - before.x) * k, y: -0.8 });
  }
  return line;
}

/** Kick it. Returns false when the drawing was too short to be a kick. */
export function strike(state: SwipeState, raw: readonly Point[], power: number, rng: RandomStream): boolean {
  if (state.phase !== 'aim') return false;
  const path = playable(state, raw);
  if (!path) return false;
  const p = clamp(power, 0, 1);
  const length = pathLength(path);
  const pass = !state.shot;
  // A pass is weighted for the team-mate whatever the hand did; a shot is as hard as it was hit.
  const speed = pass ? 13 + p * 7 : 14 + p * 14;
  const spread = length * (0.11 - state.skill * 0.072) * (0.6 + p * 0.6) * (1 + state.ctx.pressure * 0.4) * (STRAY[state.ctx.kind] ?? 1.25);
  const wander = rng.next() + rng.next() - 1;
  const drift = rng.next() + rng.next() - 1;
  const sky = rng.next();
  const guess = rng.next();
  const end = path.at(-1)!;
  const d = dist(state.start, end) || 1;
  const n = { x: -(end.y - state.start.y) / d, y: (end.x - state.start.x) / d };
  state.flight = {
    path, length, speed, gone: 0, waited: 0, line: Math.min(14, ...state.defenders.map((x) => x.y)), power: p, lofted: state.ctx.kind === 'cross',
    stray: { x: n.x * wander * spread, y: n.y * wander * spread + (pass ? drift * spread * 0.4 : 0) },
    overBar: state.shot && p > 0.82 && sky < ((p - 0.82) / 0.18) * (0.55 - state.skill * 0.4),
    ...(state.ctx.kind === 'penalty' ? { keeperGuess: guess < 0.5 - state.skill * 0.2 ? Math.sign(end.x) || 1 : guess < 0.82 ? -(Math.sign(end.x) || 1) : 0 } : {}),
  };
  state.phase = 'flight';
  state.drawing = [];
  state.charge = undefined;
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// Time

const landingOf = (f: NonNullable<SwipeState['flight']>): Point => ({ x: f.path.at(-1)!.x + f.stray.x, y: f.path.at(-1)!.y + f.stray.y });

function finish(state: SwipeState, end: SwipeEnd): void {
  if (state.end) return;
  state.end = end;
  state.endAt = state.t;
  state.phase = 'over';
}

function toward(p: Point, q: Point, by: number): void {
  const d = dist(p, q);
  if (d <= by || d === 0) { p.x = q.x; p.y = q.y; return; }
  p.x += ((q.x - p.x) / d) * by;
  p.y += ((q.y - p.y) / d) * by;
}

function moveAim(state: SwipeState, dt: number): void {
  const speed = 13 * dt;
  const { up, down, left, right } = state.held;
  state.aim.x = clamp(state.aim.x + ((right ? 1 : 0) - (left ? 1 : 0)) * speed, -PITCH.halfWidth, PITCH.halfWidth);
  state.aim.y = clamp(state.aim.y + ((down ? 1 : 0) - (up ? 1 : 0)) * speed, state.shot ? 0 : 0.5, PITCH.depth);
  if (state.charge !== undefined) state.charge = Math.min(CHARGE_TIME, state.charge + dt);
}

/** Where a straight line through the ball's present direction would cross the goal line. A bend fools this, and keepers. */
function readShot(from: Point, now: Point): number {
  const dy = from.y - now.y;
  return dy <= 0.01 ? now.x : now.x + ((now.x - from.x) / dy) * now.y;
}

export function stepSwipe(state: SwipeState, seconds: number): void {
  let left = Math.min(0.25, Math.max(0, seconds));
  while (left > 1e-9) {
    const dt = Math.min(left, MAX_STEP);
    tick(state, dt);
    left -= dt;
  }
}

function tick(state: SwipeState, dt: number): void {
  state.t += dt;
  if (state.phase === 'over') return;
  const pace = 0.9 + state.difficulty * 1.3;
  if (state.phase === 'aim') {
    moveAim(state, dt);
    state.left = Math.max(0, state.left - dt);
    if (!state.deadBall) {
      // Players off the ball drift, and the nearest defender comes to get it.
      const near = [...state.defenders].sort((a, b) => dist(a, state.ball) - dist(b, state.ball))[0];
      for (const d of state.defenders) if (d === near && dist(d, state.ball) > 1.6) toward(d, state.ball, pace * 0.55 * dt);
      const slow = Math.max(0, 1 - state.t / state.limit) * 0.35;
      // The others pick up the runners.
      state.defenders.forEach((d, i) => { const m = state.mates[i % Math.max(1, state.mates.length)]; if (d !== near && m && dist(d, m) > 1.9) toward(d, { x: m.x, y: m.y - 1.2 }, pace * 0.9 * dt); });
      for (const m of state.mates) { m.x += m.vx * slow * dt; m.y = Math.max(5, m.y + m.vy * slow * dt); }
      if (state.keeper && state.ctx.kind === 'shot') toward(state.keeper, { x: state.ball.x * 0.22, y: state.defenders.length <= 1 ? 4 : 1 }, pace * 0.5 * dt);
    }
    if (state.left <= 0) finish(state, 'too_slow');
    return;
  }
  const f = state.flight!;
  const before = { ...state.ball };
  f.gone = Math.min(f.length, f.gone + f.speed * dt);
  const share = f.gone / f.length;
  const on = pointAlong(f.path, f.gone);
  state.ball = { x: on.x + f.stray.x * share, y: on.y + f.stray.y * share };
  const since = f.gone / f.speed;

  // Defenders go for the line of the ball once they have seen it.
  if (since > 0.28) for (const d of state.defenders) if (state.ctx.kind !== 'free_kick') toward(d, state.shot ? state.ball : dist(d, landingOf(f)) < 7 ? landingOf(f) : state.ball, pace * (state.shot ? 1.7 : state.ctx.kind === 'pass' ? 1.9 : 2.5) * dt);
  const high = f.lofted && share < 0.72;
  if (!high && share > 0.06) {
    for (const d of state.defenders) {
      if (dist(d, state.ball) < BLOCK_RADIUS) { finish(state, state.shot ? 'blocked' : 'cut_out'); return; }
    }
  }

  if (state.shot) {
    const k = state.keeper;
    const react = 0.34 - state.difficulty * 0.14;
    if (k && since > (f.keeperGuess === undefined ? react : 0)) {
      const read = clamp(f.keeperGuess === undefined ? readShot(before, state.ball) : f.keeperGuess * 2.7, -GOAL_HALF, GOAL_HALF);
      toward(k, { x: read, y: Math.min(k.y, 0.7) }, (f.keeperGuess === undefined ? 3.1 + state.difficulty * 2 : 3.9 + state.difficulty) * dt);
    }
    if (k && !f.overBar && Math.abs(state.ball.y - k.y) <= Math.max(0.5, before.y - state.ball.y) && state.ball.y >= -0.2) {
      const reach = (state.defenders.length === 1 && !state.deadBall ? 1.15 : 0.85) + state.difficulty * 0.35 - f.power * 0.2;
      if (Math.abs(state.ball.x - k.x) < reach) { finish(state, 'saved'); return; }
    }
    if (state.ball.y <= 0) {
      const inside = Math.abs(state.ball.x) < GOAL_HALF - 0.12;
      if (inside && k) state.accuracy = clamp(Math.abs(state.ball.x - k.x) / 4.5, 0, 1);
      finish(state, !inside ? 'wide' : f.overBar ? 'over_bar' : 'goal');
      return;
    }
    if (share >= 1) finish(state, 'wide');
    return;
  }

  // A pass: team-mates run on, and bend their run towards the ball. A better pass asks less of them.
  const landing = landingOf(f);
  const catchAt = 0.75 + state.skill * 0.65;
  for (const m of state.mates) {
    if (dist(m, landing) < 9) toward(m, landing, 5.6 * dt);
    else { m.x += m.vx * dt; m.y = Math.max(2, m.y + m.vy * dt); }
    if (high || share <= 0.35 || dist(m, state.ball) >= catchAt) continue;
    const marked = Math.min(9, ...state.defenders.map((d) => dist(d, state.ball)));
    if (marked < 1.5 - state.skill * 0.4) { finish(state, 'cut_out'); return; }
    state.accuracy = clamp((marked - 1) / 5, 0, 1);
    // Finding a team-mate is not enough: a through ball has to beat the last line, a cross has to be in range of goal.
    const useful = state.ctx.kind === 'cross' ? state.ball.y < 10.5 : state.ball.y < f.line;
    finish(state, useful ? 'found' : 'safe');
    return;
  }
  if (share >= 1) {
    f.waited += dt;
    if (f.waited > 0.7 || state.ball.y < 1.5) finish(state, 'stray');
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading it back

export const succeeded = (state: SwipeState): boolean => state.end === 'goal' || state.end === 'found';

export function scoreOf(state: SwipeState): number {
  if (!state.end) return 0;
  if (succeeded(state)) return clamp(0.7 + state.accuracy * 0.3, 0, 1);
  return { saved: 0.4, blocked: 0.25, wide: 0.2, over_bar: 0.2, cut_out: 0.25, stray: 0.2, safe: 0.35, too_slow: 0.05, goal: 1, found: 1 }[state.end];
}

export function metricsOf(state: SwipeState): Record<string, number> {
  const ok = succeeded(state);
  return {
    accuracy: Math.round(state.accuracy * 100) / 100,
    power: Math.round((state.flight?.power ?? 0) * 100) / 100,
    outcome: ok ? 1 : 0,
    ratingDelta: ok ? 0.8 : state.end === 'saved' ? 0 : state.end ? -0.2 : 0,
  };
}

export function buildSwipeResult(state: SwipeState, input: MinigameInput, durationMs: number): MinigameResult {
  const score = scoreOf(state);
  return {
    sessionId: input.sessionId, archetype: input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false,
    durationMs: Math.max(0, Math.round(durationMs)), attributeGains: {}, masteryGain: 0, metrics: metricsOf(state), incidents: [],
  };
}

export const END_WORDS: Record<SwipeEnd, string> = {
  goal: 'In.', found: 'Right on to the run.', saved: 'The keeper gets there.', blocked: 'Blocked.', wide: 'Wide.', over_bar: 'Over the bar.',
  cut_out: 'Cut out.', stray: 'Nobody there.', safe: 'Kept the ball. The chance has gone.', too_slow: 'You waited. They did not.',
};

export function instruction(state: SwipeState): string {
  switch (state.ctx.kind) {
    case 'penalty': return 'Draw the penalty. The keeper has to guess.';
    case 'free_kick': return 'Draw the free kick round the wall.';
    case 'pass': return 'Draw the pass behind the last defender, into a team-mate’s run.';
    case 'cross': return 'Draw the cross on to a head.';
    default: return 'Draw the shot past the keeper.';
  }
}
