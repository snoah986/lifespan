/** Five kinds of room, each in its own city and decade. Painted back to front; people are added by scene.ts. */
import { shadeColor, mixColor } from '../kit';
import type { City } from '../../world/historyTypes';
import { byCity } from '../../world/countries';
import { INK, Pen, dab } from './pen';
import { hasJury } from './skins';

export interface Room { readonly year: number; readonly city: City; readonly t: number; readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; /** 0 to 1: how far through the day it is. */ readonly day: number }
export interface Wood { readonly wall: string; readonly wood: string; readonly dark: string; readonly light: string; readonly cloth: string; readonly gold: string }
export function woodOf(r: Room): Wood {
  const modern = r.year >= 1972;
  return byCity(r.city, {
    london: modern ? { wall: '#d8cdb4', wood: '#a8733f', dark: '#7a4f29', light: '#c08c54', cloth: '#2f5a4a', gold: '#d6ae4a' } : { wall: '#a99b7e', wood: '#6d4226', dark: '#472817', light: '#8a5834', cloth: '#1f4638', gold: '#d6ae4a' },
    new_york: modern ? { wall: '#cfc9bd', wood: '#8f5a34', dark: '#623b20', light: '#ad7547', cloth: '#6c2f2c', gold: '#d9b352' } : { wall: '#b9c0b2', wood: '#7b4628', dark: '#522d18', light: '#9a6038', cloth: '#5d2a26', gold: '#d9b352' },
    berlin: modern ? { wall: '#e2dfd4', wood: '#c69a63', dark: '#93703f', light: '#dcb680', cloth: '#4a5866', gold: '#b9b4a4' } : { wall: '#c5c1af', wood: '#94683c', dark: '#684624', light: '#b38450', cloth: '#4d4a44', gold: '#b9b4a4' },
  });
}
const panels = (p: Pen, x: number, y: number, w: number, h: number, n: number, c: string): void => { p.rect(x, y, w, h, c, 0, INK, 5); const d = w / n; for (let i = 0; i < n; i++) p.rect(x + i * d + 12, y + 14, d - 24, h - 28, shadeColor(c, 0.88), 3, shadeColor(c, 0.62), 3).rect(x + i * d + 22, y + 24, d - 44, h - 48, shadeColor(c, 1.08), 3); };

/** What is outside, which is how you know where you are. */
export function skyline(p: Pen, r: Room, x: number, y: number, w: number, h: number): void {
  p.inside(x, y, w, h, () => {
    p.rect(x, y, w, h, byCity(r.city, { london: '#b8c4c8', new_york: '#a9cfe2', berlin: '#bcc9d3' }));
    const drift = (r.t * 5) % (w + 160); p.ell(x + drift - 80, y + h * 0.2, 46, 14, '#eef2f2').ell(x + drift - 50, y + h * 0.17, 34, 16, '#eef2f2');
    byCity(r.city, {
      london: () => { for (let i = 0; i * 64 < w + 60; i++) { const bx = x + i * 64 - 14; const by = y + h * (0.55 + dab(i, 3) * 0.14); p.rect(bx, by, 60, h, '#8d5b48', 0, '#5a3a2e', 3).rect(bx + 6, by - 16, 12, 18, '#74483a').rect(bx + 24, by - 12, 10, 14, '#74483a').rect(bx + 12, by + 18, 12, 18, '#e8dfae').rect(bx + 36, by + 18, 12, 18, '#5f6b70'); } p.ell(x + w * 0.72, y + h * 0.5, 26, 26, '#a9b2b3', '#7f8a8c', 3).rect(x + w * 0.72 - 32, y + h * 0.5, 64, 60, '#a9b2b3', 0, '#7f8a8c', 3).rect(x + w * 0.72 - 3, y + h * 0.5 - 44, 6, 22, '#c9b46a'); },
      new_york: () => { for (let i = 0; i * 46 < w + 40; i++) { const bx = x + i * 46 - 10; const by = y + h * (0.12 + dab(i, 4) * 0.5); p.rect(bx, by, 42, h, ['#9a7a68', '#7d8794', '#b39a80'][i % 3], 0, '#4a423d', 3); for (let k = 0; k < 7; k++) for (let j = 0; j < 3; j++) p.rect(bx + 6 + j * 12, by + 12 + k * 20, 6, 10, dab(i * 9 + k, j) < 0.4 ? '#f1dd98' : '#56606a'); if (i % 3 === 1) p.rect(bx + 10, by - 24, 20, 16, '#7a5232', 0, '#4a423d', 3).poly([[bx + 7, by - 24], [bx + 20, by - 36], [bx + 33, by - 24]], '#5a3a22').line([[bx + 13, by - 8], [bx + 13, by]], '#4a423d', 3).line([[bx + 27, by - 8], [bx + 27, by]], '#4a423d', 3); } },
      berlin: () => { for (let i = 0; i * 74 < w + 60; i++) { const bx = x + i * 74 - 20; const by = y + h * 0.5; p.rect(bx, by, 72, h, ['#d8c9a0', '#c9b7a8', '#b8c0ac'][i % 3], 0, '#6b6255', 3).poly([[bx - 2, by], [bx + 10, by - 26], [bx + 62, by - 26], [bx + 74, by]], '#96523c', '#6b6255', 3); for (let j = 0; j < 3; j++) p.rect(bx + 9 + j * 20, by + 14, 12, 24, '#5e6b74'); } if (r.year >= 1969) { const tx = x + w * 0.62; p.rect(tx - 3, y + h * 0.1, 6, h * 0.5, '#9aa3a8').ell(tx, y + h * 0.27, 14, 14, '#c3ccd0', '#7f8a8c', 3).rect(tx - 1.5, y + h * 0.02, 3, 30, '#c0564a'); } else p.poly([[x + w * 0.6, y + h * 0.5], [x + w * 0.64, y + h * 0.12], [x + w * 0.68, y + h * 0.5]], '#7d8f86', '#6b6255', 3); },
    })();
  });
}
function windowAt(p: Pen, r: Room, x: number, y: number, w: number, h: number, frame: string, arched = false): void {
  p.rect(x - 9, y - 9, w + 18, h + 18, frame, 4, INK, 5); skyline(p, r, x, y, w, h);
  p.rect(x + w / 2 - 4, y, 8, h, frame).rect(x, y + h * 0.42, w, 8, frame); if (arched) p.path([x - 9, y + 4], [[x - 9, y - w * 0.52, x + w / 2, y - w * 0.52], [x + w + 9, y - w * 0.52, x + w + 9, y + 4]], frame, INK, 5).ell(x + w / 2, y - 2, w * 0.36, w * 0.32, '#dfe9ea', INK, 3).rect(x, y - 4, w, 8, frame);
}
const wallClock = (p: Pen, r: Room, x: number, y: number, s: number): void => { const a = Math.PI * 2; p.ell(x, y, s, s, '#4a3423', INK, 4).ell(x, y, s * 0.82, s * 0.82, '#fbf7e8'); for (let i = 0; i < 12; i++) p.line([[x + Math.sin((i / 12) * a) * s * 0.64, y - Math.cos((i / 12) * a) * s * 0.64], [x + Math.sin((i / 12) * a) * s * 0.76, y - Math.cos((i / 12) * a) * s * 0.76]], INK, 2); const h = 10.5 + r.day * 5.7; p.line([[x, y], [x + Math.sin((h / 12) * a) * s * 0.42, y - Math.cos((h / 12) * a) * s * 0.42]], INK, 4).line([[x, y], [x + Math.sin(h * a) * s * 0.62, y - Math.cos(h * a) * s * 0.62]], INK, 2.5); };
/** The badge above the bench. */
function arms(p: Pen, r: Room, x: number, y: number, s: number): void {
  const q = p.at(x, y, s);
  byCity(r.city, {
    london: () => {
      for (const d of [-1, 1] as const) q.path([d * 0.3, 0.32], [[d * 0.42, 0.0], [d * 0.36, -0.22, d * 0.56, -0.3], [d * 0.72, -0.24, d * 0.62, -0.08], [d * 0.7, 0.1], [d * 0.6, 0.34]], d < 0 ? '#d6a53a' : '#efece0', INK, 0.03).ell(d * 0.6, -0.26, 0.1, 0.1, d < 0 ? '#e6bd52' : '#fbf9f2', INK, 0.026); q.line([[0.64, -0.34], [0.74, -0.52]], '#d9c06a', 0.03);
      q.path([-0.28, -0.22], [[0.28, -0.22], [0.28, 0.16, 0, 0.36], [-0.28, 0.16, -0.28, -0.22]], '#b3342a', INK, 0.035).rect(0, -0.2, 0.26, 0.24, '#2f5aa0').rect(-0.26, 0.04, 0.26, 0.14, '#2f5aa0'); for (const [a, b] of [[-0.14, -0.1], [0.13, 0.12]] as const) q.ell(a, b, 0.06, 0.04, '#e6bd52').ell(a, b + 0.05, 0.06, 0.02, '#e6bd52');
      q.path([-0.2, -0.24], [[-0.24, -0.42], [-0.1, -0.34], [0, -0.5], [0.1, -0.34], [0.24, -0.42], [0.2, -0.24]], '#e6bd52', INK, 0.03).path([-0.62, 0.38], [[0, 0.52, 0.62, 0.38], [0.6, 0.5], [0, 0.64, -0.6, 0.5]], '#efe6c8', INK, 0.026);
    },
    new_york: () => { q.ell(0, 0, 0.5, 0.5, '#d6ae4a', INK, 0.035).ell(0, 0, 0.42, 0.42, '#27406b', INK, 0.02); for (let i = 0; i < 13; i++) q.ell(Math.sin(i * 0.483) * 0.35, -Math.cos(i * 0.483) * 0.35, 0.022, 0.022, '#fff'); q.path([0, 0.24], [[-0.4, 0.02, -0.26, -0.18], [-0.1, -0.06, -0.06, 0], [-0.05, -0.18, 0, -0.18], [0.05, -0.18, 0.06, 0], [0.1, -0.06, 0.26, -0.18], [0.4, 0.02, 0, 0.24]], '#8a5a33', INK, 0.02).ell(0, -0.16, 0.05, 0.05, '#fff', INK, 0.014).rect(-0.08, 0.0, 0.16, 0.16, '#fff', 0.02, INK, 0.014); for (let i = 0; i < 3; i++) q.rect(-0.07 + i * 0.05, 0.05, 0.022, 0.1, '#b3342a'); },
    berlin: () => { const c = r.year < 1972 ? '#4a463f' : '#75787a'; q.path([0, 0.46], [[-0.1, 0.3], [-0.2, 0.44], [-0.16, 0.2], [-0.5, 0.26], [-0.34, 0.12], [-0.58, 0.06], [-0.38, -0.04], [-0.56, -0.18], [-0.3, -0.2], [-0.14, -0.1], [-0.1, -0.28], [0, -0.42, 0.12, -0.3], [0.24, -0.26], [0.1, -0.2], [0.14, -0.1], [0.3, -0.2], [0.56, -0.18], [0.38, -0.04], [0.58, 0.06], [0.34, 0.12], [0.5, 0.26], [0.16, 0.2], [0.2, 0.44], [0.1, 0.3]], c, INK, 0.03).ell(0.02, -0.29, 0.02, 0.02, '#fff'); },
  })();
}
export function flag(p: Pen, r: Room, x: number, y: number, h: number, wave: number): void {
  p.line([[x, y], [x, y - h]], INK, 9).line([[x, y], [x, y - h]], '#c9a04a', 5).ell(x, y - h, 8, 8, '#e6bd52', INK, 3).ell(x, y, 24, 7, '#5a3a22', INK, 3);
  const f = (d: number): number => Math.sin(wave + d) * 5; const w = h * 0.4; const top = y - h + 12; const H = h * 0.62;
  p.within([x, top], [[x + w * 0.6, top + f(0), x + w, top + H * 0.3], [x + w * 0.8, top + H * 0.7, x + w * 0.66 + f(1), top + H], [x + w * 0.3, top + H * 0.94, x, top + H * 0.9]], () => {
    byCity(r.city, {
      london: () => { p.rect(x, top - 10, w * 1.2, H * 1.2, '#27406b').line([[x - 10, top], [x + w * 1.1, top + H]], '#fff', 16).line([[x + w * 1.1, top], [x - 10, top + H]], '#fff', 16).rect(x, top + H * 0.38, w * 1.2, 26, '#fff').rect(x + w * 0.38, top - 10, 26, H * 1.2, '#fff').rect(x, top + H * 0.38 + 6, w * 1.2, 14, '#b3342a').rect(x + w * 0.38 + 6, top - 10, 14, H * 1.2, '#b3342a'); },
      new_york: () => { p.rect(x, top - 10, w * 1.2, H * 1.2, '#f4f0e6'); for (let i = 0; i < 7; i++) p.poly([[x, top + (i * H) / 7], [x + w * 1.1, top + (i * H) / 7 + 14], [x + w * 1.1, top + ((i + 0.5) * H) / 7 + 14], [x, top + ((i + 0.5) * H) / 7]], '#b3342a'); p.rect(x, top - 10, w * 0.56, H * 0.5, '#27406b'); for (let i = 0; i < 9; i++) p.ell(x + 10 + (i % 3) * w * 0.17, top + 12 + Math.floor(i / 3) * 20, 3.4, 3.4, '#fff'); },
      berlin: () => { p.rect(x, top - 10, w * 1.2, H * 0.4 + 10, '#262626').rect(x, top + H * 0.33, w * 1.2, H * 0.34, '#c0392b').rect(x, top + H * 0.66, w * 1.2, H * 0.4, '#e6b83a'); },
    })();
  });
  p.path([x, top], [[x + w * 0.6, top + f(0), x + w, top + H * 0.3], [x + w * 0.8, top + H * 0.7, x + w * 0.66 + f(1), top + H], [x + w * 0.3, top + H * 0.94, x, top + H * 0.9], [x, top]], undefined, INK, 4);
}

function floor(p: Pen, r: Room, y: number, c: string): void { p.rect(r.x0, y, r.x1 - r.x0, r.y1 - y, c, 0, INK, 5); for (let i = -9; i <= 9; i++) p.line([[800 + i * 120, y + 4], [800 + i * 250, r.y1]], shadeColor(c, 0.88), 4); }
/** A criminal court, seen from counsel's table. */
export function crownRoom(p: Pen, r: Room): void {
  const w = woodOf(r); const { x0, x1, y0 } = r; const old = r.year < 1972;
  p.rect(x0, y0, x1 - x0, 700 - y0, w.wall); for (let i = 0; i < 12; i++) p.rect(x0 + i * 160, y0, 5, 240 - y0, shadeColor(w.wall, 0.93));
  byCity(r.city, {
    london: () => { windowAt(p, r, 130, 34, 190, 150, old ? '#8a7a5c' : '#efe9da', old); windowAt(p, r, 1280, 34, 190, 150, old ? '#8a7a5c' : '#efe9da', old); },
    new_york: () => { for (const x of [40, 400, 1160, 1520]) { p.rect(x, y0, 54, 260 - y0, '#e4dfd2', 0, INK, 4).rect(x + 12, y0, 6, 250 - y0, '#cbc5b5').rect(x + 32, y0, 6, 250 - y0, '#cbc5b5').rect(x - 8, 18, 70, 22, '#efeadd', 2, INK, 4); } windowAt(p, r, 150, 40, 200, 150, '#efeadd'); windowAt(p, r, 1260, 40, 210, 150, '#efeadd'); },
    berlin: () => { for (const x of [60, 290, 1160, 1390]) windowAt(p, r, x, 24, 150, 178, '#f4f1e6'); },
  })();
  panels(p, x0, 232, x1 - x0, 250, 14, w.wood); floor(p, r, 482, byCity(r.city, { london: old ? '#6f5a44' : '#4e6a5c', new_york: old ? '#8d8270' : '#6d5a5a', berlin: old ? '#8a7558' : '#8d9298' }));
  // The bench
  if (hasJury(r.city)) { p.rect(800 - 150, 10, 300, 232, w.dark, 6, INK, 5).rect(800 - 132, 26, 264, 216, w.cloth, 3); p.path([800 - 170, 14], [[800, -44, 800 + 170, 14], [800 + 158, 30], [800, -20, 800 - 158, 30]], w.light, INK, 5); arms(p, r, 800, 62, 92); }
  else arms(p, r, 800, 58, 110);
  byCity(r.city, { london: () => {}, new_york: () => { flag(p, r, 590, 268, 236, r.t * 1.3); flag(p, r, 958, 268, 236, r.t * 1.3 + 2); }, berlin: () => { flag(p, r, 1130, 300, 220, r.t * 1.1); } })();
  wallClock(p, r, hasJury(r.city) ? 520 : 430, 122, 38);
  // Under every window a radiator nobody can turn down, and over it all the lights.
  if (!old) for (const x of [380, 1090]) { p.rect(x, y0 + 4, 180, 12, '#fffdf0', 3, INK, 3); p.fade(0.12, () => { p.poly([[x, y0 + 16], [x + 180, y0 + 16], [x + 330, 420], [x - 150, 420]], '#fffbe0'); }); }
  else for (const x of [560, 1040]) p.line([[x, y0], [x, 18]], INK, 4).path([x - 30, 34], [[x, -2, x + 30, 34]], '#2f6b52', INK, 4).ell(x, 36, 12, 8, '#ffe9a6');
}
/** The judge's desk goes in front of the judge. */
export function benchFront(p: Pen, r: Room): void {
  const w = woodOf(r); const half = hasJury(r.city) ? 200 : 390; const y = 262;
  p.rect(800 - half - 14, y, half * 2 + 28, 20, w.light, 4, INK, 5); panels(p, 800 - half, y + 20, half * 2, 96, hasJury(r.city) ? 3 : 6, w.dark);
  if (r.year > 1995) p.rect(800 + half * 0.5, y - 44, 62, 40, '#25282c', 3, INK, 4).rect(800 + half * 0.5 + 5, y - 39, 52, 30, '#7fa6bd').rect(800 + half * 0.5 + 26, y - 6, 10, 8, '#25282c'); else p.rect(800 + half * 0.55, y - 22, 46, 22, '#7a2f38', 2, INK, 4).rect(800 + half * 0.55 + 4, y - 32, 40, 12, '#3d5f7a', 2, INK, 3);
  p.path([800 - half * 0.78, y], [[800 - half * 0.78 - 4, y - 26], [800 - half * 0.78 + 24, y - 26], [800 - half * 0.78 + 20, y]], 'rgba(200,228,236,0.85)', INK, 3);
}
/** The rail and front of a box: witness, dock or jury. */
export function boxFront(p: Pen, r: Room, x: number, y: number, w: number, h: number, n: number): void {
  const c = woodOf(r); panels(p, x, y + 16, w, h, n, c.wood); p.rect(x - 12, y, w + 24, 22, c.light, 6, INK, 5);
}
export function table(p: Pen, r: Room, y: number, plain?: string): void {
  const c = woodOf(r); const top = plain ?? c.wood;
  p.rect(r.x0, y, r.x1 - r.x0, r.y1 - y, top, 0, INK, 6).rect(r.x0, y, r.x1 - r.x0, 12, shadeColor(top, 1.25)); for (let i = 0; i < 7; i++) p.line([[r.x0 + 60 + i * 260, y + 40 + (i % 3) * 32], [r.x0 + 230 + i * 260, y + 44 + (i % 3) * 32]], shadeColor(top, 0.88), 4);
  if (!plain) p.rect(330, y + 24, 940, r.y1 - y, c.cloth, 10, shadeColor(c.gold, 0.9), 4);
}

/** Room 4B, second floor, ask at the desk. */
export function tribunalRoom(p: Pen, r: Room): void {
  const { x0, x1, y0 } = r; const wall = r.year < 1975 ? '#c9c39c' : r.year < 1995 ? '#dcc9a8' : '#e4dfd0';
  p.rect(x0, y0, x1 - x0, 760 - y0, wall).rect(x0, 330, x1 - x0, 12, shadeColor(wall, 0.8)).rect(x0, 342, x1 - x0, 420, shadeColor(wall, 0.9)); floor(p, r, 640, r.year < 1985 ? '#8a7558' : '#7a8a94');
  // A long window with blinds, one slat of which has given up.
  windowAt(p, r, 60, 40, 330, 190, '#efe9da'); for (let i = 0; i < 9; i++) p.poly([[58, 40 + i * 21], [392, 40 + i * 21 + (i === 5 ? 16 : 0)], [392, 47 + i * 21 + (i === 5 ? 16 : 0)], [58, 47 + i * 21]], '#f5efdf', '#b5ab92', 2);
  for (let i = 0; i < 11; i++) p.rect(70 + i * 29, 262, 24, 74, '#e9e4d6', 8, INK, 3); p.rect(62, 256, 326, 10, '#f5f1e6', 4, INK, 3);
  p.rect(1310, 40, 210, 150, '#7f9c86', 0, '#8a5a33', 10).rect(1310, 40, 210, 150, undefined, 0, INK, 3); for (let i = 0; i < 7; i++) p.turned(1345 + (i % 4) * 46, 78 + Math.floor(i / 4) * 66, (dab(i, 9) - 0.5) * 0.3, (q) => { q.rect(-17, -23, 34, 46, ['#fbf7ea', '#f2d98a', '#e9b9a4', '#cfe0ea'][i % 4]!, 0, INK, 2).line([[-10, -8], [10, -8]], '#8b8372', 2).line([[-10, 2], [8, 2]], '#8b8372', 2).ell(0, -19, 4, 4, '#c0392b'); });
  arms(p, r, 865, 66, 84); wallClock(p, r, 560, 78, 34); flag(p, r, 1236, 336, 230, r.t * 0.6);
  const flick = Math.sin(r.t * 31) > 0.93 ? 0.5 : 1; p.rect(560, y0 + 2, 620, 14, mixColor('#b9b7a8', '#fffef0', flick), 4, INK, 3); p.fade(0.1 * flick, () => { p.poly([[560, y0 + 16], [1180, y0 + 16], [1400, 600], [340, 600]], '#fffbe0'); });
}
export function panelTable(p: Pen, r: Room): void {
  p.rect(540, 294, 650, 22, '#c39a66', 4, INK, 5).rect(556, 316, 618, 96, '#8a6540', 0, INK, 5); for (let i = 0; i < 3; i++) p.rect(590 + i * 205, 336, 130, 32, '#f6f1e2', 2, INK, 3).line([[606 + i * 205, 352], [700 + i * 205, 352]], '#6b6355', 4);
  // Biscuits, which are the real business of the day.
  p.ell(765, 290, 40, 9, '#f5f1e6', INK, 3); for (let i = 0; i < 4; i++) p.ell(745 + i * 13, 284 - (i % 2) * 4, 9, 6, '#d3a15c', INK, 2); p.path([955, 292], [[952, 262], [984, 262], [981, 292]], 'rgba(200,228,236,0.85)', INK, 3); if (r.year > 1998) p.rect(1100, 262, 58, 32, '#25282c', 3, INK, 4);
}

/** A room inside a prison that is trying to look like a room outside one. */
export function prisonRoom(p: Pen, r: Room): void {
  const { x0, x1, y0 } = r; const low = byCity(r.city, { london: '#7f9a8c', new_york: '#8a94a8', berlin: '#a39a7c' }); const high = '#dcdccb';
  p.rect(x0, y0, x1 - x0, 330 - y0, high).rect(x0, 330, x1 - x0, 420, low).rect(x0, 324, x1 - x0, 12, shadeColor(low, 0.65));
  for (let row = 0; row < 15; row++) for (let i = 0; i < 24; i++) if (dab(row * 31 + i, 2) < 0.42) p.rect(x0 + i * 80 + (row % 2) * 40, y0 + 8 + row * 50, 70, 40, undefined, 0, shadeColor(row * 50 + y0 > 300 ? low : high, 0.93), 3);
  floor(p, r, 700, '#8b867a');
  // One window, high up, with bars and weather in it.
  p.rect(684, 14, 232, 116, '#5d6660', 3, INK, 5); skyline(p, r, 694, 24, 212, 96); for (let i = 0; i < 6; i++) p.rect(716 + i * 34, 20, 9, 104, '#3d4441', 0, INK, 2); p.fade(0.13, () => { p.poly([[694, 120], [906, 120], [1250, 760], [820, 760]], '#fff6d0'); });
  // The door, which matters.
  p.rect(1376, 96, 176, 420, '#4d5a5e', 4, INK, 6).rect(1392, 112, 144, 388, '#647479', 2, INK, 3).rect(1434, 160, 60, 40, '#20272a', 2, INK, 4).rect(1510, 300, 22, 60, '#d9ab3f', 3, INK, 4); for (let i = 0; i < 8; i++) for (const x of [1400, 1528]) p.ell(x, 126 + i * 51, 4, 4, '#39454a');
  p.rect(60, 84, 170, 130, '#fbf7ea', 0, INK, 4); wallClock(p, r, 330, 132, 36);
  // Before there were telephones to forbid there were rules, which were longer.
  if (r.year >= 1998) p.rect(134, 122, 22, 38, '#33302a', 3).ell(145, 140, 34, 34, undefined, '#c0392b', 9).line([[122, 164], [168, 116]], '#c0392b', 9); else for (let i = 0; i < 8; i++) p.line([[76, 104 + i * 13], [i ? 212 - (i % 3) * 22 : 180, 104 + i * 13]], i ? '#9a9284' : '#33302a', i ? 3 : 7);
  p.line([[1240, y0], [1240, 26]], INK, 4).path([1204, 44], [[1240, 6, 1276, 44]], '#8b9196', INK, 4).ell(1240, 46, 14, 8, '#fff2b8');
}
export function boardTable(p: Pen, r: Room, lofty: boolean): void {
  const w = woodOf(r);
  if (lofty) { p.rect(150, 396, 1300, 24, w.light, 4, INK, 5); panels(p, 170, 420, 1260, 130, 9, w.dark); return; }
  p.rect(190, 424, 1220, 24, '#b08a58', 4, INK, 5).rect(214, 448, 1172, 112, '#7d5c38', 0, INK, 5);
  for (const [x, n] of [[260, 4], [610, 2], [1330, 3]] as const) for (let i = 0; i < n; i++) p.rect(x - 34 + dab(x + i, 1) * 8, 412 - i * 11, 72, 12, ['#d6bd8a', '#b9c4a8', '#d9a58a'][i % 3], 2, INK, 3);
}
/** Appeal: the same argument as before, in a room with a higher ceiling. */
export function appealRoom(p: Pen, r: Room): void {
  const w = woodOf(r); const { x0, x1, y0 } = r; p.rect(x0, y0, x1 - x0, 760 - y0, shadeColor(w.wall, 0.94)); floor(p, r, 640, byCity(r.city, { london: '#7a3a34', new_york: '#5d6a7a', berlin: '#8a7558' }));
  // Law reports, floor to ceiling, none of them short.
  const cs = byCity(r.city, { london: ['#8a4a32', '#6e3626', '#a86a3c', '#5b4a34'], new_york: ['#b08a52', '#8f5a34', '#a33a2e', '#3f4d5c'], berlin: ['#9a9684', '#7a2f2a', '#5d6b74', '#b8ab8a'] });
  for (const [sx, n] of [[x0, Math.ceil((250 - x0) / 25)], [1350, Math.ceil((x1 - 1350) / 25)]] as const) for (let row = 0; row < 7; row++) { const y = y0 + 20 + row * 104; p.rect(sx, y, n * 25, 98, '#33200f', 0, INK, 4); for (let i = 0; i < n; i++) { const h = 72 + dab(row * 40 + i + sx, 3) * 18; p.rect(sx + i * 25 + 2, y + 94 - h, 22, h, cs[Math.floor(dab(row * 17 + i + sx, 5) * 4)]!, 1, INK, 2).rect(sx + i * 25 + 4, y + 104 - h, 18, 6, '#dcbf72'); } }
  for (const x of [262, 1290]) p.rect(x, y0, 48, 668 - y0, '#e6e0d0', 0, INK, 5).rect(x + 12, y0, 6, 668 - y0, '#cfc8b4').rect(x + 28, y0, 6, 668 - y0, '#cfc8b4');
  windowAt(p, r, 400, 96, 150, 210, '#efe9da', true); windowAt(p, r, 1050, 96, 150, 210, '#efe9da', true); panels(p, 310, 324, 980, 220, 10, w.wood); arms(p, r, 800, 78, 130);
  flag(p, r, 640, 330, 220, r.t * 0.8); p.line([[960, y0], [960, 40]], INK, 4).path([924, 58], [[960, 14, 996, 58]], '#2f6b52', INK, 4).ell(960, 60, 14, 8, '#ffe9a6');
}
