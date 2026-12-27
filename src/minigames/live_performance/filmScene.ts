/**
 * The picture. A painted street, a real lamp, another actor being magnificent at you, and thirty people in anoraks who
 * have seen everything. What the lens sees is on the monitor: your face, very large, with nowhere to hide.
 */
import type { RandomStream } from '../../engine/rng';
import { shadeColor } from '../kit/palette';
import type { MinigameAction } from '../types';
import { mate, partner, you } from './cast';
import type { Cue, ShowEvent } from './core';
import { drawCrowd, gather, stepCrowd, type Fan } from './crowd';
import { ask } from './icons';
import { finaleLanded } from './logic';
import { INK, Living, Pen, clamp01, drawHead, drawPerson, ease, fade, glow, lerp, rect, type Ctx, type FaceMood, type Person, type Reach } from './pen';
import { FEELINGS } from './scripts';
import { badge, chevron, closing, plankFloor, skyline, tag, vignette, wave, type Scene, type Stagecraft, type View } from './stage';

const FEEL: readonly FaceMood[] = ['laughing', 'shocked', 'furious', 'sorry']; const FEEL_COL = ['#ffd45e', '#a8c8e8', '#f0715a', '#8a9ad8'] as const; const YOU_S = 50;

export class FilmScene implements Scene {
  private readonly fans: Fan[]; private readonly you: Person; private readonly other: Person; private readonly op: Person; private readonly director: Person; private readonly yf = new Living(2); private readonly of = new Living(7); private readonly lens = new Living(2, 0.4); private readonly df = new Living(11); private readonly icons: Living[];
  private x = 560; private want = 560; private from = 560; private feel = -1; private feelMs = 0; private oops = 0; private big = 0; private clap = 0; private take = 1; private stride = 0; private tears = 0; private cover = 0;
  constructor(private readonly s: Stagecraft, r: RandomStream) {
    const c = s.config; this.you = you(c, r); this.other = partner(c, r); this.op = mate(c, r, { woman: false, dress: c.year < 1965 ? 'waistcoat' : 'jumper', cloth: '#5a6a4a', hat: 'cap' }); this.director = mate(c, r, { dress: c.year < 1965 ? 'suit' : 'jacket', cloth: '#7a3f34', age: 0.6, specs: 'heavy' });
    // Grips on the left, wardrobe on the right, and the electricians up in the gods.
    this.fans = [...gather(r, { year: c.year, x0: -10, x1: 1610, shade: '#14111a', depth: 0.42, jitter: 0.4, rows: [{ u: 12, y: 66, n: 26 }] }).map((f) => ({ ...f, block: 1 })), ...gather(r, { year: c.year, x0: -30, x1: 300, shade: '#14111a', depth: 0.3, jitter: 0.5, rows: [0, 1, 2, 3].map((i) => ({ u: 15 + i * 3, y: 404 + i * 72, n: 6 - (i > 1 ? 1 : 0) })) }).map((f) => ({ ...f, block: 0 })), ...gather(r, { year: c.year, x0: 1310, x1: 1640, shade: '#14111a', depth: 0.3, jitter: 0.5, rows: [0, 1, 2, 3].map((i) => ({ u: 15 + i * 3, y: 404 + i * 72, n: 6 - (i > 1 ? 1 : 0) })) }).map((f) => ({ ...f, block: 2 }))];
    this.icons = FEEL.map((m, i) => { const l = new Living(20 + i, 0); l.set(m); for (let k = 0; k < 30; k++) l.step(30); l.f.open = Math.max(0.5, l.f.open); return l; });
  }
  private get mishap(): Cue | undefined { return this.s.show.live('cover'); }
  step(ms: number): void {
    const s = this.s.show; stepCrowd(this.fans, s, ms); this.feelMs = Math.max(0, this.feelMs - ms); this.oops = Math.max(0, this.oops - ms); this.clap = Math.max(0, this.clap - ms); this.cover = Math.max(0, this.cover - ms); this.big = ease(this.big, s.spell('close') ? 1 : 0, ms, 240);
    const d = s.spell('dolly'); if (d) { const k = clamp01((s.ms - d.from) / (d.to - d.from)); this.x = lerp(this.from, this.want, k); this.stride += ms / 620; } const f = s.live('feel'); const dry = this.mishap;
    const om: FaceMood = dry && s.ms >= dry.tell - 200 ? 'shocked' : f ? FEEL[f.slot]! : s.over ? (finaleLanded(s) ? 'beaming' : 'bored') : 'rapt'; this.of.set(om, { turn: -0.65, ...(dry && s.ms >= dry.tell - 200 ? { mouth: 0.5, sweat: 1 } : {}) }, !!f && s.ms < f.tell + 500); this.of.step(ms);
    const ym: FaceMood = this.oops > 0 ? 'wince' : this.feelMs > 0 && this.feel >= 0 ? FEEL[this.feel]! : s.over ? (finaleLanded(s) ? 'sorry' : 'pained') : s.spell('close') ? 'sorry' : 'rapt'; this.yf.set(ym, { turn: 0.65 }, this.cover > 0); this.yf.step(ms); this.lens.set(ym, { turn: 0.28 }, this.cover > 0); this.lens.step(ms); if (s.over && finaleLanded(s)) this.tears += ms;
    this.df.set(s.cutting ? 'furious' : s.over ? (finaleLanded(s) ? 'beaming' : 'ceiling') : s.lively > 0.5 ? 'rapt' : 'ceiling', { turn: -0.5 }, !!s.cutting); this.df.step(ms);
  }
  on(e: ShowEvent): void {
    if (e.type === 'spell' && e.kind === 'dolly') { this.from = this.x; this.want = e.slot % 2 ? 800 : 560; } if (e.type === 'good') { if (e.kind === 'feel') { this.feel = e.slot; this.feelMs = 1100; } if (e.kind === 'cover') this.cover = 900; if (e.kind === 'tear') { this.feel = 3; this.feelMs = 9999; this.tears = 1; } }
    if ((e.type === 'bad' && e.grade !== 'miss') || e.type === 'stray' || e.type === 'gasp') this.oops = 650; if (e.type === 'cut') { this.clap = 1500; this.take = e.slot + 1; }
  }
  hit(x: number, y: number): MinigameAction { const s = this.s.show; if (s.wants('cover')) return 'alt'; if (s.wants('mark') || s.wants('tear')) return 'confirm'; const dx = x - 1090; const dy = y - 300; return s.wants('feel') || s.rule !== 'hush' ? (Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down') : 'confirm'; }
  spot(e: ShowEvent): readonly [number, number] { return e.kind === 'mark' ? [this.want, 800] : e.kind === 'feel' ? [this.x, 380] : e.kind === 'tear' ? [430, 420] : [this.x + 40, 440]; }

  draw(c: Ctx, v: View): void {
    const s = this.s.show; const done = v.ending >= 0; const won = finaleLanded(s); this.stage(c, v); drawCrowd(c, done && won ? this.fans : this.fans.map((f) => (f.warm > 0.64 ? { ...f, warm: 0.64 } : f)), { t: v.t, beat: s.ms / 700 + v.ending / 420, item: 'none', seated: true, hush: s.rule === 'hush', up: 0, ...(done && won ? { clap: Math.abs(Math.sin(v.ending / 85)) } : {}) });
    rect(c, '#2b262c', v.x0, 96, v.x1 - v.x0, 16); for (let x = v.x0; x < v.x1; x += 90) rect(c, '#201c22', x, 58, 7, 54); rect(c, '#3a343c', v.x0, 56, v.x1 - v.x0, 6);
    this.players(c, v, done, won); this.crew(c, v); if (!done) this.asks(c, v); this.monitor(c, v, done, won); if (this.clap > 0) this.board(c); if (s.rule === 'hush' && !done) tag(c, 'Do nothing. Beautifully.', 1010, 172, 32); vignette(c, v, done && !won ? 0.72 : 0.48);
  }
  private stage(c: Ctx, v: View): void {
    const cfg = this.s.config; const y = cfg.year; rect(c, '#15121a', v.x0, v.y0, v.x1 - v.x0, 760); plankFloor(c, v, 640, '#4c453f'); const rain = y < 1965 || y >= 1992; const mono = y < 1956; const sky = mono ? ['#4a4c52', '#a8a8a4'] : rain ? ['#1c2744', '#6f7f9a'] : ['#e08a4a', '#f7d596'];
    // A street that ends in canvas, four feet behind them.
    c.save(); c.beginPath(); c.rect(312, 124, 980, 540); c.clip(); rect(c, fade(c, 0, 124, 0, 560, ...sky), 312, 124, 980, 540); skyline(c, cfg.city, { ...v, x0: 300, x1: 1300 }, 520, mono ? '#33343a' : rain ? '#17203a' : '#a85a3c', '#ffe09a', 0.95); const b = mono ? '#5a5a5c' : rain ? '#4a3f4c' : '#a8654a'; for (const [x, w, k] of [[312, 170, 1], [1130, 170, -1]] as const) { rect(c, b, x, 170, w, 500); rect(c, shadeColor(b, 1.25), x, 170, w, 12); for (let i = 0; i < 6; i++) { const wx = x + 22 + (i % 2) * 74; const wy = 204 + Math.floor(i / 2) * 104; rect(c, (i * 5) % 3 ? '#ffdf94' : '#2a2a3a', wx, wy, 50, 66); c.strokeStyle = shadeColor(b, 0.6); c.lineWidth = 5; c.strokeRect(wx, wy, 50, 66); c.beginPath(); c.moveTo(wx + 25, wy); c.lineTo(wx + 25, wy + 66); c.stroke(); } rect(c, shadeColor(b, 0.55), k > 0 ? x + w - 16 : x, 170, 16, 500); }
    rect(c, mono ? '#77777a' : rain ? '#3c4660' : '#8a6a54', 312, 560, 980, 110); c.strokeStyle = 'rgba(255,240,210,0.16)'; c.lineWidth = 2; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(800 + (i - 4) * 70, 560); c.lineTo(800 + (i - 4) * 190, 664); c.stroke(); }
    if (rain) for (let i = 0; i < 46; i++) { const k = (v.t * 1.5 + i * 0.217) % 1; const x = 320 + ((i * 211) % 970); c.strokeStyle = 'rgba(210,226,255,0.4)'; c.beginPath(); c.moveTo(x, 124 + k * 540); c.lineTo(x - 7, 152 + k * 540); c.stroke(); } c.restore();
    // The edges, where the wood shows.
    for (const x of [304, 1292]) rect(c, '#b08a5a', x, 118, 12, 552); rect(c, '#b08a5a', 304, 118, 1000, 9); new Pen(c, 962, 640, 1).box(-7, -350, 14, 350, 0, '#22262c', INK, 4).box(-24, -404, 48, 58, 6, '#ffe9a8', INK, 5).box(-32, -414, 64, 12, 3, '#22262c', INK, 3); glow(c, 962, 264, 170, '#ffe4a0', 0.55);
    for (const [x, k] of [[338, 1], [1262, -1]] as const) { c.save(); c.translate(x, 128); c.rotate(k * -0.5); c.fillStyle = '#26222a'; c.fillRect(-34, -30, 68, 52); c.fillStyle = '#fff3cf'; c.fillRect(-28, 20, 56, 9); c.restore(); c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(255,236,190,0.09)'; c.beginPath(); c.moveTo(x, 150); c.lineTo(x + k * 280, 780); c.lineTo(x + k * 760, 780); c.closePath(); c.fill(); c.restore(); }
  }
  private players(c: Ctx, v: View, done: boolean, won: boolean): void {
    const s = this.s.show; const Y = 650; const f = s.live('feel'); const k = f ? f.slot : -1; const w = Math.sin(v.t * 7) * 8; const ox = 1090 + (k === 1 ? 26 : k === 2 ? -34 : 0); const dry = this.mishap && s.ms >= this.mishap.tell - 200; const S = YOU_S;
    const act = (x: number, dir: 1 | -1, n: number): { near: Reach; far: Reach; lean: number; tall: number } => n === 0 ? { near: { x: x - dir * 80, y: Y - 290 + w, hold: 'open' }, far: { x: x + dir * 96, y: Y - 290 - w, hold: 'open' }, lean: -0.08, tall: 1.03 } : n === 1 ? { near: { x: x + dir * 62, y: Y - 188, hold: 'open' }, far: { x: x + dir * 74, y: Y - 222, hold: 'open' }, lean: -0.2, tall: 0.96 } : n === 2 ? { near: { x: x + dir * 52, y: Y - 60, hold: 'fist' }, far: { x: x + dir * 140, y: Y - 200 + w, hold: 'point' }, lean: 0.17, tall: 1 } : n === 3 ? { near: { x: x + dir * 12, y: Y - 120, hold: 'flat' }, far: { x: x + dir * 40, y: Y - 232, hold: 'open' }, lean: 0.2, tall: 0.92 } : { near: { x: x - dir * 26, y: Y - 26, hold: 'open' }, far: { x: x + dir * 62, y: Y - 40, hold: 'open' }, lean: 0, tall: 1 };
    const o = act(ox, -1, dry ? -1 : k); drawPerson(c, this.other, this.of.f, { x: ox, y: Y, s: S, dir: -1, legs: 'stand', breath: this.of.breath, ...o, ...(dry ? { far: { x: ox - 46, y: Y - 236, hold: 'open' as const } } : {}) }); if (f && s.ms < f.tell + 400) wave(c, ox - 190, Y - 250, 110, 10, v.t, FEEL_COL[f.slot]!, 6);
    const dolly = s.spell('dolly'); const mk = s.score.cues.find((q) => q.kind === 'mark' && s.ms >= q.show && s.ms <= q.to + 200); if (mk) { const x = this.want; const y = 806; c.strokeStyle = '#ff5a3a'; c.lineWidth = 13; c.lineCap = 'butt'; c.beginPath(); c.moveTo(x - 38, y - 15); c.lineTo(x + 38, y + 15); c.moveTo(x + 38, y - 15); c.lineTo(x - 38, y + 15); c.stroke(); if (mk.state === 'wait') { c.save(); c.translate(x, y); c.scale(1, 0.42); closing(c, 0, 0, 74, mk, s.ms); c.restore(); } }
    const a = act(this.x, 1, this.feelMs > 0 ? this.feel : -1); const still = s.rule === 'hush'; drawPerson(c, this.you, this.yf.f, { x: this.x, y: Y, s: S, dir: dolly && this.want < this.from ? -1 : 1, legs: dolly ? 'walk' : 'stand', stride: this.stride, breath: this.yf.breath, ...a, ...(done && won ? { near: { x: this.x - 20, y: Y - 30, hold: 'open' as const }, lean: 0.06 } : {}), ...(still ? { lean: 0.02 } : {}) }); if (this.cover > 0) wave(c, this.x + 70, Y - 210, 130, 11, v.t, '#a8e6ff', 7);
  }
  private crew(c: Ctx, v: View): void {
    const s = this.s.show; const near = this.big; const x = 950 + (this.x - 680) * 0.3; const y = 838 - near * 22; rect(c, '#8a8f96', v.x0, 872, v.x1 - v.x0, 7); rect(c, '#8a8f96', v.x0, 892, v.x1 - v.x0, 7); for (let i = 0; i < 20; i++) rect(c, '#5a4634', v.x0 + i * 100, 868, 30, 40);
    const old = this.s.config.year < 1990; const q = new Pen(c, x, y, 1); drawPerson(c, this.op, this.df.f, { x: x + 92, y: 912, s: 36, dir: -1, away: true, near: { x: x + 36, y: y - 20, hold: 'grip' } }); q.box(-74, 26, 150, 22, 4, '#2a2830', INK, 5).box(-60, -46, 112, 74, 8, old ? '#3f4448' : '#23262c', INK, 5).box(-22, -84, 44, 42, 4, '#1a1a20', INK, 5); if (old) q.oval(-32, -70, 34, 34, '#4a5056', INK, 5).oval(30, -76, 34, 34, '#4a5056', INK, 5).oval(-32, -70, 9, 9, '#1a1a20').oval(30, -76, 9, 9, '#1a1a20'); else q.box(56, -40, 34, 26, 3, '#4a9ab0', INK, 3);
    // The boom, and whoever is holding it with their arms about to give out.
    c.strokeStyle = '#5a5f66'; c.lineWidth = 7; c.beginPath(); c.moveTo(v.x1, 330); c.lineTo(900, 196); c.stroke(); c.save(); c.translate(888, 202); c.rotate(0.3); c.fillStyle = '#3a3a40'; c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.ellipse(0, 0, 40, 15, 0, 0, 7); c.fill(); c.stroke(); c.restore();
    const dx = 1452; const mad = s.cutting > 0; drawPerson(c, this.director, this.df.f, { x: dx, y: 850, s: 42, dir: -1, legs: 'sit', near: { x: dx - 66, y: 800, hold: 'flat' }, far: { x: dx - (mad ? 130 : 74), y: mad ? 640 : 760, hold: mad ? 'open' : 'fist' } });
  }
  /** What the lens sees. */
  private monitor(c: Ctx, v: View, done: boolean, won: boolean): void {
    const k = this.big * this.big * (3 - 2 * this.big); const w = lerp(292, 600, k); const h = w * 0.74; const x = lerp(20, 130, k); const y = lerp(136, 190, k); const q = new Pen(c, 0, 0, 1); q.box(x - 14, y - 14, w + 28, h + 28, 10, '#1a171d', INK, 6); c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); const mono = this.s.config.year < 1956; rect(c, fade(c, 0, y, 0, y + h, mono ? '#6a6a6c' : '#2c3a5a', mono ? '#2a2a2c' : '#7a5a52'), x, y, w, h); glow(c, x + w * 0.84, y + h * 0.3, w * 0.34, '#ffe0a0', 0.6);
    const r = h * 0.4; const cx = x + w * 0.48; const cy = y + h * 0.58; const pen = new Pen(c, cx, cy, r); pen.shape([-1.7, 2.2], [[-1.5, 1.2, -0.4, 1.0], [0.4, 1.0], [1.5, 1.2, 1.7, 2.2]], this.you.cloth, INK, 0.05).box(-0.36, 0.7, 0.72, 0.6, 0, shadeColor(this.you.skin, 0.85)); drawHead(pen, this.you, this.lens.f);
    if (this.tears > 0) { const t = clamp01(this.tears / 1100); const tx = cx + r * 0.5; const ty = lerp(cy + r * 0.08, cy + r * 0.86, t); c.strokeStyle = 'rgba(210,236,255,0.75)'; c.lineWidth = r * 0.045; c.beginPath(); c.moveTo(tx, cy + r * 0.08); c.lineTo(tx, ty); c.stroke(); c.fillStyle = '#e4f4ff'; c.beginPath(); c.arc(tx, ty, r * 0.065, 0, 7); c.fill(); }
    if (mono) { c.globalCompositeOperation = 'saturation'; c.fillStyle = '#808080'; c.fillRect(x, y, w, h); c.globalCompositeOperation = 'source-over'; } c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 3; const g = w * 0.05; for (const [a, b, m, n] of [[x + g, y + g, 1, 1], [x + w - g, y + g, -1, 1], [x + g, y + h - g, 1, -1], [x + w - g, y + h - g, -1, -1]] as const) { c.beginPath(); c.moveTo(a + m * 26, b); c.lineTo(a, b); c.lineTo(a, b + n * 26); c.stroke(); } if (v.ending < 0 && !this.clap && Math.floor(v.t * 1.4) % 2) { c.fillStyle = '#ff4334'; c.beginPath(); c.arc(x + w - g - 14, y + g + 16, 8, 0, 7); c.fill(); } c.restore();
    const tr = this.s.show.live('tear'); if (tr) closing(c, cx + r * 0.5, cy + r * 0.1, 44, tr, this.s.show.ms, '#cfeaff'); if (done && !won) tag(c, 'We’ll fix it in the edit', x + w / 2, y + h - 34, 28);
  }
  private asks(c: Ctx, v: View): void {
    const s = this.s.show; const f = s.live('feel'); if (f) { const hot = s.ms >= f.tell; const k = hot ? 1 : clamp01((s.ms - f.show) / (f.tell - f.show)); const x = 1090; const y = 300; const r = lerp(34, 56, k); c.globalAlpha = 0.4 + 0.6 * k; if (hot) glow(c, x, y, 160, FEEL_COL[f.slot]!, 0.7); badge(c, x, y, r * 1.18, FEEL_COL[f.slot]!, hot); drawHead(new Pen(c, x, y + r * 0.1, r * 0.62), this.other, this.icons[f.slot]!.f); const d = FEELINGS[f.slot]!; const b = hot ? Math.sin(v.t * 13) * 6 : 0; const [ax, ay] = d === 'left' ? [-1, 0] : d === 'right' ? [1, 0] : d === 'up' ? [0, -1] : [0, 1]; chevron(c, d, x + ax * (r * 1.18 + 38 + b), y + ay * (r * 1.18 + 38 + b), hot ? 36 : 26, '#fff3d6'); c.globalAlpha = 1; }
    const m = s.live('cover'); if (m) { ask(c, m, s.ms, v.t, 1090, 290, 46, 'talk', 'X', '#ffd9c8'); if (s.ms > m.tell - 200) tag(c, 'Er…', 1090, 402, 32); }
  }
  private board(c: Ctx): void { const k = clamp01((1500 - this.clap) / 260); const x = 800; const y = 470; new Pen(c, x, y, 1).box(-190, -90, 380, 240, 8, '#22242a', INK, 7); c.save(); c.translate(x - 190, y - 96); c.rotate(-0.42 * (1 - k)); new Pen(c, 0, 0, 1).box(0, -44, 380, 44, 4, '#f4ecd8', INK, 6); for (let i = 0; i < 5; i++) { c.fillStyle = '#22242a'; c.beginPath(); c.moveTo(20 + i * 76, -44); c.lineTo(58 + i * 76, -44); c.lineTo(38 + i * 76, 0); c.lineTo(i * 76, 0); c.fill(); } c.restore(); c.fillStyle = '#fff3d6'; c.font = '700 58px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`Take ${this.take}`, x, y + 34); }
}
