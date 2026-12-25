/** What every scene shares: the page it is drawn on, the lights, the first card, and the marks that say what is coming. */
import { shadeColor } from '../kit/palette';
import { drawKeyCap } from '../kit/hud';
import { byCity } from '../../world/countries';
import type { MinigameAction, MinigameInput } from '../types';
import type { Cue, Dir, Show, ShowEvent } from './core';
import type { LiveConfig } from './logic';
import { INK, clamp01, fade, glow, rect, type Ctx } from './pen';

export interface View { readonly t: number; readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; /** ms into the last picture, or -1. */ readonly ending: number; readonly calm: boolean }
export interface Scene {
  step(ms: number): void;
  draw(c: Ctx, v: View): void;
  /** What a click there means. */
  hit(x: number, y: number): MinigameAction;
  /** Where on the page something just happened, for sparks. */
  spot(e: ShowEvent): readonly [number, number];
  on?(e: ShowEvent): void;
}
export interface Stagecraft { readonly show: Show; readonly config: LiveConfig; readonly input: MinigameInput }
export const FONT = 'Georgia, "Times New Roman", serif';

export function chevron(c: Ctx, dir: Dir, x: number, y: number, r: number, fill: string, ink: string = INK): void {
  const a = dir === 'right' ? 0 : dir === 'down' ? Math.PI / 2 : dir === 'left' ? Math.PI : -Math.PI / 2; c.save(); c.translate(x, y); c.rotate(a); c.beginPath();
  c.moveTo(r, 0); c.lineTo(-r * 0.1, -r * 0.9); c.lineTo(-r * 0.1, -r * 0.36); c.lineTo(-r * 0.9, -r * 0.36); c.lineTo(-r * 0.9, r * 0.36); c.lineTo(-r * 0.1, r * 0.36); c.lineTo(-r * 0.1, r * 0.9); c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = ink; c.lineWidth = Math.max(1.5, r * 0.13); c.lineJoin = 'round'; c.stroke(); c.restore();
}
/** A ring that closes on the moment. When it touches, that is now. */
export function closing(c: Ctx, x: number, y: number, r: number, cue: Cue, ms: number, color = '#ffd65a'): void {
  const span = Math.max(1, cue.at - cue.show); const k = clamp01((cue.at - ms) / span); const hot = ms >= cue.tell; c.beginPath(); c.arc(x, y, r * (1 + k * 1.7), 0, Math.PI * 2); c.strokeStyle = 'rgba(20,14,10,0.55)'; c.lineWidth = hot ? 12 : 8; c.stroke(); c.strokeStyle = hot ? '#fff6d0' : color; c.lineWidth = hot ? 7 : 4; c.stroke();
}
/** The mark over something that is about to need you: grows as it comes, flares when it opens. */
export function beckon(c: Ctx, x: number, y: number, r: number, cue: Cue, ms: number, t: number, draw: (x: number, y: number, r: number, hot: boolean) => void): void {
  const hot = ms >= cue.tell; const k = hot ? 1 : clamp01((ms - cue.show) / Math.max(1, cue.tell - cue.show)); const bob = hot ? Math.sin(t * 16) * r * 0.08 : 0; c.save(); c.globalAlpha = (hot ? 1 : 0.35 + 0.45 * k); if (hot) glow(c, x, y, r * 3, '#ffe28a', 0.55); draw(x, y + bob, r * (0.55 + 0.45 * k) * (hot ? 1.12 : 1), hot); c.restore();
}
export function badge(c: Ctx, x: number, y: number, r: number, fill: string, hot: boolean): void { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); c.strokeStyle = hot ? '#fff6d0' : INK; c.lineWidth = hot ? r * 0.16 : r * 0.1; c.stroke(); }

export function hands(c: Ctx, x: number, y: number, r: number, skin: string, open: number): void {
  for (const k of [-1, 1]) { c.save(); c.translate(x + k * r * (0.18 + open * 0.5), y); c.rotate(k * (0.24 + open * 0.3)); c.fillStyle = skin; c.strokeStyle = INK; c.lineWidth = r * 0.09; c.beginPath(); c.ellipse(0, r * 0.18, r * 0.27, r * 0.4, 0, 0, Math.PI * 2); c.fill(); c.stroke(); for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse((i - 1.5) * r * 0.13, -r * 0.36 + Math.abs(i - 1.5) * r * 0.06, r * 0.075, r * 0.3, (i - 1.5) * 0.1, 0, Math.PI * 2); c.fill(); c.stroke(); } c.restore(); }
}
export function wave(c: Ctx, x: number, y: number, w: number, amp: number, t: number, color: string, thick = 6, turns = 5): void { c.beginPath(); for (let i = 0; i <= 40; i++) { const k = i / 40; const e = Math.sin(k * Math.PI); const yy = y + Math.sin(k * turns * Math.PI * 2 + t * 14) * amp * e * (0.6 + 0.4 * Math.sin(k * 23 + t * 5)); if (i) c.lineTo(x + k * w, yy); else c.moveTo(x, yy); } c.strokeStyle = color; c.lineWidth = thick; c.lineCap = 'round'; c.stroke(); }

/** A lamp and the cone under it. */
export function beam(c: Ctx, x: number, y: number, tx: number, ty: number, w: number, hex: string, a: number): void { if (a <= 0.005) return; const n = parseInt(hex.slice(1), 16); const rgb = `${n >> 16},${(n >> 8) & 255},${n & 255}`; const g = c.createLinearGradient(x, y, tx, ty); g.addColorStop(0, `rgba(${rgb},${(a).toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.beginPath(); c.moveTo(x - 7, y); c.lineTo(x + 7, y); c.lineTo(tx + w, ty); c.lineTo(tx - w, ty); c.closePath(); c.fill(); }
export function plankFloor(c: Ctx, v: View, y: number, col: string, vx = 800): void { rect(c, fade(c, 0, y, 0, v.y1, shadeColor(col, 0.8), col), v.x0, y, v.x1 - v.x0, v.y1 - y); c.strokeStyle = shadeColor(col, 0.62); c.lineWidth = 2; for (let i = -14; i <= 14; i++) { c.beginPath(); c.moveTo(vx + i * 95, y); c.lineTo(vx + i * 230, v.y1); c.stroke(); } }
export function skyline(c: Ctx, city: MinigameInput['city'], v: View, base: number, col: string, lit: string, h = 1): void {
  c.fillStyle = col; const span = v.x1 - v.x0; const n = Math.ceil(span / 62); for (let i = 0; i < n; i++) { const k = (Math.imul(i + 7, 2654435761) >>> 0) / 4294967296; const tall = byCity(city, { london: 46, new_york: 120, berlin: 52 }) * (0.5 + k) * h; const x = v.x0 + i * 62; c.fillRect(x, base - tall, 64, tall); c.fillStyle = lit; for (let w = 0; w < 4; w++) if ((i * 7 + w * 3) % 5 < 2) c.fillRect(x + 10 + (w % 2) * 24, base - tall + 12 + Math.floor(w / 2) * 20, 7, 9); c.fillStyle = col; }
  const x = v.x0 + span * 0.24;
  const mark = byCity(city, { london: 'clock', new_york: 'spire', berlin: 'tower' } as const);
  if (mark === 'clock') { c.fillRect(x, base - 190 * h, 34, 190 * h); c.beginPath(); c.moveTo(x - 4, base - 186 * h); c.lineTo(x + 17, base - 240 * h); c.lineTo(x + 38, base - 186 * h); c.fill(); c.fillStyle = lit; c.beginPath(); c.arc(x + 17, base - 164 * h, 11, 0, 7); c.fill(); }
  else if (mark === 'spire') { c.fillRect(x, base - 200 * h, 60, 200 * h); c.fillRect(x + 12, base - 238 * h, 36, 60 * h); c.fillRect(x + 27, base - 290 * h, 6, 60 * h); }
  else { c.fillRect(x + 12, base - 250 * h, 8, 250 * h); c.beginPath(); c.arc(x + 16, base - 170 * h, 24, 0, 7); c.fill(); c.fillRect(x + 14, base - 300 * h, 4, 60 * h); }
}
export function lights(year: number): readonly string[] { return year < 1960 ? ['#ffd99a', '#f2b56a', '#ffe9c4'] : year < 1970 ? ['#ffb23e', '#e8583e', '#59b8a8'] : year < 1980 ? ['#ff9d2e', '#c84fd0', '#ffd23f', '#4f8fe0'] : year < 1992 ? ['#ff4fa3', '#35d6e0', '#7d5bff', '#ffd23f'] : year < 2008 ? ['#4f9dff', '#f04a4a', '#53d08a'] : ['#41e0c0', '#ff5f9e', '#6aa9ff', '#c9ff5a']; }

export const HINT_MS = 6000;
/** What to do and which buttons do it, for the first few seconds only. */
export function drawHint(c: Ctx, v: View, ms: number, title: string, keys: readonly (readonly [string, string])[]): void {
  const a = Math.min(1, ms / 260, (HINT_MS - ms) / 450); if (a <= 0) return; const w = 780; const x = 800 - w / 2; const y = v.y0 + 14;
  c.save(); c.globalAlpha = a; c.fillStyle = 'rgba(26,19,15,0.93)'; c.fillRect(x, y, w, 88); c.fillStyle = '#ffd45e'; c.fillRect(x, y, w, 5); c.fillStyle = '#fff3d6'; c.font = `700 28px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(title, 800, y + 28, w - 30);
  c.font = '600 21px Arial, sans-serif'; const each = keys.map(([k, what]) => [k, what, Math.max(30, k.length * 12 + 20), what.length * 11 + 14] as const); let cx = 800 - each.reduce((n, k) => n + k[2] + k[3] + 22, 0) / 2; for (const [k, what, kw0, tw] of each) { const kw = drawKeyCap(c, k, cx, y + 48, 29) || kw0; c.font = '600 21px Arial, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#e8d9b8'; c.fillText(what, cx + kw + 9, y + 64); cx += kw + tw + 22; }
  c.restore();
}
/** One word of help, at the moment it is needed. */
export function tag(c: Ctx, text: string, x: number, y: number, size = 30, fill = '#fff3d6', back = 'rgba(26,19,15,0.86)'): void { c.font = `700 ${size}px ${FONT}`; const w = c.measureText(text).width + size * 1.1; c.fillStyle = back; c.fillRect(x - w / 2, y - size * 0.75, w, size * 1.5); c.fillStyle = fill; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + 1); }
export function vignette(c: Ctx, v: View, a: number, col = '10,7,14'): void { const g = c.createRadialGradient(800, 450, 380, 800, 450, 1060); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},${a})`); c.fillStyle = g; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
