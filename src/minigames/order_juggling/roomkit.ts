/** Walls, floors, windows, clocks and the furniture every room is made of. */
import { byCity } from '../../world/countries';
import { mixColor, shadeColor, type CityKey } from '../kit';
import { Pen, dab } from './pen';
import type { Sim } from './sim';

export interface Env {
  readonly sim: Sim;
  /** Seconds since the doors opened. */
  readonly t: number;
  readonly year: number;
  readonly city: CityKey;
  /** 0 to the early sixties, 1 to 1979, 2 to the mid nineties, 3 since. */
  readonly era: 0 | 1 | 2 | 3;
  /** What can be seen, in picture units; more than 1600 by 900 on other shapes of screen. */
  readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number;
  readonly ending: boolean;
}
export const eraOf = (year: number): 0 | 1 | 2 | 3 => (year < 1965 ? 0 : year < 1980 ? 1 : year < 1996 ? 2 : 3);
export const HORIZON = 360;
export const INK = '#2a2019';

/** How big somebody is at this depth. */
export const depth = (y: number): number => 0.84 + 0.27 * ((y - HORIZON) / 540);

export function wall(p: Pen, e: Env, colour: string, dado: string, skirting: string, dadoAt = 235): void {
  p.rect(e.x0, e.y0, e.x1 - e.x0, HORIZON - e.y0, colour);
  p.rect(e.x0, dadoAt, e.x1 - e.x0, HORIZON - dadoAt, dado).rect(e.x0, dadoAt - 5, e.x1 - e.x0, 9, skirting).rect(e.x0, HORIZON - 14, e.x1 - e.x0, 14, skirting);
  p.rect(e.x0, dadoAt + 4, e.x1 - e.x0, 4, 'rgba(0,0,0,0.12)');
}
export function stripes(p: Pen, e: Env, colour: string, gap: number, width: number, bottom = 230): void {
  for (let x = Math.floor(e.x0 / gap) * gap; x < e.x1; x += gap) p.rect(x, e.y0, width, bottom - e.y0, colour);
}
export function bricks(p: Pen, e: Env, base: string, y1 = HORIZON): void {
  p.rect(e.x0, e.y0, e.x1 - e.x0, y1 - e.y0, base);
  const light = shadeColor(base, 1.12); const dark = shadeColor(base, 0.86);
  for (let r = 0, y = Math.floor(e.y0 / 26) * 26; y < y1; y += 26, r++) for (let i = 0, x = Math.floor(e.x0 / 64) * 64 - (r % 2) * 32; x < e.x1; x += 64, i++) {
    const k = dab(r * 77 + i, 3);
    if (k < 0.35) p.rect(x + 2, y + 2, 60, Math.min(22, y1 - y - 2), k < 0.17 ? light : dark, 2);
  }
  for (let y = Math.floor(e.y0 / 26) * 26; y < y1; y += 26) p.rect(e.x0, y, e.x1 - e.x0, 2, shadeColor(base, 0.74));
}
const fan = (x: number, y: number): number => 800 + (x - 800) * (0.74 + 0.5 * ((y - HORIZON) / 540));
export function boards(p: Pen, e: Env, colour: string): void {
  p.rect(e.x0, HORIZON, e.x1 - e.x0, e.y1 - HORIZON, colour);
  const line = shadeColor(colour, 0.84); const light = shadeColor(colour, 1.06);
  for (let i = -16; i < 16; i++) {
    const a = 800 + i * 78;
    if (i % 3 === 0) p.poly([[fan(a, HORIZON), HORIZON], [fan(a + 78, HORIZON), HORIZON], [fan(a + 78, e.y1), e.y1], [fan(a, e.y1), e.y1]], light);
    p.line([[fan(a, HORIZON), HORIZON], [fan(a, e.y1), e.y1]], line, 2.4);
    const y = HORIZON + 60 + dab(i + 50, 2) * 420;
    p.line([[fan(a, y), y], [fan(a + 78, y), y]], line, 2.4);
  }
  p.rect(e.x0, HORIZON, e.x1 - e.x0, 14, 'rgba(0,0,0,0.16)');
}
export function tiles(p: Pen, e: Env, a: string, b: string, size = 104): void {
  p.rect(e.x0, HORIZON, e.x1 - e.x0, e.y1 - HORIZON, a);
  let y = HORIZON;
  for (let r = 0; y < e.y1; r++) {
    const h = 34 + r * 8; const y2 = y + h;
    for (let i = -14; i < 14; i++) {
      if ((i + r) % 2) continue;
      const x = 800 + i * size;
      p.poly([[fan(x, y), y], [fan(x + size, y), y], [fan(x + size, y2), y2], [fan(x, y2), y2]], b);
    }
    y = y2;
  }
  p.rect(e.x0, HORIZON, e.x1 - e.x0, 14, 'rgba(0,0,0,0.16)');
}
export function rug(p: Pen, x: number, y: number, rx: number, ry: number, colour: string, trim: string): void {
  p.ell(x, y + 4, rx, ry, 'rgba(0,0,0,0.18)').ell(x, y, rx, ry, trim).ell(x, y, rx - 12, ry - 6, colour).ring(x, y, rx - 34, ry - 15, trim, 4);
}

/** The street going about its business: the city, the year, and whatever is driving past. */
export function windowOnStreet(p: Pen, e: Env, x: number, y: number, w: number, h: number, frame: string, night = false): void {
  const ctx = p.ctx;
  p.rect(x - 12, y - 12, w + 24, h + 24, shadeColor(frame, 0.7), 4).rect(x - 8, y - 8, w + 16, h + 16, frame, 3);
  ctx.save(); ctx.beginPath(); ctx.rect(p.X(x), p.Y(y), w * p.s, h * p.s); ctx.clip();
  p.rect(x, y, w, h, night ? '#1a2440' : '#bcd3dc');
  const far = night ? '#2a3555' : byCity(e.city, { london: '#a8806a', new_york: '#a08e86', berlin: '#a9aaa2' });
  for (let i = 0, bx = x - 10; bx < x + w; i++) {
    const bw = byCity(e.city, { london: 68, new_york: 52, berlin: 68 }); const bh = h * (byCity(e.city, { london: 0.6 + 0.08 * dab(i, 4), new_york: 0.55 + 0.4 * dab(i, 4), berlin: 0.6 + 0.08 * dab(i, 4) }));
    p.rect(bx, y + h * 0.86 - bh, bw - 4, bh, shadeColor(far, 0.92 + 0.16 * dab(i, 5)));
    if (byCity(e.city, { london: true, new_york: false, berlin: false })) p.rect(bx + 10, y + h * 0.86 - bh - 14, 9, 16, shadeColor(far, 0.8)).rect(bx + 36, y + h * 0.86 - bh - 14, 9, 16, shadeColor(far, 0.8));
    for (let r = 0; r < 5; r++) for (let c = 0; c < 2; c++) p.rect(bx + 10 + c * 26, y + h * 0.86 - bh + 10 + r * 26, 11, 14, dab(i * 9 + r * 3 + c, 6) < (night ? 0.5 : 0.12) ? '#ffdf8c' : night ? '#1a2440' : '#7f9aa6');
    bx += bw;
  }
  p.rect(x, y + h * 0.86, w, h * 0.14, night ? '#232a3a' : '#77756f');
  // Bus, cab or tram, and people walking by.
  const lap = ((e.t * 70 + x * 1.7) % (w + 420)) - 210; const ry = y + h * 0.93;
  if (byCity(e.city, { london: false, new_york: true, berlin: false })) p.rect(x + lap, ry - 26, 92, 20, '#f0b92f', 7).rect(x + lap + 20, ry - 42, 50, 20, '#f0b92f', 8).rect(x + lap + 25, ry - 38, 40, 12, '#5a6b74').ell(x + lap + 20, ry - 5, 9, 9, INK).ell(x + lap + 72, ry - 5, 9, 9, INK);
  else if (byCity(e.city, { london: false, new_york: false, berlin: true })) { p.rect(x + lap, ry - 66, 190, 56, '#f0c832', 8).rect(x + lap, ry - 30, 190, 8, '#c4453a'); for (let i = 0; i < 5; i++) p.rect(x + lap + 12 + i * 35, ry - 58, 27, 24, '#5a6b74', 3); } else {
    p.rect(x + lap, ry - 96, 150, 88, '#c42f28', 9); for (const r of [0, 1]) for (let i = 0; i < 4; i++) p.rect(x + lap + 10 + i * 34, ry - 88 + r * 40, 27, 20, '#54646c', 3);
    p.ell(x + lap + 32, ry - 6, 12, 12, INK).ell(x + lap + 118, ry - 6, 12, 12, INK);
  }
  for (let i = 0; i < 3; i++) {
    const speed = 26 + i * 11; const dir = i % 2 ? 1 : -1; const px = x + ((((dir * e.t * speed + i * 170 + x * 0.83) % (w + 60)) + w + 60) % (w + 60)) - 30; const step = Math.sin(e.t * 7 + i * 2) * 5;
    const c = ['#5b4a3c', '#7a3f55', '#3e5a52'][i]!;
    p.line([[px - step, y + h], [px, y + h - 24]], INK, 5).line([[px + step, y + h], [px, y + h - 24]], INK, 5).rect(px - 9, y + h - 54, 18, 34, night ? shadeColor(c, 0.6) : c, 7).ell(px, y + h - 62, 8, 9, night ? '#8a705c' : '#d9b091');
    if (e.year < 1965) p.ell(px, y + h - 68, 11, 3.5, INK).rect(px - 6, y + h - 76, 12, 8, INK, 2);
  }
  ctx.restore();
  p.poly([[x + w * 0.1, y], [x + w * 0.3, y], [x + w * 0.12, y + h], [x - w * 0.08, y + h]].map(([a, b]) => [Math.max(x, a!), b!] as const), 'rgba(255,255,255,0.12)');
  p.rect(x + w / 2 - 4, y, 8, h, frame);
}

/** The only clock there is: when both hands meet at the top, the doors close. */
export function wallClock(p: Pen, e: Env, x: number, y: number, r: number, rim: string): void {
  const f = Math.min(1, e.sim.ms / e.sim.durationMs); const late = e.sim.act === 3 && !e.ending;
  const shake = late ? Math.sin(e.t * 26) * 1.6 : 0;
  p.ell(x + shake, y + 4, r + 9, r + 9, 'rgba(0,0,0,0.25)').ell(x + shake, y, r + 8, r + 8, shadeColor(rim, 0.6)).ell(x + shake, y, r + 5, r + 5, rim).ell(x + shake, y, r, r, late ? '#fff0d8' : '#fbf8ee');
  // The time still left is shaded, so it reads at a glance.
  const c = p.ctx;
  c.fillStyle = late ? 'rgba(210,60,40,0.4)' : 'rgba(90,140,170,0.32)'; c.beginPath(); c.moveTo(p.X(x + shake), p.Y(y)); c.arc(p.X(x + shake), p.Y(y), r * 0.92 * p.s, -Math.PI / 2 + f * Math.PI * 2, Math.PI * 1.5); c.closePath(); c.fill();
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; p.line([[x + shake + Math.sin(a) * r * 0.82, y - Math.cos(a) * r * 0.82], [x + shake + Math.sin(a) * r * 0.93, y - Math.cos(a) * r * 0.93]], INK, i % 3 ? 2 : 4); }
  const m = f * Math.PI * 2;
  p.line([[x + shake, y], [x + shake + Math.sin(m) * r * 0.74, y - Math.cos(m) * r * 0.74]], INK, 5).line([[x + shake, y], [x + shake - Math.sin(0.55 * (1 - f)) * r * 0.5, y - Math.cos(0.55 * (1 - f)) * r * 0.5]], INK, 7).ell(x + shake, y, 6, 6, '#c5352c');
}

/** Bulbs strung over the room: one lights for every thing handed over without a slip. */
export function streakLights(p: Pen, e: Env, y = 26): void {
  const n = 15; const streak = e.sim.tally.streak; const on = Math.min(n, streak); const gap = (e.x1 - e.x0) / n;
  const pts = Array.from({ length: n * 2 + 1 }, (_, i) => [e.x0 + (i * gap) / 2, e.y0 + y + (i % 2 ? 16 : 0)] as const);
  p.line(pts, '#2a2420', 3);
  const hues = ['#ffd45e', '#ff8a5c', '#7fd4ff', '#9be27a', '#ff9ac4'];
  for (let i = 0; i < n; i++) {
    const x = e.x0 + (i + 0.5) * gap; const by = e.y0 + y + 28; const lit = i < on; const hue = hues[i % 5]!;
    if (lit) { const pulse = 0.2 + 0.1 * Math.sin(e.t * (e.sim.act === 3 ? 12 : 5) + i); p.fade(pulse, () => p.ell(x, by + 4, 32, 32, hue)); }
    p.rect(x - 5, by - 14, 10, 10, '#2a2420', 2).ell(x, by + 3, 10, 13, lit ? hue : '#6d675d').ell(x - 3, by - 1, 3, 4, lit ? '#ffffff' : '#8d867a');
  }
}

export function counter(p: Pen, x: number, w: number, top: number, bottom: number, front: string, surface: string, panels: number): void {
  p.rect(x - 4, bottom - 6, w + 8, 12, 'rgba(0,0,0,0.22)', 6).rect(x, top, w, bottom - top, shadeColor(front, 0.62)).rect(x + 3, top + 3, w - 6, bottom - top - 6, front);
  const pw = (w - 20) / panels;
  for (let i = 0; i < panels; i++) p.rect(x + 14 + i * pw, top + 26, pw - 10, bottom - top - 40, shadeColor(front, 0.84), 4).rect(x + 18 + i * pw, top + 30, pw - 18, bottom - top - 48, shadeColor(front, 1.1), 3);
  p.rect(x - 14, top - 10, w + 28, 26, shadeColor(surface, 0.6), 6).rect(x - 12, top - 8, w + 24, 16, surface, 5).rect(x - 6, top - 6, w + 12, 4, 'rgba(255,255,255,0.35)', 2);
}
export function door(p: Pen, e: Env, x: number, colour: string, glass: string, open: number): void {
  const w = 128; const h = 262; const top = HORIZON - h;
  p.rect(x - w / 2 - 14, top - 14, w + 28, h + 14, shadeColor(colour, 0.6), 3).rect(x - w / 2, top, w, h, '#33404a');
  p.rect(x - w / 2 + 6, top + 6, w - 12, h * 0.6, '#c4d8dd').rect(x - w / 2 + 6, top + h * 0.62, w - 12, h * 0.38, '#8c8a82');
  const d = w * (1 - 0.72 * open);
  p.rect(x - w / 2, top, d, h, shadeColor(colour, 0.75)).rect(x - w / 2 + 4, top + 4, d - 8, h - 8, colour).rect(x - w / 2 + 14, top + 18, Math.max(4, d - 28), h * 0.46, glass, 3).rect(x - w / 2 + 14, top + h * 0.6, Math.max(4, d - 28), h * 0.3, shadeColor(colour, 0.85), 3).ell(x - w / 2 + d - 12, top + h * 0.56, 5, 5, '#e2c25a');
  const ring = Math.max(0, open - 0.1) * Math.sin(e.t * 40) * 0.4;
  p.turned(x + w / 2 - 8, top - 26, ring, (q) => { q.poly([[-13, 14], [-8, -8], [8, -8], [13, 14]], '#e2c25a').ell(0, 16, 4, 4, '#a07f22'); });
}
/** How far open a door is: somebody is going through it. */
export function doorway(e: Env, x: number, y: number): number {
  const all = [...e.sim.people.filter((q) => q.state !== 'resting'), ...e.sim.trouble.actors, e.sim.player];
  const near = all.reduce((m, q) => Math.min(m, Math.hypot(q.x - x, q.y - y)), 999);
  return e.ending ? 0 : Math.max(0, Math.min(1, (130 - near) / 70));
}
export function shelf(p: Pen, x: number, y: number, w: number, colour: string): void {
  p.rect(x, y + 12, w, 8, 'rgba(0,0,0,0.16)').rect(x, y, w, 13, shadeColor(colour, 0.65), 2).rect(x + 1, y + 1, w - 2, 9, colour, 2);
}
export function roundTable(p: Pen, x: number, y: number, top: string, leg: string, cloth = false): void {
  p.ell(x, y + 16, 62, 15, 'rgba(0,0,0,0.2)').rect(x - 6, y - 58, 12, 70, leg).ell(x, y + 12, 28, 8, leg);
  p.ell(x, y - 58, 72, 24, shadeColor(top, 0.6));
  if (cloth) p.poly([[x - 70, y - 60], [x + 70, y - 60], [x + 60, y - 22], [x + 30, y - 34], [x, y - 20], [x - 32, y - 34], [x - 60, y - 22]], shadeColor(top, 0.9));
  p.ell(x, y - 63, 72, 23, top).ell(x - 14, y - 67, 40, 9, 'rgba(255,255,255,0.22)');
}
export function chair(p: Pen, x: number, y: number, colour: string): void {
  p.line([[x - 26, y + 4], [x - 26, y - 120]], shadeColor(colour, 0.7), 8).line([[x + 24, y + 4], [x + 24, y - 120]], shadeColor(colour, 0.7), 8).rect(x - 30, y - 126, 58, 30, colour, 8).rect(x - 30, y - 84, 58, 14, colour, 5).ell(x, y - 48, 34, 12, shadeColor(colour, 0.85)).line([[x - 22, y - 46], [x - 26, y + 6]], colour, 8).line([[x + 22, y - 46], [x + 26, y + 6]], colour, 8);
}
export function steam(p: Pen, e: Env, x: number, y: number, strength: number, colour = '#ffffff', size = 1): void {
  for (let i = 0; i < 5; i++) { const k = (e.t * 0.7 + i / 5) % 1; p.fade((1 - k) * 0.5 * strength, () => p.ell(x + Math.sin(e.t * 2 + i * 2) * 9 * size, y - k * 70 * size, (6 + 16 * k) * size, (5 + 13 * k) * size, colour)); }
}
export function flames(p: Pen, e: Env, x: number, y: number, w: number, n: number, height: number): void {
  for (let i = 0; i < n; i++) { const fx = x - w / 2 + (w * (i + 0.5)) / n; const h = height * (0.7 + 0.4 * Math.sin(e.t * 14 + i * 2.4)); p.blob([[fx - 9, y], [fx - 6, y - h * 0.6], [fx + 1, y - h * 1.4], [fx + 7, y - h * 0.5], [fx + 9, y]], '#f28a2c').blob([[fx - 5, y], [fx - 3, y - h * 0.4], [fx + 1, y - h * 0.8], [fx + 5, y]], '#ffe07a'); }
}
export function poster(p: Pen, x: number, y: number, w: number, h: number, bg: string, art: (q: Pen) => void): void {
  p.rect(x + 3, y + 4, w, h, 'rgba(0,0,0,0.2)').rect(x, y, w, h, '#f4eedc').rect(x + 5, y + 5, w - 10, h - 10, bg);
  art(p.at(x + w / 2, y + h / 2, w));
}
export const blend = mixColor;
