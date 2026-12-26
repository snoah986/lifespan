/** The Run — streets, buildings and street furniture, seen from above. Reads the city; never changes it. */
import { byCity } from '../../world/countries';
import { ALLEY_HALF, type Block, type Building, hash01, PAVEMENT, type Prop, RAIL_HALF } from './city';
import { drawRide } from './drawVehicles';
import { type Ctx, dot, type Eye, inView, lift, type Look, pick, round, shade, up } from './look';
import type { RunState } from './state';
import { crossHalf, lightFor } from './traffic';

export function visibleBlocks(s: RunState, e: Eye): Block[] {
  return s.city.blocks.filter((b) => { const dx = Math.max(b.x - e.cx, 0, e.cx - b.x - b.w); const dy = Math.max(b.y - e.cy, 0, e.cy - b.y - b.h); return dx * dx + dy * dy < (e.r + 30) ** 2; });
}

export function drawGround(ctx: Ctx, s: RunState, e: Eye, L: Look, blocks: readonly Block[]): void {
  const c = s.city;
  ctx.fillStyle = L.road; ctx.fillRect(e.cx - e.r - 60, e.cy - e.r - 60, e.r * 2 + 120, e.r * 2 + 120);
  // Road markings, worn patches and ironwork.
  for (const g of c.edges) {
    if (g.kind === 'alley') continue;
    const a = c.nodes[g.a]!; const b = c.nodes[g.b]!;
    if (Math.max(Math.min(a.x, b.x) - e.cx, 0, e.cx - Math.max(a.x, b.x)) > e.r + 90 || Math.max(Math.min(a.y, b.y) - e.cy, 0, e.cy - Math.max(a.y, b.y)) > e.r + 90) continue;
    const h = g.horizontal; const x0 = Math.min(a.x, b.x); const y0 = Math.min(a.y, b.y);
    const lay = (p: number, o: number, l: number, w: number): void => { if (h) ctx.fillRect(x0 + p, a.y + o, l, w); else ctx.fillRect(a.x + o, y0 + p, w, l); };
    ctx.fillStyle = L.patch;
    for (let i = 0; i < 5; i++) { const q = hash01(g.id * 13 + i); lay(g.len * (0.08 + q * 0.84), (hash01(g.id * 7 + i) - 0.5) * g.half * 1.3, 34 + q * 60, 22 + q * 26); }
    if (L.year < 1962 && byCity(L.city, { london: true, new_york: false, berlin: true }) && g.id % 3 === 0) { ctx.fillStyle = 'rgba(30,28,26,0.16)'; for (let p = 30; p < g.len; p += 18) lay(p, -g.half, 2, g.half * 2); }
    const m0 = crossHalf(c, a, h); const m1 = crossHalf(c, b, h); const from = (a.mouth ? 0 : m0) + 18; const to = g.len - (b.mouth ? 0 : m1) - 18;
    ctx.fillStyle = L.line;
    if (g.kind === 'avenue') { for (let p = from; p < to; p += 1e9) { lay(p, -4.5, to - p, 2.4); lay(p, 2.4, to - p, 2.4); } }
    else for (let p = from + 12; p < to - 20; p += 58) lay(p, -1.8, 30, 3.6);
    if (byCity(L.city, { london: false, new_york: false, berlin: true }) && g.kind === 'avenue') { ctx.fillStyle = '#8f8c86'; for (const o of [-28, -14, 14, 28]) lay(0, o, g.len, 2); }
    if (byCity(L.city, { london: true, new_york: false, berlin: true }) && L.year >= 1960) { ctx.fillStyle = byCity(L.city, { london: '#d6b13c', new_york: L.line, berlin: L.line }); lay(from, -g.half + 5, to - from, 1.8); lay(from, g.half - 7, to - from, 1.8); }
    dot(ctx, h ? x0 + g.len * 0.43 : a.x + 20, h ? a.y + 20 : y0 + g.len * 0.43, 7, shade(L.road, -0.18));
    // Crossings where there are lights.
    for (const [node, at, dir] of [[a, m0, 1], [b, g.len - m1, -1]] as const) {
      if (node.mouth || !node.lights) continue;
      ctx.fillStyle = L.line;
      for (let o = -g.half + 8; o < g.half - 6; o += 17) lay(dir > 0 ? at + 4 : at - 30, o, 26, 9);
      lay(dir > 0 ? at + 38 : at - 42, dir > 0 === (c.side < 0) ? -g.half + 6 : 4, 4, g.half - 10);
    }
  }
  for (const n of c.nodes) if (n.island && inView(e, n.x, n.y, 40)) { dot(ctx, n.x, n.y, 21, L.line); dot(ctx, n.x, n.y, 17, L.grass); dot(ctx, n.x, n.y, 6, L.kerb); }
  for (const b of blocks) {
    ctx.fillStyle = shade(L.road, -0.24); ctx.fillRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10);
    ctx.fillStyle = L.kerb; ctx.fillRect(b.x - 2.5, b.y - 2.5, b.w + 5, b.h + 5);
    ctx.fillStyle = L.pave; ctx.fillRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3);
    ctx.fillStyle = L.paveLine;
    const near = (x: number, y: number): boolean => inView(e, x, y, 30);
    for (let x = b.x + 32; x < b.x + b.w; x += 32) { if (near(x, b.y)) ctx.fillRect(x, b.y + 3, 1.3, PAVEMENT - 3); if (near(x, b.y + b.h)) ctx.fillRect(x, b.y + b.h - PAVEMENT, 1.3, PAVEMENT - 3); }
    for (let y = b.y + 32; y < b.y + b.h; y += 32) { if (near(b.x, y)) ctx.fillRect(b.x + 3, y, PAVEMENT - 3, 1.3); if (near(b.x + b.w, y)) ctx.fillRect(b.x + b.w - PAVEMENT, y, PAVEMENT - 3, 1.3); }
    const g = b.garden;
    if (b.theme === 'park' || b.theme === 'square') {
      const r = { x: b.x + PAVEMENT, y: b.y + PAVEMENT, w: b.w - PAVEMENT * 2, h: b.h - PAVEMENT * 2 };
      ctx.fillStyle = L.grassDark; round(ctx, r.x, r.y, r.w, r.h, 26); ctx.fill(); ctx.fillStyle = L.grass; round(ctx, r.x + 5, r.y + 5, r.w - 10, r.h - 10, 24); ctx.fill();
      ctx.fillStyle = L.grassDark; for (let i = 0; i < 9; i++) if (i % 2) ctx.fillRect(r.x + 5 + ((r.w - 10) * i) / 9, r.y + 6, (r.w - 10) / 9, r.h - 12);
      const mx = b.x + b.w / 2; const my = b.y + b.h / 2; ctx.strokeStyle = '#d6c69e'; ctx.lineWidth = 34; ctx.beginPath(); ctx.moveTo(b.x + PAVEMENT, my); ctx.lineTo(b.x + b.w - PAVEMENT, my); ctx.moveTo(mx, b.y + PAVEMENT); ctx.lineTo(mx, b.y + b.h - PAVEMENT); ctx.stroke(); dot(ctx, mx, my, 62, '#d6c69e');
      if (b.theme === 'park') { ctx.fillStyle = '#6f9fb0'; ctx.beginPath(); ctx.ellipse(b.x + b.w * 0.27, b.y + b.h * 0.28, 74, 48, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#b9d5da'; ctx.lineWidth = 3; ctx.stroke(); for (let i = 0; i < 4; i++) { const a = s.ms / 5200 + i * 0.5; const x = b.x + b.w * 0.27 + Math.cos(a) * 44; const y = b.y + b.h * 0.28 + Math.sin(a) * 26; dot(ctx, x, y, 4.4, '#f4f2ea'); dot(ctx, x - Math.sin(a) * 5, y + Math.cos(a) * 4, 2.4, '#4f7a4a'); } }
      for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; dot(ctx, mx + Math.cos(a) * 74, my + Math.sin(a) * 74, 5, pick(['#e0574a', '#f0c34a', '#e88ab0', '#f6f0e0'], i + b.id)); }
    } else if (g) {
      ctx.fillStyle = b.theme === 'towers' || b.theme === 'terrace' ? L.grassDark : L.yard; ctx.fillRect(g.x, g.y, g.w, g.h);
      if (b.theme === 'terrace') { ctx.fillStyle = L.grass; for (let i = 0; i < 6; i++) ctx.fillRect(g.x + (g.w * i) / 6 + 3, g.y + 3, g.w / 6 - 6, g.h - 6); ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(g.x + 8, g.y + g.h * 0.32); ctx.lineTo(g.x + g.w * 0.42, g.y + g.h * 0.34); ctx.stroke(); for (let i = 0; i < 5; i++) { ctx.fillStyle = pick(['#f2efe4', '#d86a5a', '#7fa9c9', '#f0cf6a'], i + b.id * 3); ctx.fillRect(g.x + 14 + (i * g.w) / 13, g.y + g.h * 0.32, 8, 11 + Math.sin(s.ms / 500 + i) * 2); } }
      else if (b.theme === 'towers') { ctx.fillStyle = L.grass; ctx.fillRect(g.x + 8, g.y + 8, g.w - 16, g.h - 16); ctx.fillStyle = L.pave; ctx.fillRect(g.x + g.w / 2 - 14, g.y, 28, g.h); ctx.fillRect(g.x, g.y + g.h / 2 - 14, g.w, 28); }
      else { ctx.fillStyle = shade(L.yard, -0.12); for (let i = 0; i < 5; i++) ctx.fillRect(g.x + hash01(b.id * 5 + i) * g.w * 0.8, g.y + hash01(b.id * 9 + i) * g.h * 0.8, 34, 22); }
    }
    if (b.alley) {
      const q = b.alley; ctx.fillStyle = L.alley; if (q.horizontal) ctx.fillRect(b.x - 5, q.at - ALLEY_HALF, b.w + 10, ALLEY_HALF * 2); else ctx.fillRect(q.at - ALLEY_HALF, b.y - 5, ALLEY_HALF * 2, b.h + 10);
      ctx.fillStyle = shade(L.alley, -0.14); const n = (q.horizontal ? b.w : b.h) / 30;
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const p = i * 30 + (j % 2) * 15; const o = -ALLEY_HALF + 6 + j * 25; if (q.horizontal) ctx.fillRect(b.x + p, q.at + o, 22, 1.6); else ctx.fillRect(q.at + o, b.y + p, 1.6, 22); }
    }
  }
}

export function drawDecals(ctx: Ctx, s: RunState, e: Eye, L: Look): void {
  ctx.strokeStyle = 'rgba(20,18,20,0.3)'; ctx.lineWidth = 4; ctx.beginPath();
  for (const k of s.skids) { if (!inView(e, k.x, k.y, 10)) continue; const f = Math.cos(k.a); const g = Math.sin(k.a); for (const q of [-0.5, 0.5]) { const x = k.x - g * k.w * q; const y = k.y + f * k.w * q; ctx.moveTo(x - f * 6, y - g * 6); ctx.lineTo(x + f * 6, y + g * 6); } }
  ctx.stroke();
  for (const p of s.puddles) {
    if (!inView(e, p.x, p.y, p.r)) continue;
    const big = p.r > 40; const grow = big ? 1 : 0.55 + 0.45 * s.rain;
    ctx.fillStyle = L.night ? 'rgba(120,140,190,0.35)' : big ? 'rgba(140,185,205,0.6)' : 'rgba(165,190,205,0.42)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * grow, p.r * 0.72 * grow, (p.x % 7) * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.6; const t = ((s.ms / 1100 + p.x * 0.01) % 1 + 1) % 1; ctx.globalAlpha = 1 - t; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * grow * 0.6 * t, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  }
}

/** Things at the kerb. Lamps and trees have their tops drawn later, over the traffic. */
export function drawProps(ctx: Ctx, s: RunState, e: Eye, L: Look, blocks: readonly Block[]): void {
  for (const b of blocks) for (const p of b.props) if (!p.gone && inView(e, p.x, p.y, 40)) drawProp(ctx, s, e, L, p);
}
function drawProp(ctx: Ctx, s: RunState, e: Eye, L: Look, p: Prop): void {
  const hit = p.hitMs >= 0; const since = hit ? (s.ms - p.hitMs) / 1000 : 0; const lie = Math.min(1, since * 4);
  const pillar = (z: number, r: number, side: string, top: string): void => { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 4, r + 1, r, 0, 0, Math.PI * 2); ctx.fill(); if (hit) { const a = Math.atan2(p.vy, p.vx) + p.a * 0.2; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a); ctx.fillStyle = side; round(ctx, 0, -r, z, r * 2, r * 0.6); ctx.fill(); dot(ctx, z, 0, r, top); ctx.restore(); return; } for (let i = 0; i <= 3; i++) { const q = up(e, p.x, p.y, (z * i) / 3); dot(ctx, q.x, q.y, r * lift((z * i) / 3), i === 3 ? top : side); } };
  switch (p.kind) {
    case 'parked': drawRide(ctx, e, L, { look: p.tint % 9 === 0 ? 'van' : 'car', x: p.x, y: p.y, h: p.a, len: 58, wid: 26, z: p.tint % 9 === 0 ? 26 : 15, tint: p.tint, ms: s.ms, dent: hit ? 1 : 0, blink: hit ? (Math.floor(s.ms / 400) % 2 ? 1 : -1) : 0 }); return;
    case 'bin': pillar(12, 7, '#5e6468', hit ? '#33373a' : '#8a9196'); if (hit) for (let i = 0; i < 5; i++) dot(ctx, p.x + Math.cos(i * 1.7) * 16 * lie, p.y + Math.sin(i * 1.7) * 13 * lie, 2.6, pick(['#c9b26a', '#7a8f5a', '#e8e2d0'], i)); return;
    case 'postbox': pillar(18, 6, '#a3231f', '#d8332c'); if (hit) letters(ctx, p, since); return;
    case 'hydrant': pillar(9, 5, '#a8321f', '#e0523a'); return;
    case 'column': pillar(34, 9, '#c9a66a', '#5a7a5c'); for (let i = 0; i < 3; i++) { const q = up(e, p.x, p.y, 18); dot(ctx, q.x + Math.cos(i * 2.1 + p.a) * 6.6, q.y + Math.sin(i * 2.1 + p.a) * 6.6, 2.6, pick(['#d84f3f', '#e8c84c', '#3f7f9a'], i + p.tint)); } return;
    case 'phonebox': {
      const c = byCity(L.city, { london: '#c22a25', new_york: '#5f7f94', berlin: '#e0bd2e' });
      if (hit) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = shade(c, -0.3); round(ctx, 0, -9, 30, 18, 2); ctx.fill(); ctx.fillStyle = '#c8dde0'; for (let i = 0; i < 3; i++) ctx.fillRect(4 + i * 8, -6, 6, 12); ctx.restore(); ctx.strokeStyle = '#26262a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(p.x + 14, p.y + 20 + Math.sin(s.ms / 160) * 4, p.x + 26, p.y + 16); ctx.stroke(); return; }
      for (const [z, k] of [[0, shade(c, -0.4)], [7, shade(c, -0.2)], [14, '#c8dde0'], [21, shade(c, -0.1)], [27, c]] as const) { const q = up(e, p.x, p.y, z); const r = 9 * lift(z); ctx.fillStyle = k; ctx.fillRect(q.x - r, q.y - r, r * 2, r * 2); } return;
    }
    case 'bench': ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(p.x - 13, p.y - 2, 28, 8); ctx.fillStyle = '#7a5636'; for (const o of [-5, -1, 3]) ctx.fillRect(p.x - 14, p.y + o, 28, 3); return;
    case 'crates': for (let i = 0; i < 4; i++) { const k = hit ? lie * (12 + i * 5) : 0; const x = p.x + (i % 2 ? 7 : -7) + Math.cos(i * 1.8) * k; const y = p.y + (i > 1 ? 7 : -7) + Math.sin(i * 1.8) * k; ctx.fillStyle = '#6b4a2a'; ctx.fillRect(x - 6, y - 6, 13, 13); const q = up(e, x, y, i ? 9 : 17); ctx.fillStyle = '#b58a54'; ctx.fillRect(q.x - 6, q.y - 6, 12.6, 12.6); ctx.strokeStyle = '#7d5a34'; ctx.lineWidth = 1; ctx.strokeRect(q.x - 4, q.y - 4, 8.6, 8.6); } return;
    case 'stall': {
      const fruit = pick([['#f08a24', '#f6a544'], ['#c8322c', '#e05a4a'], ['#7fae3c', '#a3c85a'], ['#f0cf4a', '#f8e08a']], p.tint);
      if (!hit) { ctx.fillStyle = '#6b4a2a'; ctx.fillRect(p.x - 16, p.y - 12, 32, 24); for (let i = 0; i < 12; i++) dot(ctx, p.x - 12 + (i % 6) * 5, p.y - 6 + (i > 5 ? 9 : 0), 2.8, fruit[i % 2]); }
      else { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a + lie); ctx.fillStyle = '#6b4a2a'; ctx.fillRect(-15, -4, 30, 7); ctx.fillRect(-6, -14, 5, 26); ctx.restore(); for (let i = 0; i < 26; i++) { const a = hash01(i + p.tint) * Math.PI * 2; const d = (1 - Math.exp(-since * 1.8)) * (24 + hash01(i * 3 + p.tint) * 96); dot(ctx, p.x + Math.cos(a) * d + p.vx * 0.05, p.y + Math.sin(a) * d + p.vy * 0.05, 3.2, fruit[i % 2]); } }
      const z = hit ? 4 : 24; const q = up(e, p.x + (hit ? 26 * lie : 0), p.y + (hit ? 18 * lie : 0), z); const f = lift(z); ctx.save(); ctx.translate(q.x, q.y); ctx.scale(f, f); if (hit) ctx.rotate(1.1 * lie); const c = pick(L.awnings, p.tint); for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#f3ecda' : c; ctx.fillRect(-19 + i * 6.4, -15, 6.5, 22); } ctx.restore(); return;
    }
    case 'lamp': ctx.fillStyle = 'rgba(0,0,0,0.25)'; dot(ctx, p.x + 2, p.y + 2, 4); if (hit) { const a = Math.atan2(p.vy, p.vx); const l = 58; ctx.strokeStyle = '#3a4046'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(a) * l * lie, p.y + Math.sin(a) * l * lie); ctx.stroke(); dot(ctx, p.x + Math.cos(a) * l * lie, p.y + Math.sin(a) * l * lie, 5, Math.floor(s.ms / 90) % 3 === 0 ? '#fff3c0' : '#7d7a6a'); } else dot(ctx, p.x, p.y, 3.4, '#2f353b'); return;
    case 'tree': dot(ctx, p.x + 8, p.y + 10, 24, 'rgba(15,25,15,0.22)'); dot(ctx, p.x, p.y, 5, '#5d4630'); return;
  }
}
function letters(ctx: Ctx, p: Prop, since: number): void { for (let i = 0; i < 9; i++) { const a = i * 0.7 + p.a; const d = (1 - Math.exp(-since * 2)) * (18 + (i * 37) % 44); ctx.save(); ctx.translate(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d); ctx.rotate(a * 3); ctx.fillStyle = '#f5f0e2'; ctx.fillRect(-4, -2.5, 8, 5); ctx.restore(); } }

type Face = readonly [ax: number, ay: number, bx: number, by: number, side: Building['face']];
export function drawBuildings(ctx: Ctx, s: RunState, e: Eye, L: Look, blocks: readonly Block[]): void {
  const list: { b: Building; d: number; id: number; theme: Block['theme'] }[] = [];
  for (const k of blocks) for (const b of k.solids) {
    const mx = b.x + b.w / 2; const my = b.y + b.h / 2; if (!inView(e, mx, my, Math.max(b.w, b.h) * 0.6 + 20)) continue;
    const dx = Math.max(b.x - e.cx, 0, e.cx - b.x - b.w); const dy = Math.max(b.y - e.cy, 0, e.cy - b.y - b.h); list.push({ b, d: Math.hypot(dx, dy), id: k.id * 100 + b.tint, theme: k.theme });
  }
  ctx.fillStyle = L.night ? 'rgba(4,6,20,0.3)' : 'rgba(24,22,44,0.22)'; ctx.beginPath(); for (const { b } of list) { const k = Math.min(24, b.z * 0.26); ctx.rect(b.x + k * 0.8, b.y + k, b.w, b.h); } ctx.fill();
  list.sort((p, q) => q.d - p.d || p.id - q.id);
  for (const { b, id, theme } of list) building(ctx, s, e, L, b, id, theme);
}
function building(ctx: Ctx, s: RunState, e: Eye, L: Look, b: Building, id: number, theme: Block['theme']): void {
  const wall = b.kind === 'arch' ? L.bricks[0]! : b.kind === 'wall' ? L.bricks[id % 3]! : b.kind === 'tower' ? pick(L.night ? ['#2b3354', '#333a58'] : ['#b9b9b4', '#a9b0b4', '#c2bba9'], id) : b.kind === 'shed' ? pick([L.bricks[1]!, L.bricks[4]!, shade(L.roofs[0]!, 0.1)], id) : pick(L.bricks, id);
  const f = lift(b.z); const rx = e.cx + (b.x - e.cx) * f; const ry = e.cy + (b.y - e.cy) * f; const rw = b.w * f; const rh = b.h * f;
  const x1 = b.x + b.w; const y1 = b.y + b.h;
  const faces: Face[] = [];
  if (e.cy < b.y) faces.push([b.x, b.y, x1, b.y, 'n']); if (e.cy > y1) faces.push([b.x, y1, x1, y1, 's']); if (e.cx < b.x) faces.push([b.x, b.y, b.x, y1, 'w']); if (e.cx > x1) faces.push([x1, b.y, x1, y1, 'e']);
  for (const [ax, ay, bx, by, side] of faces) {
    const A = up(e, ax, ay, b.z); const B = up(e, bx, by, b.z);
    ctx.fillStyle = shade(wall, side === 'n' ? -0.2 : side === 's' ? 0.03 : side === 'w' ? -0.1 : -0.06);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(B.x, B.y); ctx.lineTo(A.x, A.y); ctx.closePath(); ctx.fill();
    const deep = Math.hypot(A.x - ax, A.y - ay); const long = Math.hypot(bx - ax, by - ay);
    if (deep < 7 || b.kind === 'wall') continue;
    const at = (t: number, z: number): { x: number; y: number } => up(e, ax + (bx - ax) * t, ay + (by - ay) * t, z);
    const quad = (t0: number, t1: number, z0: number, z1: number): void => { const p = at(t0, z0); const q = at(t1, z0); const r = at(t1, z1); const o = at(t0, z1); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.lineTo(r.x, r.y); ctx.lineTo(o.x, o.y); };
    if (b.kind === 'arch') { ctx.fillStyle = shade(wall, -0.45); ctx.beginPath(); quad(0.16, 0.84, 0, 34); ctx.fill(); continue; }
    const front = side === b.face;
    const base = b.kind === 'shop' || b.kind === 'flats' && byCity(L.city, { london: false, new_york: true, berlin: true }) ? 20 : 4;
    const floor = b.kind === 'shed' ? 30 : b.kind === 'tower' ? 17 : 17; const floors = Math.min(b.kind === 'tower' ? 8 : 5, Math.max(1, Math.floor((b.z - base - 3) / floor)));
    const bay = b.kind === 'shed' ? 58 : b.kind === 'tower' ? 60 : 30; const cols = Math.max(1, Math.min(7, Math.round(long / bay)));
    // Dark windows in one go, the lit ones after.
    for (const lit of [false, true]) {
      ctx.fillStyle = lit ? L.lit : L.glass; ctx.beginPath(); let any = false;
      for (let i = 0; i < floors; i++) for (let j = 0; j < cols; j++) {
        const on = L.night && hash01(id * 31 + i * 7 + j * 3 + (side === 'n' ? 5 : side === 'e' ? 11 : 0)) < 0.42; if (on !== lit) continue;
        const z = base + i * floor + (b.kind === 'shed' ? 10 : 4); const t = (j + 0.5) / cols; const w = (b.kind === 'tower' ? 0.42 : b.kind === 'shed' ? 0.34 : 0.24) / cols; quad(t - w, t + w, z, z + (b.kind === 'shed' ? 12 : 9.5)); any = true;
      }
      if (any) ctx.fill();
    }
    if (!front) continue;
    const seed = id + b.x;
    if (b.kind === 'terrace') { ctx.fillStyle = pick(L.doors, seed); ctx.beginPath(); quad(0.68, 0.84, 0, 13); ctx.fill(); ctx.fillStyle = L.trim; ctx.beginPath(); quad(0.64, 0.88, 13, 15.5); ctx.fill(); }
    if (b.kind === 'shop' || (b.kind === 'flats' && base === 20)) {
      ctx.fillStyle = L.night ? (hash01(seed) < 0.45 ? '#ffcf7a' : '#2b3157') : '#d7e6e6'; ctx.beginPath(); quad(0.08, 0.66, 2, 13); ctx.fill(); ctx.fillStyle = pick(L.doors, seed); ctx.beginPath(); quad(0.74, 0.9, 0, 13); ctx.fill();
      if (b.kind === 'shop' || theme === 'market') {
        // The awning, out over the pavement.
        const nx = side === 'w' ? -1 : side === 'e' ? 1 : 0; const ny = side === 'n' ? -1 : side === 's' ? 1 : 0; const c = pick(L.awnings, seed);
        for (let i = 0; i < 6; i++) { const t0 = 0.05 + i * 0.15; const p = at(t0, 19); const q = at(t0 + 0.15, 19); const o = up(e, ax + (bx - ax) * (t0 + 0.15) + nx * 13, ay + (by - ay) * (t0 + 0.15) + ny * 13, 13); const r = up(e, ax + (bx - ax) * t0 + nx * 13, ay + (by - ay) * t0 + ny * 13, 13); ctx.fillStyle = i % 2 ? L.trim : c; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.lineTo(o.x, o.y); ctx.lineTo(r.x, r.y); ctx.closePath(); ctx.fill(); }
      }
    }
  }
  const roof = b.kind === 'wall' ? shade(wall, 0.12) : b.kind === 'arch' ? '#6b655c' : b.kind === 'tower' ? shade(wall, 0.12) : pick(L.roofs, id * 3 + 1);
  ctx.fillStyle = roof; ctx.fillRect(rx, ry, rw + 0.6, rh + 0.6);
  if (b.kind === 'wall') return;
  if (b.kind === 'arch') { rails(ctx, rx, ry, rw, rh, f); return; }
  const ridge = b.kind === 'terrace' || (b.kind === 'flats' && byCity(L.city, { london: false, new_york: false, berlin: true }));
  if (ridge) {
    const across = b.face === 'n' || b.face === 's';
    ctx.fillStyle = shade(roof, -0.16); if (across) ctx.fillRect(rx, ry + rh / 2, rw + 0.6, rh / 2 + 0.6); else ctx.fillRect(rx + rw / 2, ry, rw / 2 + 0.6, rh + 0.6);
    ctx.fillStyle = shade(roof, 0.16); if (across) ctx.fillRect(rx, ry + rh / 2 - 1.4, rw, 2.8); else ctx.fillRect(rx + rw / 2 - 1.4, ry, 2.8, rh);
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; if (across) ctx.fillRect(rx, ry, 1.6, rh); else ctx.fillRect(rx, ry, rw, 1.6);
    const px = b.x + b.w * (across ? 0.12 : 0.5); const py = b.y + b.h * (across ? 0.5 : 0.12); stack(ctx, e, px, py, b.z, b.z + 13, 8, shade(L.bricks[0]!, -0.1), '#c98a5a');
    if (L.year >= 1960 && L.year < 2008 && id % 3 === 0) { const q = up(e, b.x + b.w * 0.6, b.y + b.h * 0.4, b.z + 16); const g = up(e, b.x + b.w * 0.6, b.y + b.h * 0.4, b.z); ctx.strokeStyle = '#c9cdd0'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(q.x, q.y); for (const o of [-5, 0, 5]) { ctx.moveTo(q.x + o, q.y - 5); ctx.lineTo(q.x + o, q.y + 5); } ctx.stroke(); }
  } else {
    ctx.strokeStyle = shade(roof, 0.2); ctx.lineWidth = 3.4; ctx.strokeRect(rx + 2, ry + 2, rw - 4, rh - 4);
    ctx.fillStyle = shade(roof, -0.14); ctx.fillRect(rx + rw * 0.18, ry + rh * 0.6, rw * 0.26, rh * 0.18);
    if (b.kind === 'shed') { for (let i = 1; i < 6; i++) { ctx.fillStyle = i % 2 ? shade(roof, 0.14) : shade(roof, -0.12); ctx.fillRect(rx + (rw * i) / 6, ry + 5, rw / 9, rh - 10); } if (id % 2) { stack(ctx, e, b.x + b.w * 0.8, b.y + b.h * 0.25, b.z, b.z + 60, 13, '#8f5a48', '#4a3a36'); const p = up(e, b.x + b.w * 0.8, b.y + b.h * 0.25, b.z + 62); for (let i = 0; i < 4; i++) { const t = (s.ms / 3400 + i / 4) % 1; ctx.globalAlpha = 0.3 * (1 - t); dot(ctx, p.x + t * 74, p.y - t * 34, 10 + t * 26, L.night ? '#7d86a6' : '#e6e2da'); } ctx.globalAlpha = 1; } }
    else if (byCity(L.city, { london: false, new_york: true, berlin: false }) && b.kind === 'flats' && id % 3 === 0) { const x = b.x + b.w * 0.6; const y = b.y + b.h * 0.42; stack(ctx, e, x, y, b.z + 6, b.z + 26, 26, '#7a5636', '#6b4a2e', true); const p = up(e, x, y, b.z + 33); dot(ctx, p.x, p.y, 4, '#3a3230'); }
    else stack(ctx, e, b.x + b.w * 0.66, b.y + b.h * 0.34, b.z, b.z + 8, 18, shade(roof, -0.2), shade(roof, 0.1));
  }
}
function stack(ctx: Ctx, e: Eye, x: number, y: number, z0: number, z1: number, w: number, side: string, top: string, roundTop = false): void {
  const a = up(e, x, y, z0); const b = up(e, x, y, z1); const r0 = (w / 2) * lift(z0); const r1 = (w / 2) * lift(z1);
  ctx.strokeStyle = side; ctx.lineWidth = r0 * 2; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  if (roundTop) dot(ctx, b.x, b.y, r1, top); else { ctx.fillStyle = top; ctx.fillRect(b.x - r1, b.y - r1, r1 * 2, r1 * 2); }
}
function rails(ctx: Ctx, x: number, y: number, w: number, h: number, f: number): void {
  ctx.fillStyle = '#4e4338'; for (let p = 4; p < h; p += 12 * f) ctx.fillRect(x + w * 0.14, y + p, w * 0.72, 4); ctx.fillStyle = '#b9bcc0'; for (const q of [0.24, 0.38, 0.6, 0.74]) ctx.fillRect(x + w * q, y, 2, h);
}

/** The railway overhead: bridges over the streets, and now and then a train to rattle the windows. */
export function drawRailway(ctx: Ctx, s: RunState, e: Eye, L: Look): void {
  const x = s.city.railX; if (Math.abs(x - e.cx) > e.r + 80) return;
  const z = 54; const f = lift(z);
  const under = Math.abs(s.me.x - x) < 90;
  for (let j = 0; j < s.city.ys.length; j++) {
    const y = s.city.ys[j]!; const half = s.city.hHalf[j]!; if (!inView(e, x, y, 160)) continue;
    const a = up(e, x - RAIL_HALF, y - half - 4, z); const w = RAIL_HALF * 2 * f; const h = (half * 2 + 8) * f;
    ctx.globalAlpha = under ? 0.5 : 1; ctx.fillStyle = '#4c6a5c'; ctx.fillRect(a.x - 5, a.y, w + 10, h); ctx.fillStyle = '#6b655c'; ctx.fillRect(a.x + 2, a.y, w - 4, h); rails(ctx, a.x, a.y, w, h, f); ctx.globalAlpha = 1;
  }
  const loop = 9500; const y0 = s.city.ys[0]! - 700; const span = s.city.ys[s.city.ys.length - 1]! + 700 - y0; const t = (s.ms / loop + hash01(s.city.railX)) % 1; const steam = L.year < 1962;
  for (let i = 0; i < 5; i++) {
    const y = y0 + t * (span + 700) - i * 122; if (!inView(e, x, y, 120)) continue;
    ctx.globalAlpha = under ? 0.55 : 1;
    const loco = i === 0; const c = byCity(L.city, { london: L.year < 1968 ? '#6e2a30' : '#3c5a86', new_york: '#7d8a92', berlin: '#b8443a' });
    for (const [q, col] of [[56, shade(c, -0.4)], [68, loco && steam ? '#22262a' : '#cfdde0'], [76, shade(c, -0.15)], [82, loco && steam ? '#2c3134' : shade(c, 0.05)]] as const) { const p = up(e, x - 9, y, q); const g = lift(q); ctx.fillStyle = col; round(ctx, p.x - 14 * g, p.y - 56 * g, 28 * g, 112 * g, 5); ctx.fill(); }
    if (loco && steam) for (let k = 0; k < 6; k++) { const u = ((s.ms / 900 + k / 6) % 1); const p = up(e, x - 9 + u * 20, y + 34 - u * 170, 92 + u * 40); ctx.globalAlpha = 0.5 * (1 - u); dot(ctx, p.x, p.y, 10 + u * 26, '#f2efe8'); }
    ctx.globalAlpha = 1;
  }
}

/** Tree tops and lamp heads, above the traffic; and the traffic lights. */
export function drawTops(ctx: Ctx, s: RunState, e: Eye, L: Look, blocks: readonly Block[]): void {
  for (const b of blocks) for (const p of b.props) {
    if (p.gone || (p.kind !== 'tree' && p.kind !== 'lamp') || !inView(e, p.x, p.y, 60)) continue;
    if (p.kind === 'lamp') { if (p.hitMs >= 0) continue; const h = up(e, p.x, p.y, 44); ctx.strokeStyle = '#39414a'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(h.x, h.y); ctx.stroke(); dot(ctx, h.x, h.y, 5, L.night ? '#fff0b8' : '#e9e6d6'); continue; }
    const near = Math.hypot(p.x - s.me.x, p.y - s.me.y) < 90; const sway = Math.sin(s.ms / 900 + p.tint) * 2; const size = b.theme === 'park' ? 30 : 22;
    ctx.globalAlpha = near ? 0.55 : 1; const c = pick(L.leaf, p.tint); const g = up(e, p.x, p.y, 18); const h = up(e, p.x + sway, p.y, 44); ctx.strokeStyle = '#5d4630'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(h.x, h.y); ctx.stroke();
    for (let i = 0; i < 4; i++) dot(ctx, g.x + (h.x - g.x) * 0.5 + Math.cos(i * 1.6 + p.a) * size * 0.5, g.y + (h.y - g.y) * 0.5 + Math.sin(i * 1.6 + p.a) * size * 0.5, size * 0.72, shade(c, -0.22)); dot(ctx, h.x, h.y, size * 0.86, c); dot(ctx, h.x - 6, h.y - 6, size * 0.45, shade(c, 0.16)); ctx.globalAlpha = 1;
  }
  for (const n of s.city.nodes) {
    if (!n.lights || !inView(e, n.x, n.y, 160)) continue;
    const hx = crossHalf(s.city, n, true); const hy = crossHalf(s.city, n, false);
    for (const q of [-1, 1]) for (const horizontal of [true, false]) {
      // At the near kerb, on the side you drive on, for each way in.
      const side = s.city.side; const x = horizontal ? n.x + q * (hx + 34) : n.x + q * side * -(hx + 10) * 1; const y = horizontal ? n.y + q * side * (hy + 10) : n.y + q * (hy + 34);
      const on = lightFor(n, horizontal, s.ms); const p = up(e, x, y, 34); ctx.strokeStyle = '#2b2f34'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.fillStyle = '#1b1d21'; round(ctx, p.x - 7, p.y - 7, 14, 14, 4); ctx.fill(); dot(ctx, p.x, p.y, 5, on === 'red' ? '#ff4a3a' : on === 'amber' ? '#ffb52e' : '#4fe07a');
    }
  }
}
