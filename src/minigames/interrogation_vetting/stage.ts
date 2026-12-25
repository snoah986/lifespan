/** The Room — what all four scenes draw with: thoughts, balloons, your pulse, light, and the frame it all sits in. */
import { drawKeyCap, drawSpeechBubble, wrapText } from '../kit/hud';
import { mixColor, shadeColor, withAlpha } from '../kit/palette';
import { drawIcon, type IconId } from './icons';
import { THOUGHT_AT, clamp01, type Pulse, type Thought } from './core';
import type { City } from '../../world/historyTypes';
import type { Ending, Cue } from './core';

export type Ctx = CanvasRenderingContext2D;
/** What a scene needs to know to draw one frame. */
export interface View {
  readonly t: number; readonly year: number; readonly city: City;
  /** The visible part of the 1600 by 900 stage; wider and taller screens see more. */
  readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number;
  /** Milliseconds into the last picture, or −1. */
  readonly ending: number; readonly end: Ending;
  readonly poke: number;
}
export interface Scene { step(dt: number): void; cue(c: Cue): void; draw(ctx: Ctx, v: View): void }

export const SERIF = 'Georgia, "Times New Roman", serif';
export function rect(c: Ctx, color: string, x: number, y: number, w: number, h: number): void { c.fillStyle = color; c.fillRect(x, y, w, h); }
export function poly(c: Ctx, color: string, ...p: (readonly [number, number])[]): void { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = color; c.fill(); }
export function oval(c: Ctx, color: string, x: number, y: number, rx: number, ry = rx, rot = 0): void { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2); c.fillStyle = color; c.fill(); }
export function line(c: Ctx, color: string, w: number, ...p: (readonly [number, number])[]): void { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = color; c.lineWidth = w; c.stroke(); }
export function round(c: Ctx, x: number, y: number, w: number, h: number, r: number): void { c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); }
export function fade(c: Ctx, x: number, y: number, x2: number, y2: number, ...stops: string[]): CanvasGradient { const g = c.createLinearGradient(x, y, x2, y2); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; }
export function glow(c: Ctx, x: number, y: number, r: number, color: string, a: number): void { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, withAlpha(color, a)); g.addColorStop(1, withAlpha(color, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
/** The edges close in as they become surer of you. */
export function closeIn(c: Ctx, v: View, amount: number, x = 800, y = 400): void { const g = c.createRadialGradient(x, y, 380 - amount * 90, x, y, 1080 - amount * 260); g.addColorStop(0, 'rgba(8,6,6,0)'); g.addColorStop(1, `rgba(8,6,6,${(0.55 + amount * 0.35).toFixed(3)})`); c.fillStyle = g; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }

const ARROW: Readonly<Record<string, string>> = { left: '◀', right: '▶', up: '▲', down: '▼', alt: 'X' };
export function tag(c: Ctx, dir: string, x: number, y: number): void {
  c.save(); round(c, x - 19, y - 17, 38, 34, 9); c.fillStyle = '#1c1613'; c.fill(); c.strokeStyle = '#f4e9cf'; c.lineWidth = 2.5; c.stroke();
  const d = ({ left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as Record<string, [number, number]>)[dir];
  if (d) poly(c, '#f4e9cf', [x + d[0] * 9, y + d[1] * 9], [x - d[0] * 6 - d[1] * 9, y - d[1] * 6 - d[0] * 9], [x - d[0] * 6 + d[1] * 9, y - d[1] * 6 + d[0] * 9]);
  else { c.fillStyle = '#f4e9cf'; c.font = '700 21px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ARROW[dir] ?? '', x, y + 1); }
  c.restore();
}

/** One thought, hanging in front of you. `age` runs 0 to 1 over the time you have. */
export function drawThought(c: Ctx, t: Thought, ms: number, age: number, clock: number, picked: number): void {
  const [cx, cy] = THOUGHT_AT[t.dir]; const pop = Math.min(1, ms / 170); const bob = Math.sin(clock * 1.7 + cx) * 5; const thin = age > 0.62 ? 1 - ((age - 0.62) / 0.38) * 0.68 : 1;
  c.save(); c.globalAlpha *= thin * (picked < 0 ? pop : 1); c.translate(cx, cy + bob + (1 - pop) * 46 - (picked > 0 ? picked * 60 : 0)); const s = (0.7 + 0.3 * pop) * (picked > 0 ? 1 + picked * 0.12 : 1); c.scale(s, s);
  if (t.dir === 'down') {
    round(c, -165, -36, 330, 72, 34); c.fillStyle = 'rgba(247,242,228,0.95)'; c.fill(); c.strokeStyle = '#2a221c'; c.lineWidth = 3; c.stroke(); drawIcon(c, t.icon, -122, 0, 56); label(c, t.words, 24, 0, 226, 26); tag(c, 'down', 0, 42); c.restore(); return;
  }
  const tilt = t.dir === 'left' ? -0.045 : t.dir === 'up' ? 0.012 : 0.045; c.rotate(tilt + Math.sin(clock * 1.1 + cy) * 0.012);
  if (t.look === 'memory') {
    // A snapshot: what really happened.
    rect(c, 'rgba(0,0,0,0.35)', -104, -88, 218, 186); rect(c, '#fbf7ec', -109, -93, 218, 186); rect(c, t.shame ? '#c98d6a' : '#c9b98d', -96, -81, 192, 118); glow(c, -10, -30, 110, '#fff2c8', 0.55); drawIcon(c, t.icon, 0, -23, 104);
    if (t.shame) { c.strokeStyle = 'rgba(190,40,34,0.88)'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.ellipse(0, -23, 82, 54, 0.05, 0.5, Math.PI * 2 + 0.25); c.stroke(); }
    label(c, t.words, 0, 65, 206, 26);
  } else if (t.look === 'sketch') {
    // Torn from a notebook, in pencil: what you could say instead.
    c.save(); c.shadowColor = 'rgba(0,0,0,0.4)'; c.shadowBlur = 10; c.beginPath(); c.moveTo(-106, -84); for (let i = 0; i <= 12; i++) c.lineTo(-106 + i * 17.7, -90 + (i % 2) * 9); c.lineTo(106, 92); c.lineTo(-106, 92); c.closePath(); c.fillStyle = '#e9e4d2'; c.fill(); c.restore();
    for (let i = 0; i < 6; i++) line(c, 'rgba(110,140,170,0.32)', 1.5, [-104, -58 + i * 26], [104, -58 + i * 26]); drawIcon(c, t.icon, 0, -23, 100, true); label(c, t.words, 0, 65, 200, 26, '#3a3833');
  } else {
    c.fillStyle = 'rgba(250,247,238,0.96)'; c.strokeStyle = '#2a221c'; c.lineWidth = 3; round(c, -112, -90, 224, 180, 46); c.fill(); c.stroke();
    for (const [i, q] of [[0, 15], [1, 9]] as const) { const dx = t.dir === 'left' ? 1 : t.dir === 'up' ? 0.25 : -1; c.beginPath(); c.arc(dx * (78 + i * 26), 98 + i * 22, q, 0, Math.PI * 2); c.fill(); c.stroke(); }
    drawIcon(c, t.icon, 0, -24, 104); label(c, t.words, 0, 60, 204, 26);
  }
  tag(c, t.dir, t.dir === 'left' ? -106 : t.dir === 'up' ? 0 : 106, t.dir === 'up' ? -92 : -4);
  c.restore();
}
function label(c: Ctx, words: string, x: number, y: number, max: number, size: number, ink = '#241d18'): void {
  c.fillStyle = ink; c.font = `italic 700 ${size}px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(words).width;
  if (w > max) c.font = `italic 700 ${Math.max(15, Math.floor((size * max) / w))}px ${SERIF}`; c.fillText(words, x, y);
}

export function balloon(c: Ctx, text: string, x: number, y: number, tail: readonly [number, number], o: { size?: number; max?: number; align?: 'left' | 'center' | 'right'; pop?: number; fill?: string; ink?: string } = {}): void {
  if (!text) return; drawSpeechBubble(c, { x, y, text, fontSize: o.size ?? 36, maxWidth: o.max ?? 460, align: o.align ?? 'center', tailX: tail[0], tailY: tail[1], fill: o.fill ?? '#fffaf0', ink: o.ink, pop: o.pop ?? 1 });
}

/** Your pulse, running away from your wrist: a quiet line until something climbs through it. */
export function drawPulse(c: Ctx, p: Pulse, clock: number, x: number, y: number, w: number, on = true): void {
  if (!on) return; const hot = clamp01(p.level); const colour = mixColor('#9fd6b0', '#ff5a3c', hot); const amp = 10 + hot * 62; const beat = 92 + (1 - hot) * 60;
  c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
  const path = (): void => { c.beginPath(); for (let i = 0; i <= w; i += 7) { const at = (i + clock * (190 + hot * 240)) % beat; const d = at < 9 ? -at * 0.05 : at < 16 ? -0.45 + (at - 9) * 0.2 : at < 24 ? 0.95 - (at - 16) * 0.24 : at < 32 ? -0.97 + (at - 24) * 0.12 : Math.sin(at * 0.09 + clock) * 0.04; const f = Math.min(1, i / 60) * Math.min(1, (w - i) / 130); if (i) c.lineTo(x + i, y - d * amp * f); else c.moveTo(x, y); } };
  path(); c.strokeStyle = withAlpha(colour, 0.25); c.lineWidth = 15; c.stroke(); path(); c.strokeStyle = colour; c.lineWidth = 5; c.stroke(); path(); c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1.6; c.stroke(); c.restore();
}
/** "Hold", by the thumb that has to do it. */
export function holdTag(c: Ctx, x: number, y: number, clock: number, held: boolean): void {
  c.save(); const k = held ? 0.94 : 1 + Math.sin(clock * 12) * 0.05; c.translate(x, y); c.scale(k, k); round(c, -78, -25, 156, 50, 14); c.fillStyle = held ? '#3f7a4d' : '#a8322a'; c.fill(); c.strokeStyle = '#fff3d6'; c.lineWidth = 3; c.stroke(); c.fillStyle = '#fff3d6'; c.font = '700 26px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(held ? 'Hold it…' : 'Hold', 0, 1); c.restore();
}

/** What the job is and what does it, for the first few seconds. */
export function drawHint(c: Ctx, v: View, ms: number, text: string, keys: readonly (readonly [string, string])[]): void {
  const a = Math.min(1, ms / 250, (6400 - ms) / 500); if (a <= 0) return; const x = Math.max(v.x0 + 22, -40); const y = v.y0 + 22;
  c.save(); c.globalAlpha = a; round(c, x, y, 540, 96, 10); c.fillStyle = 'rgba(24,18,15,0.88)'; c.fill(); c.fillStyle = '#ffe2a0'; c.font = `700 27px ${SERIF}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(text, x + 20, y + 28, 430);
  let cx = x + 20; for (const [key, what] of keys) { const w = drawKeyCap(c, key, cx, y + 52, 30); c.font = '600 21px Arial, sans-serif'; c.fillStyle = '#efe3c8'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(what, cx + w + 8, y + 68); cx += w + 26 + c.measureText(what).width; }
  c.restore();
}

export function tapeReel(c: Ctx, x: number, y: number, r: number, turn: number): void { oval(c, '#2a2623', x, y, r); oval(c, '#7a4a2c', x, y, r * 0.82); oval(c, '#cfc8ba', x, y, r * 0.42); for (let i = 0; i < 3; i++) { const a = turn + (i * Math.PI * 2) / 3; oval(c, '#2a2623', x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25, r * 0.1); } }

/** A front page, with your face on it. */
export function frontPage(c: Ctx, x: number, y: number, w: number, tilt: number, title: string, headline: string, photo: (w: number, h: number) => void): void {
  const h = w * 1.24; c.save(); c.translate(x, y); c.rotate(tilt); rect(c, 'rgba(0,0,0,0.35)', -w / 2 + 12, -h / 2 + 14, w, h); rect(c, '#efeadb', -w / 2, -h / 2, w, h); rect(c, '#dcd5c2', -w / 2, -h / 2, w * 0.03, h);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#b3241d'; c.fillRect(-w * 0.46, -h * 0.47, w * 0.92, h * 0.1); c.fillStyle = '#fff'; c.font = `700 ${Math.round(w * 0.085)}px ${SERIF}`; c.fillText(title, 0, -h * 0.418, w * 0.86);
  c.fillStyle = '#17130f'; let size = Math.round(w * 0.135); const font = (s: number): string => `900 ${s}px "Arial Black", Impact, Arial, sans-serif`; let rows = wrapText(c, headline, w * 0.9, font(size)); while (rows.length > 2 && size > 18) { size -= 3; rows = wrapText(c, headline, w * 0.9, font(size)); }
  c.font = font(size); rows.forEach((r, i) => c.fillText(r, 0, -h * 0.3 + i * size * 1.02, w * 0.92));
  const top = -h * 0.35 + rows.length * size * 1.02 + size * 0.1; const ph = h * 0.5 - top - h * 0.12; c.save(); c.translate(-w * 0.1, top + ph / 2); c.beginPath(); c.rect(-w * 0.36, -ph / 2, w * 0.72, ph); c.clip(); photo(w * 0.72, ph); c.restore();
  for (let i = 0; i < 15; i++) rect(c, '#8d867a', w * 0.29, top + 4 + i * (ph / 15), w * (0.16 - (i % 4 === 3 ? 0.05 : 0)), 4); for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) rect(c, '#8d867a', -w * 0.46 + k * w * 0.31, h * 0.5 - h * 0.1 + i * 11, w * (0.29 - (i === 3 ? 0.1 : 0)), 4);
  c.restore();
}
export { shadeColor, mixColor, withAlpha };
