/**
 * The sofa. The set is a warm lie on the left of the picture; the truth is the bank of seats on the right of it. The host
 * talks, and stops, and looks at you. Laughter comes up like a wave: wait for the bottom of it.
 */
import type { RandomStream } from '../../engine/rng';
import { extra } from '../negotiation/cast';
import type { MinigameAction } from '../types';
import { host as hostOf, you } from './cast';
import { BLOCKS, type ShowEvent } from './core';
import { drawCrowd, gather, stepCrowd, type Fan } from './crowd';
import { ask, icon, type Icon } from './icons';
import { finaleLanded, walkedOut } from './logic';
import { INK, Living, Pen, clamp01, drawPerson, ease, fade, glow, rect, type Ctx, type FaceMood, type Person } from './pen';
import { shadeColor } from '../kit/palette';
import { chevron, closing, lights, plankFloor, skyline, tag, vignette, wave, type Scene, type Stagecraft, type View } from './stage';

const HX = 268; const YX = 640; const SEAT = 640; const BANK = [1010, 1255, 1500] as const; const TALES: readonly Icon[] = ['dog', 'cake', 'train', 'fish', 'hat', 'bus'];

export class SofaScene implements Scene {
  private readonly fans: Fan[]; private readonly you: Person; private readonly host: Person; private readonly mum: Person; private readonly yf = new Living(5); private readonly hf = new Living(9); private readonly mf = new Living(12);
  private lean = 0; private hand = 0; private laugh = 0; private look = -1; private lookMs = 0; private said = 0; private oops = 0; private card = 0;
  constructor(private readonly s: Stagecraft, r: RandomStream) {
    const c = s.config; this.you = you(c, r); this.host = hostOf(c, r); this.mum = extra(c.year, r, { woman: true, age: 0.74, build: 1.12, dress: 'cardigan', cloth: '#b0607a', tie: '#e0d2b0', shirt: '#f7f0e0', style: c.year < 1975 ? 'curls' : 'perm', hair: '#8a8078', skin: this.you.skin, nose: this.you.nose, specs: 'round', pearls: true, lips: '#b93a40', tash: undefined, beard: undefined });
    this.fans = gather(r, { year: c.year, x0: 905, x1: 1605, shade: '#2a2036', depth: 0.34, jitter: 0.24, rows: Array.from({ length: 6 }, (_, i) => ({ u: 13.5 + i * 2.1, y: 268 + i * 68, n: 13 - i })) });
  }
  step(ms: number): void {
    const s = this.s.show; stepCrowd(this.fans, s, ms); const hostTalks = s.spell('host'); const loaded = s.live('loaded'); const hush = s.rule === 'hush'; const youTalk = !!s.spell('you') || this.said > 0; const found = s.spell('laugh'); const l = found && s.fullness > 0.15 && (found.slot !== 9 || finaleLanded(s)) ? found : undefined; const k = l ? clamp01((s.ms - l.from) / Math.max(1, l.to - l.from)) : 1;
    this.laugh = ease(this.laugh, l ? Math.sin(Math.min(1, k * 1.05) * Math.PI) ** 0.6 * (k < 0.98 ? 1 : 0) : 0, ms, 70); this.said = Math.max(0, this.said - ms); this.oops = Math.max(0, this.oops - ms); this.lookMs = Math.max(0, this.lookMs - ms); const done = s.over;
    this.lean = ease(this.lean, loaded ? 0.24 : hostTalks ? 0.08 : 0, ms, 200); this.hand = ease(this.hand, s.live('gap') && !hostTalks ? 1 : 0, ms, 90); this.card = ease(this.card, loaded ? 1 : 0, ms, 160); const cold = s.lively < 0.25;
    const hm: FaceMood = this.oops > 0 ? 'hard' : done ? (finaleLanded(s) ? 'laughing' : 'ceiling') : l ? 'laughing' : loaded ? 'cheeky' : hush ? 'shocked' : cold ? 'worried' : 'warm'; this.hf.set(hm, { turn: 0.55, gx: 0.4 }, !!hostTalks && this.oops <= 0); this.hf.step(ms);
    const ym: FaceMood = this.oops > 0 ? 'wince' : done ? (finaleLanded(s) ? 'beaming' : 'sorry') : hush ? (s.joined ? 'rapt' : 'shocked') : l ? 'warm' : loaded ? 'worried' : cold ? 'worried' : 'warm'; this.yf.set(ym, { turn: this.lookMs > 0 || youTalk || s.joined ? 0.75 : -0.6, gx: 0.2 }, youTalk && !l); this.yf.step(ms); this.mf.set(s.joined ? 'laughing' : hush ? 'beaming' : 'cheeky', { turn: 0.4 }); this.mf.step(ms);
  }
  on(e: ShowEvent): void { if (e.type === 'good') { if (e.kind === 'heckle' || e.kind === 'eye') { this.look = e.slot; this.lookMs = 900; } this.said = e.kind === 'heckle' ? 500 : 620; } if ((e.type === 'bad' && e.grade !== 'miss') || e.type === 'stray' || e.type === 'gasp') this.oops = 700; }
  hit(x: number, y: number): MinigameAction { const s = this.s.show; const h = s.wants('heckle') || s.wants('eye'); if (h && x > 880 && y < 700) return BLOCKS[x < 1130 ? 0 : x < 1375 ? 1 : 2]!; if (s.wants('loaded')) return 'alt'; return x > 880 && y < 700 && !s.wants('gap') && !s.wants('top') && !s.wants('line') && !s.wants('punch') ? BLOCKS[x < 1130 ? 0 : x < 1375 ? 1 : 2]! : 'confirm'; }
  spot(e: ShowEvent): readonly [number, number] { return e.kind === 'heckle' || e.kind === 'eye' ? [BANK[e.slot] ?? 1255, 300] : e.type === 'good' ? [YX, 360] : [YX - 20, 440]; }

  draw(c: Ctx, v: View): void {
    const s = this.s.show; const cfg = this.s.config; const y = cfg.year; const done = v.ending >= 0; const won = finaleLanded(s); const col = y < 1965 ? '#8a8a86' : y < 1980 ? '#b5622a' : y < 1995 ? '#5a4a9a' : y < 2012 ? '#2f5a8a' : '#2a7a76';
    rect(c, fade(c, 0, v.y0, 0, 720, '#15111c', '#251d2c'), v.x0, v.y0, v.x1 - v.x0, 740); plankFloor(c, v, 716, '#4a4048', 900);
    this.set(c, v, col); this.bank(c, v, done, won);
    this.sofa(c, v, col, done, won); this.talk(c, v); this.gear(c, v); if (done && walkedOut(s)) tag(c, '…', 1255, 420, 44); vignette(c, v, done && !won ? 0.72 : 0.42);
  }
  private set(c: Ctx, v: View, col: string): void {
    const s = this.s.show; const cfg = this.s.config; const night = cfg.year >= 1975; c.save(); c.beginPath(); c.rect(v.x0, 96, 866 - v.x0, 622); c.clip(); rect(c, fade(c, 0, 96, 0, 700, shadeColor(col, 0.62), shadeColor(col, 1.12)), v.x0, 96, 900 - v.x0, 640);
    // A window with a city painted on it, which nobody has ever believed.
    c.save(); c.beginPath(); c.rect(390, 150, 380, 250); c.clip(); rect(c, fade(c, 0, 150, 0, 400, night ? '#141a3c' : '#e8a46a', night ? '#5a4a7a' : '#f7dca8'), 390, 150, 380, 250); c.translate(0, 0); skyline(c, cfg.city, { ...v, x0: 380, x1: 800 }, 402, night ? '#0e1228' : '#a86a4a', '#ffd98a', 0.72); c.restore(); c.strokeStyle = '#f0e2c4'; c.lineWidth = 12; c.strokeRect(390, 150, 380, 250); c.lineWidth = 6; c.beginPath(); c.moveTo(580, 150); c.lineTo(580, 400); c.stroke();
    if (cfg.year < 1980) for (let i = 0; i < 9; i++) { const x = v.x0 + 20 + i * 44; if (x > 376) break; c.fillStyle = i % 2 ? shadeColor(col, 0.8) : shadeColor(col, 1.25); c.beginPath(); c.arc(x, 250 + (i % 3) * 62, 30, 0, 7); c.fill(); } else for (let i = 0; i < 5; i++) { c.fillStyle = lights(cfg.year)[i % 3]!; c.globalAlpha = 0.5; c.fillRect(v.x0, 180 + i * 58, 350 - v.x0, 14); c.globalAlpha = 1; }
    // The curtain guests come through.
    const e = s.spell('entrance'); const open = e ? clamp01((s.ms - e.from) / 500) : 0; rect(c, '#1a1014', 786, 170, 80, 550); for (const k of [0, 1]) for (let i = 0; i < 3; i++) { const w = 13.5 * (1 - open * 0.7); const x = k ? 866 - (i + 1) * w : 786 + i * w; c.fillStyle = i % 2 ? '#a8323a' : '#c8444a'; c.fillRect(x, 170, w + 1, 550); }
    rect(c, shadeColor(col, 0.55), v.x0, 640, 880 - v.x0, 80); c.restore(); rect(c, '#0f0c14', 866, 96, 14, 622); rect(c, '#0f0c14', v.x0, 84, 880 - v.x0, 14);
    c.fillStyle = shadeColor(col, 0.7); c.beginPath(); c.ellipse(430, 790, 480, 84, 0, 0, 7); c.fill(); c.strokeStyle = shadeColor(col, 1.3); c.lineWidth = 8; c.beginPath(); c.ellipse(430, 790, 440, 68, 0, 0, 7); c.stroke();
    glow(c, 440, 420, 520, '#ffe6b8', 0.3);
  }
  private bank(c: Ctx, v: View, done: boolean, won: boolean): void {
    const s = this.s.show; for (let i = 0; i < 6; i++) { const y = 268 + i * 68; const u = 13.5 + i * 2.1; rect(c, i % 2 ? '#2f2838' : '#362e40', 890, y + u * 1.4, v.x1 - 890, 70); rect(c, 'rgba(255,240,220,0.1)', 890, y + u * 1.4, v.x1 - 890, 3); const n = 13 - i; for (let j = 0; j < n; j++) { c.fillStyle = '#7a2f3a'; const x = 905 + (j + 0.5 + (i % 2 ? 0.25 : -0.25)) * (700 / n); c.beginPath(); c.ellipse(x, y + u * 1.8, u * 1.5, u * 1.5, 0, Math.PI, 0); c.fill(); c.fillRect(x - u * 1.5, y + u * 1.8, u * 3, u * 1.6); } }
    const lift = done && won ? clamp01(v.ending / 420) : 0; drawCrowd(c, this.fans, { t: v.t, beat: s.ms / 600 + v.ending / 500, item: 'none', seated: true, laugh: this.laugh, hush: s.rule === 'hush', up: lift, ...(done && won ? { clap: Math.abs(Math.sin(v.ending / 90)) } : {}) }, undefined, 1255);
    // Somebody always has something to say.
    const h = s.score.cues.find((q) => (q.kind === 'heckle' || q.kind === 'eye') && s.ms >= q.show && s.ms < q.to + 200 && (q.state === 'wait' || s.ms - q.done < 420)); if (h) {
      const x = BANK[h.slot]!; const up = clamp01((s.ms - h.show) / 260) * (h.state === 'wait' ? 1 : clamp01(1 - (s.ms - h.done) / 420)); const bad = h.kind === 'heckle';
      if (bad) { const p = extraPerson(this.fans[h.slot * 7 + 3]!); const yy = 432 - up * 92; c.save(); c.beginPath(); c.rect(880, 0, 760, 420); c.clip(); drawPerson(c, p, this.hf.f, { x, y: yy, s: 30, dir: -1, lean: 0.1 * Math.sin(v.t * 9), near: { x: x + 42, y: yy - 150, hold: 'fist' }, far: { x: x - 60, y: yy - 118 + Math.sin(v.t * 14) * 8, hold: 'point' } }); c.restore(); rect(c, '#362e40', x - 70, 420, 140, 4); }
      else { c.save(); c.globalCompositeOperation = 'lighter'; glow(c, x, 380, 170, '#ffe6a8', 0.5); c.restore(); closing(c, x, 330, 54, h, s.ms); }
      if (h.state === 'wait') { const hot = s.ms >= h.tell; if (hot) glow(c, x, 170, 90, '#ffd45e', 0.7); const b = Math.sin(v.t * 13) * (hot ? 8 : 2); c.globalAlpha = hot ? 1 : 0.55; chevron(c, BLOCKS[h.slot]!, x + (h.slot - 1) * b, 170 - (h.slot === 1 ? b : 0), hot ? 46 : 32, bad ? '#ff9a5a' : '#ffd45e'); c.globalAlpha = 1; } }
    // The wave.
    if (this.laugh > 0.03) { for (let i = 0; i < 3; i++) { c.beginPath(); for (let q = 0; q <= 30; q++) { const x = 900 + q * 24; const yy = 206 - i * 13 - this.laugh * (34 + 30 * Math.sin(q * 0.5 + v.t * 9 + i)) ; if (q) c.lineTo(x, yy); else c.moveTo(x, yy); } c.strokeStyle = `rgba(255,${212 - i * 30},120,${0.85 - i * 0.24})`; c.lineWidth = 8 - i * 2; c.stroke(); } }
  }
  private sofa(c: Ctx, v: View, col: string, done: boolean, won: boolean): void {
    const s = this.s.show; const S = 50; const cloth = shadeColor(col, 1.35); const back = (x: number, w: number): void => { new Pen(c, x, SEAT, 1).box(-w / 2, -140, w, 190, 34, cloth, INK, 5).box(-w / 2 + 14, 4, w - 28, 62, 16, shadeColor(cloth, 1.12), INK, 4); };
    back(HX, 210); const mum = s.twisted; back(YX + 36, 360); const laugh = this.laugh;
    const hy = SEAT + 18 - laugh * Math.abs(Math.sin(v.t * 16)) * 8; const hx = HX + this.lean * 70; const open = this.hand;
    if (mum) { const e = s.score.spells.find((q) => q.kind === 'entrance')!; const k = clamp01((s.ms - e.from - 250) / 1500); const sat = clamp01((k - 0.8) * 5); const mx = 826 - k * 60; const my = SEAT + 12 - (1 - sat) * 40; drawPerson(c, this.mum, this.mf.f, { x: mx, y: my, s: 43, dir: -1, legs: sat > 0.5 ? 'sit' : 'walk', stride: s.ms / 700, near: { x: mx - 30, y: my - 48, hold: 'grip' }, far: { x: mx - 60, y: my - (sat > 0.5 ? 46 : 190), hold: sat > 0.5 ? 'flat' : 'open' } }); new Pen(c, mx - 36, my - 30, 1).box(-30, 0, 56, 40, 8, '#4a3040', INK, 4); if (sat > 0.6) { new Pen(c, YX + 210, SEAT, 1).box(-26, -80, 46, 146, 18, cloth, INK, 5); } }
    drawPerson(c, this.host, this.hf.f, { x: hx, y: hy, s: S, dir: 1, lean: this.lean, breath: this.hf.breath, legs: 'sit', near: { x: hx + 78, y: hy - 40, hold: 'flat' }, far: { x: hx + 74 + open * 66 + this.card * 40, y: hy - 66 - open * 30 - this.card * 62, hold: open > 0.4 ? 'open' : 'fist' } });
    if (this.card > 0.05) { c.save(); c.translate(hx + 134, hy - 176 + (1 - this.card) * 70); c.rotate(0.1); c.globalAlpha = this.card; new Pen(c, 0, 0, 1).box(-40, -52, 80, 104, 4, '#fffaf0', INK, 4).box(-31, -43, 62, 66, 0, '#5a86a8'); icon(c, 'heart', 0, -12, 24); c.restore(); }
    const spent = done && !won; const yx = YX - 10; const yy = SEAT + 18 - (done && won ? clamp01(v.ending / 300) * 46 : 0); const out = this.lookMs > 0 || s.joined || !!s.spell('you') || this.said > 0; const g = Math.sin(v.t * 6) * 14;
    drawPerson(c, this.you, this.yf.f, { x: yx, y: yy, s: S, dir: out ? 1 : -1, lean: spent ? 0.18 : 0.02, tall: spent ? 0.93 : 1, breath: this.yf.breath, legs: done && won ? 'stand' : 'sit', near: { x: yx + (out ? 60 : -70), y: yy - 44, hold: 'flat' }, far: { x: yx + (out ? 108 : -88) + (s.rule === 'hush' ? 0 : g), y: yy - (out ? 150 : 70) - (this.lookMs > 0 ? 40 : 0), hold: this.lookMs > 0 ? 'point' : out ? 'open' : 'flat' } });
    new Pen(c, 452, 742, 1).oval(0, 0, 84, 20, '#7a5230', INK, 4).box(-8, 0, 16, 70, 0, '#5a3a22', INK, 4).box(-34, -34, 22, 32, 3, 'rgba(210,235,245,0.8)', INK, 3).box(16, -34, 22, 32, 3, 'rgba(210,235,245,0.8)', INK, 3);
  }
  private talk(c: Ctx, v: View): void {
    const s = this.s.show; if (v.ending >= 0) return; const h = s.spell('host'); if (h) { const k = (s.ms - h.from) / (h.to - h.from); const w = 210 * (1 - k * 0.72); wave(c, 352, 382, w, 15, v.t, h.slot ? '#ff9a7a' : '#fff0c8', 7); }
    if (this.said > 0 || s.spell('you')) { wave(c, 720, 372, 190, 13, v.t, '#a8e6ff', 7); icon(c, TALES[Math.floor(s.ms / 2600) % TALES.length]!, 940, 366, 26); }
    const g = s.live('gap'); if (g) ask(c, g, s.ms, v.t, YX - 20, 268, 44, 'talk', 'Enter'); const l = s.live('loaded'); if (l) ask(c, l, s.ms, v.t, YX - 20, 268, 44, 'laugh', 'X', '#ffd9c8');
    for (const kind of ['top', 'line', 'punch'] as const) { const q = s.live(kind); if (q && s.ms >= q.show) { closing(c, YX - 8, 388, 74, q, s.ms, kind === 'top' ? '#ffd65a' : '#ffe9a8'); if (s.ms >= q.tell) glow(c, YX - 8, 388, 130, '#fff0b0', 0.6); break; } }
    if (s.rule === 'hush') tag(c, s.joined ? 'Wait for it…' : 'Say nothing', 640, 238, 32);
  }
  private gear(c: Ctx, v: View): void {
    const s = this.s.show; for (let i = 0; i < 9; i++) { const x = 90 + i * 178; c.strokeStyle = '#0c0a10'; c.lineWidth = 7; c.beginPath(); c.moveTo(x, v.y0); c.lineTo(x, 34); c.stroke(); c.save(); c.translate(x, 46); c.rotate((x < 860 ? 0.18 : 0.42) * (i % 2 ? 1 : -1)); c.fillStyle = '#18151d'; c.fillRect(-24, -18, 48, 40); c.fillStyle = '#ffe9b8'; c.fillRect(-20, 18, 40, 8); c.restore(); glow(c, x, 66, 60, '#ffe2a8', 0.35); }
    const on = v.ending < 0 && Math.floor(v.t * 1.2) % 6 !== 5; new Pen(c, 1250, 104, 1).box(-60, -22, 120, 40, 6, '#1a1518', INK, 4).box(-50, -14, 100, 24, 3, on ? '#ff4334' : '#5a1f1a'); if (on) glow(c, 1250, 102, 90, '#ff5a40', 0.45);
    // The camera and the back of the person who really runs the programme.
    const x = 1010 + Math.sin(v.t * 0.4) * 12; new Pen(c, x, 806, 1).box(-14, 40, 28, 100, 0, '#201c24', INK, 5).box(-92, -52, 150, 94, 8, '#2f2b36', INK, 5).box(-128, -30, 40, 50, 4, '#1a171f', INK, 5).box(-60, -84, 74, 32, 4, '#3a3542', INK, 4).oval(-34, -68, 7, 7, '#ff4334'); if (this.s.config.year < 1972) new Pen(c, x, 806, 1).oval(-128, -40, 14, 16, '#3a3542', INK, 4).oval(-128, 12, 14, 16, '#3a3542', INK, 4); drawPerson(c, this.host, this.mf.f, { x: x + 128, y: 930, s: 40, dir: -1, away: true, lean: 0.1, near: { x: x + 50, y: 830, hold: 'grip' } }); void s;
  }
}
/** A face in the crowd, big enough to be a nuisance. */
export function extraPerson(f: Fan): Person { return { woman: f.woman, age: 0.4, skin: f.skin, hair: f.hair, style: f.woman ? 'bob' : 'side', wide: 0.86, jaw: 0.6, nose: 'bulb', brow: 1.4, build: 1.12, ears: 1.1, dress: f.woman ? 'cardigan' : 'jumper', cloth: f.top, shirt: '#f0e8d4', tie: '#c8453a' }; }
