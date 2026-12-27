/**
 * The programme, from where the presenter stands: three cameras and only one of them looking. Words roll up a glass and
 * have to be said as they arrive. Behind the lenses, a couple of hundred people who came in out of the rain.
 */
import type { RandomStream } from '../../engine/rng';
import type { MinigameAction } from '../types';
import { mate, you } from './cast';
import { BLOCKS, type ShowEvent } from './core';
import { drawCrowd, gather, stepCrowd, type Fan } from './crowd';
import { ask, icon } from './icons';
import { finaleLanded, walkedOut } from './logic';
import { INK, Living, Pen, clamp01, drawHand, drawPerson, ease, fade, glow, rect, type Ctx, type Person } from './pen';
import { mixColor, shadeColor } from '../kit/palette';
import { chevron, closing, lights, plankFloor, tag, vignette, wave, type Scene, type Stagecraft, type View } from './stage';

const CAM = [{ x: 210, y: 560, s: 1 }, { x: 800, y: 520, s: 0.86 }, { x: 1390, y: 560, s: 1 }] as const;

export class FloorScene implements Scene {
  private readonly fans: Fan[]; private readonly you: Person; private readonly ops: Person[]; private readonly chief: Person; private readonly face = new Living(4); private readonly off = new Living(8);
  private cam = 1; private turn = 0; private roll = 0; private oops = 0; private said = 0; private slump = 0; private giggle = 0;
  constructor(private readonly s: Stagecraft, r: RandomStream) {
    const c = s.config; this.you = you(c, r); this.ops = [0, 1, 2].map(() => mate(c, r, { dress: c.year < 1965 ? 'shirt' : 'jumper', specs: undefined })); this.chief = mate(c, r, { woman: c.year > 1970, dress: 'jumper', cloth: '#c8803a', age: 0.4 });
    this.fans = gather(r, { year: c.year, x0: 40, x1: 1560, shade: '#1a1c2c', depth: 0.5, jitter: 0.26, rows: Array.from({ length: 6 }, (_, i) => ({ u: 10.5 + i * 1.7, y: 236 + i * 50, n: 27 - i * 2 })) });
  }
  /** Which camera is live. */
  private live(): number { const s = this.s.show; let k = 1; for (const q of s.score.cues) if (q.kind === 'camera' && s.ms >= q.tell) k = q.slot; return k; }
  step(ms: number): void {
    const s = this.s.show; stepCrowd(this.fans, s, ms); this.turn = ease(this.turn, this.cam - 1, ms, 90); this.oops = Math.max(0, this.oops - ms); this.said = Math.max(0, this.said - ms); this.giggle = Math.max(0, this.giggle - ms); if (!s.spell('blank')) this.roll += ms; const m = s.score.cues.find((q) => q.kind === 'mishap' && s.ms >= q.show && s.ms < q.to + 900); this.slump = ease(this.slump, m && s.ms >= m.tell - 80 ? 1 : 0, ms, m ? 120 : 260);
    this.face.set('warm', { turn: this.turn * 0.6 }, this.said > 0); this.face.step(ms); this.off.set(s.over ? (finaleLanded(s) ? 'beaming' : 'pained') : this.oops > 0 ? 'wince' : s.spell('blank') ? 'pleading' : 'listening', { turn: -0.2 }); this.off.step(ms);
  }
  on(e: ShowEvent): void { if (e.type === 'good') { if (e.kind === 'camera') this.cam = e.slot; else if (e.kind === 'mishap') this.giggle = 900; else this.said = 620; } if (e.type === 'bad' && e.kind === 'camera' && e.grade === 'miss') this.oops = 600; if ((e.type === 'bad' && e.grade !== 'miss') || e.type === 'stray' || e.type === 'gasp') this.oops = 700; }
  hit(x: number, y: number): MinigameAction { const s = this.s.show; if (s.wants('mishap') && !s.wants('camera')) return 'alt'; if (s.wants('camera')) return BLOCKS[x < 533 ? 0 : x < 1067 ? 1 : 2]!; if (s.wants('read') || s.wants('count') || s.wants('off')) return 'confirm'; return y > 640 ? 'confirm' : BLOCKS[x < 533 ? 0 : x < 1067 ? 1 : 2]!; }
  spot(e: ShowEvent): readonly [number, number] { if (e.kind === 'camera') return [CAM[e.slot]?.x ?? 800, 450]; if (e.kind === 'read') return [800, 176]; if (e.kind === 'count') return [1100, 420]; return e.kind === 'mishap' ? [1130, 700] : [560, 600]; }

  draw(c: Ctx, v: View): void {
    const s = this.s.show; const cfg = this.s.config; const done = v.ending >= 0; const won = finaleLanded(s); rect(c, fade(c, 0, v.y0, 0, 640, '#0f111c', '#23263a'), v.x0, v.y0, v.x1 - v.x0, 700);
    for (let i = 0; i < 6; i++) { const y = 236 + i * 50; const u = 10.5 + i * 1.7; rect(c, i % 2 ? '#262a40' : '#2d3149', v.x0, y + u * 1.5, v.x1 - v.x0, 54); rect(c, 'rgba(255,240,220,0.08)', v.x0, y + u * 1.5, v.x1 - v.x0, 2); const n = 27 - i * 2; c.fillStyle = '#3f4a78'; for (let j = 0; j < n; j++) { const x = 40 + (j + 0.5 + (i % 2 ? 0.25 : -0.25)) * (1520 / n); c.beginPath(); c.ellipse(x, y + u * 1.9, u * 1.4, u * 1.4, 0, Math.PI, 0); c.fill(); c.fillRect(x - u * 1.4, y + u * 1.9, u * 2.8, u * 1.2); } }
    drawCrowd(c, this.fans, { t: v.t, beat: s.ms / 500 + v.ending / 420, item: 'none', seated: true, hush: s.rule === 'hush', laugh: this.giggle / 900, up: done && won ? clamp01(v.ending / 420) : 0, ...(done && won ? { clap: Math.abs(Math.sin(v.ending / 90)) } : {}) });
    plankFloor(c, v, 556, cfg.year < 1980 ? '#6a6058' : '#4a5264'); c.fillStyle = shadeColor(cfg.year < 1980 ? '#c8803a' : '#3a70a8', 0.8); c.beginPath(); c.ellipse(800, 880, 900, 190, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,240,210,0.4)'; c.lineWidth = 6; c.stroke();
    this.rig(c, v); this.glass(c, v); const live = this.live(); for (const i of [1, 0, 2]) this.camera(c, v, i, live === i && !done); this.floorChief(c, v, done, won); this.desk(c, v, done, won);
    if (s.rule === 'hush') tag(c, 'Hold the smile…', 560, 330, 32); if (done && walkedOut(s)) tag(c, '…', 800, 420, 44); vignette(c, v, done && !won ? 0.7 : 0.4);
  }
  private rig(c: Ctx, v: View): void { for (let i = 0; i < 8; i++) { const x = 110 + i * 200; c.fillStyle = '#0a0b12'; c.fillRect(x - 3, v.y0, 6, 60); c.fillRect(x - 26, 40, 52, 34); c.fillStyle = '#fff0c8'; c.fillRect(x - 21, 70, 42, 8); glow(c, x, 86, 80, '#ffe9b8', 0.34); }
    const s = this.s.show; const k = s.ms / s.end; c.save(); c.translate(1330, 130); c.beginPath(); c.arc(0, 0, 44, 0, 7); c.fillStyle = '#f4ecd8'; c.fill(); c.strokeStyle = INK; c.lineWidth = 6; c.stroke(); for (let i = 0; i < 12; i++) { c.save(); c.rotate((i * Math.PI) / 6); c.fillStyle = INK; c.fillRect(-1.5, -39, 3, 8); c.restore(); } c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 32, -Math.PI / 2 + k * Math.PI * 2, Math.PI * 1.5); c.closePath(); c.fillStyle = 'rgba(210,60,50,0.8)'; c.fill(); c.restore(); }
  /** The words, coming up. */
  private glass(c: Ctx, v: View): void {
    const s = this.s.show; const x = 560; const w = 480; const blank = !!s.spell('blank') || v.ending >= 0; const paper = this.s.config.year < 1978; const q = new Pen(c, 0, 0, 1); q.box(x - 16, 72, w + 32, 214, 12, '#17151c', INK, 6).box(x, 88, w, 182, 4, blank ? '#2a2f3a' : paper ? '#e8dcb8' : '#10203a'); const ink = paper ? '#4a3a2c' : '#dfeaff';
    c.save(); c.beginPath(); c.rect(x, 88, w, 182); c.clip();
    if (blank) { for (let i = 0; i < 90; i++) { const k = (Math.imul(i + Math.floor(v.t * 14) * 97, 2654435761) >>> 0) / 4294967296; c.fillStyle = k > 0.5 ? '#aab4c4' : '#4a5464'; c.fillRect(x + ((i * 53) % w), 88 + k * 176, 26 * k + 4, 4); } }
    else { const off = (this.roll * 0.078) % 47; for (let i = 0; i < 6; i++) { const y = 310 - off - i * 47 + 47; const n = Math.floor((this.roll * 0.078) / 47) + 5 - i; let px = x + 60; c.globalAlpha = 0.16; c.fillStyle = ink; for (let j = 0; j < 7; j++) { const ww = 26 + ((((n * 31 + j * 47) % 53) + 53) % 53); if (px + ww > x + w - 50) break; c.fillRect(px, y - 6, ww, 12); px += ww + 13; } c.globalAlpha = 1; }
      for (const l of s.score.cues) { if (l.kind !== 'read') continue; const y = 176 + (l.at - s.ms) * 0.078; if (y < 60 || y > 300) continue; const hit = l.state === 'clean' || l.state === 'loose'; const hot = l.state === 'wait' && s.ms >= l.tell; c.globalAlpha = hit ? 0.3 : l.state === 'wait' ? 1 : 0.25; c.fillStyle = paper ? '#e8dcb8' : '#10203a'; c.globalAlpha = 1; c.fillRect(x, y - 26, w, 52); c.globalAlpha = hit ? 0.3 : l.state === 'wait' ? 1 : 0.25; if (hot) { c.fillStyle = paper ? 'rgba(255,190,60,0.6)' : 'rgba(255,212,94,0.35)'; c.fillRect(x, y - 23, w, 46); } c.fillStyle = l.state === 'wait' || hit ? ink : '#d9564a'; let px = x + 60; for (let i = 0; i < 6; i++) { const ww = 34 + ((l.id * 17 + i * 29) % 46); if (px + ww > x + w - 50) break; c.fillRect(px, y - 11, ww, 22); px += ww + 15; } c.globalAlpha = 1; } }
    c.restore(); if (!blank) for (const k of [-1, 1]) { c.fillStyle = '#ffd45e'; c.beginPath(); c.moveTo(k < 0 ? x + 34 : x + w - 34, 176); c.lineTo(k < 0 ? x + 4 : x + w - 4, 158); c.lineTo(k < 0 ? x + 4 : x + w - 4, 194); c.closePath(); c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); }
  }
  private camera(c: Ctx, v: View, i: number, live: boolean): void {
    const s = this.s.show; const { x, y, s: k } = CAM[i]!; const yr = this.s.config.year; const body = yr < 1965 ? '#6a7a74' : yr < 1990 ? '#8a8f98' : '#2c3038'; const q = new Pen(c, x + (live ? Math.sin(v.t * 0.8) * 5 : 0), y, k); const op = this.ops[i]!;
    drawPerson(c, op, this.off.f, { x: x + (i - 1 || 1) * 74 * k, y: y + 50, s: 32 * k, dir: i === 2 ? -1 : 1, legs: 'stand', near: { x: x + (i - 1 || 1) * 34 * k, y: y - 34, hold: 'grip' } });
    q.poly([[-60, 200], [60, 200], [22, 70], [-22, 70]], '#23262e', INK, 5).oval(-50, 204, 14, 14, '#15171c', INK, 4).oval(50, 204, 14, 14, '#15171c', INK, 4).box(-13, 34, 26, 60, 0, '#3a3f4a', INK, 4).box(-66, -74, 132, 112, 10, body, INK, 6);
    if (yr < 1965) for (const [a, b] of [[-26, -40], [26, -40], [-26, 6], [26, 6]] as const) q.oval(a, b, 19, 19, '#22252c', INK, 4).oval(a, b, 9, 9, '#4a6a86'); else q.oval(0, -16, 44, 44, '#1a1c22', INK, 6).oval(0, -16, 30, 30, '#24384e', INK, 3).oval(-9, -27, 9, 7, 'rgba(220,240,255,0.7)');
    const cue = s.score.cues.find((n) => n.kind === 'camera' && n.slot === i && n.state === 'wait' && s.ms >= n.show && s.ms <= n.to); const warm = cue && s.ms < cue.tell; q.box(-20, -108, 40, 30, 5, '#1c1a20', INK, 4).oval(0, -93, 11, 11, live ? '#ff3a2a' : warm && Math.floor(v.t * 9) % 2 ? '#ff9a4a' : '#5a2320'); if (live) { glow(c, x, y - 93 * k, 120, '#ff4a34', 0.6); }
    if (cue && s.ms >= cue.tell) { const b = Math.sin(v.t * 13) * 8; chevron(c, BLOCKS[i]!, x + (i - 1) * b, y - 164 * k - (i === 1 ? b - 34 : 0), 40, '#ffd45e'); } if (i === this.cam && live && !cue) { c.strokeStyle = 'rgba(255,212,94,0.75)'; c.lineWidth = 5; c.setLineDash?.([14, 12]); c.beginPath(); c.moveTo(560 + this.turn * 30, 560); c.lineTo(x, y + 10); c.stroke(); c.setLineDash?.([]); }
  }
  /** Fingers never lie. */
  private floorChief(c: Ctx, v: View, done: boolean, won: boolean): void {
    const s = this.s.show; const x = 1090; const y = 636; const n = s.live('count'); const wrap = s.live('off'); const show = n ? n.slot : 0; const up = !!s.spell('fingers') || !!wrap; const hx = x - 66; const hy = up ? y - 224 : y - 90; drawPerson(c, this.chief, this.off.f, { x, y, s: 40, dir: -1, lean: up ? 0.08 : 0, legs: 'stand', near: { x: x + 40, y: y - 66, hold: 'grip' }, far: { x: hx, y: hy, hold: 'fist' } }); c.strokeStyle = '#1c1a20'; c.lineWidth = 7; c.beginPath(); c.arc(x - 3, y - 170, 40, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); new Pen(c, x + 26, y - 162, 1).box(-8, -14, 18, 28, 6, '#1c1a20', INK, 3);
    if (n) { const [a, b] = [x - 170, y - 268]; glow(c, a, b, 120, '#fff0c0', 0.5); closing(c, a, b, 56, n, s.ms); for (let i = 0; i < show; i++) { new Pen(c, a, b + 26, 1, (i - (show - 1) / 2) * 0.24).box(-8, -66, 16, 56, 8, this.chief.skin, INK, 3); } new Pen(c, a, b + 26, 1).oval(0, 0, 26, 22, this.chief.skin, INK, 4); }
    if (done && won) drawHand(c, x - 70, y - 236, -Math.PI / 2, 44, this.chief.skin, 'fist'); if (wrap) { const [a, b] = [x - 170, y - 268]; closing(c, a, b, 60, wrap, s.ms); c.save(); c.translate(a, b); c.rotate(v.t * 5); drawHand(c, 0, 0, 0, 46, this.chief.skin, 'point'); c.restore(); }
  }
  private desk(c: Ctx, v: View, done: boolean, won: boolean): void {
    const s = this.s.show; const x = 560 + this.turn * 22; const y = 800; const spent = done && !won; const talk = this.said > 0; const g = Math.sin(v.t * 6) * 12; glow(c, x, 640, 330, '#ffe9c0', 0.34);
    drawPerson(c, this.you, this.face.f, { x, y, s: 62, dir: this.turn < -0.3 ? -1 : 1, lean: spent ? 0.14 : this.turn * 0.05 * (this.turn < -0.3 ? -1 : 1), tall: spent ? 0.94 : 1, away: true, breath: this.face.breath, near: { x: x - 120 + (talk ? g : 0), y: y - (done && won ? 420 : talk ? 160 : 80), hold: 'open' }, far: { x: x + 122 - (talk ? g : 0), y: y - (done && won ? 420 : talk ? 130 : 80), hold: 'open' } });
    if (talk) wave(c, x - 30 + this.turn * 40, y - 332, 150 * (this.turn < -0.2 ? -1 : 1), 12, v.t, '#a8e6ff', 7);
    const col = lights(this.s.config.year)[1]!; new Pen(c, 700, 800, 1).shape([-440, 0], [[0, -44, 520, 0], [540, 40], [520, 140], [-460, 140], [-460, 40]], shadeColor(mixColor(col, '#8a5f3c', 0.6), 0.8), INK, 6).shape([-440, 0], [[0, -44, 520, 0], [0, 42, -440, 0]], shadeColor(mixColor(col, '#8a5f3c', 0.6), 1.25), INK, 5); new Pen(c, 430, 776, 1).box(-44, -10, 90, 16, 2, '#fffaf0', INK, 3).box(-38, -16, 90, 12, 2, '#fffaf0', INK, 3);
    // The item everybody was assured would behave.
    const m = s.score.cues.find((q) => q.kind === 'mishap' && s.ms >= q.show && s.ms < q.to + 900); const kind = m?.slot ?? 0; const px = 1040; const py = 768; const k = this.slump; c.save(); c.translate(px, py); if (kind === 0) { c.transform(1, 0, -k * 0.5, 1 - k * 0.35, 0, 0); for (let i = 0; i < 3; i++) new Pen(c, 0, -i * 40, 1).box(-70 + i * 16, -40, 140 - i * 32, 40, 8, i % 2 ? '#fff4e4' : '#e8a0b0', INK, 4); new Pen(c, 0, -120, 1).oval(0, -12, 12, 12, '#d23a34', INK, 3); } else if (kind === 1) { c.rotate(k * 1.2); new Pen(c, 0, 0, 1).box(-9, -90, 18, 90, 0, '#8a6a3a', INK, 4).shape([-52, -90], [[0, -190, 52, -90]], '#e8b13c', INK, 5); } else { c.translate(k * 90, -k * 130); c.rotate(Math.sin(v.t * 20) * 0.1 * k); icon(c, 'dog', 0, -46, 50); } c.restore();
    if (m && m.state === 'wait') ask(c, m, s.ms, v.t, px + 10, py - 226, 42, 'laugh', 'X', '#ffd9c8'); const o = s.live('off'); if (o) closing(c, x, y - 300, 90, o, s.ms);
  }
}
