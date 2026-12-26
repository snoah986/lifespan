/** Little pictures, for everything people talk about so that nobody has to write it down. */
import { drawKeyCap } from '../kit/hud';
import type { Cue } from './core';
import { INK, type Ctx } from './pen';
import { badge, beckon } from './stage';

export type Icon = 'house' | 'cross' | 'bus' | 'coin' | 'book' | 'tree' | 'lamp' | 'fish' | 'dog' | 'cake' | 'train' | 'hat' | 'heart' | 'laugh' | 'talk' | 'palm' | 'flick' | 'boot';
export function icon(c: Ctx, k: Icon, x: number, y: number, r: number): void {
  c.save(); c.translate(x, y); c.scale(r, r); c.lineWidth = 0.1; c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK;
  const f = (col: string, line = true): void => { c.fillStyle = col; c.fill(); if (line) c.stroke(); }; const box = (a: number, b: number, w: number, h: number, col: string, line = true): void => { c.beginPath(); c.rect(a, b, w, h); f(col, line); }; const disc = (a: number, b: number, q: number, col: string, line = true): void => { c.beginPath(); c.arc(a, b, q, 0, Math.PI * 2); f(col, line); }; const poly = (p: readonly number[], col: string): void => { c.beginPath(); c.moveTo(p[0]!, p[1]!); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.closePath(); f(col); };
  switch (k) {
    case 'house': box(-0.6, -0.1, 1.2, 0.8, '#f0dfb8'); poly([-0.85, -0.05, 0, -0.8, 0.85, -0.05], '#c8453a'); box(-0.16, 0.2, 0.32, 0.5, '#6a4428'); break;
    case 'cross': box(-0.7, -0.7, 1.4, 1.4, '#fffaf0'); box(-0.18, -0.5, 0.36, 1, '#d23a34', false); box(-0.5, -0.18, 1, 0.36, '#d23a34', false); break;
    case 'bus': box(-0.85, -0.55, 1.7, 1, '#d23a34'); for (const q of [-0.65, -0.2, 0.25]) box(q, -0.36, 0.36, 0.34, '#cfe6ee'); disc(-0.45, 0.5, 0.2, '#2a2422'); disc(0.45, 0.5, 0.2, '#2a2422'); break;
    case 'coin': disc(0, 0, 0.72, '#e8b93c'); disc(0, 0, 0.46, '#f7d873'); box(-0.07, -0.3, 0.14, 0.6, '#8a6418', false); break;
    case 'book': poly([-0.85, -0.5, 0, -0.35, 0, 0.6, -0.85, 0.45], '#f7efda'); poly([0.85, -0.5, 0, -0.35, 0, 0.6, 0.85, 0.45], '#f7efda'); break;
    case 'tree': box(-0.12, 0.1, 0.24, 0.65, '#7a5230'); disc(0, -0.25, 0.55, '#5f9a4a'); break;
    case 'lamp': disc(0, -0.2, 0.5, '#ffdf70'); box(-0.2, 0.28, 0.4, 0.36, '#9aa0a4'); break;
    case 'fish': c.beginPath(); c.ellipse(-0.1, 0, 0.62, 0.36, 0, 0, 7); f('#6fb0c8'); poly([0.42, 0, 0.88, -0.36, 0.88, 0.36], '#6fb0c8'); disc(-0.42, -0.07, 0.07, INK, false); break;
    case 'dog': disc(0, 0, 0.55, '#c98f52'); poly([-0.5, -0.4, -0.85, 0.2, -0.42, 0.1], '#8a5a30'); poly([0.5, -0.4, 0.85, 0.2, 0.42, 0.1], '#8a5a30'); disc(-0.2, -0.08, 0.08, INK, false); disc(0.2, -0.08, 0.08, INK, false); disc(0, 0.2, 0.14, INK, false); break;
    case 'cake': box(-0.7, 0, 1.4, 0.62, '#e8a0b0'); box(-0.7, -0.22, 1.4, 0.3, '#fff4e4'); box(-0.06, -0.6, 0.12, 0.38, '#f2c238'); disc(0, -0.7, 0.1, '#ff8a3a', false); break;
    case 'train': box(-0.8, -0.3, 1.2, 0.7, '#3f7a5a'); box(0.2, -0.7, 0.55, 1.1, '#3f7a5a'); box(-0.62, -0.62, 0.2, 0.34, '#2a2422'); for (const q of [-0.5, 0, 0.5]) disc(q, 0.5, 0.19, '#2a2422'); break;
    case 'hat': c.beginPath(); c.ellipse(0, 0.35, 0.9, 0.2, 0, 0, 7); f('#4a3a34'); box(-0.48, -0.5, 0.96, 0.8, '#4a3a34'); box(-0.48, 0.08, 0.96, 0.18, '#c8453a', false); break;
    case 'heart': c.beginPath(); c.moveTo(0, 0.7); c.bezierCurveTo(-1.2, -0.1, -0.6, -0.9, 0, -0.3); c.bezierCurveTo(0.6, -0.9, 1.2, -0.1, 0, 0.7); f('#e0455a'); break;
    case 'laugh': disc(0, 0, 0.8, '#ffd45e'); c.lineWidth = 0.13; c.beginPath(); c.arc(-0.32, -0.12, 0.18, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(0.32, -0.12, 0.18, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(0, 0.12, 0.44, 0, Math.PI); c.closePath(); f('#6a2320'); break;
    case 'talk': c.beginPath(); c.ellipse(0, -0.1, 0.85, 0.6, 0, 0, 7); f('#fffaf0'); poly([-0.35, 0.4, -0.6, 0.85, 0.02, 0.48], '#fffaf0'); for (const q of [-0.4, 0, 0.4]) disc(q, -0.1, 0.11, INK, false); break;
    case 'palm': for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(-0.33 + i * 0.22, -0.42 + Math.abs(i - 1.5) * 0.08, 0.12, 0.42, (i - 1.5) * 0.08, 0, 7); f('#f0c8a0'); } c.beginPath(); c.ellipse(0, 0.25, 0.48, 0.5, 0, 0, 7); f('#f0c8a0'); break;
    case 'flick': c.lineWidth = 0.2; c.beginPath(); c.moveTo(-0.7, 0.4); c.quadraticCurveTo(0, -0.7, 0.7, 0.1); c.stroke(); poly([0.95, 0.45, 0.3, 0.2, 0.85, -0.25], '#fffaf0'); break;
    case 'boot': poly([-0.5, -0.7, 0.05, -0.7, 0.1, 0, 0.8, 0.2, 0.8, 0.55, -0.5, 0.55], '#2f2a2c'); break;
  }
  c.restore();
}
/** What an ask looks like: a picture, a rim that lights, and the button if you have forgotten it. */
export function ask(c: Ctx, cue: Cue, ms: number, t: number, x: number, y: number, r: number, k: Icon, key: string, fill = '#fff3d6'): void {
  beckon(c, x, y, r, cue, ms, t, (a, b, q, hot) => { badge(c, a, b, q, fill, hot); icon(c, k, a, b, q * 0.62); if (key && ms > 6200) drawKeyCap(c, key, a - (key.length * 5.6 + 9), b + q + 7, 24); });
}
/** What a promise looks like, painted on a card by somebody's children. */
export function plankIcon(word: string, slot: number): Icon {
  const w = word.toLowerCase(); if (/hous|home|rent/.test(w)) return 'house'; if (/health|clinic|hosp|nhs|care/.test(w)) return 'cross'; if (/transp|bus|train|rail|road|transit/.test(w)) return 'bus'; if (/school|educ|book|librar/.test(w)) return 'book'; if (/green|climate|park|environ/.test(w)) return 'tree'; if (/tax|econom|job|work|wage|licen|fund|cut/.test(w)) return 'coin'; if (/crime|safe|police|street|light/.test(w)) return 'lamp'; return (['house', 'cross', 'bus'] as const)[slot % 3]!;
}
