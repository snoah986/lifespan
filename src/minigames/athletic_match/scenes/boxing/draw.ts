/**
 * Boxing scene drawing — the ring, two jointed boxers with gloves, corner man, referee,
 * a breathing crowd, tells, counts, corner advice and end pictures. All words are optional:
 * the scene must read with every word covered.
 */
import {
  clamp,
  clamp01,
  defaultLook,
  drawClockRing,
  drawPerson,
  drawPrompt,
  drawSpeechBubble,
  drawStaminaArc,
  hudColorsFrom,
  mixColor,
  poseAngles,
  shadeColor,
  withAlpha,
  type HudColors,
  type JointAngles,
  type LookOptions,
  type PersonLook,
  type PoseName,
} from '../../../kit';
import type { SceneView } from '../contract';
import {
  OPP_PUNCH,
  V_CENTER_X,
  V_CENTER_Y,
  boxingScore,
  isOpponentOpen,
  roundPhase,
  type BoxState,
} from './logic';

export interface BoxingLayout {
  readonly width: number;
  readonly height: number;
  readonly ui: number;
  readonly floorY: number;
  readonly scale: number;
  readonly playerBaseX: number;
  readonly oppX: number;
  readonly stepOut: number;
  readonly corner: { readonly x: number; readonly y: number; readonly scale: number };
  readonly ref: { readonly x: number; readonly y: number; readonly scale: number };
  readonly breath: { readonly x: number; readonly y: number; readonly radius: number };
  readonly clock: { readonly cx: number; readonly cy: number; readonly radius: number };
  readonly bubble: { readonly x: number; readonly y: number; readonly maxWidth: number };
  readonly ringLeft: number;
  readonly ringRight: number;
  readonly ropeYs: readonly [number, number, number];
  readonly matTopY: number;
  readonly crowdTop: number;
  readonly crowdBottom: number;
}

export function computeBoxingLayout(width: number, height: number): BoxingLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1280);
  const h = Math.max(240, Number.isFinite(height) ? height : 720);
  const ui = clamp(h / 1080, 0.35, 4);
  const floorY = h * 0.9;
  const scale = h * 0.58;
  const stepOut = w * 0.11;
  const playerBaseX = w * 0.4;
  return {
    width: w,
    height: h,
    ui,
    floorY,
    scale,
    playerBaseX,
    oppX: w * 0.6,
    stepOut,
    corner: { x: w * 0.115, y: h * 0.875, scale: h * 0.4 },
    ref: { x: w * 0.505, y: h * 0.755, scale: h * 0.36 },
    breath: { x: playerBaseX - w * 0.075, y: floorY + h * 0.005, radius: Math.max(16, h * 0.03) },
    clock: { cx: w - Math.max(58, 78 * ui), cy: Math.max(50, 70 * ui), radius: Math.max(24, 32 * ui) },
    bubble: { x: w * 0.5, y: h * 0.19, maxWidth: Math.max(260, w * 0.42) },
    ringLeft: w * 0.075,
    ringRight: w * 0.925,
    ropeYs: [h * 0.585, h * 0.625, h * 0.665],
    matTopY: h * 0.7,
    crowdTop: h * 0.05,
    crowdBottom: h * 0.53,
  };
}

function hash01(seed: number): number {
  let x = (Math.trunc(seed) | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function rot(px: number, py: number, ang: number): [number, number] {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [px * c - py * s, px * s + py * c];
}

function handPoints(
  look: PersonLook,
  pose: PoseName,
  phase: number,
  time: number,
  scale: number,
  facing: 1 | -1,
  x: number,
  y: number,
): { front: { x: number; y: number }; back: { x: number; y: number }; S: number } {
  const S = Math.max(12, scale) * look.height;
  const a: JointAngles = poseAngles(pose, phase, time);
  const hipY = -0.47 + 0.16 * a.crouch + a.bob;
  const bw = look.build;
  const arm = (front: boolean): { x: number; y: number } => {
    const angles = front ? a.armFront : a.armBack;
    const shoulderA = angles[0];
    const bend = angles[1];
    const localX = front ? 0.078 : -0.08;
    const [rx, ry] = rot(localX * bw, -0.258, a.lean);
    const sx = rx;
    const sy = hipY + ry;
    const ex = sx + Math.sin(shoulderA) * 0.155;
    const ey = sy + Math.cos(shoulderA) * 0.155;
    const fa = shoulderA + bend;
    return { x: ex + Math.sin(fa) * 0.155, y: ey + Math.cos(fa) * 0.155 };
  };
  const toWorld = (p: { x: number; y: number }): { x: number; y: number } => {
    let px = p.x;
    let py = p.y;
    if (Math.abs(a.tilt) > 0.002) {
      const qy = py + 0.16;
      const c = Math.cos(a.tilt);
      const s = Math.sin(a.tilt);
      const nx = px * c - qy * s;
      const ny = px * s + qy * c;
      px = nx;
      py = ny - 0.16;
    }
    return { x: x + facing * S * px, y: y + S * py };
  };
  return { front: toWorld(arm(true)), back: toWorld(arm(false)), S };
}

function drawGlove(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, facing: 1 | -1): void {
  const dark = shadeColor(color, 0.68);
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.arc(x + facing * r * 0.35, y + r * 0.28, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = Math.max(1.5, r * 0.16);
  ctx.stroke();
  ctx.fillStyle = withAlpha('#ffffff', 0.28);
  ctx.beginPath();
  ctx.ellipse(x - r * 0.25, y - r * 0.32, r * 0.36, r * 0.2, -0.5, 0, Math.PI * 2);
  ctx.fill();
  // wrist cuff
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.ellipse(x - facing * r * 0.82, y + r * 0.42, r * 0.42, r * 0.3, 0.4 * facing, 0, Math.PI * 2);
  ctx.fill();
}

function drawBoxer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  facing: 1 | -1,
  look: PersonLook,
  pose: PoseName,
  gloveColor: string,
  options: { lean?: number; phase?: number; time?: number; alpha?: number } = {},
): void {
  const time = options.time ?? 0;
  const phase = options.phase ?? 0;
  ctx.save();
  if (options.lean) {
    ctx.translate(x, y);
    ctx.rotate(options.lean);
    ctx.translate(-x, -y);
  }
  drawPerson(ctx, {
    x,
    y,
    scale,
    facing,
    look,
    pose,
    phase,
    time,
    alpha: options.alpha ?? 1,
    shadow: true,
  });
  const hands = handPoints(look, pose, phase, time, scale, facing, x, y);
  const r = Math.max(4, hands.S * 0.058);
  drawGlove(ctx, hands.back.x, hands.back.y, r, shadeColor(gloveColor, 0.82), facing);
  drawGlove(ctx, hands.front.x, hands.front.y, r, gloveColor, facing);
  ctx.restore();
}

function yearOf(view: SceneView): number {
  const parsed = Number.parseInt(view.palette.decade, 10);
  return Number.isFinite(parsed) ? parsed + 4 : 1964;
}

function playerLook(year: number, view: SceneView): PersonLook {
  const base = defaultLook(4201 + year, { year, age: 0.3, outfit: 'sport', seed: 4201 });
  return {
    ...base,
    top: mixColor('#f4efe2', view.palette.accent, 0.12),
    bottom: shadeColor(view.palette.accent, 0.82),
    accent: view.palette.accent,
    shoes: '#f2f0e8',
    hairStyle: base.hairStyle === 'long' || base.hairStyle === 'bun' ? 'short' : base.hairStyle,
    facialHair: false,
  };
}

function opponentLook(state: BoxState, year: number, view: SceneView): PersonLook {
  const id = state.opponent.id;
  const age = id === 'old_pro' ? 0.7 : id === 'heavy' ? 0.48 : 0.3;
  const opts: LookOptions = {
    year,
    age,
    outfit: 'sport',
    seed: 7100 + state.opponentIndex * 37,
    build: id === 'heavy' ? 1.16 : id === 'swarmer' ? 0.92 : 1.02,
  };
  const base = defaultLook(7100 + state.opponentIndex * 37, opts);
  return {
    ...base,
    top: mixColor(shadeColor(view.palette.accentAlt, 0.9), '#1d222c', 0.35),
    bottom: '#262b36',
    accent: view.palette.accentAlt,
    shoes: '#e8e4d8',
    facialHair: id === 'old_pro' ? true : base.facialHair,
    hairStyle: id === 'old_pro' ? 'bald' : base.hairStyle === 'long' || base.hairStyle === 'bun' ? 'short' : base.hairStyle,
  };
}

function playerPoseOf(state: BoxState, view: SceneView): { pose: PoseName; lean: number } {
  const score = boxingScore(state);
  if (view.ending || state.fightOver) {
    if (state.stopped) return { pose: state.elapsedMs > state.stopAtMs + 900 ? 'sit' : 'fall', lean: 0 };
    if (state.stoppageWin || (score >= 0.6 && !state.stopped)) return { pose: 'cheer', lean: 0 };
    return { pose: 'sit', lean: 0 };
  }
  if (state.playerDown) return { pose: state.playerDown.count >= 5 ? 'sit' : 'fall', lean: 0 };
  if (state.oppDown) {
    if (state.elapsedMs < state.punchVisualUntilMs) return { pose: 'cheer', lean: -0.05 };
    return { pose: 'guard', lean: 0 };
  }
  if (state.hitVisualUntilMs > state.elapsedMs) return { pose: 'guard', lean: 0.16 };
  if (state.duckVisualUntilMs > state.elapsedMs) return { pose: 'duck', lean: 0 };
  if (state.slipVisualUntilMs > state.elapsedMs) return { pose: 'guard', lean: -0.17 };
  if (state.punchVisualUntilMs > state.elapsedMs) {
    return { pose: state.punchVisualKind === 'big' ? 'throw' : 'punch', lean: 0 };
  }
  return { pose: 'guard', lean: 0 };
}

function opponentPoseOf(state: BoxState, view: SceneView): { pose: PoseName; lean: number } {
  const score = boxingScore(state);
  if (view.ending || state.fightOver) {
    if (state.stoppageWin) return { pose: 'fall', lean: 0 };
    if (state.stopped || score < 0.6) return { pose: 'cheer', lean: 0 };
    return { pose: 'sit', lean: 0 };
  }
  if (state.oppDown) return { pose: 'fall', lean: 0 };
  if (state.playerDown) {
    if (state.elapsedMs < state.punchVisualUntilMs) return { pose: 'cheer', lean: -0.05 };
    return { pose: 'guard', lean: 0 };
  }
  if (state.oppPoseUntilMs > state.elapsedMs) return { pose: 'duck', lean: 0.1 };
  const tell = state.oppTell;
  if (tell && !tell.resolved && tell.kind !== 'feint') {
    // wind-up: shoulder dips and a foot sets; the last third shows the arm cocked
    const p = clamp01((state.elapsedMs - tell.startMs) / Math.max(1, tell.impactMs - tell.startMs));
    return { pose: 'guard', lean: tell.kind === 'body' ? 0.12 : -0.08 - 0.06 * p };
  }
  if (tell && tell.resolved && state.elapsedMs - tell.impactMs < 170 && tell.kind !== 'feint') {
    if (tell.evaded || tell.blocked || tell.hit) return { pose: tell.kind === 'body' ? 'duck' : 'punch', lean: 0 };
  }
  if (state.opponent.id === 'dancer' && roundPhase(state) !== 'calm') {
    return { pose: 'guard', lean: Math.sin(state.elapsedMs * 0.0021) * 0.06 };
  }
  if (state.oppTired || isOpponentOpen(state)) return { pose: 'idle', lean: 0.04 };
  return { pose: 'guard', lean: 0 };
}

function drawBackground(ctx: CanvasRenderingContext2D, state: BoxState, view: SceneView, layout: BoxingLayout): void {
  const p = view.palette;
  const { width: w, height: h } = layout;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, mixColor(p.wallDark, '#05070d', 0.55));
  bg.addColorStop(0.55, mixColor(p.wallDark, p.skyBottom, 0.25));
  bg.addColorStop(1, mixColor(p.wallDark, '#0b0d12', 0.35));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // overhead light pools
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.28, h * 0.02, w * 0.5, h * 0.35, h * 0.62);
  glow.addColorStop(0, withAlpha('#fff3cc', 0.3));
  glow.addColorStop(0.5, withAlpha('#ffe8b0', 0.08));
  glow.addColorStop(1, withAlpha('#ffe8b0', 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // crowd: rows of small people, swaying, some arms up when the room is loud
  const t = view.elapsedMs / 1000;
  const rows = 5;
  const headColors = [
    mixColor(p.wall, '#0a0c12', 0.45),
    mixColor(p.wall, '#141824', 0.35),
    mixColor(p.wallDark, p.accent, 0.14),
    mixColor(p.wall, p.warm, 0.12),
  ];
  const cols = Math.max(10, Math.round(w / (h * 0.062)));
  const energy = clamp01(state.crowd + (roundPhase(state) === 'finish' ? 0.2 : 0));
  for (let r = 0; r < rows; r++) {
    const fy = layout.crowdTop + ((layout.crowdBottom - layout.crowdTop) * r) / (rows - 1 || 1);
    const radius = h * (0.017 + r * 0.0022);
    const spacing = (w * 0.94) / cols;
    for (let c = 0; c < cols; c++) {
      const seed = r * 131 + c * 17 + 5;
      const jx = (hash01(seed) - 0.5) * spacing * 0.5;
      const jy = (hash01(seed + 1) - 0.5) * radius * 1.6;
      const bob = Math.sin(t * (1.2 + hash01(seed + 2) * 1.4) + hash01(seed + 3) * 6.28) * radius * (0.1 + energy * 0.28);
      const x = w * 0.03 + spacing * (c + 0.5) + jx;
      const y = fy + jy + bob;
      // shoulders
      ctx.fillStyle = headColors[(r + c) % headColors.length]!;
      const shW = radius * 2.5;
      roundRectPath(ctx, x - shW / 2, y + radius * 0.5, shW, radius * 2.4, radius * 0.8);
      ctx.fill();
      // head
      ctx.fillStyle = mixColor(p.skins[(c + r) % p.skins.length] ?? '#d19a6e', '#101118', 0.22 + r * 0.06);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      // hat / hair cap
      if (hash01(seed + 4) < 0.35) {
        ctx.fillStyle = headColors[(r + c + 2) % headColors.length]!;
        roundRectPath(ctx, x - radius * 1.1, y - radius * 1.35, radius * 2.2, radius * 0.85, radius * 0.3);
        ctx.fill();
      }
      // raised arms when the crowd is up
      if (energy > 0.42 && hash01(seed + 5) < (energy - 0.35) * 1.1) {
        ctx.strokeStyle = mixColor(p.skins[(c + r) % p.skins.length] ?? '#d19a6e', '#101118', 0.25);
        ctx.lineWidth = Math.max(2, radius * 0.42);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - radius * 0.9, y + radius * 0.5);
        ctx.lineTo(x - radius * 1.25, y - radius * (1.2 + Math.sin(t * 6 + c) * 0.3));
        ctx.moveTo(x + radius * 0.9, y + radius * 0.5);
        ctx.lineTo(x + radius * 1.25, y - radius * (1.2 + Math.cos(t * 5 + c) * 0.3));
        ctx.stroke();
      }
    }
  }

  // haze / smoke
  for (let i = 0; i < 5; i++) {
    const sx = w * (0.1 + 0.2 * i) + Math.sin(t * 0.12 + i * 1.7) * w * 0.03;
    const sy = h * (0.42 + 0.04 * (i % 3)) + Math.cos(t * 0.09 + i) * h * 0.015;
    ctx.fillStyle = withAlpha('#e8e2d2', 0.05 + 0.015 * (i % 2));
    ctx.beginPath();
    ctx.ellipse(sx, sy, w * 0.13, h * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // ring canvas
  const mat = ctx.createLinearGradient(0, layout.matTopY, 0, h);
  mat.addColorStop(0, mixColor(p.wallTrim, '#efe2c2', 0.4));
  mat.addColorStop(1, mixColor(p.ground, p.wallTrim, 0.35));
  ctx.fillStyle = mat;
  ctx.fillRect(layout.ringLeft - w * 0.045, layout.matTopY, layout.ringRight - layout.ringLeft + w * 0.09, h - layout.matTopY);
  // mat edge / apron
  ctx.fillStyle = shadeColor(p.wallDark, 0.8);
  ctx.fillRect(layout.ringLeft - w * 0.045, layout.matTopY, layout.ringRight - layout.ringLeft + w * 0.09, Math.max(2, h * 0.012));
  ctx.fillStyle = withAlpha(p.accent, 0.55);
  ctx.fillRect(layout.ringLeft - w * 0.045, layout.matTopY + Math.max(2, h * 0.012), layout.ringRight - layout.ringLeft + w * 0.09, Math.max(1.5, h * 0.006));
  // centre ring mark
  ctx.strokeStyle = withAlpha(shadeColor(p.wallDark, 0.9), 0.35);
  ctx.lineWidth = Math.max(2, h * 0.004);
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.845, w * 0.13, h * 0.032, 0, 0, Math.PI * 2);
  ctx.stroke();

  // far corner posts
  for (const px of [layout.ringLeft, layout.ringRight]) {
    ctx.fillStyle = shadeColor(p.wallDark, 0.9);
    roundRectPath(ctx, px - w * 0.01, layout.matTopY - h * 0.2, w * 0.02, h * 0.22, w * 0.008);
    ctx.fill();
    ctx.fillStyle = withAlpha('#ffffff', 0.1);
    roundRectPath(ctx, px - w * 0.01, layout.matTopY - h * 0.2, w * 0.007, h * 0.22, w * 0.006);
    ctx.fill();
  }
  // far ropes
  const ropeColors = [shadeColor(p.accent, 0.95), mixColor('#f0ead8', p.wallTrim, 0.25), mixColor(p.accentAlt, '#1e2230', 0.25)];
  layout.ropeYs.forEach((ry, i) => {
    ctx.strokeStyle = withAlpha('#05060a', 0.35);
    ctx.lineWidth = Math.max(3, h * 0.016);
    ctx.beginPath();
    ctx.moveTo(layout.ringLeft, ry + h * 0.004);
    ctx.quadraticCurveTo(w * 0.5, ry + h * 0.022 + h * 0.004, layout.ringRight, ry + h * 0.004);
    ctx.stroke();
    ctx.strokeStyle = ropeColors[i]!;
    ctx.lineWidth = Math.max(2, h * 0.011);
    ctx.beginPath();
    ctx.moveTo(layout.ringLeft, ry);
    ctx.quadraticCurveTo(w * 0.5, ry + h * 0.022, layout.ringRight, ry);
    ctx.stroke();
  });
  // corner pads on the posts
  for (const px of [layout.ringLeft, layout.ringRight]) {
    ctx.fillStyle = px === layout.ringLeft ? p.accent : p.accentAlt;
    roundRectPath(ctx, px - w * 0.013, layout.ropeYs[0] - h * 0.018, w * 0.026, h * 0.105, w * 0.01);
    ctx.fill();
    ctx.strokeStyle = withAlpha('#000000', 0.3);
    ctx.lineWidth = Math.max(1.5, h * 0.003);
    ctx.stroke();
  }
}

function drawCornerMan(ctx: CanvasRenderingContext2D, state: BoxState, view: SceneView, layout: BoxingLayout): void {
  const year = yearOf(view);
  const look = defaultLook(3300 + year, { year, age: 0.58, outfit: 'coat', hairStyle: 'cap', seed: 3300 });
  const busy = state.intermissionActive || state.fightOver || view.ending;
  const pose: PoseName = view.ending && (state.stoppageWin || (!state.stopped && boxingScore(state) >= 0.6)) ? 'cheer' : busy ? 'talk' : 'idle';
  const time = view.elapsedMs / 1000;
  // stool behind him
  ctx.fillStyle = shadeColor(view.palette.wallDark, 0.95);
  roundRectPath(ctx, layout.corner.x - layout.corner.scale * 0.2, layout.corner.y - layout.corner.scale * 0.08, layout.corner.scale * 0.4, layout.corner.scale * 0.06, 4);
  ctx.fill();
  ctx.fillRect(layout.corner.x - layout.corner.scale * 0.16, layout.corner.y - layout.corner.scale * 0.05, layout.corner.scale * 0.03, layout.corner.scale * 0.22);
  ctx.fillRect(layout.corner.x + layout.corner.scale * 0.13, layout.corner.y - layout.corner.scale * 0.05, layout.corner.scale * 0.03, layout.corner.scale * 0.22);
  drawPerson(ctx, {
    x: layout.corner.x,
    y: layout.corner.y,
    scale: layout.corner.scale,
    facing: 1,
    look,
    pose,
    time,
  });
  // towel over the shoulder
  ctx.fillStyle = '#f1ece0';
  ctx.save();
  ctx.translate(layout.corner.x + layout.corner.scale * 0.13, layout.corner.y - layout.corner.scale * 0.62);
  ctx.rotate(0.12 + Math.sin(time * 1.4) * 0.04);
  roundRectPath(ctx, 0, 0, layout.corner.scale * 0.075, layout.corner.scale * 0.22, 3);
  ctx.fill();
  ctx.fillStyle = withAlpha(view.palette.accent, 0.8);
  ctx.fillRect(layout.corner.scale * 0.012, layout.corner.scale * 0.15, layout.corner.scale * 0.05, layout.corner.scale * 0.016);
  ctx.restore();
}

function drawReferee(ctx: CanvasRenderingContext2D, state: BoxState, view: SceneView, layout: BoxingLayout): void {
  const year = yearOf(view);
  const base = defaultLook(9100 + year, { year, age: 0.5, outfit: 'uniform', hairStyle: 'short', seed: 9100 });
  const look: PersonLook = { ...base, top: '#f4f1e8', bottom: '#22252b', accent: '#1b1d22', shoes: '#141416' };
  const stoppedLike = state.oppDown !== null || state.playerDown !== null || state.stopped || state.stoppageWin;
  const time = view.elapsedMs / 1000;
  const pose: PoseName = stoppedLike || view.ending ? 'idle' : 'idle';
  const score = boxingScore(state);
  const playerWon = state.stoppageWin || (!state.stopped && score >= 0.6);
  const showEnd = view.ending || state.fightOver;
  const rx = showEnd ? layout.ref.x + ((playerWon ? layout.playerBaseX : layout.oppX) - layout.ref.x) * 0.28 : layout.ref.x;
  const ry = showEnd ? layout.ref.y + (layout.floorY - layout.ref.y) * 0.5 : layout.ref.y;
  const rs = showEnd ? layout.ref.scale * 1.18 : layout.ref.scale;
  drawPerson(ctx, {
    x: rx,
    y: ry,
    scale: rs,
    facing: showEnd ? (playerWon ? 1 : -1) : 1,
    look,
    pose,
    time,
    phase: stoppedLike && Math.floor(time * 2) % 2 === 0 ? 0.5 : 0,
  });
  // the referee's arm goes up: a clear line from his shoulder to the winner's raised hand
  if (showEnd) {
    const wx = playerWon ? layout.playerBaseX - (1 - state.rangePos) * layout.stepOut : layout.oppX;
    const handX = wx + (playerWon ? 1 : -1) * layout.scale * 0.1;
    const handY = layout.floorY - layout.scale * 0.86;
    const sx = rx + (playerWon ? 1 : -1) * rs * 0.07;
    const sy = ry - rs * 0.62;
    ctx.strokeStyle = '#f4f1e8';
    ctx.lineWidth = Math.max(4, rs * 0.075);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo((sx + handX) / 2, Math.min(sy, handY) - rs * 0.06, handX, handY);
    ctx.stroke();
    ctx.fillStyle = '#e8bf9e';
    ctx.beginPath();
    ctx.arc(handX, handY, Math.max(4, rs * 0.052), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTell(ctx: CanvasRenderingContext2D, state: BoxState, view: SceneView, layout: BoxingLayout, oppX: number): void {
  const tell = state.oppTell;
  if (!tell || tell.resolved || state.oppDown || state.playerDown || state.fightOver || view.ending) return;
  const p = view.palette;
  const ui = layout.ui;
  const prog = clamp01((state.elapsedMs - tell.startMs) / Math.max(1, tell.impactMs - tell.startMs));
  const spec = OPP_PUNCH[tell.kind];
  const pulse = 0.7 + 0.3 * Math.sin(prog * Math.PI * 4);
  const high = tell.kind === 'feint' ? true : spec.high;
  const y = high ? layout.floorY - layout.scale * 1.16 : layout.floorY - layout.scale * 0.42;
  const x = oppX + (tell.kind === 'feint' ? -layout.scale * 0.16 : 0);
  const s = Math.max(9, 15 * ui) * (0.85 + 0.35 * prog);
  ctx.save();
  ctx.translate(x, y);
  if (tell.kind === 'feint') {
    // a wobbling question-mark-like loop: this one is a fake
    ctx.strokeStyle = withAlpha('#f2e7c8', 0.6 + 0.35 * pulse);
    ctx.lineWidth = Math.max(3, 4.5 * ui);
    ctx.setLineDash([Math.max(4, 6 * ui), Math.max(3, 4 * ui)]);
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.85, 0.5, Math.PI * 2.1);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // chevron: up = high punch (slip), down = body punch (duck); drawn pulsing, never colour alone
    const dir = high ? -1 : 1;
    ctx.lineWidth = Math.max(3, 5 * ui);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(10,10,14,0.8)';
    ctx.beginPath();
    ctx.moveTo(-s, s * 0.35 * dir + s * 0.5 * dir);
    ctx.lineTo(0, -s * 0.62 * dir + s * 0.5 * dir);
    ctx.lineTo(s, s * 0.35 * dir + s * 0.5 * dir);
    ctx.stroke();
    ctx.strokeStyle = withAlpha(high ? '#ffe9a8' : '#a9d6ff', 0.72 + 0.28 * pulse);
    ctx.lineWidth = Math.max(2, 3.4 * ui);
    ctx.beginPath();
    ctx.moveTo(-s, s * 0.35 * dir + s * 0.5 * dir);
    ctx.lineTo(0, -s * 0.62 * dir + s * 0.5 * dir);
    ctx.lineTo(s, s * 0.35 * dir + s * 0.5 * dir);
    ctx.stroke();
  }
  ctx.restore();
  // wind-up flash ring at the opponent's feet for body shots and high punches (extra readable cue)
  if (prog > 0.55) {
    ctx.strokeStyle = withAlpha(high ? '#ffe9a8' : '#a9d6ff', 0.25 + 0.35 * pulse);
    ctx.lineWidth = Math.max(2, 3 * ui);
    ctx.beginPath();
    ctx.ellipse(oppX, layout.floorY + layout.scale * 0.012, layout.scale * 0.2 * (0.5 + prog * 0.6), layout.scale * 0.035 * (0.5 + prog * 0.6), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  void p;
}

function drawHud(ctx: CanvasRenderingContext2D, state: BoxState, view: SceneView, layout: BoxingLayout): void {
  const p = view.palette;
  const { width: w, height: h, ui } = layout;
  const colors: HudColors = hudColorsFrom(p);

  // opponent name, small and plain
  if (!view.ending && !state.fightOver) {
    ctx.save();
    ctx.font = `800 ${Math.round(16 * ui + 4)}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(8,8,12,0.55)';
    ctx.fillText(state.opponent.name, w * 0.5 + 2, h * 0.072 + 2);
    ctx.fillStyle = p.text;
    ctx.fillText(state.opponent.name, w * 0.5, h * 0.072);
    if (state.oppTired) {
      ctx.font = `700 ${Math.round(11 * ui + 3)}px Arial, sans-serif`;
      ctx.fillStyle = p.warn;
      ctx.fillText('HE IS BLOWING HARD', w * 0.5, h * 0.072 + 24 * ui + 6);
    } else if (roundPhase(state) === 'finish' && !state.intermissionActive) {
      ctx.font = `700 ${Math.round(11 * ui + 3)}px Arial, sans-serif`;
      ctx.fillStyle = p.accentAlt;
      ctx.fillText('FINAL BELL', w * 0.5, h * 0.072 + 24 * ui + 6);
    }
    ctx.restore();
  }

  // clock ring
  const remaining = Math.max(0, 1 - view.elapsedMs / Math.max(1, view.durationMs));
  drawClockRing(ctx, {
    cx: layout.clock.cx,
    cy: layout.clock.cy,
    radius: layout.clock.radius,
    progress: remaining,
    label: `${Math.max(0, Math.ceil((view.durationMs - view.elapsedMs) / 1000))}`,
    sublabel: `R${Math.min(state.roundCount, state.roundIndex + 1)}/${state.roundCount}`,
    colors,
  });

  // breath arc by the player's feet
  const px = layout.playerBaseX - (1 - state.rangePos) * layout.stepOut;
  const breathValue = state.playerDown || state.stopped ? 0.25 : state.breath;
  drawStaminaArc(ctx, {
    cx: px - layout.stepOut * 0.62,
    cy: layout.floorY + h * 0.008,
    radius: layout.breath.radius,
    value: breathValue,
    width: Math.max(4, 5 * ui),
    colors,
  });
  ctx.save();
  ctx.font = `700 ${Math.max(8, Math.round(9 * ui + 3))}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = p.textDim;
  ctx.fillText('BREATH', px - layout.stepOut * 0.62, layout.floorY + h * 0.008 + layout.breath.radius * 1.4);
  ctx.restore();

  // opening prompts, fading after ~6 s
  if (view.helpAlpha > 0 && !view.ending && !state.fightOver && !state.playerDown && !state.oppDown) {
    drawPrompt(ctx, {
      x: w / 2,
      y: h - h * 0.115,
      align: 'center',
      text: 'Step · slip · duck · jab (hold: big right) · guard',
      keys: ['←→', '↑', '↓', 'Enter', 'X'],
      pad: ['Stick', 'A', 'X'],
      alpha: view.helpAlpha,
      fontSize: Math.max(11, Math.round(15 * ui)),
      maxWidth: w * 0.9,
      colors,
    });
    drawPrompt(ctx, {
      x: w / 2,
      y: h - h * 0.055,
      align: 'center',
      text: 'Click him high or low to punch · drag to lean · hold yourself to guard',
      keys: ['Mouse'],
      alpha: view.helpAlpha,
      fontSize: Math.max(10, Math.round(13 * ui)),
      maxWidth: w * 0.9,
      colors,
    });
  }

  // knockdown counts
  const down = state.playerDown ?? state.oppDown;
  if (down && !view.ending) {
    const count = Math.max(1, down.count);
    ctx.save();
    ctx.font = `900 ${Math.round(120 * ui)}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(6, 10 * ui);
    ctx.strokeStyle = 'rgba(12,10,8,0.8)';
    ctx.strokeText(`${count}`, w * 0.5, h * 0.76);
    ctx.fillStyle = count >= 7 ? p.bad : '#fff2c4';
    ctx.fillText(`${count}`, w * 0.5, h * 0.76);
    ctx.restore();
    if (state.playerDown) {
      drawPrompt(ctx, {
        x: w / 2,
        y: h - h * 0.07,
        align: 'center',
        text: 'Tap left / right in rhythm to beat the count',
        keys: ['←', '→'],
        pad: ['Stick'],
        alpha: 1,
        fontSize: Math.max(12, Math.round(17 * ui)),
        maxWidth: w * 0.9,
        colors,
      });
    }
  }

  // corner advice between rounds
  if (state.intermissionActive && state.cornerLine && !view.ending) {
    ctx.save();
    ctx.font = `900 ${Math.round(40 * ui + 8)}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(4, 7 * ui);
    ctx.strokeStyle = 'rgba(10,10,14,0.75)';
    ctx.strokeText(`ROUND ${Math.min(state.roundCount, state.roundIndex + 2)}`, w / 2, h * 0.105);
    ctx.fillStyle = '#fff2c4';
    ctx.fillText(`ROUND ${Math.min(state.roundCount, state.roundIndex + 2)}`, w / 2, h * 0.105);
    ctx.restore();
    drawSpeechBubble(ctx, {
      x: layout.bubble.x,
      y: layout.bubble.y,
      text: state.cornerLine,
      align: 'center',
      maxWidth: layout.bubble.maxWidth,
      fontSize: Math.max(14, Math.round(21 * ui)),
      fill: '#f7f0dc',
      ink: '#1e1912',
      outline: '#1e1912',
      tailX: layout.corner.x + layout.corner.scale * 0.02,
      tailY: layout.corner.y - layout.corner.scale * 0.86,
    });
  }

  // end picture caption (kept below the shell's result strip)
  if (view.ending) {
    const result = boxingScore(state);
    const headline = state.stoppageWin
      ? 'He stays down. The referee has seen enough.'
      : state.stopped
        ? 'The count beats you tonight.'
        : result >= 0.6
          ? 'The arm goes up. It is yours.'
          : result >= 0.5
            ? 'Close. The judges looked the other way.'
            : 'The bell goes. Next time.';
    drawSpeechBubble(ctx, {
      x: w / 2,
      y: h * 0.27,
      text: headline,
      align: 'center',
      maxWidth: Math.max(260, w * 0.46),
      fontSize: Math.max(14, Math.round(22 * ui)),
      fill: '#f7f0dc',
      ink: '#1e1912',
      outline: '#1e1912',
    });
    if (state.stoppageWin || (!state.stopped && result >= 0.6)) {
      // painted confetti for the winner
      const colors = [p.accent, p.accentAlt, p.warm, '#f2f2f2', p.good];
      for (let i = 0; i < 44; i++) {
        const fx = w * hash01(i * 13 + 3);
        const fy = h * (0.05 + hash01(i * 29 + 7) * 0.62);
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(i * 0.73);
        ctx.fillStyle = colors[i % colors.length]!;
        ctx.fillRect(-5 * ui, -3 * ui, 10 * ui, 6 * ui);
        ctx.restore();
      }
    }
  }
}

export function drawBoxing(ctx: CanvasRenderingContext2D, state: BoxState, view: SceneView): void {
  const layout = computeBoxingLayout(view.width, view.height);
  const p = view.palette;
  const year = yearOf(view);
  const time = view.elapsedMs / 1000;

  drawBackground(ctx, state, view, layout);
  drawCornerMan(ctx, state, view, layout);
  drawReferee(ctx, state, view, layout);

  // boxers
  const pLook = playerLook(year, view);
  const oLook = opponentLook(state, year, view);
  const playerX = layout.playerBaseX - (1 - state.rangePos) * layout.stepOut;
  const dancerOffset =
    state.opponent.id === 'dancer' && roundPhase(state) !== 'calm' && !state.oppDown && !view.ending
      ? Math.sin(state.elapsedMs * 0.0021) * layout.width * 0.016
      : 0;
  const oppX = layout.oppX + dancerOffset;
  const playerState = playerPoseOf(state, view);
  const oppState = opponentPoseOf(state, view);
  const bob = Math.sin(time * 2.4) * layout.scale * 0.008;
  const oppBob = Math.sin(time * 2.1 + 1) * layout.scale * 0.008 * (state.oppTired ? 1.9 : 1);
  const tiredSlump = state.oppTired && !state.oppDown && !view.ending ? layout.scale * 0.035 : 0;

  // shadows on the mat
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(playerX, layout.floorY + layout.scale * 0.02, layout.scale * 0.26, layout.scale * 0.05, 0, 0, Math.PI * 2);
  ctx.ellipse(oppX, layout.floorY + layout.scale * 0.02, layout.scale * 0.26, layout.scale * 0.05, 0, 0, Math.PI * 2);
  ctx.fill();

  drawBoxer(ctx, playerX, layout.floorY + bob, layout.scale, 1, pLook, playerState.pose, p.accent, {
    lean: playerState.lean,
    time,
    phase: state.playerDown ? 0 : 0,
  });
  drawBoxer(ctx, oppX, layout.floorY + oppBob + tiredSlump, layout.scale, -1, oLook, oppState.pose, p.accentAlt, {
    lean: oppState.lean,
    time,
    phase: state.oppDown || state.stoppageWin ? 0 : 0,
  });

  drawTell(ctx, state, view, layout, oppX);

  // fx layer in virtual 1920x1080 coordinates (popups, sweat, sparks, dust)
  ctx.save();
  ctx.scale(layout.width / 1920, layout.height / 1080);
  state.fx.draw(ctx, { x: 0, y: 0, w: 1920, h: 1080 });
  ctx.restore();

  drawHud(ctx, state, view, layout);

  // a faint vignette frames the ring without hiding anything
  const vg = ctx.createRadialGradient(layout.width / 2, layout.height / 2, layout.height * 0.35, layout.width / 2, layout.height / 2, layout.height * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, layout.width, layout.height);

  // silence unused warnings from constants kept for tuning
  void V_CENTER_X;
  void V_CENTER_Y;
}
