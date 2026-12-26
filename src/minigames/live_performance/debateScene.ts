/**
 * The hustings. A hall with the voters all round it, two lecterns, one rival with a voice like a good carpet. Your three
 * promises are painted on cards and held up by people who believe them: when one is attacked, turn to it and defend it.
 */
import type { RandomStream } from '../../engine/rng';
import { byCity } from '../../world/countries';
import { shadeColor } from '../kit/palette';
import type { MinigameAction } from '../types';
import { mate, rival as rivalOf, you } from './cast';
import { BLOCKS, type ShowEvent } from './core';
import { drawCrowd, gather, stepCrowd, type Fan } from './crowd';
import { ask, icon, plankIcon } from './icons';
import { finaleLanded, walkedOut } from './logic';
import { INK, Living, Pen, clamp01, drawPerson, ease, fade, glow, lerp, rect, type Ctx, type FaceMood, type Person } from './pen';
import { chevron, closing, plankFloor, tag, vignette, wave, type Scene, type Stagecraft, type View } from './stage';
import { extraPerson } from './sofaScene';

const CARD = [[300, 268], [800, 236], [1300, 268]] as const; const YOU = 520; const THEM = 1180; const SEAT = 690;

export class DebateScene implements Scene {
  private readonly fans: Fan[]; private readonly you: Person; private readonly rival: Person; private readonly chair: Person; private readonly yf = new Living(3); private readonly rf = new Living(8); private readonly cf = new Living(13); private readonly vf = new Living(17);
  private point = 1; private pointMs = 0; private said = 0; private oops = 0; private loom = 0; private thump = 0; private x = YOU; private stride = 0; private readonly shake = [0, 0, 0];
  constructor(private readonly s: Stagecraft, r: RandomStream) {
    const c = s.config; this.you = you(c, r); this.rival = rivalOf(c, r); this.chair = mate(c, r, { woman: c.year > 1975, dress: c.year > 1975 ? 'blouse' : 'suit', age: 0.66, specs: 'half', cloth: '#7a6a8a' });
    this.fans = gather(r, { year: c.year, x0: -20, x1: 1620, shade: '#2a1c18', depth: 0.42, jitter: 0.3, rows: Array.from({ length: 7 }, (_, i) => ({ u: 10 + i * 1.7, y: 214 + i * 50, n: 32 - i * 2 })) });
  }
  step(ms: number): void {
    const s = this.s.show; stepCrowd(this.fans, s, ms); this.pointMs = Math.max(0, this.pointMs - ms); this.said = Math.max(0, this.said - ms); this.oops = Math.max(0, this.oops - ms); this.thump *= Math.exp(-ms / 130); for (let i = 0; i < 3; i++) this.shake[i]! *= Math.exp(-ms / 260);
    const cut = s.live('hand'); this.loom = ease(this.loom, cut ? 1 : 0, ms, 170); const goal = YOU + s.x * 300; const moved = goal - this.x; this.x = goal; this.stride += Math.abs(moved) / 100; const talks = !!s.spell('rival') || !!s.spell('bait') || !!cut; const won = finaleLanded(s);
    this.rf.set(s.over ? (won ? 'sorry' : 'smug') : s.spell('bait') ? 'cheeky' : cut ? 'furious' : s.lively > 0.62 ? 'worried' : 'smug', { turn: -0.6 }, talks); this.rf.step(ms); const look = this.pointMs > 0 ? (this.point - 1) * 0.8 : Math.abs(s.x) > 0.1 ? Math.sign(s.x) * 0.8 : s.spell('closing') ? 0.05 : 0.55; const ym: FaceMood = this.oops > 0 ? 'wince' : s.over ? (won ? 'beaming' : 'sorry') : s.spell('bait') ? 'hard' : cut ? 'hard' : s.lively < 0.2 ? 'worried' : 'warm'; this.yf.set(ym, { turn: look }, !!s.spell('you') || this.said > 0); this.yf.step(ms); this.cf.set(s.rule === 'hush' ? 'rapt' : 'bored', { turn: 0.1 }); this.cf.step(ms); const an = s.live('answer'); this.vf.set(an ? 'pleading' : s.spell('stay') ? 'warm' : 'hard', { turn: s.x > 0 ? -0.6 : 0.6 }, !!s.spell('walk')); this.vf.step(ms);
  }
  on(e: ShowEvent): void {
    if (e.type === 'good') { this.said = 640; if (e.kind === 'plank' || e.kind === 'promise') { this.point = e.slot; this.pointMs = 800; this.shake[e.slot] = 1; } if (e.kind === 'thump' || e.kind === 'close') this.thump = 1; if (e.kind === 'hand') this.said = 500; } if ((e.type === 'bad' && e.grade !== 'miss') || e.type === 'stray' || e.type === 'gasp') this.oops = 700; if (e.type === 'stray' && e.kind === 'confirm') this.thump = 0.7;
  }
  hit(x: number, y: number): MinigameAction { const s = this.s.show; if (s.rule === 'walk') { if (s.wants('answer') && s.ms >= (s.live('answer')?.tell ?? 0)) return 'confirm'; return x < this.x ? 'left' : 'right'; } if (s.wants('hand')) return 'alt'; if (y < 520 && !s.wants('thump') && !s.wants('answer') && !s.wants('close')) return BLOCKS[x < 550 ? 0 : x < 1050 ? 1 : 2]!; return 'confirm'; }
  spot(e: ShowEvent): readonly [number, number] { return e.kind === 'plank' || e.kind === 'promise' ? CARD[e.slot] ?? CARD[1] : [this.x + 20, 430]; }

  draw(c: Ctx, v: View): void {
    const s = this.s.show; const cfg = this.s.config; const done = v.ending >= 0; const won = finaleLanded(s); const y = cfg.year; rect(c, fade(c, 0, v.y0, 0, 640, '#3a251c', '#6f4a34'), v.x0, v.y0, v.x1 - v.x0, 660);
    // A town hall: panelling, gilt, and a clock that has outlasted several governments.
    for (let x = v.x0; x < v.x1; x += 118) { rect(c, '#54382a', x + 6, 24, 106, 130); c.strokeStyle = '#7d5840'; c.lineWidth = 4; c.strokeRect(x + 14, 34, 90, 108); } rect(c, '#c9a04a', v.x0, 160, v.x1 - v.x0, 7); const bunt = byCity(cfg.city, { london: ['#c8353a', '#f4ecd8', '#2f4a8a'], new_york: ['#2f4a8a', '#f4ecd8', '#c8353a'], berlin: ['#2a2422', '#c8353a', '#e8b13c'] }); for (let i = 0; i < 28; i++) { const x = v.x0 + i * 66; c.fillStyle = bunt[i % 3]!; c.beginPath(); c.moveTo(x, 164 + Math.sin(i) * 3); c.lineTo(x + 58, 164 + Math.sin(i + 1) * 3); c.lineTo(x + 29, 208); c.closePath(); c.fill(); }
    c.save(); c.translate(1120, 92); c.beginPath(); c.arc(0, 0, 52, 0, 7); c.fillStyle = '#f7efd9'; c.fill(); c.strokeStyle = '#c9a04a'; c.lineWidth = 9; c.stroke(); for (const [len, a, w] of [[26, 0.7 + (s.ms / s.end) * 0.5, 6], [40, (s.ms / s.end) * 6.28 - 0.4, 4]] as const) { c.strokeStyle = INK; c.lineWidth = w; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.sin(a) * len, -Math.cos(a) * len); c.stroke(); } c.restore();
    for (let i = 0; i < 7; i++) { const yy = 214 + i * 50; const u = 10 + i * 1.7; rect(c, i % 2 ? '#4a3026' : '#55392c', v.x0, yy + u * 1.5, v.x1 - v.x0, 54); rect(c, 'rgba(255,226,180,0.13)', v.x0, yy + u * 1.5, v.x1 - v.x0, 3); }
    drawCrowd(c, this.fans, { t: v.t, beat: s.ms / 620 + v.ending / 420, item: 'none', seated: true, hush: s.rule === 'hush', up: done && won ? clamp01(v.ending / 420) : 0, ...(done && won ? { clap: Math.abs(Math.sin(v.ending / 90)) } : {}) }); this.cards(c, v); plankFloor(c, v, 574, '#8a5f3f'); c.fillStyle = '#8a2f34'; c.beginPath(); c.ellipse(800, 890, 900, 190, 0, 0, 7); c.fill(); c.strokeStyle = '#d9b04a'; c.lineWidth = 7; c.stroke();
    // The chair, who has a bell and has been told not to use it.
    const cx = 830; drawPerson(c, this.chair, this.cf.f, { x: cx, y: 600, s: 32, dir: -1, legs: 'none', near: { x: cx - 34, y: 590, hold: 'flat' }, far: { x: cx + 36, y: 590, hold: 'flat' } }); new Pen(c, cx, 600, 1).box(-86, -18, 172, 92, 6, '#5a3a26', INK, 5).oval(50, -26, 14, 12, '#d9b04a', INK, 3);
    this.voter(c, v); const lx = lerp(THEM, 800, this.loom); this.lectern(c, THEM, '#4a3440', y, false, v); const say = !!s.spell('rival') || !!s.spell('bait') || this.loom > 0.4; const w = Math.sin(v.t * 7) * 14; const bait = !!s.spell('bait');
    drawPerson(c, this.rival, this.rf.f, { x: lx, y: SEAT, s: 50, dir: -1, lean: this.loom * 0.2 + (done && won ? 0.16 : 0), legs: 'stand', breath: this.rf.breath, near: { x: lx - 52, y: SEAT - 60, hold: 'flat' }, far: { x: lx - (say ? 140 : 62), y: SEAT - (say ? 190 + w : 60), hold: say ? 'point' : 'flat' } }); if (this.loom < 0.3) this.lectern(c, THEM, '#4a3440', y, true, v);
    const away = Math.abs(this.x - YOU) > 30; if (away) { this.lectern(c, YOU, '#2f4a72', y, false, v); this.lectern(c, YOU, '#2f4a72', y, true, v); } const spent = done && !won; const px = this.x; const talk = !!s.spell('you') || this.said > 0; const up = done && won; const pt = this.pointMs > 0; const dir: 1 | -1 = pt ? (this.point === 0 ? -1 : 1) : away ? (s.spell('walk') ? (s.spell('walk')!.slot > s.x ? 1 : -1) : s.x < 0 ? -1 : 1) : 1;
    drawPerson(c, this.you, this.yf.f, { x: px, y: SEAT, s: 52, dir, lean: spent ? 0.14 : 0.02, tall: spent ? 0.94 : 1, legs: away && s.spell('walk') ? 'walk' : 'stand', stride: this.stride, breath: this.yf.breath, near: { x: px - dir * (up ? 90 : 58), y: SEAT - (up ? 330 : 62) + this.thump * 26, hold: this.thump > 0.2 ? 'fist' : up ? 'open' : 'flat' }, far: pt ? { x: px + (this.point - 1) * 150 + (this.point === 1 ? 70 : 0), y: SEAT - 300, hold: 'point' } : { x: px + dir * (up ? 100 : talk ? 120 : 60), y: SEAT - (up ? 330 : talk ? 160 + w : 62), hold: talk || up ? 'open' : 'flat' } }); if (!away) this.lectern(c, YOU, '#2f4a72', y, true, v);
    if (!done) this.asks(c, v, bait); if (done && walkedOut(s)) tag(c, 'Mind the step on your way out', 800, 430, 34); vignette(c, v, done && !won ? 0.7 : 0.4);
  }
  private cards(c: Ctx, v: View): void {
    const s = this.s.show; const r = s.spell('rival'); const live = s.live('plank') ?? s.live('promise'); for (let i = 0; i < 3; i++) { const [x, y] = CARD[i]!; const hit = r?.slot === i || (live?.slot === i && s.ms >= live.show); const hot = live?.slot === i && s.ms >= live.tell; const j = r?.slot === i ? Math.sin(v.t * 26) * 5 : 0; const up = hit || hot ? -16 : 0; const word = this.s.config.planks[i] ?? ''; c.save(); const tired = clamp01((0.3 - s.full[i]!) * 5); c.translate(x + j, y + up + tired * 74 + Math.sin(v.t * 1.6 + i) * 4); c.rotate((i - 1) * 0.05 + tired * 0.2 * (i ? 1 : -1) + j * 0.004); if (hot) glow(c, 0, 0, 210, '#ffd45e', 0.8); const q = new Pen(c, 0, 0, 1); q.box(-7, 60, 14, 120, 0, '#9a7448', INK, 4).box(-112, -64, 224, 130, 6, r?.slot === i ? '#ffd2c0' : '#fff8e6', INK, hot ? 9 : 5); icon(c, plankIcon(word, i), 0, -20, 34); c.fillStyle = '#7a2f2c'; c.font = `700 ${word.length > 10 ? 24 : 30}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(word, 0, 42, 206); c.restore();
      if (live?.slot === i) { const b = Math.sin(v.t * 13) * (hot ? 8 : 2); c.globalAlpha = hot ? 1 : 0.5; const dx = i === 0 ? 158 : i === 2 ? -158 : 158; chevron(c, BLOCKS[i]!, x + dx + (i - 1) * b, y - 12 - (i === 1 ? b : 0), hot ? 46 : 32, '#ffd45e'); c.globalAlpha = 1; if (live.kind === 'promise') closing(c, x, y - 10, 92, live, s.ms); } }
  }
  /** The one who stood up. They have been waiting since the first time you lot came round. */
  private voter(c: Ctx, v: View): void {
    const s = this.s.show; const q = s.score.cues.find((n) => n.kind === 'answer' && s.ms >= n.show && s.ms < n.to + 900); if (!q) return; const x = YOU + (q.slot < 0 ? -380 : 410); const k = clamp01((s.ms - q.show) / 300); const p = extraPerson(this.fans[(q.id * 13) % this.fans.length]!); glow(c, x, 600, 190, '#ffe6a8', 0.5); const y = 730; drawPerson(c, p, this.vf.f, { x, y: y + (1 - k) * 50, s: 44, dir: q.slot < 0 ? 1 : -1, legs: 'stand', near: { x: x + (q.slot < 0 ? 40 : -40), y: y - 90, hold: 'fist' }, far: { x: x + (q.slot < 0 ? 74 : -74), y: y - 160 + Math.sin(v.t * 6) * 10, hold: 'open' } });
    if (q.state === 'wait') { const hot = s.ms >= q.tell; if (!hot) { const d = q.slot < 0 ? 'left' : 'right'; const there = Math.abs(q.slot * 0.8 - s.x) < 0.16; if (!there) for (let i = 0; i < 3; i++) { const a = (v.t * 2.4 + i / 3) % 1; c.globalAlpha = Math.sin(a * Math.PI); chevron(c, d, this.x + (q.slot < 0 ? -1 : 1) * (110 + a * 140), 842, 26, '#ffd45e'); } c.globalAlpha = 1; wave(c, x - 60, y - 268, 120, 11, v.t, '#ffe2a8', 6); } ask(c, q, s.ms, v.t, x, y - 326, 42, 'talk', 'Enter'); }
  }
  private lectern(c: Ctx, x: number, col: string, year: number, front: boolean, v: View): void {
    const s = this.s.show; if (!front) return; const q = new Pen(c, x, 760, 1); q.poly([[-92, -116], [92, -116], [72, 134], [-72, 134]], shadeColor(col, 0.9), INK, 6).box(-104, -134, 208, 24, 5, shadeColor(col, 1.35), INK, 5).oval(0, 0, 40, 40, shadeColor(col, 1.5), INK, 4).box(-26, -5, 52, 10, 0, '#f4ecd8').box(-5, -26, 10, 52, 0, '#f4ecd8'); const dead = x === YOU && s.spell('unplugged'); const k = dead ? 1 : 0; c.strokeStyle = '#2a2628'; c.lineWidth = 7; c.beginPath(); c.moveTo(x + 62, 628); c.quadraticCurveTo(x + 66, 570, x + 36 + k * 60, 560 + k * 52); c.stroke(); c.fillStyle = year < 1970 ? '#b8bcc0' : '#33363e'; c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.ellipse(x + 30 + k * 72, 556 + k * 62, 13, 19, dead ? 2.6 : -0.6, 0, 7); c.fill(); c.stroke();
    if (dead && s.ms - s.score.twist < 1200) { for (let i = 0; i < 7; i++) { const a = i * 0.9 + v.t * 20; c.strokeStyle = '#ffe28a'; c.lineWidth = 4; c.beginPath(); c.moveTo(x + 100 + Math.cos(a) * 16, 612 + Math.sin(a) * 16); c.lineTo(x + 100 + Math.cos(a) * 44, 612 + Math.sin(a) * 44); c.stroke(); } }
  }
  private asks(c: Ctx, v: View, bait: boolean): void {
    const s = this.s.show; const r = s.spell('rival'); if (r) { const k = (s.ms - r.from) / (r.to - r.from); const [x] = CARD[r.slot]!; const a = lerp(THEM - 60, x, 0.2); wave(c, Math.min(a, THEM - 220), 420, 190 * (1 - k * 0.7), 15, v.t, '#ff9a7a', 8); }
    if (bait) { wave(c, 800, 420, 250, 24, v.t, '#e0455a', 10, 7); const b = Math.sin(v.t * 3) * 10; c.strokeStyle = '#d8dce0'; c.lineWidth = 3; c.beginPath(); c.moveTo(1010, 380); c.quadraticCurveTo(860, 250, 742, 300); c.lineTo(742, 380 + b); c.stroke(); c.lineWidth = 8; c.beginPath(); c.arc(728, 392 + b, 14, 0, Math.PI); c.stroke(); icon(c, 'fish', 728, 420 + b, 24); tag(c, 'Let it go', YOU, 350, 34); }
    const h = s.live('hand'); if (h) ask(c, h, s.ms, v.t, 730, 330, 46, 'palm', 'X', '#ffd9c8'); const t = s.live('thump'); if (t) closing(c, YOU, 628, 78, t, s.ms); const z = s.live('close'); if (z) closing(c, YOU, 470, 130, z, s.ms); if (s.rule === 'hush' && !bait) tag(c, 'Let them wait…', 800, 512, 32);
  }
}
