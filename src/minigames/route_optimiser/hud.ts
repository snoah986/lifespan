/** The Run — what little is written on the glass: the clock, the stops, a few signs, and people talking. */
import { drawClockRing, drawPrompt, drawSpeechBubble } from '../kit';
import type { StopKind } from './skins';
import { type Ctx, dot, type Eye, type Look, round, toScreen } from './look';
import type { RunState, Speech } from './state';
import { LIMIT, LOSE_MS } from './trouble';

/** A small picture of what is wanted at a stop. */
export function stopSign(ctx: Ctx, kind: StopKind, x: number, y: number, r: number, ink: string): void {
  ctx.save(); ctx.translate(x, y); ctx.scale(r / 20, r / 20); ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const man = (q: number, wave: boolean): void => { dot(ctx, q, -8, 4); round(ctx, q - 4.5, -3, 9, 14, 4); ctx.fill(); if (wave) { ctx.beginPath(); ctx.moveTo(q + 4, -1); ctx.lineTo(q + 10, -11); ctx.stroke(); } };
  switch (kind) {
    case 'shelter': case 'school': man(-7, false); man(7, false); break;
    case 'hail': case 'mate': man(-2, true); break;
    case 'patient': case 'hospital': ctx.fillRect(-3.5, -12, 7, 24); ctx.fillRect(-12, -3.5, 24, 7); break;
    case 'doorstep': case 'yard': case 'quay': case 'backdoor': round(ctx, -10, -8, 20, 18, 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.moveTo(0, -8); ctx.lineTo(0, 10); ctx.stroke(); break;
    case 'venue': dot(ctx, -6, 8, 4.4); ctx.beginPath(); ctx.moveTo(-2.4, 8); ctx.lineTo(-2.4, -10); ctx.lineTo(9, -6); ctx.stroke(); break;
    case 'setdown': ctx.beginPath(); ctx.moveTo(-9, 11); ctx.lineTo(-9, -11); ctx.lineTo(9, -6); ctx.lineTo(-9, 0); ctx.stroke(); break;
    case 'gate': ctx.beginPath(); ctx.moveTo(-9, -9); ctx.lineTo(0, 0); ctx.lineTo(-9, 9); ctx.moveTo(1, -9); ctx.lineTo(10, 0); ctx.lineTo(1, 9); ctx.stroke(); break;
    case 'lockup': ctx.beginPath(); ctx.moveTo(-11, 11); ctx.lineTo(-11, -4); ctx.lineTo(0, -12); ctx.lineTo(11, -4); ctx.lineTo(11, 11); ctx.stroke(); ctx.fillRect(-5, 0, 10, 11); break;
  }
  ctx.restore();
}

export function drawHud(ctx: Ctx, s: RunState, e: Eye, L: Look, inside: { tailX: number; tailY: number } | null, mouse = false): void {
  const { w, h, u } = e; const left = Math.max(0, s.durationMs - s.ms); const act3 = s.ms > s.durationMs * 0.7;
  // The clock, top right: it beats in the last act.
  const beat = act3 ? 1 + 0.07 * Math.max(0, 1 - s.beatMs / 200) : 1; const cx = w - 58 * u; const cy = 58 * u;
  dot(ctx, cx, cy, 46 * u * beat, 'rgba(16,17,22,0.72)');
  drawClockRing(ctx, { cx, cy, radius: 36 * u * beat, progress: s.ms / s.durationMs, label: String(Math.ceil(left / 1000)), trackColor: 'rgba(255,255,255,0.2)', color: act3 ? '#ff6a4a' : '#ffd35c', colors: { ...L.hud, text: '#fff8e4' } });
  // The stops: done, missed, next.
  const n = s.stops.length; const show = s.stops.slice(Math.max(0, n - 9)); let x = 38 * u;
  for (const st of show) {
    const now = st === s.stop; const r = (now ? 21 : 14) * u; if (now) x += 7 * u; const good = st.phase === 'done';
    dot(ctx, x, 40 * u, r + 3 * u, 'rgba(16,17,22,0.72)'); dot(ctx, x, 40 * u, r, good ? '#4fb56c' : st.phase === 'missed' ? '#8d4038' : st.final ? '#ffd35c' : '#f4ecd6');
    if (st.phase === 'missed') { ctx.strokeStyle = '#f4ecd6'; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.moveTo(x - 5 * u, 35 * u); ctx.lineTo(x + 5 * u, 45 * u); ctx.moveTo(x + 5 * u, 35 * u); ctx.lineTo(x - 5 * u, 45 * u); ctx.stroke(); } else stopSign(ctx, st.kind, x, 40 * u, r * 0.78, good ? '#ffffff' : '#26221e');
    if (now && st.phase === 'ahead') patience(ctx, s, x, 40 * u, r + 3 * u, u);
    x += (now ? 30 : 34) * u;
  }
  const st = s.stop;
  if (st && st.phase === 'ahead') beacon(ctx, s, e, L);
  if (s.skin.mode === 'quiet') quiet(ctx, s, e); else if (s.skin.mode === 'getaway') seen(ctx, s, e);
  if (s.corner.hot && s.ms < s.durationMs * 0.6 && s.tally.slides < 4) { const p = toScreen(e, s.corner.x, s.corner.y); key(ctx, 'X', p.x + 46 * u, p.y - 40 * u, 17 * u, true); }
  if (s.ms < 6200) {
    const a = Math.min(1, s.ms / 250, (6200 - s.ms) / 500); const size = 23 * u; const y = h * 0.2;
    ctx.globalAlpha = a; ctx.font = `800 ${Math.round(29 * u)}px Georgia, "Times New Roman", serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const tw = Math.min(w * 0.9, s.skin.brief.length * 15.4 * u); ctx.fillStyle = 'rgba(16,17,22,0.78)'; round(ctx, w / 2 - tw / 2 - 24 * u, y - 27 * u, tw + 48 * u, 54 * u, 14 * u); ctx.fill(); ctx.fillStyle = '#fff3d2'; ctx.fillText(s.skin.brief, w / 2, y, w * 0.88); ctx.globalAlpha = 1;
    const slides = s.skin.mode !== 'bus'; const row = y + 40 * u; const colors = { ...L.hud, text: '#fff3d2', panel: 'rgba(16,17,22,0.72)' };
    const hint = (x: number, text: string, keys: string[]): void => { drawPrompt(ctx, { x: w / 2 + x * u, y: row, text, keys, align: 'center', alpha: a, fontSize: size, colors, panel: true }); };
    if (mouse) { hint(-170, 'Drive to pointer', ['Hold']); hint(190, 'Click yourself: horn', []); }
    else { hint(slides ? -230 : -130, 'Drive', ['↑', '←', '→', '↓']); hint(slides ? 50 : 150, 'Horn', ['Enter']); if (slides) hint(240, 'Slide', ['X']); }
  }
  speech(ctx, s, e, inside);
}
function patience(ctx: Ctx, s: RunState, x: number, y: number, r: number, u: number): void {
  const st = s.stop!; const end = st.final ? s.durationMs : st.goneMs; const f = Math.max(0, Math.min(1, (end - s.ms) / Math.max(1, end - st.setAtMs))); ctx.strokeStyle = f > 0.55 ? '#5fc27a' : f > 0.28 ? '#efb23a' : Math.floor(s.ms / 160) % 2 ? '#ff5a40' : '#ffd0b0'; ctx.lineWidth = 5 * u; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); ctx.stroke(); ctx.lineCap = 'butt';
}
export function key(ctx: Ctx, label: string, x: number, y: number, r: number, down: boolean): void { ctx.fillStyle = 'rgba(16,17,22,0.8)'; round(ctx, x - r, y - r + 3, r * 2, r * 2, r * 0.35); ctx.fill(); ctx.fillStyle = down ? '#ffd35c' : '#f4ecd6'; round(ctx, x - r, y - r, r * 2, r * 1.86, r * 0.35); ctx.fill(); ctx.fillStyle = '#26221e'; ctx.font = `800 ${Math.round(r * 1.1)}px Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y - r * 0.05); }

/** Over the stop when you can see it; at the edge of the glass, pointing, when you cannot. */
function beacon(ctx: Ctx, s: RunState, e: Eye, L: Look): void {
  const st = s.stop!; const { w, h, u } = e; const p = toScreen(e, st.kx, st.ky, 74); const m = 54 * u; const inside = p.x > m && p.x < w - m && p.y > m + 50 * u && p.y < h - m; const r = 24 * u; if (s.ms < 6200 && p.y < h * 0.36 && Math.abs(p.x - w / 2) < 380 * u) return; const bob = Math.sin(s.ms / 180) * 5 * u;
  if (inside) { const g = toScreen(e, st.kx, st.ky); ctx.strokeStyle = 'rgba(255,211,92,0.7)'; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(p.x, p.y + r); ctx.stroke(); dot(ctx, p.x, p.y + bob, r + 4 * u, 'rgba(16,17,22,0.75)'); dot(ctx, p.x, p.y + bob, r, st.final ? '#ffd35c' : '#f4ecd6'); stopSign(ctx, st.kind, p.x, p.y + bob, r * 0.78, '#26221e'); patience(ctx, s, p.x, p.y + bob, r + 4 * u, u); return; }
  const c = { x: w / 2, y: h * 0.56 }; const a = Math.atan2(p.y - c.y, p.x - c.x); const kx = (w / 2 - m) / Math.max(1e-3, Math.abs(Math.cos(a))); const ky = (h * 0.4 - m) / Math.max(1e-3, Math.abs(Math.sin(a))); const d = Math.min(kx, ky); const x = c.x + Math.cos(a) * d; const y = c.y + Math.sin(a) * d;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = L.guide; ctx.beginPath(); ctx.moveTo(r + 20 * u + bob * 0.6, 0); ctx.lineTo(r + 2 * u, -12 * u); ctx.lineTo(r + 2 * u, 12 * u); ctx.closePath(); ctx.fill(); ctx.restore(); dot(ctx, x, y, r + 3 * u, 'rgba(16,17,22,0.75)'); dot(ctx, x, y, r - 1, st.final ? '#ffd35c' : '#f4ecd6'); stopSign(ctx, st.kind, x, y, r * 0.75, '#26221e'); patience(ctx, s, x, y, r + 3 * u, u);
}
/** The quiet run: how fast is too fast, and how interested they are. */
function quiet(ctx: Ctx, s: RunState, e: Eye): void {
  const { w, h, u } = e; const x = w - 74 * u; const y = h - 66 * u; const r = 46 * u; const over = Math.abs(s.me.v) > LIMIT * 1.06; const a0 = Math.PI * 0.8; const span = Math.PI * 1.4; const f = Math.min(1, Math.abs(s.me.v) / s.me.spec.max);
  dot(ctx, x, y, r + 8 * u, 'rgba(16,17,22,0.78)'); ctx.lineWidth = 7 * u; const cut = a0 + (span * LIMIT * 1.06) / s.me.spec.max; ctx.strokeStyle = '#4fb56c'; ctx.beginPath(); ctx.arc(x, y, r, a0, cut); ctx.stroke(); ctx.strokeStyle = '#d84a36'; ctx.beginPath(); ctx.arc(x, y, r, cut, a0 + span); ctx.stroke(); ctx.strokeStyle = over ? '#ff7a5c' : '#fff3d2'; ctx.lineWidth = 4 * u; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a0 + span * f) * r * 0.86, y + Math.sin(a0 + span * f) * r * 0.86); ctx.stroke(); dot(ctx, x, y, 5 * u, '#fff3d2');
  // The eye opens.
  const ex = w - 58 * u; const ey = 142 * u; const o = Math.max(0.06, Math.min(1, s.notice)); const rx = 34 * u; const jit = s.watched ? Math.sin(s.ms / 40) * 2 * u : 0; dot(ctx, ex, ey, 42 * u, 'rgba(16,17,22,0.72)'); ctx.fillStyle = '#fbf4e2'; ctx.beginPath(); ctx.moveTo(ex - rx, ey); ctx.quadraticCurveTo(ex, ey - 44 * u * o, ex + rx, ey); ctx.quadraticCurveTo(ex, ey + 44 * u * o, ex - rx, ey); ctx.fill(); if (o > 0.12) { dot(ctx, ex + jit, ey, Math.min(12 * u, 20 * u * o), o > 0.66 ? '#d8432e' : o > 0.33 ? '#e8a12e' : '#4a7fa0'); dot(ctx, ex + jit, ey, Math.min(5 * u, 9 * u * o), '#17171a'); } ctx.strokeStyle = o > 0.66 ? '#ff6a4a' : '#fbf4e2'; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.arc(ex, ey, 42 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, s.notice)); ctx.stroke();
}
/** The getaway: a lamp that goes out when they have lost you. */
function seen(ctx: Ctx, s: RunState, e: Eye): void {
  if (!s.cops.length) return; const { w, u } = e; const x = w - 58 * u; const y = 142 * u; const gone = s.clean ? 1 : Math.min(1, s.unseenMs / LOSE_MS); const flash = Math.floor(s.ms / 150) % 2 === 0; dot(ctx, x, y, 34 * u, 'rgba(16,17,22,0.72)'); const on = !s.clean && s.unseenMs < 200; ctx.fillStyle = on ? (flash ? '#4aa3ff' : '#ff5a48') : s.clean ? '#4fb56c' : '#5a6a80'; ctx.beginPath(); ctx.arc(x, y + 6 * u, 15 * u, Math.PI, 0); ctx.lineTo(x + 15 * u, y + 12 * u); ctx.lineTo(x - 15 * u, y + 12 * u); ctx.fill(); if (on) { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 3 * u; for (const a of [-2.4, -1.57, -0.74]) { ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 20 * u, y + 4 * u + Math.sin(a) * 20 * u); ctx.lineTo(x + Math.cos(a) * 27 * u, y + 4 * u + Math.sin(a) * 27 * u); ctx.stroke(); } } ctx.strokeStyle = '#5fc27a'; ctx.lineWidth = 4 * u; ctx.beginPath(); ctx.arc(x, y, 34 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * gone); ctx.stroke();
  // Arrows for the ones you cannot see.
  for (const c of s.cops) { if (c.mode !== 'chase') continue; const p = toScreen(e, c.car.x, c.car.y); if (p.x > 0 && p.x < w && p.y > 0 && p.y < e.h) continue; const qx = Math.max(26 * u, Math.min(w - 26 * u, p.x)); const qy = Math.max(100 * u, Math.min(e.h - 26 * u, p.y)); ctx.save(); ctx.translate(qx, qy); ctx.rotate(Math.atan2(p.y - qy, p.x - qx)); ctx.fillStyle = flash ? '#4aa3ff' : '#ff5a48'; ctx.beginPath(); ctx.moveTo(18 * u, 0); ctx.lineTo(-8 * u, -12 * u); ctx.lineTo(-8 * u, 12 * u); ctx.closePath(); ctx.fill(); ctx.restore(); }
}
function bubble(ctx: Ctx, s: RunState, q: Speech, x: number, y: number, tx: number, ty: number, u: number, align: 'left' | 'center'): void { const t = s.ms - q.atMs; const a = Math.min(1, t / 120, (q.untilMs - s.ms) / 200); if (a <= 0) return; drawSpeechBubble(ctx, { x, y, text: q.text, maxWidth: 270 * u, fontSize: 19 * u, fill: '#fffaf0', ink: '#221d18', outline: '#221d18', alpha: a, align, tailX: tx, tailY: ty }); }
function speech(ctx: Ctx, s: RunState, e: Eye, inside: { tailX: number; tailY: number } | null): void {
  const { w, h, u } = e; const opening = s.ms < 6200;
  if (s.street && s.ms < s.street.untilMs && s.street.at) { const p = toScreen(e, s.street.at.x, s.street.at.y, 24); if (p.x > -60 && p.x < w + 60 && p.y > -20 && p.y < h + 40) { const x = Math.max(150 * u, Math.min(w - 150 * u, p.x)); const y = Math.max((opening ? 250 : 96) * u, Math.min(h - 260 * u, p.y - 84 * u)); const far = Math.min(1, (120 * u) / Math.max(1, Math.hypot(p.x - x, p.y - y))); bubble(ctx, s, s.street, x, y, x + (p.x - x) * far, y + (p.y - y) * far, u, 'center'); } }
  if (s.cabin && s.ms < s.cabin.untilMs && inside && !opening) bubble(ctx, s, s.cabin, 26 * u, inside.tailY - 84 * u, inside.tailX - 40 * u, inside.tailY + 4 * u, u, 'left');
}
