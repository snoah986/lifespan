/** Floors, walls and doors: painted once for the building, then copied. */
import { shadeColor as sh, withAlpha } from '../kit';
import { byCity } from '../../world/countries';
import { Pen, dab, type Ctx } from './pen';
import { within, type Box, type Door, type Floor, type FloorKind, type Plan } from './plan';
import type { Look } from './props';

/** How high the walls stand. */
export const RISE = 46;
const BASE: Readonly<Record<FloorKind, string>> = { boards: '#a3764a', tiles: '#d6cfba', carpet: '#8a5560', lino: '#b3a983', concrete: '#97978e', marble: '#d9d2c2', pavement: '#a8a59b', road: '#4c4d50', cobbles: '#7f7a70', grass: '#5f8f4c', gravel: '#a39a86', water: '#2f5566', cell: '#8f948c' };

export function paintFloor(ctx: Ctx, kind: FloorKind, b: Box, tone?: string): void {
  const g = new Pen(ctx); const { x, y, w, h } = b; const c = tone && kind !== 'boards' ? tone : BASE[kind]; const seed = Math.round(x * 3 + y * 7 + w);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); g.rect(x, y, w, h, c);
  const grid = (sx: number, sy: number, f: (px: number, py: number, k: number, i: number, r: number) => void): void => { for (let r = 0; r * sy < h; r++) for (let i = 0; i * sx < w + sx; i++) f(x + i * sx, y + r * sy, dab(seed, r * 97 + i), i, r); };
  switch (kind) {
    case 'boards': for (let r = 0; r * 15 < h; r++) { g.rect(x, y + r * 15, w, 14, sh(c, 0.92 + dab(seed, r) * 0.16)).rect(x, y + r * 15 + 14, w, 1, sh(c, 0.62)); for (let i = 0; i < w / 150 + 1; i++) { const q = x + i * 150 + dab(seed, r * 9) * 130; g.rect(q, y + r * 15, 1.4, 14, sh(c, 0.62)).ell(q - 5, y + r * 15 + 7, 1, 1, sh(c, 0.55)); } } break;
    case 'tiles': grid(26, 22, (px, py, k, i, r) => g.rect(px, py, 25, 21, (i + r) % 2 ? sh(c, 0.98 + k * 0.05) : sh(c, 0.8 + k * 0.05))); break;
    case 'marble': grid(64, 50, (px, py, k, i, r) => { g.rect(px, py, 63, 49, (i + r) % 2 ? sh(c, 1 + k * 0.03) : sh(c, 0.92)); g.bend([px + 8, py + 6 + k * 30], [px + 30, py + 24], [px + 56, py + k * 40], sh(c, 0.84), 1.2); }); break;
    case 'carpet': grid(24, 20, (px, py, _k, i, r) => { g.poly([[px + 12, py + 4], [px + 18, py + 10], [px + 12, py + 16], [px + 6, py + 10]], (i + r) % 2 ? sh(c, 1.16) : sh(c, 0.88)); }); g.frame(x + 9, y + 9, w - 18, h - 18, sh(c, 1.25), 3); break;
    case 'lino': grid(30, 26, (px, py, k, i, r) => { if ((i + r) % 2) g.rect(px, py, 30, 26, sh(c, 0.93)); g.ell(px + k * 26, py + 8, 1.6, 1.2, sh(c, 0.75)); }); break;
    case 'concrete': case 'cell': grid(120, 100, (px, py) => g.rect(px, py, 119, 1.6, sh(c, 0.86)).rect(px, py, 1.6, 99, sh(c, 0.86))); for (let i = 0; i < (w * h) / 5200; i++) g.ell(x + dab(seed, i) * w, y + dab(seed, i + 500) * h, 2 + dab(seed, i + 900) * 22, 2 + dab(seed, i + 1300) * 8, withAlpha(i % 3 ? '#5c5c55' : '#c5c4ba', 0.1)); break;
    case 'pavement': grid(74, 46, (px, py, k, i, r) => g.rect(px + (r % 2 ? 36 : 0) - 37, py, 73, 45, sh(c, 0.94 + k * 0.09))); break;
    case 'road': for (let i = 0; i < (w * h) / 900; i++) g.ell(x + dab(seed, i) * w, y + dab(seed, i + 5000) * h, 1.4, 1, i % 2 ? '#5d5e62' : '#3d3e41'); if (w > h * 3) for (let i = 0; i < w / 90; i++) g.rect(x + i * 90, y + h / 2 - 2, 46, 4, '#cfc9ae'); break;
    case 'cobbles': grid(21, 16, (px, py, k, _i, r) => g.rect(px + (r % 2 ? 10 : 0) - 10, py, 19.5, 14.5, sh(c, 0.82 + k * 0.32), 4)); break;
    case 'grass': for (let i = 0; i < (w * h) / 420; i++) { const q = x + dab(seed, i) * w; const v = y + dab(seed, i + 7000) * h; g.line([[q, v], [q + 2 - dab(seed, i + 3) * 4, v - 6]], i % 3 ? sh(c, 0.82) : sh(c, 1.22), 1.6); } break;
    case 'gravel': for (let i = 0; i < (w * h) / 260; i++) g.ell(x + dab(seed, i) * w, y + dab(seed, i + 9000) * h, 1.8, 1.3, [sh(c, 0.78), sh(c, 1.14), sh(c, 0.92)][i % 3]!); break;
    case 'water': for (let r = 0; r < h / 15; r++) for (let i = 0; i < w / 90 + 1; i++) { const q = x + i * 90 + dab(seed, r * 31 + i) * 60 - 20; g.bend([q, y + r * 15 + 8], [q + 15, y + r * 15 + 2], [q + 32, y + r * 15 + 8], r % 2 ? '#4f7f92' : '#22414f', 2); } break;
  }
  ctx.restore();
}

function brickOf(p: Plan, e: Look): string { return p.id === 'prison' || p.id === 'laundry' ? '#83796c' : p.id === 'warehouse' || p.id === 'arches' ? '#7d4c3c' : byCity(e.city as never, { london: '#a5714e', new_york: '#8a4538', berlin: '#c0ad8c' }); }
function paperAt(p: Plan, x: number, y: number): Floor | undefined { let f: Floor | undefined; for (const q of p.floors) if (q.paper && within(q, x, y)) f = q; return f; }

/** Which stretch of wall faces which room, so a wall between two rooms wears two papers. */
export function paintWall(ctx: Ctx, w: Box & { glass?: boolean; outer?: boolean }, p: Plan, e: Look): void {
  const g = new Pen(ctx); const by = w.y + w.h; const brick = brickOf(p, e); const flat = w.w > w.h;
  g.rect(w.x + 3, by, w.w + 4, 10, 'rgba(0,0,0,0.25)');
  let at = w.x;
  while (at < w.x + w.w - 0.5) {
    const room = paperAt(p, at + 3, by + 12); let end = at + 8; while (end < w.x + w.w && paperAt(p, end + 3, by + 12) === room) end += 8; end = Math.min(end, w.x + w.w); const n = end - at; const top = by - RISE;
    if (room) { const c = room.paper!; g.rect(at, top, n, RISE, c); if (room.kind === 'tiles' || room.kind === 'lino') { for (let r = 0; r < 4; r++) g.rect(at, top + 9 + r * 10, n, 1, sh(c, 0.84)); for (let q = at; q < end; q += 11) g.rect(q, top, 1, RISE, sh(c, 0.88)); } else { for (let q = Math.ceil(at / 12) * 12; q < end; q += 12) { g.rect(q, top, 5, RISE - 6, sh(c, 1.1)); if ((q / 12) % 2 === 0) g.ell(q + 2.5, top + 14, 1.8, 2.4, sh(c, 0.76)).ell(q + 2.5, top + 28, 1.8, 2.4, sh(c, 0.76)); } g.rect(at, top + 3, n, 2.5, sh(c, 0.7)); } g.rect(at, by - 6, n, 6, sh(c, 0.55)).rect(at, by - 6, n, 1.4, sh(c, 1.3)); }
    else { g.rect(at, top, n, RISE, sh(brick, 0.7)); for (let r = 0; r < 6; r++) for (let q = Math.floor(at / 18) * 18 + (r % 2 ? 9 : 0) - 9; q < end; q += 18) { const a = Math.max(at, q); const z = Math.min(end, q + 16.6); if (z > a) g.rect(a, top + r * 7.8, z - a, 6.7, sh(brick, 0.86 + dab(Math.round(q) + r * 131, 1) * 0.26)); } }
    if (w.glass && flat) { const gw = Math.min(n, w.w) - 8; if (gw > 10) { g.rect(at + 2, top + 5, gw + 4, 31, '#efe9da', 1).rect(at + 5, top + 8, gw - 2, 25, e.lit ? '#cfe4ea' : '#3f5a72'); const k = Math.max(2, Math.round(gw / 28)); for (let i = 1; i < k; i++) g.rect(at + 4 + (i * gw) / k, top + 8, 2.4, 25, '#efe9da'); g.rect(at + 5, top + 19, gw - 2, 2.2, '#efe9da').poly([[at + 10, top + 33], [at + 22, top + 8], [at + 28, top + 8], [at + 16, top + 33]], 'rgba(255,255,255,0.22)').rect(at, top + 36, gw + 8, 3, '#cfc8b6'); } }
    at = end;
  }
  // The top of the wall, cut away so that we can look in.
  const cap = w.outer ? '#4a4038' : '#5a5046'; g.rect(w.x, w.y - RISE, w.w, w.h, cap).rect(w.x, w.y - RISE, w.w, 1.6, sh(cap, 1.5)).rect(w.x, by - RISE - 1.6, w.w, 1.6, sh(cap, 0.65));
  if (w.glass && !flat) g.rect(w.x + 3, w.y - RISE + 4, w.w - 6, w.h - 8, e.lit ? '#cfe4ea' : '#6f94ae', 1);
}
export function paintDoor(ctx: Ctx, d: Door, open: number, locked: boolean): void {
  const g = new Pen(ctx); const by = d.y + d.h; const wood = '#8a5a34'; const top = by - RISE + 2;
  if (d.gate !== undefined) { const lift = open * (d.across ? 0.86 : 0.9); if (d.across) { for (let q = d.x + 4; q < d.x + d.w; q += 9) g.rect(q, top, 3, RISE * (1 - lift) - 2, '#aeb8bc'); g.rect(d.x, top, d.w, 4, '#7d888c').rect(d.x, top + RISE * (1 - lift) - 6, d.w, 3, '#7d888c'); } else { const l = d.h * (1 - lift); g.rect(d.x + 2, d.y - RISE, 10, l, '#7d888c', 1); for (let q = d.y + 3; q < d.y + l; q += 9) g.rect(d.x + 3, q - RISE, 8, 3, '#d2dade'); g.rect(d.x + 3, d.y + l - RISE, 8, RISE, '#8d989c'); for (let i = 0; i < 4; i++) g.rect(d.x + 3, d.y + l - RISE + 8 + i * 10, 8, 2, '#5a6468'); } return; }
  if (d.across) {
    g.rect(d.x - 3, top - 2, 3, RISE, '#e2d8c0').rect(d.x + d.w, top - 2, 3, RISE, '#e2d8c0');
    const w = d.w * (1 - open * 0.8); const skew = open * 13; if (open > 0.05) g.rect(d.x, top, d.w, RISE - 4, 'rgba(10,8,8,0.42)');
    g.poly([[d.x, top], [d.x + w, top + skew], [d.x + w, by + skew], [d.x, by]], sh(wood, 1 - open * 0.25)); if (w > 22) for (const v of [0.14, 0.56]) g.poly([[d.x + w * 0.18, top + RISE * v], [d.x + w * 0.82, top + RISE * v + skew * 0.7], [d.x + w * 0.82, top + RISE * (v + 0.3) + skew * 0.7], [d.x + w * 0.18, top + RISE * (v + 0.3)]], sh(wood, 0.78)); g.ell(d.x + w * 0.88, by - 20 + skew * 0.9, 2.4, 2.4, '#e8c860');
    if (locked) g.rect(d.x + w * 0.76, by - 27, 9, 14, '#d6b25e', 2).ell(d.x + w * 0.76 + 4.5, by - 21, 1.6, 2, '#2a1d14');
  } else {
    const l = d.h * (1 - open); const x = d.x + 3; g.rect(x, d.y - RISE, 8, l, sh(wood, 1.15)).rect(x, d.y + l - RISE, 8, RISE - 2, sh(wood, 0.85)); if (open > 0.05) g.poly([[x + 4, d.y - RISE], [x + 4 + 40 * open, d.y - RISE + 6], [x + 4 + 40 * open, d.y + 6], [x + 4, d.y]], sh(wood, 0.9)).ell(x + 36 * open, d.y - RISE / 2 + 6, 2.2, 2.2, '#e8c860'); if (locked) g.rect(x - 1, d.y + d.h * 0.7 - RISE + 8, 10, 12, '#d6b25e', 2);
  }
}
