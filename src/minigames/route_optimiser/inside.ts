/** The Run — the little window into the back: who and what is being thrown about by your driving. */
import { drawBust, drawPerson, poseAngles, type BustExpression } from '../kit';
import { type Ctx, dot, type Look, pick, round, shade } from './look';
import { faceOf } from './drawPeople';
import { hasLoad } from './logic';
import type { RunState } from './state';

export interface Frame { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export function insideFrame(w: number, h: number, u: number): Frame { const fw = 268 * u; const fh = 158 * u; return { x: 18 * u, y: h - fh - 18 * u, w: Math.min(fw, w * 0.4), h: fh }; }

export function drawInside(ctx: Ctx, s: RunState, L: Look, f: Frame, u: number): { tailX: number; tailY: number } {
  const jolt = Math.max(0, 1 - (s.ms - s.joltMs) / 420); const t = s.ms / 1000;
  ctx.save();
  const shake = jolt * 7 * u; ctx.translate(Math.sin(s.ms / 17) * shake, Math.cos(s.ms / 13) * shake * 0.6);
  ctx.fillStyle = 'rgba(10,10,14,0.4)'; round(ctx, f.x + 4 * u, f.y + 5 * u, f.w, f.h, 16 * u); ctx.fill();
  ctx.save(); round(ctx, f.x, f.y, f.w, f.h, 16 * u); ctx.clip();
  // Leaning with the bends: the whole interior rolls a little, the people rather more.
  const cx = f.x + f.w / 2; const cy = f.y + f.h * 0.6; ctx.translate(cx, cy); ctx.rotate(s.sway.x * 0.045); ctx.scale(1.08, 1.08); ctx.translate(-cx, -cy);
  const speed = Math.max(0, s.me.v);
  const street = (x: number, y: number, w: number, h: number): void => { // What goes past the window.
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.fillStyle = L.night ? '#1a2244' : '#bcd3d8'; ctx.fillRect(x, y, w, h); const roll = (s.lineS + s.ms * 0.002) * 0.5 * u;
    for (let i = 0; i < 6; i++) { const p = ((i * 62 * u - roll) % (372 * u) + 372 * u) % (372 * u) - 62 * u; ctx.fillStyle = pick(L.bricks, i * 3 + 1); ctx.fillRect(x + p, y + h * (0.12 + (i % 3) * 0.14), 58 * u, h); ctx.fillStyle = L.night ? '#ffd98a' : '#dfeaea'; for (let k = 0; k < 2; k++) ctx.fillRect(x + p + (10 + k * 24) * u, y + h * 0.5, 12 * u, 12 * u); } ctx.restore();
  };
  const tail = { tailX: f.x + f.w * 0.72, tailY: f.y + 14 * u };
  const id = s.skin.id;
  if (s.skin.mode === 'bus') {
    ctx.fillStyle = id === 'bus' ? '#e6d5ae' : '#d9d3c0'; ctx.fillRect(f.x - 20, f.y - 20, f.w + 40, f.h + 40); for (let i = 0; i < 3; i++) street(f.x + (10 + i * 88) * u, f.y + 14 * u, 76 * u, 52 * u);
    ctx.strokeStyle = '#b98f3a'; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.moveTo(f.x - 10, f.y + 8 * u); ctx.lineTo(f.x + f.w + 10, f.y + 8 * u); ctx.stroke(); ctx.fillStyle = shade(id === 'bus' ? L.bus : '#7a2f3d', -0.2); ctx.fillRect(f.x - 20, f.y + f.h - 22 * u, f.w + 40, 50 * u);
    const n = Math.max(2, Math.min(5, 2 + Math.floor(s.aboard / 3))); const lean = Math.max(-0.7, Math.min(0.7, s.sway.y * 0.42)); const fly = jolt > 0;
    for (let i = 0; i < n; i++) {
      const x = f.x + (36 + (i * 208) / Math.max(1, n - 1)) * u; const stand = i % 2 === 0; const look = faceOf(L.year, 200 + i * 7 + s.input.sessionId.length, id === 'bus' ? { age: 0.2 + (i % 4) * 0.25 } : { outfit: 'sport', age: 0 });
      if (!stand) { ctx.fillStyle = pick(['#6b7a3f', '#8a4a3a', '#44607a'], 4); round(ctx, x - 24 * u, f.y + 84 * u, 14 * u, 52 * u, 5 * u); ctx.fill(); round(ctx, x - 24 * u, f.y + 112 * u, 44 * u, 14 * u, 5 * u); ctx.fill(); }
      const base = poseAngles(stand ? 'idle' : 'sit', 0, t + i); const throwIt = fly ? jolt : 0;
      drawPerson(ctx, { x: x + s.sway.y * (stand ? 9 : 3) * u, y: f.y + (stand ? 142 : 138) * u - throwIt * (stand ? 16 : 24) * u, scale: (stand ? 104 : 98) * u, facing: 1, time: t + i * 0.7, look, shadow: false, angles: { ...base, lean: base.lean + lean * (stand ? 1 : 0.7), headTilt: base.headTilt - lean * 0.6, ...(stand ? { armFront: [2.75 + lean * 0.4, 0.15] as const } : {}), ...(fly ? { armBack: [2.4, 0.4] as const, mouthOpen: 1 } : {}) } });
      if (stand && !fly) { const hx = x + 11 * u; ctx.strokeStyle = '#f1e7c8'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(hx, f.y + 8 * u); ctx.lineTo(hx + s.sway.y * 7 * u, f.y + 24 * u); ctx.stroke(); }
    }
    const since = (s.ms - s.flingMs) / 1000;
    if (since < 1.3) for (let i = 0; i < 9; i++) { const vx = (40 + (i * 37) % 70) * (i % 2 ? 1 : -1); const x = f.x + f.w * (0.3 + (i % 3) * 0.2) + vx * since * u; const y = f.y + 104 * u - (150 + i * 9) * since * u + 250 * since * since * u; if (i % 4 === 3) { ctx.fillStyle = '#c99a5c'; round(ctx, x - 10 * u, y - 3 * u, 22 * u, 7 * u, 3 * u); ctx.fill(); } else dot(ctx, x, y, 5 * u, pick(['#e0752c', '#c8322c', '#7fae3c', '#f0cf4a'], i)); }
  } else if (id === 'getaway') {
    // The mirror, and everybody's opinion of what is in it.
    ctx.fillStyle = '#17181d'; ctx.fillRect(f.x - 20, f.y - 20, f.w + 40, f.h + 40); const m = { x: f.x + 16 * u, y: f.y + 12 * u, w: f.w - 32 * u, h: 58 * u }; ctx.save(); round(ctx, m.x, m.y, m.w, m.h, 14 * u); ctx.clip(); ctx.fillStyle = '#222b4d'; ctx.fillRect(m.x, m.y, m.w, m.h); ctx.fillStyle = '#3a3d48'; ctx.beginPath(); ctx.moveTo(m.x + m.w * 0.44, m.y + 20 * u); ctx.lineTo(m.x + m.w * 0.56, m.y + 20 * u); ctx.lineTo(m.x + m.w * 0.95, m.y + m.h); ctx.lineTo(m.x + m.w * 0.05, m.y + m.h); ctx.fill(); for (let i = 0; i < 4; i++) { const p = ((t * speed * 0.004 + i / 4) % 1); dot(ctx, m.x + m.w * (0.5 - 0.06 - p * 0.42), m.y + (19 + p * 4) * u, (1.5 + 3 * (1 - p)) * u, '#ffdf95'); dot(ctx, m.x + m.w * (0.5 + 0.06 + p * 0.42), m.y + (19 + p * 4) * u, (1.5 + 3 * (1 - p)) * u, '#ffdf95'); }
    let close = 9999; for (const c of s.cops) { if (!c.sees) continue; const d = Math.hypot(c.car.x - s.me.x, c.car.y - s.me.y); close = Math.min(close, d); const z = Math.min(1, 70 / Math.max(60, d)); const x = m.x + m.w * (0.5 + 0.14 * Math.sin(c.id + t)); const y = m.y + (24 + 32 * z) * u; const w = 100 * z * u; ctx.fillStyle = '#e4e8ea'; round(ctx, x - w / 2, y - w * 0.4, w, w * 0.42, w * 0.1); ctx.fill(); ctx.fillStyle = '#33435a'; ctx.fillRect(x - w * 0.34, y - w * 0.36, w * 0.68, w * 0.16); dot(ctx, x, y - w * 0.46, w * 0.1 + 2 * u, Math.floor(s.ms / 150) % 2 ? '#4aa3ff' : '#ff5a48'); dot(ctx, x - w * 0.36, y - w * 0.1, w * 0.09, '#fff6cf'); dot(ctx, x + w * 0.36, y - w * 0.1, w * 0.09, '#fff6cf'); } ctx.restore(); ctx.strokeStyle = '#8d929b'; ctx.lineWidth = 4 * u; round(ctx, m.x, m.y, m.w, m.h, 14 * u); ctx.stroke();
    const scared = close < 420; const talk = s.cabin && s.ms < s.cabin.untilMs ? 0.5 + 0.5 * Math.sin(s.ms / 55) : 0;
    for (const [q, x] of [[0, 0.3], [1, 0.72]] as const) { const e: BustExpression = jolt > 0 ? 'surprised' : s.clean ? (q ? 'smug' : 'happy') : scared ? 'afraid' : 'worried'; drawBust(ctx, { x: f.x + f.w * x + s.sway.y * 8 * u, y: f.y + 126 * u - jolt * 10 * u, radius: 23 * u, look: faceOf(L.year, 311 + q, { outfit: 'coat' }), expression: e, tilt: s.sway.y * 0.3, sweat: scared ? 1 : 0.3, mouthOpen: q ? talk : jolt, lookAt: { x: Math.sin(t * 2 + q), y: -0.5 }, facing: q ? -1 : 1 }); }
  } else if (id === 'smuggling') {
    ctx.fillStyle = '#1b1f2b'; ctx.fillRect(f.x - 20, f.y - 20, f.w + 40, f.h + 40); street(f.x + 12 * u, f.y + 12 * u, 92 * u, 62 * u); crates(ctx, s, f, u, 0.62); const nervous = s.notice; const talk = s.cabin && s.ms < s.cabin.untilMs ? 0.5 + 0.5 * Math.sin(s.ms / 60) : 0; drawBust(ctx, { x: f.x + 58 * u + s.sway.y * 6 * u, y: f.y + 110 * u, radius: 27 * u, look: faceOf(L.year, 411, { outfit: 'coat' }), expression: s.heldMs > 0 ? 'afraid' : nervous > 0.5 ? 'worried' : s.watched ? 'surprised' : 'stern', sweat: nervous, tilt: s.sway.y * 0.25, mouthOpen: talk, lookAt: { x: s.watched ? 1 : Math.sin(t), y: 0 } });
  } else if (id === 'taxi') {
    ctx.fillStyle = '#4a3428'; ctx.fillRect(f.x - 20, f.y - 20, f.w + 40, f.h + 40); street(f.x + 14 * u, f.y + 12 * u, f.w - 28 * u, 62 * u); ctx.fillStyle = '#7a3f30'; round(ctx, f.x + 8 * u, f.y + 82 * u, f.w - 16 * u, 100 * u, 16 * u); ctx.fill(); ctx.strokeStyle = '#5a2c22'; ctx.lineWidth = 2 * u; for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(f.x + i * 44 * u, f.y + 86 * u); ctx.lineTo(f.x + i * 44 * u, f.y + f.h); ctx.stroke(); }
    if (s.aboard) { const fare = s.stops.filter((k) => k.phase === 'done').length; const last = s.stop?.final; const mood: BustExpression = jolt > 0 ? 'surprised' : s.comfort > 0.75 ? 'happy' : s.comfort > 0.45 ? 'worried' : 'angry'; const x = f.x + f.w * 0.5 + s.sway.y * 26 * u; drawBust(ctx, { x, y: f.y + 104 * u - jolt * 18 * u, radius: 31 * u, look: faceOf(L.year, 511 + fare * 3, { outfit: last ? 'suit' : fare % 2 ? 'coat' : 'dress' }), expression: mood, tilt: s.sway.y * 0.4, mouthOpen: s.cabin && s.ms < s.cabin.untilMs ? 0.5 + 0.5 * Math.sin(s.ms / 60) : jolt, sweat: 1 - s.comfort, lookAt: { x: Math.sin(t * 0.9), y: 0 } }); const cup = { x: x + 62 * u, y: f.y + 128 * u - jolt * 34 * u }; ctx.fillStyle = '#f4efe2'; round(ctx, cup.x - 9 * u, cup.y - 8 * u, 18 * u, 15 * u, 4 * u); ctx.fill(); ctx.strokeStyle = '#f4efe2'; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(cup.x + 10 * u, cup.y, 5 * u, -1.4, 1.4); ctx.stroke(); for (let i = 0; i < 4; i++) dot(ctx, cup.x + (i - 1.5) * 9 * u * (0.4 + Math.abs(s.sway.y)), cup.y - (12 + jolt * 22 * ((i % 2) + 1) + Math.abs(s.sway.y) * 9) * u, 3 * u, '#9a6236'); }
    else { ctx.fillStyle = '#e8d9b0'; ctx.save(); ctx.translate(f.x + f.w * 0.5 + s.sway.y * 40 * u, f.y + 118 * u); ctx.rotate(0.2 + s.sway.y * 0.3); round(ctx, -22 * u, -14 * u, 44 * u, 28 * u, 3 * u); ctx.fill(); ctx.fillStyle = '#6a6354'; for (let i = 0; i < 4; i++) ctx.fillRect(-16 * u, (-9 + i * 5) * u, 32 * u, 1.6 * u); ctx.restore(); }
  } else if (id === 'emergency') {
    ctx.fillStyle = '#e9ebe4'; ctx.fillRect(f.x - 20, f.y - 20, f.w + 40, f.h + 40); street(f.x + 150 * u, f.y + 14 * u, 96 * u, 40 * u); ctx.fillStyle = '#9fb7b0'; ctx.fillRect(f.x - 20, f.y + f.h - 18 * u, f.w + 40, 40 * u); for (let i = 0; i < 4; i++) { ctx.fillStyle = pick(['#c8d8d4', '#f6f6f0', '#8fb0a6'], i); round(ctx, f.x + (14 + i * 30) * u, f.y + 18 * u, 22 * u, 28 * u, 3 * u); ctx.fill(); }
    const slide = s.sway.y * 14 * u; const x = f.x + 118 * u + slide; const y = f.y + 112 * u - jolt * 16 * u; ctx.fillStyle = '#6a7478'; ctx.fillRect(x - 78 * u, y + 16 * u, 160 * u, 5 * u); dot(ctx, x - 60 * u, y + 28 * u, 7 * u, '#2a2d30'); dot(ctx, x + 62 * u, y + 28 * u, 7 * u, '#2a2d30');
    if (s.aboard) { ctx.fillStyle = '#f7f5ee'; round(ctx, x - 84 * u, y - 4 * u, 170 * u, 20 * u, 7 * u); ctx.fill(); const last = s.stop?.final; ctx.fillStyle = '#c5695a'; round(ctx, x - 26 * u, y - 24 * u, 108 * u, 30 * u, 13 * u); ctx.fill(); if (last) { ctx.beginPath(); ctx.ellipse(x + 16 * u, y - 18 * u, 27 * u, 22 * u, 0, 0, Math.PI * 2); ctx.fill(); } drawBust(ctx, { x: x - 52 * u, y: y - 18 * u, radius: 15 * u, look: faceOf(L.year, 611, { outfit: 'casual' }), expression: jolt > 0 ? 'afraid' : s.comfort > 0.7 ? 'neutral' : 'sad', tilt: -0.5, sweat: 1 - s.comfort, mouthOpen: jolt }); } else { ctx.fillStyle = '#f7f5ee'; round(ctx, x - 84 * u, y + 2 * u, 170 * u, 14 * u, 6 * u); ctx.fill(); }
    drawPerson(ctx, { x: f.x + 226 * u + slide * 0.4, y: f.y + 146 * u, scale: 108 * u, facing: -1, pose: jolt > 0 ? 'jump' : 'talk', time: t, look: faceOf(L.year, 621, { outfit: 'doctor' }), shadow: false }); ctx.strokeStyle = '#8a9498'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(f.x + 92 * u, f.y - 4); ctx.lineTo(f.x + 92 * u + slide, f.y + 22 * u); ctx.stroke(); ctx.fillStyle = '#d8ecf2'; round(ctx, f.x + 84 * u + slide, f.y + 20 * u, 16 * u, 26 * u, 4 * u); ctx.fill();
  } else if (id === 'tour') {
    ctx.fillStyle = '#2b1f38'; ctx.fillRect(f.x - 20, f.y - 20, f.w + 40, f.h + 40); street(f.x + 14 * u, f.y + 12 * u, 84 * u, 48 * u); street(f.x + 112 * u, f.y + 12 * u, 84 * u, 48 * u); crates(ctx, s, f, u, 0.74); for (let i = 0; i < 3; i++) drawBust(ctx, { x: f.x + (42 + i * 58) * u + s.sway.y * (14 + i * 4) * u, y: f.y + (108 + (i % 2) * 6) * u - jolt * (14 + i * 5) * u, radius: 20 * u, look: faceOf(L.year, 711 + i * 5, { outfit: 'rocker' }), expression: jolt > 0 ? 'surprised' : i === 1 ? 'tired' : s.comfort > 0.6 ? 'happy' : 'angry', tilt: s.sway.y * 0.4 + (i === 1 ? 0.3 : 0), blink: i === 1 && jolt === 0 ? 0.9 : 0, mouthOpen: jolt });
  } else {
    // Freight and parcels: the load is the passenger.
    ctx.fillStyle = id === 'freight' ? (L.night ? '#1a2244' : '#bcd3d8') : '#b89a6c'; ctx.fillRect(f.x - 20, f.y - 20, f.w + 40, f.h + 40); if (id === 'freight') street(f.x - 10, f.y - 10, f.w + 20, 100 * u); else { ctx.strokeStyle = '#8f7348'; ctx.lineWidth = 2 * u; for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.moveTo(f.x + i * 38 * u, f.y); ctx.lineTo(f.x + i * 38 * u, f.y + f.h); ctx.stroke(); } } crates(ctx, s, f, u, 0);
  }
  ctx.restore();
  ctx.strokeStyle = L.night ? '#e9dcb8' : '#2a2320'; ctx.lineWidth = 4 * u; round(ctx, f.x, f.y, f.w, f.h, 16 * u); ctx.stroke();
  // How they are taking it, as a rim that empties.
  const v = hasLoad(s) ? s.load / s.loadMax : id === 'getaway' ? s.condition : s.comfort; ctx.strokeStyle = v > 0.6 ? '#5fc27a' : v > 0.3 ? '#efb23a' : '#e2523c'; ctx.lineWidth = 6 * u; ctx.beginPath(); ctx.moveTo(f.x + 18 * u, f.y + f.h); ctx.lineTo(f.x + 18 * u + (f.w - 36 * u) * Math.max(0.02, v), f.y + f.h); ctx.stroke();
  ctx.restore();
  return tail;
}
function crates(ctx: Ctx, s: RunState, f: Frame, u: number, from: number): void {
  const barrels = s.skin.id === 'freight'; const amps = s.skin.id === 'tour'; const jolt = Math.max(0, 1 - (s.ms - s.joltMs) / 420); const floor = f.y + f.h - 14 * u;
  ctx.fillStyle = barrels ? '#6b4a2a' : '#4a3a2a'; ctx.fillRect(f.x - 20, floor, f.w + 40, 40 * u); const wide = f.w * (1 - from); const x0 = f.x + f.w * from;
  const cols = from > 0.7 ? 1 : from > 0 ? 2 : 3; const size = Math.min(54 * u, (wide / cols) * 0.84);
  for (let i = 0; i < s.load; i++) {
    const c = i % cols; const r = Math.floor(i / cols); if (r > 2 || (cols === 3 && r > 1)) break; const slide = s.sway.y * (9 + r * 9) * u; const x = x0 + (wide * (c + 0.5)) / cols + slide; const y = floor - size * (r + 0.5) - jolt * (10 + r * 12) * u; ctx.save(); ctx.translate(x, y); ctx.rotate(s.sway.y * 0.07 * (r + 1));
    if (barrels) { ctx.fillStyle = '#8a5a30'; round(ctx, -size * 0.38, -size / 2, size * 0.76, size, size * 0.2); ctx.fill(); ctx.fillStyle = '#6b4220'; ctx.fillRect(-size * 0.12, -size / 2, 2 * u, size); ctx.fillRect(size * 0.14, -size / 2, 2 * u, size); ctx.fillStyle = '#3d4044'; ctx.fillRect(-size * 0.4, -size * 0.3, size * 0.8, 4 * u); ctx.fillRect(-size * 0.4, size * 0.22, size * 0.8, 4 * u); }
    else if (amps) { ctx.fillStyle = '#17151c'; round(ctx, -size / 2, -size / 2, size, size * 0.96, 4 * u); ctx.fill(); dot(ctx, 0, 2 * u, size * 0.32, '#3c3747'); dot(ctx, 0, 2 * u, size * 0.12, '#6b6478'); }
    else { ctx.fillStyle = pick(['#c79a5e', '#b98a4e', '#d3ab72', '#a9794a'], i); round(ctx, -size / 2, -size / 2, size, size * 0.96, 3 * u); ctx.fill(); ctx.fillStyle = pick(['#c8413a', '#3f6f9a', '#e9dcb8'], i); ctx.fillRect(-3 * u, -size / 2, 6 * u, size * 0.96); if (s.skin.id === 'courier') ctx.fillRect(-size / 2, -3 * u, size, 6 * u); }
    ctx.restore();
  }
}
