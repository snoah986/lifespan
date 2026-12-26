/** Small drawing helpers the three jobs share. */
import { drawKeyCap, drawPrompt } from '../kit';

type Ctx = CanvasRenderingContext2D;

export function oval(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string, turn = 0): void {
  c.fillStyle = fill;
  c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), turn, 0, Math.PI * 2); c.fill();
}
export function stroke(c: Ctx, points: readonly (readonly [number, number])[], width: number, colour: string): void {
  c.strokeStyle = colour; c.lineWidth = width;
  c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
}
export function bend(c: Ctx, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, width: number, colour: string): void {
  c.strokeStyle = colour; c.lineWidth = width;
  c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke();
}
/** The amber ring that means "now", with the button to press. It closes as the time runs out. */
export function callOut(c: Ctx, x: number, y: number, r: number, left: number, colour: string, key: string, keyX = x, keyY = y - r - 74): void {
  const pulse = 1 + Math.sin(left * 22) * 0.03;
  c.strokeStyle = 'rgba(20,18,14,0.35)'; c.lineWidth = 18;
  c.beginPath(); c.arc(x, y, r * pulse, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = colour; c.lineWidth = 11;
  c.beginPath(); c.arc(x, y, r * pulse, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, left)); c.stroke();
  drawKeyCap(c, key, keyX - (key.length > 1 ? 52 : 26), keyY, 52);
}
export function help(c: Ctx, alpha: number, keys: string[], text: string): void {
  if (alpha > 0) drawPrompt(c, { x: 960, y: 52, text, keys, align: 'center', alpha, fontSize: 32 });
}
/** Sleeve and hand, from off the picture to where the hand works. */
export function arm(c: Ctx, fromX: number, fromY: number, x: number, y: number, sleeve: string, skin: string, thick = 78): void {
  const mx = fromX + (x - fromX) * 0.72; const my = fromY + (y - fromY) * 0.72;
  stroke(c, [[fromX, fromY], [mx, my]], thick, sleeve);
  stroke(c, [[mx, my], [x, y]], thick * 0.62, skin);
  oval(c, x, y, thick * 0.46, thick * 0.4, skin, Math.atan2(y - fromY, x - fromX));
}
/** A front leg, a table edge, a wall: a rounded box. */
export function box(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.fill();
}
