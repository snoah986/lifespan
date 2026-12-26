/** The Run — people, animals and everything that is happening in the street, seen from above. */
import { byCity } from '../../world/countries';
import { drawTopdownPerson, lookFor, type LookOptions, type PersonLook } from '../kit';
import { hash01 } from './city';
import { drawRide, drawTrailer } from './drawVehicles';
import { type Ctx, dot, type Eye, inView, lift, type Look, pick, round, up } from './look';
import type { Hazard, RunState, Stop } from './state';
import { beamHeading, PATROL_RANGE, PATROL_SPREAD } from './trouble';

/** People are drawn a little larger than life, or nobody would see them jump. */
const BIG = 1.34;
const looks = new Map<string, PersonLook>();
export function faceOf(year: number, seed: number, o: LookOptions = {}): PersonLook {
  const key = `${year}:${seed}:${o.outfit ?? ''}:${o.age ?? ''}`; let l = looks.get(key); if (!l) { if (looks.size > 700) looks.clear(); l = lookFor(year, seed, o); looks.set(key, l); } return l;
}
function someone(ctx: Ctx, L: Look, x: number, y: number, h: number, seed: number, moving: boolean, phase: number, o: LookOptions = {}, radius = 9.5): void {
  radius *= BIG; ctx.fillStyle = 'rgba(10,10,20,0.24)'; ctx.beginPath(); ctx.ellipse(x + 3, y + 4, radius, radius * 0.8, 0, 0, Math.PI * 2); ctx.fill();
  drawTopdownPerson(ctx, { x, y, facing: h, moving, phase, look: faceOf(L.year, seed, o), radius });
}
/** Arms up: a wave, a fist, or surprise. */
function arms(ctx: Ctx, L: Look, x: number, y: number, h: number, seed: number, wave: number, both: boolean): void {
  const l = faceOf(L.year, seed); ctx.strokeStyle = l.top; ctx.lineWidth = 5; for (const q of both ? [-1, 1] : [1]) { const a = h + q * (1.1 + wave * 0.35); const ex = x + Math.cos(a) * 20; const ey = y + Math.sin(a) * 20; ctx.beginPath(); ctx.moveTo(x + Math.cos(h + q * 1.57) * 7, y + Math.sin(h + q * 1.57) * 7); ctx.lineTo(ex, ey); ctx.stroke(); dot(ctx, ex, ey, 3.6, l.skin); }
}
export function drawPeds(ctx: Ctx, s: RunState, e: Eye, L: Look): void {
  for (const p of s.peds) {
    if (!inView(e, p.x, p.y, 20)) continue;
    if (p.mode === 'leap') { const t = Math.min(1, p.t / 420); const z = Math.sin(t * Math.PI) * 26; const q = up(e, p.x, p.y, z); dot(ctx, p.x + 4, p.y + 5, 8, 'rgba(10,10,20,0.25)'); ctx.save(); ctx.translate(q.x, q.y); ctx.scale(1 + z / 90, 1 + z / 90); ctx.translate(-q.x, -q.y); drawTopdownPerson(ctx, { x: q.x, y: q.y, facing: p.h, moving: true, phase: (s.ms / 160) % 1, look: faceOf(L.year, p.seed), radius: 9.5 * BIG }); arms(ctx, L, q.x, q.y, p.h, p.seed, Math.sin(s.ms / 40), true); ctx.restore(); if (faceOf(L.year, p.seed).hairStyle === 'hat') hat(ctx, p.x - p.lx * 22, p.y - p.ly * 22, t); continue; }
    someone(ctx, L, p.x, p.y, p.h, p.seed, p.mode === 'walk', p.phase);
    if (p.mode === 'fist') arms(ctx, L, p.x, p.y, p.h, p.seed, Math.sin(s.ms / 70), p.seed % 2 === 0);
    else if (s.rain > 0.5 && p.seed % 5 < 3) umbrella(ctx, e, p.x, p.y, p.seed);
    else if (p.seed % 7 === 0) { ctx.fillStyle = pick(['#8a5a34', '#b0432f', '#3f6447'], p.seed); round(ctx, p.x + Math.cos(p.h + 1.6) * 11 - 4, p.y + Math.sin(p.h + 1.6) * 11 - 4, 8, 8, 2); ctx.fill(); }
  }
}
function hat(ctx: Ctx, x: number, y: number, t: number): void { ctx.save(); ctx.translate(x, y - Math.sin(t * Math.PI) * 14); ctx.rotate(t * 7); ctx.fillStyle = '#4a3a2c'; ctx.beginPath(); ctx.ellipse(0, 0, 8, 6.4, 0, 0, Math.PI * 2); ctx.fill(); dot(ctx, 0, 0, 4.4, '#5e4a38'); ctx.restore(); }
function umbrella(ctx: Ctx, e: Eye, x: number, y: number, seed: number): void { const p = up(e, x, y, 22); const c = pick(['#22242a', '#22242a', '#a3322c', '#2f5a86', '#d0a63c'], seed); dot(ctx, p.x, p.y, 19, c); ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI + seed; ctx.moveTo(p.x - Math.cos(a) * 19, p.y - Math.sin(a) * 19); ctx.lineTo(p.x + Math.cos(a) * 19, p.y + Math.sin(a) * 19); } ctx.stroke(); }

export function drawHazards(ctx: Ctx, s: RunState, e: Eye, L: Look): void {
  for (const h of s.hazards) {
    if (!inView(e, h.x, h.y, 60) || h.kind === 'pullout') continue;
    const airborne = h.phase === 'leap' ? Math.sin(Math.min(1, h.t / 420) * Math.PI) * 24 : 0; const q = up(e, h.x, h.y, airborne); const moving = h.phase === 'cross'; const step = (h.t / 620) % 1;
    if (h.kind === 'patrol') { drawRide(ctx, e, L, { look: 'police', x: h.x, y: h.y, h: parkedAlong(h), len: 68, wid: 30, z: 18, tint: 1, ms: s.ms, alarm: h.hit }); continue; }
    if (h.kind === 'bobby') { someone(ctx, L, h.x, h.y, beamHeading(h), h.seed, false, 0, { outfit: 'uniform' }, 10.5); dot(ctx, h.x + Math.cos(beamHeading(h)) * 13, h.y + Math.sin(beamHeading(h)) * 13, 3, '#fff3b0'); continue; }
    if (h.kind === 'dog') { dog(ctx, q.x, q.y, h.phase === 'leap' ? h.h + Math.PI : h.h, s.ms, h.seed); continue; }
    if (h.kind === 'glass') {
      const ax = -h.cy; const ay = h.cx;
      for (const k of [-1, 1]) someone(ctx, L, h.x + ax * 34 * k, h.y + ay * 34 * k, h.h, h.seed + k, moving, (step + (k > 0 ? 0.5 : 0)) % 1, { outfit: 'overalls' });
      if (h.hit) { for (let i = 0; i < 22; i++) { const d = Math.min(1, h.t / 260) * (10 + hash01(i + h.seed) * 62); const a = hash01(i * 5 + h.seed) * Math.PI * 2; ctx.fillStyle = i % 2 ? '#dff3f6' : '#a9d3dc'; ctx.save(); ctx.translate(h.x + Math.cos(a) * d, h.y + Math.sin(a) * d); ctx.rotate(a * 3); ctx.fillRect(-3, -1.5, 6, 3); ctx.restore(); } }
      else { const p = up(e, h.x, h.y, 12); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(ay, ax)); ctx.fillStyle = 'rgba(205,238,244,0.75)'; ctx.fillRect(-32, -5, 64, 10); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.strokeRect(-32, -5, 64, 10); const g = ((s.ms / 700) % 1) * 56 - 28; ctx.beginPath(); ctx.moveTo(g - 4, 5); ctx.lineTo(g + 4, -5); ctx.stroke(); ctx.restore(); }
      continue;
    }
    // The reader: nose in the paper, or in the telephone.
    someone(ctx, L, q.x, q.y, h.phase === 'leap' ? h.h + Math.PI : h.h, h.seed, h.phase !== 'done', step, {}, 10.5 + airborne * 0.08);
    if (h.phase === 'leap') { arms(ctx, L, q.x, q.y, h.h + Math.PI, h.seed, Math.sin(s.ms / 40), true); ctx.fillStyle = '#efe9d8'; for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(h.x + h.cx * (12 + i * 9) + i * 5, h.y + h.cy * (12 + i * 9) - airborne); ctx.rotate(i + h.t / 90); ctx.fillRect(-6, -4, 12, 8); ctx.restore(); } }
    else if (h.phase === 'cross') { ctx.save(); ctx.translate(q.x + Math.cos(h.h) * 13, q.y + Math.sin(h.h) * 13); ctx.rotate(h.h); if (L.year < 2009) { ctx.fillStyle = '#f2ecdc'; ctx.fillRect(-3, -11, 6, 22); ctx.fillStyle = '#5a564d'; for (let i = -2; i < 3; i++) ctx.fillRect(-1.6, i * 4 - 1, 3.4, 1.4); } else { ctx.fillStyle = '#22252b'; ctx.fillRect(-2, -3.4, 5, 7); ctx.fillStyle = '#9fd4ff'; ctx.fillRect(-1, -2.4, 3, 5); } ctx.restore(); }
    else arms(ctx, L, h.x, h.y, Math.atan2(s.me.y - h.y, s.me.x - h.x), h.seed, Math.sin(s.ms / 70), false);
  }
}
const parkedAlong = (h: Hazard): number => (Math.abs(h.cx) > 0.5 ? (Math.sin(h.h) > 0 ? Math.PI / 2 : -Math.PI / 2) : Math.cos(h.h) > 0 ? 0 : Math.PI);
function dog(ctx: Ctx, x: number, y: number, h: number, ms: number, seed: number): void {
  const c = pick(['#8a5a34', '#e8dcc4', '#2f2a28', '#b98a54'], seed); ctx.save(); ctx.translate(x, y); ctx.rotate(h); ctx.scale(1.35, 1.35); const k = Math.sin(ms / 55) * 4; ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-10, -3, 24, 9); ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-9 - k, 5); ctx.moveTo(-6, 0); ctx.lineTo(-9 + k, -5); ctx.moveTo(6, 0); ctx.lineTo(9 + k, 5); ctx.moveTo(6, 0); ctx.lineTo(9 - k, -5); ctx.moveTo(-9, 0); ctx.lineTo(-17, Math.sin(ms / 45) * 5); ctx.stroke(); ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, 0, 11, 5, 0, 0, Math.PI * 2); ctx.fill(); dot(ctx, 12, 0, 5, c); ctx.fillStyle = '#d84a3a'; ctx.fillRect(6.4, -4.5, 2, 9); dot(ctx, 17, 0, 1.8, '#17171a'); ctx.restore();
}

/** Torch beams and headlamps on the road, over the dark. */
export function drawBeams(ctx: Ctx, s: RunState, e: Eye): void {
  if (s.skin.mode !== 'quiet') return;
  for (const h of s.hazards) {
    if ((h.kind !== 'patrol' && h.kind !== 'bobby') || !inView(e, h.x, h.y, PATROL_RANGE)) continue;
    const a = beamHeading(h); const g = ctx.createRadialGradient(h.x, h.y, 10, h.x, h.y, PATROL_RANGE); const hot = h.hit; g.addColorStop(0, hot ? 'rgba(255,120,80,0.75)' : 'rgba(255,240,170,0.7)'); g.addColorStop(1, hot ? 'rgba(255,80,50,0.12)' : 'rgba(255,225,130,0.1)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.arc(h.x, h.y, PATROL_RANGE, a - PATROL_SPREAD / 2, a + PATROL_SPREAD / 2); ctx.closePath(); ctx.fill();
  }
}

/** The stop you are going to: who is there, what is there, and the bay to pull into. */
export function drawStop(ctx: Ctx, s: RunState, e: Eye, L: Look, st: Stop): void {
  if (!inView(e, st.x, st.y, 160) || (st.phase !== 'ahead' && st.phase !== 'serving' && s.ms - st.sinceMs > 9000)) return;
  const d = { x: Math.cos(st.h), y: Math.sin(st.h) }; const n = { x: (st.kx - st.x), y: (st.ky - st.y) }; const l = Math.hypot(n.x, n.y) || 1; n.x /= l; n.y /= l;
  const at = (a: number, o: number): { x: number; y: number } => ({ x: st.kx + d.x * a + n.x * o, y: st.ky + d.y * a + n.y * o });
  const live = st === s.stop; const face = Math.atan2(-n.y, -n.x);
  if (live) {
    const pulse = 0.6 + 0.4 * Math.sin(s.ms / 220); const len = s.me.spec.len + (s.me.spec.trailer ? 60 : 0) + 52; const wid = s.me.spec.wid + 26;
    ctx.save(); ctx.translate(st.x, st.y); ctx.rotate(st.h);
    if (st.kind === 'gate') { ctx.fillStyle = L.guide; for (let i = 0; i < 3; i++) { const p = ((s.ms / 700 + i / 3) % 1) * 130 - 65; ctx.globalAlpha = 0.85 - Math.abs(p) / 90; ctx.beginPath(); ctx.moveTo(p, -46); ctx.lineTo(p + 26, 0); ctx.lineTo(p, 46); ctx.lineTo(p + 16, 46); ctx.lineTo(p + 42, 0); ctx.lineTo(p + 16, -46); ctx.closePath(); ctx.fill(); } ctx.globalAlpha = 1; }
    else {
      ctx.globalAlpha = 0.2 + 0.18 * pulse; ctx.fillStyle = L.guide; round(ctx, -len / 2, -wid / 2, len, wid, 10); ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = L.guide; ctx.lineWidth = 4; ctx.setLineDash([20, 12]); ctx.lineDashOffset = -s.ms / 40; round(ctx, -len / 2, -wid / 2, len, wid, 10); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  const box = (a: number, o: number, w: number, dep: number, z: number, side: string, top: string): void => { for (const [q, c] of [[0, side], [z * 0.5, side], [z, top]] as const) { const p = at(a, o); const v = up(e, p.x, p.y, q); ctx.save(); ctx.translate(v.x, v.y); ctx.rotate(st.h); ctx.scale(lift(q), lift(q)); ctx.fillStyle = c; round(ctx, -w / 2, -dep / 2, w, dep, 3); ctx.fill(); ctx.restore(); } };
  const crowd = (count: number, spread: number, o: LookOptions, cheer: boolean): void => { for (let i = 0; i < count; i++) { const boarding = st.phase === 'serving' && st.kind !== 'venue' ? Math.min(1, Math.max(0, (s.ms - st.sinceMs - i * 130) / 420)) : st.phase === 'done' && st.kind !== 'venue' ? 1 : 0; if (boarding >= 1) continue; const p = at(-24 + (i - count / 2) * spread * (i % 2 ? 1 : 0.94), (i % 2) * 11 - boarding * 30); const bob = Math.sin(s.ms / 200 + i * 2) * 1.6; someone(ctx, L, p.x + bob, p.y, face + Math.sin(s.ms / 900 + i) * 0.4, st.seed + i * 17, boarding > 0, (s.ms / 400) % 1, o); if (cheer || (st.sulk && i % 2 === 0)) arms(ctx, L, p.x + bob, p.y, face, st.seed + i * 17, Math.sin(s.ms / 90 + i), true); } };
  switch (st.kind) {
    case 'shelter': box(34, 17, 74, 17, 30, 'rgba(150,190,200,0.4)', byCity(L.city, { london: '#8f2a26', new_york: '#3f6f63', berlin: '#3f6f63' })); { const p = at(-34, -7); const v = up(e, p.x, p.y, 40); ctx.strokeStyle = '#33383c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(v.x, v.y); ctx.stroke(); dot(ctx, v.x, v.y, 9, '#c22d2a'); dot(ctx, v.x, v.y, 6, '#f6f1e2'); ctx.fillStyle = '#c22d2a'; ctx.fillRect(v.x - 9, v.y - 2, 18, 4); } crowd(st.waiting, 15, {}, false); break;
    case 'school': box(60, 26, 90, 12, 44, L.bricks[0]!, L.roofs[0]!); crowd(st.waiting, 14, { outfit: 'sport', age: 0 }, true); for (let i = 0; i < 4; i++) { const p = at(-60 + i * 12, 12); dot(ctx, p.x, p.y, 4.6, i === 2 ? '#f1ece0' : '#8b5a32'); } break;
    case 'hail': case 'mate': if (st.phase === 'ahead' || st.phase === 'serving') { const p = at(0, st.phase === 'serving' ? -Math.min(24, (s.ms - st.sinceMs) / 40) : 0); someone(ctx, L, p.x, p.y, face, st.seed, false, 0, { outfit: st.kind === 'mate' ? 'coat' : 'suit' }, 11); arms(ctx, L, p.x, p.y, face, st.seed, Math.sin(s.ms / 90), st.sulk > 0); if (st.kind === 'mate') { for (let i = 0; i < 2; i++) { const b = at(-14 + i * 28, 4); dot(ctx, b.x, b.y, 7, '#8a7148'); ctx.fillStyle = '#e8d9a0'; ctx.fillRect(b.x - 2, b.y - 8, 4, 3); } } } break;
    case 'patient': { const p = at(6, 6 - (st.phase === 'serving' ? Math.min(30, (s.ms - st.sinceMs) / 30) : 0)); if (st.phase === 'ahead' || st.phase === 'serving') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(st.h); ctx.fillStyle = '#f4f0e6'; round(ctx, -20, -8, 40, 16, 4); ctx.fill(); ctx.fillStyle = '#b04a3e'; round(ctx, -8, -8, 26, 16, 4); ctx.fill(); dot(ctx, -14, 0, 5, '#e6bd97'); ctx.restore(); } for (const q of [-1, 1]) { const w = at(6 + q * 28, 6); someone(ctx, L, w.x, w.y, st.h + (q > 0 ? Math.PI : 0), st.seed + q, false, 0, { outfit: q > 0 ? 'casual' : 'doctor' }, 10); } arms(ctx, L, at(34, 6).x, at(34, 6).y, face, st.seed + 1, Math.sin(s.ms / 80), true); break; }
    case 'hospital': box(0, 24, 130, 18, 40, '#cfd8d6', '#f2f5f2'); { const p = at(0, 24); const v = up(e, p.x, p.y, 41); ctx.save(); ctx.translate(v.x, v.y); ctx.rotate(st.h); ctx.fillStyle = '#2f6fd0'; round(ctx, -11, -8, 22, 16, 3); ctx.fill(); ctx.fillStyle = '#ffffff'; ctx.fillRect(-6, -5, 3, 10); ctx.fillRect(3, -5, 3, 10); ctx.fillRect(-4, -1.5, 8, 3); ctx.restore(); } for (let i = 0; i < 3; i++) { const p = at(-34 + i * 30, 2); someone(ctx, L, p.x, p.y, face, st.seed + i, false, 0, { outfit: 'doctor' }, 10); } break;
    case 'doorstep': box(-26, 20, 26, 12, 6, '#8f8576', '#d8cfbb'); { const p = at(8, 4); someone(ctx, L, p.x, p.y, face, st.seed, false, 0, { outfit: st.seed % 2 ? 'dress' : 'casual', age: 0.6 }, 10.5); if (st.phase === 'ahead') arms(ctx, L, p.x, p.y, face, st.seed, Math.sin(s.ms / 110), st.sulk > 0); if (st.phase === 'done' || st.phase === 'serving') { const q = at(-6, -2); ctx.fillStyle = '#b98a52'; ctx.fillRect(q.x - 7, q.y - 6, 14, 12); ctx.fillStyle = '#e9dcb8'; ctx.fillRect(q.x - 1.5, q.y - 6, 3, 12); } } break;
    case 'yard': for (let i = 0; i < 3; i++) box(-60 + i * 34, 14, 26, 20, 16 + (i % 2) * 9, '#6b4a2a', '#b58a54'); for (const q of [0, 1]) { const p = at(46 + q * 18, 2); someone(ctx, L, p.x, p.y, face, st.seed + q, false, 0, { outfit: 'overalls' }, 10.5); } arms(ctx, L, at(46, 2).x, at(46, 2).y, face, st.seed, Math.sin(s.ms / 120), true); break;
    case 'venue': box(10, 27, 120, 14, 40, '#4a2a3a', '#7a2f4d'); for (let i = 0; i < 12; i++) { const p = at(-46 + i * 10.4, 18); const v = up(e, p.x, p.y, 40); dot(ctx, v.x, v.y, 3.6, (Math.floor(s.ms / 180) + i) % 3 ? '#ffd35c' : '#fff6d8'); } crowd(9, 13, { outfit: 'rocker' }, true); break;
    case 'backdoor': case 'quay': box(-30, 20, 30, 8, 26, '#26221e', '#4a4036'); for (let i = 0; i < 3; i++) if (st.phase !== 'done' || st.kind === 'backdoor') box(16 + i * 18, 10, 15, 15, 12, '#4d3620', '#8a6a40'); { const p = at(-8, 3); someone(ctx, L, p.x, p.y, face, st.seed, false, 0, { outfit: 'coat' }, 10.5); if (Math.floor(s.ms / 420) % 2 === 0) dot(ctx, p.x + Math.cos(face) * 13, p.y + Math.sin(face) * 13, 4, '#fff3b0'); } break;
    case 'lockup': box(0, 24, 112, 20, 34, '#4d4a4e', '#6a666c'); ctx.save(); { const p = at(0, 13); ctx.translate(p.x, p.y); ctx.rotate(st.h); } ctx.fillStyle = '#ffcf74'; ctx.fillRect(-26, -3, 52, 6); ctx.restore(); { const p = at(36, 0); someone(ctx, L, p.x, p.y, face, st.seed, false, 0, { outfit: 'overalls' }, 10.5); arms(ctx, L, p.x, p.y, face, st.seed, Math.sin(s.ms / 80), false); } break;
    case 'setdown': { const wed = st.final; box(0, 26, 70, 10, 46, L.bricks[4]!, L.trim); for (let i = 0; i < (wed ? 6 : 1); i++) { const p = at(-30 + i * 13, 4 + (i % 2) * 8); someone(ctx, L, p.x, p.y, face, st.seed + i, false, 0, { outfit: i === 2 ? 'dress' : 'suit' }, 10); if (wed) arms(ctx, L, p.x, p.y, face, st.seed + i, Math.sin(s.ms / 90 + i), i % 2 === 0); } break; }
    case 'gate': break;
  }
}

/** The way there, moving along the road. */
export function drawGuide(ctx: Ctx, s: RunState, e: Eye, L: Look): void {
  const line = s.line; const st = s.stop; if (!line || !st || st.phase !== 'ahead') return;
  ctx.fillStyle = L.guide; const flow = (s.ms / 9) % 62;
  for (let i = 0; i < 11; i++) {
    const at = s.lineS + s.me.spec.len / 2 + 34 + i * 62 + flow; if (at > line.length - 24) break;
    let k = 0; while (k + 2 < line.pts.length && at > line.at[k + 1]!) k++; const p = line.pts[k]!; const q = line.pts[k + 1]!; const h = Math.atan2(q.y - p.y, q.x - p.x); const t = at - line.at[k]!; const x = p.x + Math.cos(h) * t; const y = p.y + Math.sin(h) * t;
    ctx.save(); ctx.translate(x, y); ctx.rotate(h); ctx.globalAlpha = 0.72 * (1 - i / 12); ctx.beginPath(); ctx.moveTo(-7, -11); ctx.lineTo(7, 0); ctx.lineTo(-7, 11); ctx.lineTo(1, 11); ctx.lineTo(16, 0); ctx.lineTo(1, -11); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  ctx.globalAlpha = 1;
  const c = s.corner;
  if (c.d < 620 && c.d > -30) {
    // The turn itself, painted large; it lights when it is time to swing the tail.
    let k = 1; while (k + 1 < line.pts.length && Math.hypot(line.pts[k]!.x - c.x, line.pts[k]!.y - c.y) > 2) k++; const p = line.pts[k - 1]; if (!p) return; const h = Math.atan2(c.y - p.y, c.x - p.x); const q = Math.sign(c.bend);
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(h); ctx.lineCap = 'round'; ctx.globalAlpha = c.hot ? 1 : 0.55 + 0.25 * Math.sin(s.ms / 160); ctx.strokeStyle = c.hot ? '#ffffff' : L.guide; ctx.lineWidth = c.hot ? 19 : 14; ctx.beginPath(); ctx.moveTo(-72, 0); ctx.lineTo(-24, 0); ctx.quadraticCurveTo(0, 0, 0, q * 24); ctx.lineTo(0, q * 50); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-22, q * 46); ctx.lineTo(0, q * 74); ctx.lineTo(22, q * 46); ctx.stroke(); ctx.lineCap = 'butt'; ctx.restore(); ctx.globalAlpha = 1;
  }
}

export function drawClosures(ctx: Ctx, s: RunState, e: Eye, L: Look): void {
  for (const c of s.closures) {
    if (!inView(e, c.x, c.y, c.len / 2 + 80)) continue;
    const place = (a: number, o: number): { x: number; y: number } => (c.horizontal ? { x: c.x + a, y: c.y + o } : { x: c.x + o, y: c.y + a });
    if (c.kind === 'parade') {
      // A band, a banner and rather a lot of people who have right of way.
      const t = (s.ms / 26) % (c.len - 320);
      for (let r = 0; r < 7; r++) for (let k = -2; k <= 2; k++) { const a = -c.len / 2 + 180 + ((t + r * 58) % (c.len - 340)); const p = place(a, k * 26); someone(ctx, L, p.x, p.y, c.horizontal ? 0 : Math.PI / 2, r * 11 + k + 60, true, (s.ms / 520 + r * 0.5) % 1, { outfit: 'uniform' }, 10); if (r % 2 === 0) dot(ctx, p.x + (c.horizontal ? 11 : 0), p.y + (c.horizontal ? 0 : 11), 6, k % 2 ? '#e0b43c' : '#f4efe2'); }
      for (let i = 0; i < 26; i++) { const p = place(-c.len / 2 + 170 + ((i * 53) % (c.len - 340)), (hash01(i) - 0.5) * c.half * 2); const q = up(e, p.x, p.y, 20 + ((s.ms / 14 + i * 40) % 60)); ctx.fillStyle = pick(['#e04f4f', '#f0c34a', '#4f8fd0', '#6fbf6a'], i); ctx.fillRect(q.x, q.y, 4, 3); }
    }
    for (const bar of c.bars) {
      const r = bar.rect;
      if (c.kind === 'checkpoint') {
        const base = place(0, -c.half + 4); const tip = place(0, c.half - 4); const post = place(0, c.half + 14);
        box3(ctx, e, post.x, post.y, 30, 30, 30, '#5a646e', '#7f8a94'); const g = place(30, c.half + 8); someone(ctx, L, g.x, g.y, Math.atan2(s.me.y - g.y, s.me.x - g.x), 41, false, 0, { outfit: 'uniform' }, 11);
        if (bar.broken) { for (let i = 0; i < 5; i++) { const p = place(-20 + i * 11, -c.half * 0.5 + i * 22); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(i * 1.3); ctx.fillStyle = i % 2 ? '#f4efe2' : '#d8332c'; ctx.fillRect(-13, -3, 26, 6); ctx.restore(); } continue; }
        const z = 12; const a = up(e, base.x, base.y, z); const k = 1 - c.lift; const b = up(e, base.x + (tip.x - base.x) * k, base.y + (tip.y - base.y) * k, z + c.lift * 120);
        for (let i = 0; i < 9; i++) { ctx.strokeStyle = i % 2 ? '#f4efe2' : '#d8332c'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(a.x + ((b.x - a.x) * i) / 9, a.y + ((b.y - a.y) * i) / 9); ctx.lineTo(a.x + ((b.x - a.x) * (i + 1)) / 9, a.y + ((b.y - a.y) * (i + 1)) / 9); ctx.stroke(); }
        continue;
      }
      if (c.kind === 'roadblock') { for (const q of [-0.5, 0.5]) drawRide(ctx, e, L, { look: 'police', x: r.x + r.w / 2 + (c.horizontal ? 0 : q * c.half), y: r.y + r.h / 2 + (c.horizontal ? q * c.half : 0), h: (c.horizontal ? Math.PI / 2 : 0) + q * 0.5, len: 68, wid: 30, z: 18, tint: 1, ms: s.ms + q * 300, alarm: true }); continue; }
      const n = Math.round((c.half * 2) / 26);
      for (let i = 0; i < n; i++) { const x = r.x + (c.horizontal ? r.w / 2 : (r.w * (i + 0.5)) / n); const y = r.y + (c.horizontal ? (r.h * (i + 0.5)) / n : r.h / 2); const p = up(e, x, y, 14); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x - 10, y - 5, 24, 13); ctx.fillStyle = i % 2 ? '#f4efe2' : '#d8332c'; if (c.horizontal) ctx.fillRect(p.x - 4, p.y - 14, 9, 28); else ctx.fillRect(p.x - 14, p.y - 4, 28, 9); if (i % 3 === 0) dot(ctx, p.x, p.y, 5, Math.floor(s.ms / 380 + i) % 2 ? '#ffb02a' : '#8a5a20'); }
      if (c.kind === 'main') { const p = place(bar === c.bars[0] ? -c.len / 2 + 210 : c.len / 2 - 210, 34); someone(ctx, L, p.x, p.y, 0.6, 77, false, 0, { outfit: 'overalls' }, 11); arms(ctx, L, p.x, p.y, 0.6, 77, Math.sin(s.ms / 300), false); }
    }
  }
  for (const g of s.geysers) {
    if (!inView(e, g.x, g.y, 90)) continue; const big = s.closures.some((c) => c.kind === 'main' && c.x === g.x && c.y === g.y); const r = big ? 1.7 : 1;
    dot(ctx, g.x, g.y, 20 * r, 'rgba(170,210,225,0.7)');
    for (let i = 0; i < 14; i++) { const t = (s.ms / 760 + i / 14) % 1; const a = i * 2.4; const p = up(e, g.x + Math.cos(a) * t * 40 * r, g.y + Math.sin(a) * t * 40 * r, Math.sin(t * Math.PI) * 120 * r); ctx.globalAlpha = 0.75 * (1 - t * 0.6); dot(ctx, p.x, p.y, (5 + t * 9) * r, i % 3 ? '#dff1f6' : '#a9d5e4'); } ctx.globalAlpha = 1;
  }
}
function box3(ctx: Ctx, e: Eye, x: number, y: number, w: number, d: number, z: number, side: string, top: string): void { for (const [q, c] of [[0, side], [z / 2, side], [z, top]] as const) { const p = up(e, x, y, q); const f = lift(q); ctx.fillStyle = c; ctx.fillRect(p.x - (w / 2) * f, p.y - (d / 2) * f, w * f, d * f); } }

export function drawTraffic(ctx: Ctx, s: RunState, e: Eye, L: Look): void {
  const c = s.me; const over = s.arrivedMs >= 0;
  for (const o of s.cars) if (inView(e, o.x, o.y, 90)) drawRide(ctx, e, L, { look: o.look, x: o.x, y: o.y, h: o.h + o.oa, len: o.len, wid: o.wid, z: o.z, tint: o.tint, ms: s.ms, braking: o.v < o.want * 0.4, blink: o.blink });
  if (s.rival && inView(e, s.rival.x, s.rival.y, 90)) drawRide(ctx, e, { ...L, bus: '#3f7a4c' }, { look: 'bus', x: s.rival.x, y: s.rival.y, h: s.rival.h, len: 112, wid: 39, z: 52, tint: 2, ms: s.ms, braking: s.rival.phase !== 'going' });
  for (const k of s.cops) { drawRide(ctx, e, L, { look: k.mode === 'tail' ? 'car' : 'police', x: k.car.x, y: k.car.y, h: k.car.h, len: 70, wid: 31, z: 18, tint: 0, ms: s.ms + k.id * 70, alarm: k.mode === 'chase' || k.mode === 'stunned', steer: k.car.steer }); if (k.stunMs > 0) for (let i = 0; i < 3; i++) { const a = s.ms / 240 + (i * Math.PI * 2) / 3; const p = up(e, k.car.x + Math.cos(a) * 20, k.car.y + Math.sin(a) * 20, 34); dot(ctx, p.x, p.y, 4, '#ffe27a'); } }
  if (c.spec.trailer) drawTrailer(ctx, e, { x: c.tx + Math.cos(c.th) * c.spec.trailer * 0.5, y: c.ty + Math.sin(c.th) * c.spec.trailer * 0.5, h: c.th }, c.spec.trailer, 40, s.load, s.ms, Math.max(-1, Math.min(1, s.sway.x)));
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.h); ctx.fillStyle = L.night ? 'rgba(255,236,170,0.2)' : 'rgba(255,255,255,0.2)'; round(ctx, -c.spec.len / 2 - 9, -c.spec.wid / 2 - 9, c.spec.len + 18, c.spec.wid + 18, 15); ctx.fill(); ctx.restore();
  const lean = s.skin.mode === 'bus' ? s.sway.x * 0.03 : s.sway.x * 0.015;
  drawRide(ctx, e, L, { look: c.id, x: c.x, y: c.y, h: c.h + lean, len: c.spec.len, wid: c.spec.wid, z: c.spec.z, tint: s.input.sessionId.length + 5, ms: s.ms, steer: c.steer, braking: c.brakeP > 0.2 || over, alarm: s.skin.id === 'emergency', dent: 1 - s.condition, load: s.load });
  if (s.condition < 0.45) for (let i = 0; i < 5; i++) { const t = (s.ms / 900 + i / 5) % 1; const p = up(e, c.x + Math.cos(c.h) * c.spec.len * 0.4 - c.vx * t * 0.25, c.y + Math.sin(c.h) * c.spec.len * 0.4 - c.vy * t * 0.25, 20 + t * 40); ctx.globalAlpha = 0.5 * (1 - t); dot(ctx, p.x, p.y, 6 + t * 16, '#e4e0da'); } ctx.globalAlpha = 1;
}
