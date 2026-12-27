/** The Run — everything on wheels, seen from above with a little height to it, and from the side for the last picture. */
import { byCity } from '../../world/countries';
import { hash01 } from './city';
import { type Ctx, dot, type Eye, lift, type Look, pick, round, shade, up } from './look';
import type { CarLook } from './state';
import type { VehicleId } from './vehicle';

export interface Ride {
  readonly look: CarLook | VehicleId; readonly x: number; readonly y: number; readonly h: number; readonly len: number; readonly wid: number; readonly z: number; readonly tint: number;
  readonly ms: number; readonly steer?: number; readonly braking?: boolean; readonly blink?: -1 | 0 | 1; readonly alarm?: boolean; readonly dent?: number; readonly load?: number;
}
/** One slab of a vehicle, `z` off the road. */
function slab(ctx: Ctx, e: Eye, r: { x: number; y: number; h: number }, z: number, x: number, w: number, d: number, q: number, fill: string): void {
  const p = up(e, r.x, r.y, z); const f = lift(z);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(r.h); ctx.scale(f, f); ctx.fillStyle = fill; round(ctx, x - w / 2, -d / 2, w, d, q); ctx.fill(); ctx.restore();
}
function on(ctx: Ctx, e: Eye, r: { x: number; y: number; h: number }, z: number, paint: () => void): void {
  const p = up(e, r.x, r.y, z); const f = lift(z); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(r.h); ctx.scale(f, f); paint(); ctx.restore();
}
export function drawRide(ctx: Ctx, e: Eye, L: Look, r: Ride): void {
  const { len, wid, z } = r; const id = r.look;
  const police = id === 'police';
  const tint = id === 'cab' ? L.cab : id === 'bus' ? L.bus : id === 'milk' ? '#ece6d4' : id === 'tram' ? '#e9d9a0' : police ? (byCity(L.city, { london: L.year < 1965 ? '#1f242c' : '#e8ecef', new_york: L.year < 1973 ? '#2e5c44' : '#dfe7ee', berlin: '#e9ead8' }))
    : id === 'ambulance' ? '#efeadb' : id === 'team_bus' ? pick(['#d8c69a', '#e9e1cb'], 3) : id === 'tour_van' ? '#4a2f63' : id === 'dark_van' ? '#2a2e33' : id === 'lorry' ? pick(['#365a78', '#7d3a2c', '#3f6447', '#a06f2c'], r.tint) : pick(L.cars, r.tint);
  const side = shade(tint, -0.24); const low = shade(tint, -0.42); const glass = L.night ? '#1f2a45' : '#bcd5dc'; const darkGlass = L.night ? '#141c33' : '#4d6470';
  // Shadow, wheels, then up through the body.
  ctx.save(); ctx.translate(r.x + 4, r.y + 5); ctx.rotate(r.h); ctx.fillStyle = 'rgba(10,10,20,0.3)'; round(ctx, -len / 2 - 1, -wid / 2 - 1, len + 4, wid + 4, 7); ctx.fill(); ctx.restore();
  ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.h); ctx.fillStyle = '#17171a';
  for (const a of [-1, 1]) for (const b of [-1, 1]) { ctx.save(); ctx.translate(a * len * 0.31, b * (wid / 2 - 1)); if (a > 0) ctx.rotate((r.steer ?? 0) * 0.45); ctx.fillRect(-6, -3, 12, 6); ctx.restore(); }
  ctx.restore();
  const big = z > 24;
  if (!big) {
    const base = z * 0.5;
    slab(ctx, e, r, 2, 0, len, wid, 8, low); slab(ctx, e, r, base * 0.6, 0, len, wid, 8, side); slab(ctx, e, r, base, 0, len - 1, wid - 1, 8, tint);
    on(ctx, e, r, base, () => {
      // Bonnet, seams and brightwork.
      ctx.fillStyle = shade(tint, 0.1); round(ctx, len * 0.2, -wid * 0.34, len * 0.26, wid * 0.68, 5); ctx.fill();
      if (L.year < 1968) { ctx.fillStyle = side; round(ctx, len * 0.24, -wid / 2 - 0.5, len * 0.2, 5, 2.5); ctx.fill(); round(ctx, len * 0.24, wid / 2 - 4.5, len * 0.2, 5, 2.5); ctx.fill(); }
      ctx.fillStyle = L.year < 1985 ? '#d8d8d2' : '#33363a'; ctx.fillRect(len / 2 - 3, -wid * 0.42, 2.5, wid * 0.84); ctx.fillRect(-len / 2 + 0.5, -wid * 0.42, 2.5, wid * 0.84);
      if (police && L.year >= 1965) { ctx.fillStyle = byCity(L.city, { london: '#d8652a', new_york: '#23262c', berlin: '#3f7a4e' }); ctx.fillRect(-len * 0.12, -wid / 2 + 0.5, len * 0.34, 4); ctx.fillRect(-len * 0.12, wid / 2 - 4.5, len * 0.34, 4); }
      lamps(ctx, len, wid, r);
      if ((r.dent ?? 0) > 0.35) { ctx.strokeStyle = 'rgba(20,18,18,0.55)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(len * 0.42, -wid * 0.3); ctx.lineTo(len * 0.3, -wid * 0.1); ctx.lineTo(len * 0.4, wid * 0.08); ctx.lineTo(len * 0.28, wid * 0.3); ctx.stroke(); }
    });
    slab(ctx, e, r, base + 2, -len * 0.06, len * 0.56, wid - 5, 6, darkGlass); slab(ctx, e, r, z * 0.8, -len * 0.065, len * 0.5, wid - 6, 6, glass); slab(ctx, e, r, z, -len * 0.08, len * 0.36, wid - 8, 5, shade(tint, id === 'cab' ? 0.02 : 0.05));
    on(ctx, e, r, z, () => {
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; round(ctx, -len * 0.22, -wid * 0.28, len * 0.28, wid * 0.16, 3); ctx.fill();
      if (id === 'cab') { ctx.fillStyle = '#ffc63a'; round(ctx, -len * 0.02, -5, 5, 10, 2); ctx.fill(); if (byCity(L.city, { london: false, new_york: true, berlin: false })) { ctx.fillStyle = '#1f2024'; for (let i = 0; i < 6; i++) { ctx.fillRect(-len * 0.25 + i * 6, (i % 2 ? 0 : 3) + wid * 0.23, 5, 3); ctx.fillRect(-len * 0.25 + i * 6, (i % 2 ? 0 : 3) - wid * 0.32, 5, 3); } } }
      if (police) siren(ctx, L, r, -len * 0.04, wid);
    });
    return;
  }
  // Tall things: slabs with a band of windows (two, on a double-decker).
  const trailerLook = id === 'lorry' && (r.load ?? -1) < 0 && len > 90;
  const decker = id === 'bus' && byCity(L.city, { london: true, new_york: false, berlin: true });
  const steps: [number, string][] = [[2, low], [z * 0.18, side]];
  if (id === 'bus' || id === 'team_bus' || id === 'tram') {
    if (decker) steps.push([z * 0.3, darkGlass], [z * 0.42, glass], [z * 0.5, side], [z * 0.58, byCity(L.city, { london: '#e8dcc0', new_york: side, berlin: side })], [z * 0.7, darkGlass], [z * 0.86, glass]);
    else steps.push([z * 0.42, side], [z * 0.58, darkGlass], [z * 0.82, glass]);
  } else steps.push([z * 0.4, side], [z * 0.62, side], [z * 0.84, side]);
  for (const [at, c] of steps) slab(ctx, e, r, at, 0, len, wid, c === glass || c === darkGlass ? 5 : 6, c);
  on(ctx, e, r, z * 0.3, () => lamps(ctx, len, wid, r));
  slab(ctx, e, r, z, 0, len - 2, wid - 2, 6, trailerLook ? '#b9a27a' : id === 'milk' ? '#f6f1e2' : tint);
  on(ctx, e, r, z, () => {
    // The windscreen, up front, so you can always tell which way it is going.
    ctx.fillStyle = darkGlass; round(ctx, len / 2 - (id === 'bus' || id === 'tram' ? 8 : 20), -wid * 0.4, id === 'bus' || id === 'tram' ? 6 : 10, wid * 0.8, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1.4; round(ctx, -len / 2 + 5, -wid / 2 + 5, len - (id === 'bus' || id === 'tram' ? 18 : 32), wid - 10, 4); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(-len / 2 + 8, -wid * 0.3, len * 0.66, 4);
    if (id === 'bus') { ctx.fillStyle = byCity(L.city, { london: '#f0e4c8', new_york: '#f0e4c8', berlin: '#f4e6a4' }); ctx.fillRect(-len / 2 + 6, -2.5, len - 24, 5); ctx.fillStyle = 'rgba(0,0,0,0.14)'; for (let i = 0; i < 3; i++) { round(ctx, -len * 0.3 + i * len * 0.24, -6, 12, 12, 3); ctx.fill(); } }
    if (id === 'tram') { ctx.strokeStyle = '#4a4a4c'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-10, -9); ctx.lineTo(8, 0); ctx.lineTo(-10, 9); ctx.stroke(); }
    if (id === 'milk') { for (let i = 0; i < 12; i++) dot(ctx, -len * 0.38 + (i % 6) * 8, i < 6 ? -6 : 6, 2.8, i % 3 ? '#cfd8dc' : '#9db4bf'); }
    if (id === 'ambulance') { const blue = byCity(L.city, { london: '#2f6fd0', new_york: '#d8442f', berlin: '#2f6fd0' }); ctx.fillStyle = blue; ctx.fillRect(-14, -3.5, 20, 7); ctx.fillRect(-7.5, -10, 7, 20); ctx.fillStyle = byCity(L.city, { london: '#d9a02c', new_york: '#c2412e', berlin: '#c2412e' }); ctx.fillRect(-len / 2 + 5, -wid / 2 + 2, len * 0.7, 3); ctx.fillRect(-len / 2 + 5, wid / 2 - 5, len * 0.7, 3); if (r.alarm) siren(ctx, L, r, len * 0.2, wid); }
    if (id === 'team_bus') { ctx.fillStyle = '#7a2f3d'; ctx.fillRect(-len / 2 + 4, -3, len - 28, 6); for (let i = 0; i < 6; i++) { const y = (hash01(i + 3) - 0.5) * 12; ctx.fillStyle = pick(['#8b5a32', '#2f5a86', '#b0432f', '#4c7a45'], i * 7); round(ctx, -len * 0.36 + i * 10.5, y - 5, 9, 10, 3); ctx.fill(); } dot(ctx, len * 0.18, 6, 4.4, '#f1ece0'); dot(ctx, len * 0.18, 6, 1.6, '#26262a'); }
    if (id === 'tour_van') { ctx.fillStyle = '#f0a03c'; ctx.beginPath(); ctx.moveTo(-len / 2 + 4, -wid / 2 + 4); ctx.lineTo(len * 0.1, -wid / 2 + 4); ctx.lineTo(-len * 0.2, wid / 2 - 4); ctx.lineTo(-len / 2 + 4, wid / 2 - 4); ctx.fill(); for (const [a, b] of [[-20, -8], [-20, 8], [-2, 0]] as const) { ctx.fillStyle = '#1d1a22'; round(ctx, a - 7, b - 7, 14, 14, 2); ctx.fill(); dot(ctx, a, b, 4.4, '#55505f'); } }
    if (id === 'van') { ctx.fillStyle = shade(tint, 0.28); round(ctx, -len * 0.34, -7, len * 0.44, 14, 4); ctx.fill(); ctx.fillStyle = tint; for (const q of [-9, 0, 9]) ctx.fillRect(-len * 0.12 + q - 2, -4, 4, 8); }
    if (id === 'lorry' && trailerLook) { ctx.strokeStyle = 'rgba(80,60,30,0.4)'; for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-len / 2 + i * 15, -wid / 2 + 3); ctx.lineTo(-len / 2 + i * 15, wid / 2 - 3); ctx.stroke(); } }
  });
}
function lamps(ctx: Ctx, len: number, wid: number, r: Ride): void {
  for (const q of [-1, 1]) {
    dot(ctx, len / 2 - 3, q * wid * 0.33, 3.2, '#fff2c0');
    ctx.fillStyle = r.braking ? '#ff3b2a' : '#8e2a22'; ctx.fillRect(-len / 2, q * wid * 0.34 - 3, 3.4, 6);
    if (r.blink && r.blink === q && Math.floor(r.ms / 260) % 2 === 0) { dot(ctx, len / 2 - 5, q * wid * 0.46, 4, '#ffb02a'); dot(ctx, -len / 2 + 4, q * wid * 0.46, 4, '#ffb02a'); }
  }
}
function siren(ctx: Ctx, L: Look, r: Ride, x: number, wid: number): void {
  const flip = Math.floor(r.ms / 150) % 2 === 0; const a = byCity(L.city, { london: '#4aa3ff', new_york: '#ff4a35', berlin: '#4aa3ff' }); const b = byCity(L.city, { london: false, new_york: true, berlin: false }) && L.year > 1975 ? '#4aa3ff' : a;
  ctx.fillStyle = r.alarm && flip ? a : '#25406a'; round(ctx, x - 3, -wid * 0.24, 6, wid * 0.2, 2); ctx.fill(); ctx.fillStyle = r.alarm && !flip ? b : '#25406a'; round(ctx, x - 3, wid * 0.04, 6, wid * 0.2, 2); ctx.fill();
}
/** The lorry's trailer, with whatever is left on it. */
export function drawTrailer(ctx: Ctx, e: Eye, t: { x: number; y: number; h: number }, len: number, wid: number, load: number, ms: number, lean: number): void {
  ctx.save(); ctx.translate(t.x + 4, t.y + 5); ctx.rotate(t.h); ctx.fillStyle = 'rgba(10,10,20,0.3)'; round(ctx, -len / 2, -wid / 2, len, wid + 3, 4); ctx.fill(); ctx.fillStyle = '#17171a'; for (const a of [-0.36, -0.22]) for (const q of [-1, 1]) ctx.fillRect(len * a - 6, q * (wid / 2) - 3, 13, 6); ctx.restore();
  slab(ctx, e, t, 6, 0, len, wid, 3, '#4a3a2a'); slab(ctx, e, t, 11, 0, len, wid, 3, '#93744a');
  on(ctx, e, t, 11, () => { ctx.strokeStyle = 'rgba(50,34,18,0.45)'; ctx.lineWidth = 1.2; for (let i = 1; i < 9; i++) { ctx.beginPath(); ctx.moveTo(-len / 2 + (len * i) / 9, -wid / 2); ctx.lineTo(-len / 2 + (len * i) / 9, wid / 2); ctx.stroke(); } });
  for (let i = 0; i < load; i++) {
    const bx = -len * 0.36 + (i % 3) * len * 0.33; const by = (i < 3 ? -1 : 1) * wid * 0.23 + lean * 3 * Math.sin(ms / 90 + i);
    const f = Math.cos(t.h); const g = Math.sin(t.h); const at = { x: t.x + f * bx - g * by, y: t.y + g * bx + f * by };
    for (const [z, c, q] of [[13, '#5a371e', 9], [20, '#8a5a30', 10], [27, '#7a4c28', 9.4], [30, '#a8743f', 8.4]] as const) { const p = up(e, at.x, at.y, z); dot(ctx, p.x, p.y, q * lift(z), c); }
    const p = up(e, at.x, at.y, 30); ctx.strokeStyle = '#3a3a3d'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(p.x, p.y, 8.4 * lift(30), 0, Math.PI * 2); ctx.stroke();
  }
}

/** From the side, for the last picture. `x` is the middle, `y` the road, facing right. */
export function drawSide(ctx: Ctx, L: Look, id: VehicleId | 'police', x: number, y: number, w: number, o: { alarm?: boolean; ms?: number; load?: number; battered?: number; open?: boolean } = {}): void {
  const tall = id === 'bus' && byCity(L.city, { london: true, new_york: false, berlin: true }) ? 0.5 : id === 'cab' || id === 'car' || id === 'police' ? 0.27 : 0.4; const h = w * tall;
  const body = id === 'bus' ? L.bus : id === 'cab' ? L.cab : id === 'ambulance' ? '#efeadb' : id === 'team_bus' ? '#e9e1cb' : id === 'tour_van' ? '#4a2f63' : id === 'dark_van' ? '#2a2e33' : id === 'lorry' ? '#365a78' : id === 'police' ? '#e4e8ea' : id === 'van' ? pick(L.cars, 5) : pick(L.cars, 11);
  const glass = L.night ? '#ffdf95' : '#a9cad4'; const wheel = w * 0.062;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(0, 2, w * 0.54, w * 0.035, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = Math.max(1.5, w * 0.006); ctx.strokeStyle = 'rgba(20,18,22,0.75)';
  const box = (a: number, b: number, c: number, d: number, r: number, fill: string, line = true): void => { ctx.fillStyle = fill; round(ctx, a, b, c, d, r); ctx.fill(); if (line) ctx.stroke(); };
  const lift0 = wheel * 0.9;
  if (tall < 0.3) {
    ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(-w * 0.27, -lift0 - h * 0.42); ctx.quadraticCurveTo(-w * 0.2, -lift0 - h * 0.95, -w * 0.08, -lift0 - h * 0.95); ctx.lineTo(w * 0.08, -lift0 - h * 0.95); ctx.quadraticCurveTo(w * 0.17, -lift0 - h * 0.9, w * 0.22, -lift0 - h * 0.42); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = glass; ctx.beginPath(); ctx.moveTo(-w * 0.21, -lift0 - h * 0.46); ctx.quadraticCurveTo(-w * 0.17, -lift0 - h * 0.85, -w * 0.08, -lift0 - h * 0.85); ctx.lineTo(-w * 0.015, -lift0 - h * 0.85); ctx.lineTo(-w * 0.015, -lift0 - h * 0.46); ctx.fill(); ctx.beginPath(); ctx.moveTo(w * 0.015, -lift0 - h * 0.46); ctx.lineTo(w * 0.015, -lift0 - h * 0.85); ctx.lineTo(w * 0.08, -lift0 - h * 0.85); ctx.quadraticCurveTo(w * 0.13, -lift0 - h * 0.8, w * 0.17, -lift0 - h * 0.46); ctx.fill();
    box(-w / 2, -lift0 - h * 0.5, w, h * 0.5, h * 0.16, body);
    if (id === 'cab') box(-w * 0.02, -lift0 - h * 1.08, w * 0.1, h * 0.14, 3, '#ffc63a');
    if (id === 'police') { ctx.fillStyle = byCity(L.city, { london: '#d8652a', new_york: '#d8652a', berlin: '#3f7a4e' }); ctx.fillRect(-w * 0.45, -lift0 - h * 0.34, w * 0.9, h * 0.1); }
  } else if (id === 'lorry') {
    // Cab in front, flat bed behind.
    box(-w * 0.56, -lift0 - h * 0.3, w * 0.8, h * 0.16, 2, '#93744a'); ctx.fillStyle = '#4a3a2a'; ctx.fillRect(-w * 0.56, -lift0 - h * 0.14, w * 0.8, h * 0.06);
    ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(w * 0.26, -lift0); ctx.lineTo(w * 0.26, -lift0 - h * 0.92); ctx.lineTo(w * 0.42, -lift0 - h * 0.92); ctx.lineTo(w * 0.45, -lift0 - h * 0.5); ctx.lineTo(w * 0.5, -lift0 - h * 0.44); ctx.lineTo(w * 0.5, -lift0); ctx.closePath(); ctx.fill(); ctx.stroke(); box(w * 0.3, -lift0 - h * 0.84, w * 0.12, h * 0.32, 4, glass);
    ctx.fillStyle = shade(body, -0.3); ctx.fillRect(w * 0.26, -lift0 - h * 0.12, w * 0.24, h * 0.12);
  } else {
    const van = id !== 'bus' && id !== 'team_bus';
    if (van) { ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(-w / 2, -lift0); ctx.lineTo(-w / 2, -lift0 - h * 0.94); ctx.quadraticCurveTo(-w / 2, -lift0 - h, -w * 0.47, -lift0 - h); ctx.lineTo(w * 0.24, -lift0 - h); ctx.quadraticCurveTo(w * 0.3, -lift0 - h, w * 0.33, -lift0 - h * 0.9); ctx.lineTo(w * 0.42, -lift0 - h * 0.5); ctx.lineTo(w * 0.5, -lift0 - h * 0.42); ctx.lineTo(w * 0.5, -lift0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = shade(body, -0.22); ctx.fillRect(-w / 2, -lift0 - h * 0.1, w, h * 0.1); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.moveTo(w * 0.14, -lift0 - h * 0.96); ctx.lineTo(w * 0.14, -lift0 - h * 0.1); ctx.moveTo(-w * 0.18, -lift0 - h * 0.96); ctx.lineTo(-w * 0.18, -lift0 - h * 0.1); ctx.stroke(); ctx.strokeStyle = 'rgba(20,18,22,0.75)'; }
    else box(-w / 2, -lift0 - h, w, h, w * 0.03, body);
    if (id === 'bus' || id === 'team_bus') {
      const rows = id === 'bus' && byCity(L.city, { london: true, new_york: false, berlin: true }) ? [0.1, 0.56] : [0.16];
      for (const r of rows) for (let i = 0; i < 7; i++) box(-w * 0.46 + i * w * 0.128, -lift0 - h * (1 - r), w * 0.105, h * (rows.length > 1 ? 0.25 : 0.34), 4, glass, false);
      ctx.fillStyle = id === 'bus' ? '#e8dcc0' : '#7a2f3d'; ctx.fillRect(-w / 2, -lift0 - h * (rows.length > 1 ? 0.55 : 0.4), w, h * 0.06);
      box(w * 0.36, -lift0 - h * (rows.length > 1 ? 0.45 : 0.62), w * 0.11, h * (rows.length > 1 ? 0.45 : 0.6), 4, shade(body, -0.35));
    } else {
      ctx.fillStyle = glass; ctx.beginPath(); ctx.moveTo(w * 0.17, -lift0 - h * 0.86); ctx.lineTo(w * 0.3, -lift0 - h * 0.86); ctx.lineTo(w * 0.385, -lift0 - h * 0.5); ctx.lineTo(w * 0.17, -lift0 - h * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (id === 'van') { ctx.fillStyle = '#f0e4c8'; round(ctx, -w * 0.42, -lift0 - h * 0.76, w * 0.5, h * 0.34, 6); ctx.fill(); ctx.fillStyle = body; ctx.fillRect(-w * 0.26, -lift0 - h * 0.7, w * 0.16, h * 0.22); ctx.fillStyle = '#f0e4c8'; ctx.fillRect(-w * 0.19, -lift0 - h * 0.7, w * 0.02, h * 0.22); ctx.fillRect(-w * 0.26, -lift0 - h * 0.61, w * 0.16, h * 0.03); }
      if (id === 'ambulance') { ctx.fillStyle = byCity(L.city, { london: '#2f6fd0', new_york: '#d8442f', berlin: '#2f6fd0' }); ctx.fillRect(-w * 0.17, -lift0 - h * 0.62, w * 0.16, h * 0.14); ctx.fillRect(-w * 0.115, -lift0 - h * 0.76, w * 0.05, h * 0.42); ctx.fillStyle = '#d9a02c'; ctx.fillRect(-w / 2, -lift0 - h * 0.18, w, h * 0.07); }
      if (id === 'tour_van') { ctx.fillStyle = '#f0a03c'; ctx.beginPath(); ctx.moveTo(-w * 0.5, -lift0 - h * 0.9); ctx.quadraticCurveTo(-w * 0.1, -lift0 - h * 0.2, w * 0.24, -lift0 - h * 0.5); ctx.lineTo(w * 0.24, -lift0 - h * 0.3); ctx.quadraticCurveTo(-w * 0.1, -lift0, -w * 0.5, -lift0 - h * 0.5); ctx.fill(); }
      if (o.open) { box(-w * 0.52, -lift0 - h * 0.9, w * 0.1, h * 0.84, 3, '#0f1013'); }
    }
  }
  if (o.alarm || id === 'police') { const flip = Math.floor((o.ms ?? 0) / 160) % 2 === 0; dot(ctx, 0, -lift0 - h * (tall < 0.3 ? 1.02 : 1.05), w * 0.025, flip ? '#4aa3ff' : '#21406e'); }
  if ((o.battered ?? 0) > 0.4) { ctx.strokeStyle = 'rgba(20,18,20,0.7)'; ctx.beginPath(); ctx.moveTo(w * 0.34, -lift0 - h * 0.4); ctx.lineTo(w * 0.42, -lift0 - h * 0.25); ctx.lineTo(w * 0.36, -lift0 - h * 0.12); ctx.moveTo(-w * 0.3, -lift0 - h * 0.3); ctx.lineTo(-w * 0.2, -lift0 - h * 0.16); ctx.stroke(); }
  dot(ctx, w * 0.485, -lift0 - h * (tall < 0.3 ? 0.3 : 0.24), w * 0.02, '#ffeeb0');
  for (const q of [-0.3, 0.3]) { dot(ctx, w * q, -wheel, wheel, '#19191c'); dot(ctx, w * q, -wheel, wheel * 0.5, '#b9bcbf'); }
  ctx.restore();
}
