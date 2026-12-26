/** Goal Rush, drawn from just behind the taker: the goal, the keeper, the last defender, and the ball's flight. */
import type { MinigameInput } from '../types';
import { GOAL_RUSH_TARGET_MS, blockerAt, goalRushEndWord, isPass, keeperAt, type GoalLane, type GoalRushState } from './goalRush';
import type { SwipeSkin } from './skins';

interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export interface GoalRushLayout {
  readonly width: number;
  readonly height: number;
  /** Everything from the back of the stand to the near touchline. */
  readonly pitch: Box;
  readonly goal: Box;
  readonly timing: Box;
  readonly lane: number;
  readonly spot: { readonly x: number; readonly y: number };
  readonly font: { readonly small: number; readonly body: number; readonly title: number };
}

export function computeGoalRushLayout(width: number, height: number): GoalRushLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const body = Math.min(34, Math.max(14, h * 0.024));
  const pitch = { x: 0, y: h * 0.13, w, h: h * 0.67 };
  const goalW = Math.min(w * 0.72, h * 0.95);
  const goalH = goalW * 0.3;
  const goal = { x: (w - goalW) / 2, y: pitch.y + pitch.h * 0.52 - goalH, w: goalW, h: goalH };
  const timing = { x: w * 0.18, y: h * 0.86, w: w * 0.64, h: Math.max(24, body * 1.4) };
  return { width: w, height: h, pitch, goal, timing, lane: goalW / 3, spot: { x: w / 2, y: pitch.y + pitch.h * 0.85 }, font: { small: body * 0.9, body, title: body * 1.7 } };
}

const LANES: readonly GoalLane[] = ['left', 'centre', 'right'];
const FLIGHT_MS = 420;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const unit = (n: number): number => Math.min(1, Math.max(0, n));

interface Pose { readonly run?: number; readonly armsUp?: boolean; /** Radians; a dive is about 1.2. */ readonly lean?: number }

/** One footballer. `x`, `y` are the feet; `size` is head to boot. */
function person(c: CanvasRenderingContext2D, x: number, y: number, size: number, shirt: string, ink: string, pose: Pose = {}): void {
  const s = size;
  const stride = Math.sin(pose.run ?? 0) * s * 0.13;
  c.save();
  c.translate(x, y);
  c.fillStyle = 'rgba(20,24,18,0.22)';
  c.beginPath(); c.ellipse(0, 0, s * 0.24, s * 0.05, 0, 0, Math.PI * 2); c.fill();
  c.rotate(pose.lean ?? 0);
  c.lineCap = 'round';
  c.strokeStyle = ink;
  c.lineWidth = s * 0.085;
  c.beginPath();
  c.moveTo(-s * 0.06, -s * 0.42); c.lineTo(-s * 0.09 - stride, -s * 0.03);
  c.moveTo(s * 0.06, -s * 0.42); c.lineTo(s * 0.09 + stride, -s * 0.03);
  c.stroke();
  c.strokeStyle = shirt;
  c.lineWidth = s * 0.075;
  const hand = pose.armsUp ? -s * 0.98 : -s * 0.46;
  c.beginPath();
  c.moveTo(-s * 0.13, -s * 0.74); c.lineTo(-s * 0.27, hand + stride * 0.4);
  c.moveTo(s * 0.13, -s * 0.74); c.lineTo(s * 0.27, hand - stride * 0.4);
  c.stroke();
  c.fillStyle = shirt;
  c.fillRect(-s * 0.15, -s * 0.8, s * 0.3, s * 0.36);
  c.fillStyle = '#f3eee0';
  c.fillRect(-s * 0.14, -s * 0.46, s * 0.28, s * 0.13);
  c.fillStyle = '#a9785a';
  c.beginPath(); c.arc(0, -s * 0.9, s * 0.095, 0, Math.PI * 2); c.fill();
  c.fillStyle = ink;
  c.beginPath(); c.arc(0, -s * 0.925, s * 0.095, Math.PI, 0); c.fill();
  c.restore();
}

function net(c: CanvasRenderingContext2D, goal: Box, bulgeX: number | undefined, bulge: number): void {
  c.strokeStyle = 'rgba(255,255,255,0.6)';
  c.lineWidth = 1.5;
  const pull = (x: number): number => (bulgeX === undefined ? 0 : bulge * Math.exp(-(((x - bulgeX) / (goal.w * 0.09)) ** 2)));
  c.beginPath();
  for (let i = 0; i <= 24; i++) {
    const x = goal.x + (goal.w * i) / 24;
    c.moveTo(x, goal.y); c.quadraticCurveTo(x, goal.y + goal.h * 0.5 - pull(x), x, goal.y + goal.h);
  }
  for (let j = 1; j < 8; j++) {
    const y = goal.y + (goal.h * j) / 8;
    c.moveTo(goal.x, y);
    for (let i = 1; i <= 24; i++) { const x = goal.x + (goal.w * i) / 24; c.lineTo(x, y - pull(x)); }
  }
  c.stroke();
}

export function drawGoalRush(c: CanvasRenderingContext2D, l: GoalRushLayout, s: GoalRushState, skin: SwipeSkin, input: MinigameInput, paused: boolean): void {
  const { pitch, goal, timing, spot } = l;
  const t = s.elapsedMs;
  const pass = isPass(s);
  const ground = goal.y + goal.h;
  const laneX = (at: number): number => goal.x + (at + 0.5) * l.lane;
  const flight = s.overAtMs === undefined ? 0 : unit((t - s.overAtMs) / FLIGHT_MS);
  const struck = s.overAtMs !== undefined && s.end !== 'too_slow';
  const scored = s.end === 'goal' || s.end === 'found';

  c.fillStyle = skin.paper;
  c.fillRect(0, 0, l.width, l.height);

  // The stand: rows of heads that lift when it goes in.
  c.fillStyle = skin.crowd ? '#5f6a70' : '#aebbb8';
  c.fillRect(0, pitch.y, l.width, ground - pitch.y);
  if (!skin.crowd) {
    // A park pitch: a line of trees, and whoever turned up.
    c.fillStyle = '#6f8268';
    for (let i = 0; i < 16; i++) { c.beginPath(); c.arc((i / 15) * l.width, ground - goal.h * 0.42, goal.h * (0.3 + 0.08 * Math.sin(i * 2.4)), 0, Math.PI * 2); c.fill(); }
    c.fillRect(0, ground - goal.h * 0.42, l.width, goal.h * 0.42);
  }
  const dot = Math.max(4, l.font.small * 0.34);
  const rows = skin.crowd ? 7 : 2;
  const gap = dot * 3.1;
  for (let r = 0; r < rows; r++) {
    const rowY = ground - goal.h * 0.12 - (r + 1) * gap * 1.15;
    if (rowY < pitch.y + dot) break;
    for (let i = 0; i * gap < l.width + gap; i++) {
      const lift = Math.sin(t / 260 + i * 1.7 + r * 2.3) * dot * (scored && flight === 1 ? 1.1 : 0.3);
      c.fillStyle = (i * 7 + r * 3) % 5 === 0 ? skin.them : (i + r) % 3 === 0 ? skin.us : '#d3c3a3';
      c.beginPath(); c.arc(i * gap + (r % 2) * gap * 0.5, rowY + lift, dot, 0, Math.PI * 2); c.fill();
    }
  }

  // Grass, mown in stripes that widen towards us, and the lines of the box.
  const near = pitch.y + pitch.h;
  c.fillStyle = skin.grass;
  c.fillRect(0, ground - goal.h * 0.06, l.width, near - ground + goal.h * 0.06);
  c.fillStyle = skin.stripe;
  for (let i = 0; i < 4; i++) {
    const top = mix(ground, near, ((i * 2) / 8) ** 1.5);
    c.fillRect(0, top, l.width, mix(ground, near, ((i * 2 + 1) / 8) ** 1.5) - top);
  }
  c.strokeStyle = skin.line;
  c.lineWidth = Math.max(2, l.font.small * 0.16);
  c.beginPath();
  c.moveTo(0, ground); c.lineTo(l.width, ground);
  c.moveTo(goal.x - goal.w * 0.1, ground); c.lineTo(goal.x - goal.w * 0.2, mix(ground, near, 0.3));
  c.lineTo(goal.x + goal.w * 1.2, mix(ground, near, 0.3)); c.lineTo(goal.x + goal.w * 1.1, ground);
  c.stroke();

  const chosen = s.selectedLane === undefined ? undefined : laneX(LANES.indexOf(s.selectedLane));
  if (!pass) {
    net(c, goal, s.end === 'goal' ? chosen : undefined, s.end === 'goal' && flight === 1 ? goal.h * 0.16 * Math.exp(-(t - s.overAtMs! - FLIGHT_MS) / 500) : 0);
    c.strokeStyle = '#fffdf6';
    c.lineWidth = Math.max(5, goal.w * 0.012);
    c.strokeRect(goal.x, goal.y, goal.w, goal.h);
    c.fillStyle = skin.grass;
    c.fillRect(goal.x - 4, ground + 1, goal.w + 8, Math.max(4, goal.w * 0.008));
  }

  // The people to read. On a pass, our three runners each want it and two of them are marked.
  const size = goal.h * 0.86;
  const mark = (at: number, shirt: string, pose: Pose, forward = 0): void => person(c, laneX(at), ground + goal.h * forward, size * (1 + forward * 0.35), shirt, skin.ink, pose);
  if (pass) LANES.forEach((_, i) => mark(i + Math.sin(t / 300 + i * 2) * 0.05, skin.us, { run: t / 90 + i, armsUp: scored && flight === 1 }, 0.06));
  const keeperX = keeperAt(s);
  if (!pass && s.context.keeper) {
    // He goes for the ball: all the way on a save, not far enough on a goal.
    const target = s.selectedLane === undefined ? keeperX : LANES.indexOf(s.selectedLane);
    const reach = struck ? flight * (s.end === 'saved' ? 0.8 : 0.35) : 0;
    const way = Math.sign(target - keeperX) * Math.min(1, Math.abs(target - keeperX));
    mark(mix(keeperX, target, reach), skin.keeper, { armsUp: true, lean: way * (struck ? flight * 1.15 : 0), run: t / 170 });
  } else mark(keeperX + 0.12, skin.them, { run: t / 100 }, 0.2);
  if (s.context.defenders > 0) mark(blockerAt(s) + (pass ? 0.12 : 0), skin.them, { run: t / 110 }, pass ? 0.2 : 0.42);

  // The chosen lane: a bracket on the grass and a dotted line from the ball.
  const ballR = Math.max(8, l.font.body * 0.62);
  if (chosen !== undefined && !struck) {
    c.strokeStyle = skin.accent;
    c.lineWidth = Math.max(4, l.font.small * 0.3);
    c.beginPath(); c.ellipse(chosen, ground + goal.h * 0.03, l.lane * 0.36, goal.h * 0.09, 0, 0, Math.PI * 2); c.stroke();
    c.fillStyle = skin.accent;
    for (let i = 1; i <= 7; i++) { c.beginPath(); c.arc(mix(spot.x, chosen, i / 8), mix(spot.y, ground, i / 8), Math.max(3, ballR * 0.3), 0, Math.PI * 2); c.fill(); }
  }

  // The taker runs up as the marker runs across, so his stride keeps the same time as the bar.
  const runUp = unit(t / GOAL_RUSH_TARGET_MS);
  const taker = (): void => person(c, spot.x - goal.w * mix(0.3, 0.075, runUp), mix(near - 4, spot.y + ballR, runUp), goal.h * 0.98, skin.us, skin.ink, { run: struck ? 1.4 : t / 95 });

  const stop = s.end === 'blocked' ? 0.62 : 1;
  const f = struck ? flight * stop : 0;
  const drop = s.end === 'saved' || s.end === 'blocked' || s.end === 'cut_out' ? 0.3 : pass ? 0.12 : 0.55;
  const toX = (chosen ?? spot.x) + (s.end === 'wide' ? goal.w * (s.selectedLane === 'left' ? -0.3 : 0.3) : 0);
  const bx = mix(spot.x, toX, f);
  const by = mix(spot.y, ground - goal.h * drop, f) - Math.sin(Math.PI * f) * goal.h * 0.18;
  taker();
  c.fillStyle = '#fffdf6'; c.strokeStyle = skin.ink; c.lineWidth = 2;
  c.beginPath(); c.arc(bx, by, ballR * mix(1, 0.6, f), 0, Math.PI * 2); c.fill(); c.stroke();

  // Paper above and below the picture.
  c.fillStyle = skin.paper;
  c.fillRect(0, 0, l.width, pitch.y);
  c.fillRect(0, near, l.width, l.height - near);
  c.fillStyle = skin.ink;
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.font = `700 ${l.font.title}px "Newsreader Variable", Georgia, serif`;
  c.fillText(input.skin.label, timing.x, l.height * 0.085);
  const p = input.params as { club?: string; opponent?: string; home?: number; away?: number };
  c.textAlign = 'right';
  c.font = `${l.font.body}px system-ui, sans-serif`;
  c.fillText(p.club ? `${p.club} ${p.home ?? 0}–${p.away ?? 0} ${p.opponent ?? ''}` : 'One chance', timing.x + timing.w, l.height * 0.085);

  const span = GOAL_RUSH_TARGET_MS + 500;
  const at = (ms: number): number => timing.x + timing.w * unit(ms / span);
  const inGreen = Math.abs(t - s.targetAtMs) <= s.windowHalfMs;
  c.fillStyle = '#4f7664'; c.fillRect(timing.x, timing.y, timing.w, timing.h);
  c.fillStyle = inGreen && !struck ? '#b6f5cc' : '#7ddd9d';
  c.fillRect(at(s.targetAtMs - s.windowHalfMs), timing.y, at(s.targetAtMs + s.windowHalfMs) - at(s.targetAtMs - s.windowHalfMs), timing.h);
  c.fillStyle = '#fff9e8'; c.fillRect(at(s.overAtMs ?? t) - 3, timing.y - 6, 6, timing.h + 12);
  c.strokeStyle = skin.ink; c.lineWidth = 2; c.strokeRect(timing.x, timing.y, timing.w, timing.h);

  c.textAlign = 'center';
  c.fillStyle = skin.ink;
  c.font = `${l.font.body}px system-ui, sans-serif`;
  const help = pass ? '← ↑ → pick the free man · Enter or A in the green' : '← ↑ → pick the gap · Enter or A in the green';
  c.fillText(paused ? 'Paused' : help, l.width / 2, timing.y + timing.h + l.font.body * 1.6);

  const word = s.end ? (flight === 1 || !struck ? goalRushEndWord(s.end) : '') : s.message ?? '';
  if (word) {
    c.font = `700 ${l.font.title * 1.3}px "Newsreader Variable", Georgia, serif`;
    const half = c.measureText(word).width / 2 + l.font.title;
    const y = pitch.y + l.font.title * 2;
    c.fillStyle = skin.paper;
    c.fillRect(l.width / 2 - half, y - l.font.title * 1.4, half * 2, l.font.title * 2.1);
    c.fillStyle = scored ? skin.accent : skin.ink;
    c.fillText(word, l.width / 2, y);
  }
}
