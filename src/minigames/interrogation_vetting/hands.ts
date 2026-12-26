/** The Room — hands and arms: yours along the bottom of the frame, theirs across the table. */
import { mixColor, shadeColor, withAlpha } from '../kit/palette';
type Ctx = CanvasRenderingContext2D;

export interface HandPose {
  /** 0 flat and spread, 1 a fist. */
  readonly curl: number;
  readonly spread?: number;
  /** One finger out: pointing, tapping. 0 to 1. */
  readonly point?: number;
  /** Thumb away from the palm. */
  readonly thumb?: number;
}

/** A hand seen from the back, wrist at x, y, fingers along `angle`. `s` is its length. `flip` puts the thumb the other side. */
export function drawHand(ctx: Ctx, x: number, y: number, angle: number, s: number, skin: string, pose: HandPose, flip = false): void {
  const line = shadeColor(skin, 0.52); const shade = shadeColor(skin, 0.8); const lit = mixColor(skin, '#ffffff', 0.2);
  const k = flip ? -1 : 1; const curl = Math.max(0, Math.min(1, pose.curl)); const spread = pose.spread ?? 0.1; const point = pose.point ?? 0;
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(1, k); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const finger = (fy: number, len: number, wide: number, a: number, bend: number): void => {
    const k1 = len * 0.52; const x0 = s * 0.44; const mx = x0 + Math.cos(a) * k1; const my = fy + Math.sin(a) * k1; const rest = len * 0.52 * (1 - bend * 0.82); const ex = mx + Math.cos(a) * rest; const ey = my + Math.sin(a) * rest;
    for (const [w, c] of [[wide + s * 0.022, line], [wide, skin]] as const) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0 - s * 0.06, fy); ctx.lineTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke(); }
    ctx.strokeStyle = withAlpha(line, 0.55); ctx.lineWidth = s * 0.012; ctx.beginPath(); ctx.moveTo(mx - Math.sin(a) * wide * 0.3, my - wide * 0.3); ctx.lineTo(mx + Math.sin(a) * wide * 0.3, my + wide * 0.3); ctx.stroke();
    if (bend < 0.6) { ctx.fillStyle = mixColor(skin, '#ffe8e0', 0.55); ctx.beginPath(); ctx.ellipse(ex + Math.cos(a) * wide * 0.12, ey + Math.sin(a) * wide * 0.12, wide * 0.34, wide * 0.27, a, 0, Math.PI * 2); ctx.fill(); }
  };
  // Thumb behind the palm when it is tucked, in front when it is out.
  const th = pose.thumb ?? 0.4; const ta = -0.95 * th - 0.12; const tx = s * 0.16; const ty = -s * 0.17;
  for (const [w, c] of [[s * 0.17, line], [s * 0.148, shade]] as const) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + Math.cos(ta) * s * 0.23, ty + Math.sin(ta) * s * 0.23); ctx.lineTo(tx + Math.cos(ta) * s * 0.23 + s * 0.13, ty + Math.sin(ta) * s * 0.27); ctx.stroke(); }
  // Palm.
  ctx.beginPath(); ctx.moveTo(-s * 0.06, -s * 0.13); ctx.quadraticCurveTo(s * 0.2, -s * 0.25, s * 0.5, -s * 0.225); ctx.quadraticCurveTo(s * 0.56, 0, s * 0.46, s * 0.225); ctx.quadraticCurveTo(s * 0.2, s * 0.24, -s * 0.06, s * 0.13); ctx.closePath();
  ctx.fillStyle = skin; ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = s * 0.014; ctx.stroke();
  ctx.fillStyle = withAlpha(shade, 0.6); ctx.beginPath(); ctx.ellipse(s * 0.24, s * 0.15, s * 0.25, s * 0.07, 0.05, 0, Math.PI * 2); ctx.fill();
  const lens = [0.4, 0.46, 0.43, 0.34]; const ys = [-0.165, -0.055, 0.058, 0.163];
  for (let i = 3; i >= 0; i--) { const out = i === 0 ? point : 0; finger(s * ys[i]!, s * lens[i]!, s * (i === 3 ? 0.092 : 0.108), (i - 1.4) * spread * (1 - curl * 0.7), curl * (1 - out)); }
  ctx.strokeStyle = withAlpha(line, 0.45); ctx.lineWidth = s * 0.014;
  for (const fy of ys) { ctx.beginPath(); ctx.arc(s * 0.43, s * fy, s * 0.035, -1.2, 1.2); ctx.stroke(); }
  ctx.fillStyle = withAlpha(lit, 0.5); ctx.beginPath(); ctx.ellipse(s * 0.22, -s * 0.08, s * 0.16, s * 0.05, -0.05, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** A sleeve from shoulder to wrist by way of an elbow, with a cuff. */
export function drawSleeve(ctx: Ctx, from: readonly [number, number], elbow: readonly [number, number], wrist: readonly [number, number], w: number, cloth: string, cuff: string): void {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const path = (): void => { ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.quadraticCurveTo(elbow[0], elbow[1], wrist[0], wrist[1]); };
  const a = Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]);
  ctx.strokeStyle = cuff; ctx.lineWidth = w * 0.72; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(wrist[0], wrist[1]); ctx.lineTo(wrist[0] + Math.cos(a) * w * 0.26, wrist[1] + Math.sin(a) * w * 0.26); ctx.stroke();
  ctx.lineCap = 'butt'; path(); ctx.strokeStyle = shadeColor(cloth, 0.45); ctx.lineWidth = w + 4; ctx.stroke(); path(); ctx.strokeStyle = cloth; ctx.lineWidth = w; ctx.stroke();
  ctx.translate(-w * 0.16, -w * 0.16); path(); ctx.strokeStyle = withAlpha(mixColor(cloth, '#ffffff', 0.35), 0.35); ctx.lineWidth = w * 0.18; ctx.stroke();
  ctx.restore();
}
