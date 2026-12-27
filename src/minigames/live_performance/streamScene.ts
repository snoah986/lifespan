/**
 * The bedroom. One person, one lens, and everybody who has nothing better to do: round faces crowding the glass, who
 * wave, throw roses, say something vile, and leave with a thumb. The dance arrives from the side it wants you to go.
 */
import type { RandomStream } from '../../engine/rng';
import { shadeColor } from '../kit/palette';
import type { MinigameAction } from '../types';
import { you } from './cast';
import { BLOCKS, LANES, type Cue, type Dir, type ShowEvent } from './core';
import { drawFan, gather, stepCrowd, type Fan, type Mood } from './crowd';
import { ask, icon } from './icons';
import { finaleLanded } from './logic';
import { INK, Living, Pen, clamp01, drawPerson, ease, fade, glow, lerp, rect, type Ctx, type FaceMood, type Person, type Reach } from './pen';
import { chevron, closing, lights, skyline, tag, vignette, wave, type Scene, type Stagecraft, type View } from './stage';

const PX = 800; const PY = 640; const S = 66; const R = 236; const HUB = [[250, 330], [800, 118], [1350, 330]] as const;
const FROM: Readonly<Record<Dir, readonly [number, number]>> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
interface Bubble { readonly fan: Fan; readonly x: number; readonly y: number; readonly r: number; readonly col: string }

export class StreamScene implements Scene {
  private readonly fans: Fan[]; private readonly bubbles: Bubble[]; private readonly you: Person; private readonly face = new Living(6);
  private pose: Dir | null = null; private poseMs = 0; private look = 0; private lookMs = 0; private oops = 0; private grab = 0; private flick = 0; private lag = 0; private lean = 0; private hop = 0; private readonly shed: { x: number; y: number; vx: number; vy: number; kind: number; ms: number }[] = [];
  constructor(private readonly s: Stagecraft, r: RandomStream) {
    const y = s.config.year; this.you = you(s.config, r); this.fans = gather(r, { year: y, x0: 0, x1: 1600, shade: '#1a1630', depth: 0, rows: [{ u: 13, y: 300, n: 66 }] }); const cols = ['#ff8fb0', '#7fd6c8', '#ffd66a', '#8fb0ff', '#c79aff', '#ffa56a'];
    // Packed round three hubs like people round a window.
    const seen = [0, 0, 0]; this.bubbles = this.fans.map((fan, i) => { const n = seen[fan.block]!++; const wide = fan.block === 1; const a = n * 2.4; const d = Math.sqrt(n + 0.4); const rr = 27 + ((i * 7) % 5) * 4 + (n < 3 ? 12 : 0); return { fan, r: rr, col: cols[(i * 5) % 6]!, x: HUB[fan.block]![0] + Math.cos(a) * d * (wide ? 88 : 47), y: HUB[fan.block]![1] + Math.sin(a) * d * (wide ? 20 : 54) }; });
  }
  step(ms: number): void {
    const s = this.s.show; stepCrowd(this.fans, s, ms); this.poseMs = Math.max(0, this.poseMs - ms); if (!this.poseMs) this.pose = null; this.lookMs = Math.max(0, this.lookMs - ms); this.oops = Math.max(0, this.oops - ms); this.grab = Math.max(0, this.grab - ms); this.flick = Math.max(0, this.flick - ms); this.lag = ease(this.lag, s.spell('freeze') ? 1 : 0, ms, 60);
    const g = s.live('gift'); this.look = ease(this.look, this.lookMs ? this.look : g ? (g.slot - 1.5) * 0.3 : 0, ms, 120); this.lean = ease(this.lean, this.pose === 'left' ? -0.26 : this.pose === 'right' ? 0.26 : 0, ms, 55); this.hop = ease(this.hop, this.pose === 'up' ? 1 : this.pose === 'down' ? -1 : 0, ms, 55); for (const p of this.shed) { p.ms += ms; p.x += p.vx * ms; p.y += p.vy * ms; p.vy += ms * 0.002; } while (this.shed[0] && this.shed[0].ms > 1300) this.shed.shift();
    const mood: FaceMood = this.oops > 0 ? 'wince' : s.over ? (finaleLanded(s) ? 'laughing' : 'sorry') : s.spell('freeze') ? 'shocked' : s.live('troll') ? 'hard' : s.lively < 0.2 ? 'worried' : s.lively > 0.6 ? 'beaming' : 'warm'; if (this.lag < 0.5) { this.face.set(mood, { turn: this.look, gx: this.look }, !this.pose && s.ms % 2600 < 1500 && !s.over && s.rule !== 'hush'); this.face.step(ms); }
  }
  on(e: ShowEvent): void {
    if (e.type === 'good') { if (e.kind === 'move') { this.pose = LANES[e.slot]!; this.poseMs = 300; } else if (e.kind === 'shout') { this.look = (e.slot - 1) * 0.85; this.lookMs = 800; } else if (e.kind === 'gift') this.grab = 420; else if (e.kind === 'troll') { this.flick = 320; this.shed.push({ x: e.slot ? 1060 : 540, y: 420, vx: e.slot ? 0.9 : -0.9, vy: -0.7, kind: 9, ms: 0 }); } else if (e.kind === 'pose') { this.pose = 'up'; this.poseMs = 9999; } }
    if ((e.type === 'bad' && e.grade !== 'miss') || e.type === 'stray' || e.type === 'gasp') this.oops = 560; if (e.type === 'stray') { const d = LANES[e.slot]; if (d) { this.pose = d; this.poseMs = 180; } }
  }
  hit(x: number, y: number): MinigameAction { const s = this.s.show; if (s.wants('troll')) return 'alt'; if (s.wants('gift') || s.wants('back') || s.wants('pose')) return 'confirm'; const dx = x - PX; const dy = y - 470; if (Math.hypot(dx, dy) < 110) return 'confirm'; return Math.abs(dx) > Math.abs(dy) * 1.1 ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down'; }
  spot(e: ShowEvent): readonly [number, number] { if (e.kind === 'shout') return HUB[e.slot] ?? HUB[1]; if (e.kind === 'move') { const d = FROM[LANES[e.slot] ?? 'up']; return [PX + d[0] * R, 470 + d[1] * R * 0.86]; } return e.kind === 'gift' ? [PX + 90, 330] : e.kind === 'troll' ? [e.slot ? 1060 : 540, 420] : [PX, 430]; }

  draw(c: Ctx, v: View): void {
    const s = this.s.show; const done = v.ending >= 0; const won = finaleLanded(s); this.bedroom(c, v, won && done);
    const beat = (s.ms + Math.max(0, v.ending)) / s.score.beatMs; this.dancer(c, v, beat, done, won); this.viewers(c, v, beat, done, won); if (!done) this.asks(c, v); for (const p of this.shed) this.troll(c, p.x, p.y, 48, p.ms / 90);
    if (this.lag > 0.05) { c.fillStyle = `rgba(28,34,60,${0.5 * this.lag})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); for (let i = 0; i < 40; i++) { const k = (Math.imul(i + 3, 2654435761) >>> 0) / 4294967296; const q = (Math.imul(i + 91, 1597334677) >>> 0) / 4294967296; c.fillStyle = i % 2 ? `rgba(120,150,210,${0.3 * this.lag})` : `rgba(20,24,40,${0.3 * this.lag})`; c.fillRect(v.x0 + Math.floor((k * (v.x1 - v.x0)) / 80) * 80, Math.floor((q * 900) / 60) * 60, 160, 60); }
      const b = s.score.cues.find((q) => q.kind === 'back'); const a = v.t * 6; c.lineCap = 'round'; for (let i = 0; i < 10; i++) { const n = a - i * 0.32; c.strokeStyle = `rgba(255,255,255,${(1 - i / 10) * this.lag})`; c.lineWidth = 14; c.beginPath(); c.arc(PX, 440, 74, n, n + 0.3); c.stroke(); } if (b && s.ms > b.show && b.state === 'wait') closing(c, PX, 440, 100, b, s.ms); tag(c, 'Frozen. Don’t touch anything.', PX, 610, 32); }
    else if (s.rule === 'hush' && !done) tag(c, 'Hold it…', PX, 806, 34); vignette(c, v, done && !won ? 0.7 : 0.4);
  }
  private bedroom(c: Ctx, v: View, party: boolean): void {
    const cfg = this.s.config; const old = cfg.year < 2012; const wall = old ? '#6a6f9a' : '#4a4278'; const L = lights(cfg.year); rect(c, fade(c, 0, v.y0, 0, 700, shadeColor(wall, 0.6), wall), v.x0, v.y0, v.x1 - v.x0, 720); if (!old) { glow(c, 180, 640, 620, '#ff5f9e', 0.32); glow(c, 1440, 620, 620, '#41c8e0', 0.32); }
    // The window: the same city as everybody else's, one flight up.
    c.save(); c.beginPath(); c.rect(960, 210, 300, 300); c.clip(); rect(c, fade(c, 0, 210, 0, 510, '#141a3c', '#6a4f8a'), 960, 210, 300, 300); skyline(c, cfg.city, { ...v, x0: 950, x1: 1290 }, 512, '#0e1230', '#ffd98a', 0.86); c.restore(); c.strokeStyle = '#e8dcc8'; c.lineWidth = 12; c.strokeRect(960, 210, 300, 300); c.beginPath(); c.moveTo(1110, 210); c.lineTo(1110, 510); c.lineWidth = 7; c.stroke();
    // Bed, unmade; posters, crooked; one trainer.
    const q = new Pen(c, 0, 0, 1); q.box(v.x0 - 20, 560, 520 - v.x0, 170, 18, '#c98f5a', INK, 5).box(v.x0 - 20, 600, 540 - v.x0, 140, 34, old ? '#4a8ab0' : '#e0708f', INK, 5).box(30, 556, 180, 74, 26, '#f4ecdc', INK, 5); for (let i = 0; i < 3; i++) { c.save(); c.translate(330 + i * 128, 300 + (i % 2) * 34); c.rotate((i - 1) * 0.05); q.c.fillStyle = [L[0]!, '#f0e6d0', L[2 % L.length]!][i]!; c.fillRect(-46, -66, 92, 132); icon(c, (['heart', 'dog', 'lamp'] as const)[i]!, 0, -8, 34); c.restore(); }
    q.box(1300, 420, 260, 16, 2, '#8a5f3c', INK, 4); for (let i = 0; i < 11; i++) q.box(1310 + i * 20, 420 - 50 - ((i * 13) % 26), 16, 50 + ((i * 13) % 26), 1, ['#d9563a', '#f0c24a', '#4f8f9a', '#e8dcc0'][i % 4]!, INK, 3); q.box(1330, 560, 230, 190, 6, '#8a5f3c', INK, 5).box(1346, 580, 198, 46, 3, '#a8764c', INK, 4).box(1346, 640, 198, 46, 3, '#a8764c', INK, 4);
    if (old) { q.box(1370, 448, 150, 112, 8, '#d8d2c4', INK, 5).box(1384, 460, 122, 82, 4, '#6fa8c8', INK, 3); }
    // Fairy lights, because there are always fairy lights.
    c.strokeStyle = '#2a2440'; c.lineWidth = 3; c.beginPath(); for (let x = v.x0; x < v.x1; x += 200) { c.moveTo(x, 196); c.quadraticCurveTo(x + 100, 240, x + 200, 196); } c.stroke(); for (let i = 0; i < 40; i++) { const x = v.x0 + i * 50; const k = ((x - v.x0) % 200) / 200; const y = 196 + 22 * 4 * k * (1 - k); const on = (i + Math.floor(v.t * (party ? 9 : 2))) % 3; c.fillStyle = on ? L[i % L.length]! : '#5a5478'; c.beginPath(); c.arc(x, y + 7, 7, 0, 7); c.fill(); if (on) glow(c, x, y + 7, 26, L[i % L.length]!, 0.4); }
    rect(c, fade(c, 0, 716, 0, v.y1, '#8a6a58', '#a8826a'), v.x0, 716, v.x1 - v.x0, v.y1 - 716); c.fillStyle = shadeColor(L[1]!, 0.85); c.beginPath(); c.ellipse(PX, 850, 420, 80, 0, 0, 7); c.fill(); c.strokeStyle = '#fff3d6'; c.lineWidth = 7; c.beginPath(); c.ellipse(PX, 850, 372, 62, 0, 0, 7); c.stroke();
    glow(c, PX, 430, 470, old ? '#bcd4ff' : '#fff2e0', 0.42); if (!old) { c.strokeStyle = 'rgba(255,248,232,0.5)'; c.lineWidth = 9; c.beginPath(); c.arc(PX, 420, R + 46, 0, 7); c.stroke(); }
  }
  private dancer(c: Ctx, v: View, beat: number, done: boolean, won: boolean): void {
    const s = this.s.show; const still = this.lag > 0.5 || s.rule === 'hush' || done; const b = still ? 0 : Math.abs(Math.sin(beat * Math.PI)) * 10 * (0.5 + s.lively); const sad = done && !won; const y = PY - b - Math.max(0, this.hop) * 44 + Math.max(0, -this.hop) * 40; const x = PX + this.lean * 190; const p = this.pose; const sway = still ? 0 : Math.sin(beat * Math.PI) * 14;
    const arms: Readonly<Record<Dir, readonly [Reach, Reach]>> = { left: [{ x: x - 200, y: y - 250, hold: 'open' }, { x: x - 30, y: y - 340, hold: 'fist' }], right: [{ x: x + 30, y: y - 340, hold: 'fist' }, { x: x + 200, y: y - 250, hold: 'open' }], up: [{ x: x - 110, y: y - 440, hold: 'open' }, { x: x + 110, y: y - 440, hold: 'open' }], down: [{ x: x - 150, y: y - 40, hold: 'open' }, { x: x + 150, y: y - 40, hold: 'open' }] };
    const rest: readonly [Reach, Reach] = this.lookMs ? [{ x: x - 92 + sway, y: y - 80, hold: 'open' }, { x: x + (this.look < 0 ? -140 : 160), y: y - 300, hold: 'point' }] : this.grab > 0 ? [{ x: x - 30, y: y - 390, hold: 'open' }, { x: x + 110, y: y - 390, hold: 'open' }] : this.flick > 0 ? [{ x: x - 100, y: y - 80, hold: 'fist' }, { x: x + 190, y: y - 260, hold: 'open' }] : sad ? [{ x: x - 96, y: y + 14, hold: 'open' }, { x: x + 96, y: y + 14, hold: 'open' }] : [{ x: x - 104 + sway, y: y - 90 - sway, hold: 'open' }, { x: x + 104 + sway, y: y - 90 + sway, hold: 'open' }]; const [near, far] = p ? arms[p] : rest;
    drawPerson(c, this.you, this.face.f, { x, y, s: S, dir: 1, lean: this.lean + (still ? 0 : Math.sin(beat * Math.PI) * 0.03), tall: sad ? 0.92 : this.hop < -0.3 ? 0.94 : 1, breath: this.face.breath, legs: this.hop > 0.4 ? 'walk' : 'stand', stride: 0.25, near, far }); void v;
  }
  private viewers(c: Ctx, v: View, beat: number, done: boolean, won: boolean): void {
    const s = this.s.show; const m: Mood = { t: v.t, beat, item: 'none', hush: s.rule === 'hush', seated: true, up: 0 }; const call = s.live('shout');
    for (const b of this.bubbles) { const f = b.fan; if (f.out >= 0.98) continue; const hot = call && call.slot === f.block && s.ms >= call.tell - 300; const pop = 1 - f.out * 0.9 + (hot ? 0.16 + Math.sin(v.t * 16 + f.phase * 6) * 0.05 : 0) + (done && won ? 0.12 * Math.abs(Math.sin(v.ending / 110 + f.phase * 6)) : 0); const r = b.r * pop; const x = b.x + Math.sin(v.t * 0.7 + f.phase * 9) * 7 + (f.block - 1) * f.out * 260; const y = b.y + Math.cos(v.t * 0.9 + f.phase * 7) * 7 - f.out * f.out * 160 - Math.max(0, s.jolt[f.block]!) * 14 * f.phase;
      const cold = f.warm < 0.22; c.save(); c.globalAlpha = 1 - f.out * 0.8; c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = cold ? '#6a6a80' : b.col; c.fill(); c.clip(); c.translate(x, y - r * 0.18); c.scale(r / 23, r / 23); c.translate(-f.x, -f.y); drawFan(c, { ...f, out: 0, warm: Math.min(f.warm, 0.66) }, done && won ? { ...m, laugh: 0.8 } : m); c.restore(); c.strokeStyle = cold ? '#3a3850' : '#fff8ea'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); }
    // Hearts go up when they mean it.
    const n = Math.round(clamp01(s.lively * 1.2 - 0.2) * 16 * (done && !won ? 0 : 1)); for (let i = 0; i < n; i++) { const k = (v.t * 0.35 + i * 0.137) % 1; const side = i % 2 ? 1 : -1; c.globalAlpha = 1 - k; icon(c, i % 4 === 3 ? 'laugh' : 'heart', PX + side * (330 + ((i * 47) % 120)) + Math.sin(k * 9 + i) * 24, 800 - k * 560, 17 + (i % 3) * 5); c.globalAlpha = 1; }
    if (done && !won && s.fullness < 0.3) tag(c, 'Nobody else is watching', PX, 160, 36);
  }
  private asks(c: Ctx, v: View): void {
    const s = this.s.show; if (this.lag > 0.4) return; const sh = s.live('shout'); if (sh && s.ms >= sh.show) { const [x, y] = HUB[sh.slot]!; const hot = s.ms >= sh.tell; glow(c, x, y, 200, '#ffd45e', hot ? 0.55 : 0.2); const cx = sh.slot === 1 ? 800 : x + (sh.slot ? -150 : 150); const cy = sh.slot === 1 ? 236 : y + 10; const b = Math.sin(v.t * 13) * (hot ? 9 : 2); c.globalAlpha = hot ? 1 : 0.6; c.beginPath(); c.arc(cx, cy, hot ? 66 : 48, 0, 7); c.fillStyle = 'rgba(30,24,52,0.88)'; c.fill(); chevron(c, BLOCKS[sh.slot]!, cx + (sh.slot - 1) * b, cy - (sh.slot === 1 ? b : 0), hot ? 50 : 34, '#ffd45e'); c.globalAlpha = 1; }
    const tr = s.live('troll'); if (tr) { const k = clamp01((s.ms - tr.show) / (tr.tell - tr.show)); const x = tr.slot ? lerp(1500, 1060, k) : lerp(100, 540, k); const y = 420 + Math.sin(v.t * 5) * 9; this.troll(c, x, y, 44 + k * 20, Math.sin(v.t * 9) * 0.1); wave(c, tr.slot ? x - 190 : x + 60, y - 20, 130, 14, v.t, '#a8e05a', 7); ask(c, tr, s.ms, v.t, x, y - 122, 36, 'flick', 'X', '#ffd9c8'); }
    for (const g of s.near(0)) if (g.kind === 'gift' && g.state === 'wait') { const k = clamp01((s.ms - g.show) / (g.at - g.show)); const x = PX + 92 + (g.slot - 1.5) * 190 * (1 - k); const y = lerp(-60, 300, k * k * 0.5 + k * 0.5); c.save(); c.translate(x, y); c.rotate(Math.sin(v.t * 4 + g.id) * 0.3 * (1 - k)); icon(c, (['heart', 'cake', 'dog', 'hat'] as const)[g.slot % 4]!, 0, 0, 44); c.restore(); closing(c, PX + 92, 300, 58, g, s.ms); }
    // A dance is four directions and the nerve to go in them.
    const moves = s.near(120).filter((q): q is Cue => q.kind === 'move'); if (moves.length) { for (const d of LANES) { const [dx, dy] = FROM[d]; const x = PX + dx * R; const y = 470 + dy * R * 0.86; const live = moves.some((m) => LANES[m.slot] === d && m.state === 'wait' && s.ms >= m.tell); if (live) glow(c, x, y, 90, '#fff0b0', 0.8); c.beginPath(); c.arc(x, y, 46, 0, 7); c.fillStyle = live ? '#fff6dc' : 'rgba(30,24,52,0.72)'; c.fill(); c.strokeStyle = '#ffd45e'; c.lineWidth = live ? 9 : 5; c.stroke(); chevron(c, d, x, y, 19, live ? INK : '#ffd45e', 'rgba(0,0,0,0)'); }
      for (const m of moves) { if (m.state !== 'wait') continue; const d = LANES[m.slot]!; const [dx, dy] = FROM[d]; const far = (m.at - s.ms) / (m.at - m.show); const x = PX + dx * (R + far * 480); const y = 470 + dy * (R * 0.86 + far * (d === 'up' || d === 'down' ? 260 : 0)); c.globalAlpha = Math.min(1, (1 - far) * 5); c.beginPath(); c.arc(x, y, 34, 0, 7); c.fillStyle = lights(this.s.config.year)[m.slot % 4] ?? '#ff5f9e'; c.fill(); c.strokeStyle = INK; c.lineWidth = 4; c.stroke(); chevron(c, d, x, y, 18, '#fff6dc'); c.globalAlpha = 1; } }
    const p = s.live('pose'); if (p) closing(c, PX, 440, 150, p, s.ms);
  }
  /** Somebody with a cartoon for a face and a great deal of time. */
  private troll(c: Ctx, x: number, y: number, r: number, a: number): void { c.save(); c.translate(x, y); c.rotate(a); const q = new Pen(c, 0, 0, r); q.poly([[-0.7, -0.5], [-1.35, -1.05], [-0.95, 0.05]], '#6a9a3a', INK, 0.09).poly([[0.7, -0.5], [1.35, -1.05], [0.95, 0.05]], '#6a9a3a', INK, 0.09).oval(0, 0, 1, 0.94, '#86b84a', INK, 0.1).poly([[-0.62, -0.42], [-0.12, -0.16], [-0.56, -0.02]], '#fff6c0', INK, 0.06).poly([[0.62, -0.42], [0.12, -0.16], [0.56, -0.02]], '#fff6c0', INK, 0.06).oval(-0.38, -0.17, 0.08, 0.1, INK).oval(0.38, -0.17, 0.08, 0.1, INK).shape([-0.6, 0.24], [[0, 0.5, 0.6, 0.24], [0, 1.0, -0.6, 0.24]], '#4a1a1a', INK, 0.07); for (const k of [-0.3, 0, 0.3]) q.poly([[k - 0.09, 0.36], [k + 0.09, 0.36], [k, 0.54]], '#fff6dc'); c.restore(); }
}
