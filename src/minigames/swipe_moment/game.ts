/** Geometry kept for the old layout test; interactive play is mounted by GoalRushGame. */
import { PITCH } from './logic';

export interface SwipeLayout {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly pitch: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly goalY: number;
  readonly font: { readonly small: number; readonly body: number; readonly title: number };
}

/** Fits the pitch between title and caption strips at small, handheld and desktop sizes. */
export function computeSwipeLayout(width: number, height: number): SwipeLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const body = Math.min(34, Math.max(14, h * 0.024));
  const top = body * 5.2;
  const bottom = body * 5.4;
  const behind = 2.6;
  const scale = Math.min((h - top - bottom) / (PITCH.depth + behind), (w - body * 2) / (PITCH.halfWidth * 2));
  const pw = PITCH.halfWidth * 2 * scale;
  const ph = (PITCH.depth + behind) * scale;
  const x = (w - pw) / 2;
  return {
    width: w,
    height: h,
    scale,
    pitch: { x, y: top, w: pw, h: ph },
    goalY: top + behind * scale,
    font: { small: body * 0.86, body, title: body * 1.7 },
  };
}
