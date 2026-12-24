/** The Run — colours of a city in a year, and the camera that looks down on it. Pure functions. */
import { byCity } from '../../world/countries';
import { hudColorsFrom, mixColor, pickPalette, shadeColor, type HudColors, type KitPalette } from '../kit';
import { type City, hash01 } from './city';
import { CAR_AT, type RunState } from './state';

export type Ctx = CanvasRenderingContext2D;
export interface Look {
  readonly year: number; readonly city: City['key']; readonly night: boolean; readonly kit: KitPalette; readonly hud: HudColors;
  readonly road: string; readonly patch: string; readonly line: string; readonly pave: string; readonly paveLine: string; readonly kerb: string; readonly grass: string; readonly grassDark: string; readonly yard: string; readonly alley: string;
  readonly bricks: readonly string[]; readonly roofs: readonly string[]; readonly trim: string; readonly glass: string; readonly lit: string; readonly doors: readonly string[]; readonly awnings: readonly string[];
  readonly cars: readonly string[]; readonly leaf: readonly string[]; readonly bus: string; readonly cab: string; readonly ink: string; readonly guide: string;
}
const DECADE_CARS: readonly (readonly string[])[] = [
  ['#22252b', '#5e2428', '#2f4a3b', '#cfc2a0', '#3a4a63', '#6b6257'],
  ['#8fb7bd', '#d8cfae', '#a8413a', '#4d6b8c', '#e9e4d3', '#5d7f62'],
  ['#d9782d', '#8a5a30', '#d3a52f', '#7d8a3c', '#b23a2c', '#e8dcc0'],
  ['#c4322f', '#e9e9e6', '#a9aeb4', '#27406e', '#d9b23c', '#3a3d45'],
  ['#1f6a5d', '#b42f33', '#b9bec2', '#2e4a8a', '#4e2f58', '#e4e4df'],
  ['#b4b9be', '#23262b', '#39598f', '#8f1f28', '#d9dcdd', '#6d7278'],
  ['#e8eaeb', '#6c7177', '#1f2226', '#2f5f9c', '#a3252c', '#9aa0a5'],
  ['#f0f1f1', '#50555b', '#1c1f23', '#3e7f86', '#7d8f6a', '#b9472f'],
];
const NY_FIFTIES = ['#6fb3b0', '#d99a94', '#e6dcc0', '#2a2d33', '#8c2f2f', '#86a37a'];
const ROADS = ['#73706a', '#6a6b6c', '#625f5e', '#585a60', '#54575c', '#4f5359', '#4c5057', '#4a4e55'];

export function lookOf(city: City['key'], year: number, night: boolean): Look {
  const d = Math.max(0, Math.min(7, Math.floor((year - 1950) / 10)));
  const kit = pickPalette(year, city, { night });
  const soot = d === 0 ? 0.24 : d === 1 ? 0.12 : 0; const clean = d >= 5 ? 0.14 : 0;
  const age = (c: string): string => { const a = clean ? mixColor(c, '#efe9dc', clean) : mixColor(c, '#3f3a36', soot); const b = d === 2 ? mixColor(a, '#c07a35', 0.12) : d === 3 ? mixColor(a, '#6a5a86', 0.1) : a; return night ? mixColor(b, '#0c1230', 0.62) : b; };
  const flat = (c: string): string => (d === 2 ? mixColor(c, '#b98a4a', 0.1) : c);
  const ny = byCity(city, { london: false, new_york: true, berlin: false }); const berlin = byCity(city, { london: false, new_york: false, berlin: true });
  return {
    year, city, night, kit, hud: hudColorsFrom(kit),
    road: ROADS[d]!, patch: shadeColor(ROADS[d]!, 0.94), line: ny && d >= 2 ? '#e2c552' : '#e9e4d2',
    pave: flat(ny ? '#b4b0a8' : berlin ? '#b7ad9e' : '#c0b6a5'), paveLine: flat(ny ? '#a29e96' : '#a99f8f'), kerb: flat('#d9d2c3'),
    grass: d === 2 ? '#8b9147' : d === 0 ? '#7c9560' : '#76a052', grassDark: d === 2 ? '#757c38' : d === 0 ? '#698352' : '#628c43', yard: flat('#998d78'), alley: flat('#7d766b'),
    bricks: (ny ? ['#9a5442', '#7f4a3c', '#b8876a', '#9f9484', '#c2ac8e', '#84604e'] : berlin ? ['#d8c294', '#c6b192', '#b98f7c', '#a3a096', '#e0d1ab', '#a9b19a'] : ['#a35f4a', '#b5745a', '#c49c74', '#8c5343', '#d8c8a8', '#ac7f62']).map(age),
    roofs: (ny ? ['#63605c', '#736c64', '#57585a', '#7e746a'] : berlin ? ['#b05c43', '#a05140', '#7e6a5e', '#bb6b4c'] : ['#6d7681', '#78808a', '#8b6656', '#626b74']).map(age),
    trim: age('#eee3cb'), glass: night ? '#26305a' : '#8fb4c2', lit: '#ffd98a',
    doors: ['#2f5a4a', '#8c2f2f', '#2c4470', '#d0a63c', '#3a3330'].map(age), awnings: [kit.accent, '#2f6f5e', '#b63f38', '#2f5488', '#c98f2c'].map((c) => (night ? mixColor(c, '#0c1230', 0.35) : c)),
    cars: (ny && d === 0 ? NY_FIFTIES : DECADE_CARS[d]!).map((c) => (night ? mixColor(c, '#141a3c', 0.28) : c)), leaf: (d === 2 ? ['#a08a35', '#8a8f3a', '#b0762f'] : berlin ? ['#6f9a45', '#83a94e', '#5d8a3f'] : ['#5f9147', '#74a552', '#4f7f42']).map((c) => (night ? mixColor(c, '#0c1838', 0.5) : c)),
    bus: ny ? (d < 2 ? '#3f7d5e' : '#dfe4e8') : berlin ? '#e8c84c' : '#c22d2a', cab: ny ? '#edb92e' : berlin ? (d < 2 ? '#24262a' : '#e8dcb4') : '#1f2126',
    ink: '#1b1a1d', guide: night ? '#ffd35c' : '#fff3c4',
  };
}

/** How high the eye is: buildings lean away from the middle of the picture. */
const EYE = 560;
export interface Eye { readonly w: number; readonly h: number; readonly u: number; readonly k: number; readonly cx: number; readonly cy: number; readonly r: number; readonly ox: number; readonly oy: number; readonly cam: { readonly x: number; readonly y: number; readonly h: number } }
export function eyeOf(s: RunState, w: number, h: number, ox = 0, oy = 0): Eye {
  // Tall, narrow windows still see far enough to the sides.
  const k = Math.min(h / s.cam.tall, w / (s.cam.tall * 1.2)); const lift = ((CAR_AT - 0.5) * h) / k;
  const cx = s.cam.x + Math.cos(s.cam.h) * lift; const cy = s.cam.y + Math.sin(s.cam.h) * lift;
  return { w, h, u: Math.max(0.5, Math.min(w / 1280, h / 720)), k, cx, cy, r: Math.hypot(w, h) / 2 / k, ox, oy, cam: s.cam };
}
export function enterWorld(ctx: Ctx, e: Eye): void {
  ctx.translate(e.w / 2 + e.ox, e.h * CAR_AT + e.oy); ctx.scale(e.k, e.k); ctx.rotate(-e.cam.h - Math.PI / 2); ctx.translate(-e.cam.x, -e.cam.y);
}
/** Where a world point is on the screen, and back again. */
export function toScreen(e: Eye, x: number, y: number, z = 0): { x: number; y: number } {
  const p = up(e, x, y, z); const a = -e.cam.h - Math.PI / 2; const dx = p.x - e.cam.x; const dy = p.y - e.cam.y;
  return { x: e.w / 2 + e.ox + (dx * Math.cos(a) - dy * Math.sin(a)) * e.k, y: e.h * CAR_AT + e.oy + (dx * Math.sin(a) + dy * Math.cos(a)) * e.k };
}
export function toWorld(e: Eye, x: number, y: number): { x: number; y: number } {
  const a = e.cam.h + Math.PI / 2; const dx = (x - e.w / 2) / e.k; const dy = (y - e.h * CAR_AT) / e.k;
  return { x: e.cam.x + dx * Math.cos(a) - dy * Math.sin(a), y: e.cam.y + dx * Math.sin(a) + dy * Math.cos(a) };
}
export const lift = (z: number): number => EYE / Math.max(80, EYE - z);
/** The same spot, `z` up in the air, as it falls on the ground picture. */
export function up(e: Eye, x: number, y: number, z: number): { x: number; y: number } { const f = lift(z); return { x: e.cx + (x - e.cx) * f, y: e.cy + (y - e.cy) * f }; }
export function inView(e: Eye, x: number, y: number, pad: number): boolean {
  const dx = x - e.cx; const dy = y - e.cy; const f = Math.cos(e.cam.h); const g = Math.sin(e.cam.h);
  return Math.abs(dx * f + dy * g) < e.h / 2 / e.k + pad + 12 && Math.abs(-dx * g + dy * f) < e.w / 2 / e.k + pad + 12;
}

export const pick = <T>(list: readonly T[], seed: number): T => list[Math.floor(hash01(seed) * list.length) % list.length]!;
export function round(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const q = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + q, y); ctx.lineTo(x + w - q, y); ctx.quadraticCurveTo(x + w, y, x + w, y + q); ctx.lineTo(x + w, y + h - q); ctx.quadraticCurveTo(x + w, y + h, x + w - q, y + h); ctx.lineTo(x + q, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - q); ctx.lineTo(x, y + q); ctx.quadraticCurveTo(x, y, x + q, y); ctx.closePath();
}
export function dot(ctx: Ctx, x: number, y: number, r: number, fill?: string): void { if (fill) ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2); ctx.fill(); }
const memo = new Map<string, string>();
export function shade(c: string, by: number): string { const key = `${c}${by}`; let v = memo.get(key); if (!v) { v = by < 0 ? shadeColor(c, 1 + by) : mixColor(c, '#ffffff', by * 0.7); if (memo.size > 3000) memo.clear(); memo.set(key, v); } return v; }
