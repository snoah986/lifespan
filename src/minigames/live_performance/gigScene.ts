/**
 * The gig, seen from behind your own shoulder: the band, the lip of the stage, and then everybody. The tune comes up four
 * strings out of the crowd and lands at your feet; gold bars across all four are for the whole band, or the whole room.
 */
import type { RandomStream } from '../../engine/rng';
import { shadeColor as shadeOf } from '../kit/palette';
import type { MinigameAction } from '../types';
import { mate, you } from './cast';
import { BLOCKS, LANES, type Cue, type ShowEvent } from './core';
import { drawCrowd, gather, stepCrowd, type Fan, type Mood } from './crowd';
import { GIG_ROOMS, type GigPlace, type GigRoom, type Room } from './gigRooms';
import { finaleLanded, walkedOut } from './logic';
import { INK, Living, Pen, clamp, clamp01, drawPerson, ease, fade, glow, lerp, rect, type Ctx, type Person } from './pen';
import { beam, chevron, hands, lights, plankFloor, tag, vignette, type Scene, type Stagecraft, type View } from './stage';

const TOP = { y: 596, x: 930, gap: 34 }; const LOW = { y: 812, gap: 104 }; const TINT = ['#ff8a4a', '#59c8e8', '#f5d24a', '#e86fae'] as const; const GOLD = '#ffd45e';
/** Strings lean away: near things move faster. */
const along = (k: number): number => k ** 1.9;
const lanePt = (lane: number, k: number): [number, number] => { const g = lerp(TOP.gap, LOW.gap, k); return [TOP.x + (lane - 1.5) * g, lerp(TOP.y, LOW.y, k)]; };
const BLOCK_X = [330, 800, 1270] as const;

export class GigScene implements Scene {
  private readonly fans: Fan[]; private readonly room: GigRoom; private readonly player: Person; private readonly bass: Person; private readonly drummer: Person; private readonly face = new Living(3); private readonly lamps: readonly string[];
  private readonly ring = [0, 0, 0, 0]; private readonly sour = [0, 0, 0, 0]; private strum = 0; private strumY = 0; private pointing = 0; private pointAt = 1; private dark = 0; private spot2 = 0; private up = 0; private curl = 0; private wince = 0; private hot = 0;
  constructor(private readonly s: Stagecraft, r: RandomStream) {
    const c = s.config; this.room = GIG_ROOMS[c.place.id as GigPlace]; this.fans = gather(r, { ...this.room.crowd, year: c.year }); this.player = you(c, r); this.bass = mate(c, r, { dress: c.year < 1964 ? 'suit' : c.year < 1992 ? 'leather' : 'shirt', cloth: '#3a3f55', legs: '#23252e' }); this.drummer = mate(c, r, { dress: 'shirt', cloth: '#7a3a34' }); this.lamps = lights(c.year);
  }
  get beat(): number { return this.s.show.ms / this.s.show.score.beatMs; }
  step(ms: number): void {
    const s = this.s.show; stepCrowd(this.fans, s, ms); this.face.set('beaming', { turn: 0 }); this.face.step(ms); for (let i = 0; i < 4; i++) { this.ring[i]! *= Math.exp(-ms / 150); this.sour[i]! *= Math.exp(-ms / 240); }
    const out = this.s.config.place.dark && s.twisted && !s.joined ? 1 : 0; this.dark = ease(this.dark, out, ms, out ? 60 : 260); const hush = s.rule === 'hush'; this.spot2 = ease(this.spot2, hush ? 1 : 0, ms, 130); this.up = ease(this.up, hush || (s.over && finaleLanded(s)) ? 1 : 0, ms, 170); this.strum *= Math.exp(-ms / 110); this.pointing = Math.max(0, this.pointing - ms); this.wince *= Math.exp(-ms / 260); this.hot *= Math.exp(-ms / 500); this.strumY = Math.sin(this.beat * Math.PI * 2) * 0.12; if (s.twisted) this.curl = Math.min(1, this.curl + ms / 420);
  }
  on(e: ShowEvent): void {
    if (e.type === 'good') { this.strum = 1; if (e.slot < 4 && (e.kind === 'note' || e.kind === 'solo')) this.ring[e.slot] = 1; else if (e.kind !== 'point') this.ring.fill(1); if (e.kind === 'chord') this.hot = 1; if (e.kind === 'point') { this.pointing = 900; this.pointAt = e.slot; } }
    if (e.type === 'bad' && e.grade !== 'miss') this.sour[clamp(e.slot, 0, 3)] = 1; if (e.type === 'stray') { this.sour[clamp(e.slot, 0, 3)] = 1; this.wince = 1; } if (e.type === 'gasp') this.wince = 1.6;
  }
  hit(x: number, y: number): MinigameAction {
    const p = this.s.show.live('point'); if (p && this.s.show.ms >= p.tell - 300 && y < 620) return BLOCKS[x < 533 ? 0 : x < 1067 ? 1 : 2]!;
    const bar = this.s.show.score.cues.find((q) => q.state === 'wait' && q.kind !== 'point' && this.s.show.ms <= q.to); if (bar && bar.want === 'confirm') return 'confirm'; const i = Math.round((x - LOW.gap * -1.5 - TOP.x) / LOW.gap); return LANES[clamp(i, 0, 3)]!;
  }
  spot(e: ShowEvent): readonly [number, number] { if (e.kind === 'point') return [BLOCK_X[e.slot] ?? 800, 420]; if (e.type === 'good' || e.type === 'bad') return e.slot > 3 || e.kind === 'echo' ? [TOP.x, LOW.y] : lanePt(e.slot, 1); return [340, 640]; }

  draw(c: Ctx, v: View): void {
    const s = this.s.show; const cfg = this.s.config; const done = v.ending >= 0; const won = finaleLanded(s); const gone = walkedOut(s); const beat = this.beat + (done ? v.ending / s.score.beatMs : 0);
    const k: Room = { config: cfg, dark: this.dark, beat, lively: done ? (won ? 1 : 0.2) : s.lively, full: s.fullness, lamps: this.lamps }; this.room.back(c, v, k);
    const clap = s.score.spells.find((x) => x.kind === 'clap' && s.ms >= x.from - 60 && s.ms < x.to); const call = s.score.cues.find((x) => x.kind === 'point' && s.ms >= x.tell && s.ms < x.tell + s.score.beatMs * 8); const between = call && call.state !== 'wait' && s.ms < call.tell + s.score.beatMs * 4;
    const mood: Mood = { t: v.t, beat, item: cfg.year < 2006 ? (s.twisted ? 'lighter' : 'none') : s.twisted ? 'phone' : 'none', sing: s.joined && s.rule !== 'hush', hush: s.rule === 'hush', seated: this.room.seated && s.lively < 0.82, up: this.room.seated && done && won ? clamp01(v.ending / 500) : 0, ...(call ? { clapBlock: call.block, ...(clap ? { clap: clamp01(Math.abs(s.ms - clap.from) / 170) } : between ? { clap: 0.8 } : {}) } : {}) };
    // The floor they stand on, then them, back to front.
    rect(c, fade(c, 0, 300, 0, this.room.edge, 'rgba(12,8,18,0)', 'rgba(12,8,18,0.72)'), v.x0, 300, v.x1 - v.x0, this.room.edge - 300);
    if (this.room.seated) this.pews(c); drawCrowd(c, this.fans, mood);
    this.lampsOver(c, v, k); if (this.dark > 0.02) { c.fillStyle = `rgba(6,7,20,${0.6 * this.dark})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, this.room.edge - v.y0); this.flames(c, v); }
    if (call) this.callOut(c, call, v);
    this.room.over?.(c, v, k); this.stage(c, v); this.strings(c, v, beat); this.company(c, v, beat, won, gone);
    if (this.spot2 > 0.02) { c.fillStyle = `rgba(8,5,14,${0.42 * this.spot2})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); glow(c, 340, 640, 330, '#fff0c4', 0.4 * this.spot2); }
    if (done && gone) this.broom(c, v); vignette(c, v, done && !won ? 0.75 : 0.5);
    const solo = s.spell('solo'); if (solo && s.ms - solo.from < 2400) tag(c, 'Anything you like', TOP.x, 566, 32, GOLD); if (s.rule === 'hush' && !done) tag(c, 'Hold it…', TOP.x, 566, 34);
  }
  /** Backs of the seats, so an empty one shows. */
  private pews(c: Ctx): void { for (const row of this.room.crowd.rows) { const x0 = this.room.crowd.x0 - 10; const x1 = this.room.crowd.x1 + 10; const g = (this.room.crowd.aisle ?? 0) * (0.5 + row.u / 50) - row.u; c.fillStyle = this.s.config.place.id === 'theatre' ? '#6a1a24' : '#4a3424'; const y = row.y + row.u * 0.9; c.fillRect(x0, y, 800 - g - x0, row.u * 3); c.fillRect(800 + g, y, x1 - 800 - g, row.u * 3); c.fillStyle = 'rgba(255,220,170,0.14)'; c.fillRect(x0, y, 800 - g - x0, 3); c.fillRect(800 + g, y, x1 - 800 - g, 3); } }
  private lampsOver(c: Ctx, v: View, k: Room): void {
    if (this.s.config.place.id === 'studio' || this.s.config.place.id === 'church') return; const s = this.s.show; const on = (1 - this.dark) * (1 - this.spot2) * (0.12 + 0.34 * s.lively) + this.hot * 0.2; c.save(); c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 7; i++) { const x = 110 + i * 230; const swing = Math.sin(v.t * (v.calm ? 0.2 : 0.7) + i * 1.3) * 220 * (0.35 + s.lively); beam(c, x, v.y0 + 8, x + swing, 560, 96, k.lamps[i % k.lamps.length]!, on * (Math.floor(k.beat) % 2 === i % 2 ? 1 : 0.62)); } c.restore();
    for (let i = 0; i < 7; i++) { const x = 110 + i * 230; c.fillStyle = '#15121a'; c.fillRect(x - 17, v.y0, 34, 22); c.fillStyle = this.dark > 0.5 ? '#2a2630' : k.lamps[i % k.lamps.length]!; c.beginPath(); c.arc(x, v.y0 + 24, 11, 0, 7); c.fill(); }
  }
  private flames(c: Ctx, v: View): void { const s = this.s.show; const cold = this.s.config.year >= 2006; for (const f of this.fans) { if (f.out > 0.05 || f.item > 0.2 + s.lively * 0.7) continue; const x = f.x + Math.sin(this.beat * Math.PI * 0.5 + f.phase) * f.u * 0.8 + f.u; const y = f.y - f.u * 2.6; glow(c, x, y, f.u * 2.5, cold ? '#cfe6ff' : '#ffb54a', 0.42 * this.dark); c.fillStyle = cold ? '#f4faff' : '#fff0b0'; c.beginPath(); c.ellipse(x, y, f.u * 0.24, f.u * (cold ? 0.3 : 0.46 + 0.1 * Math.sin(v.t * 15 + f.phase * 30)), 0, 0, 7); c.fill(); } }
  /** The block you are being asked to wake: they are in the dark with their arms folded, and there is a light on them. */
  private callOut(c: Ctx, cue: Cue, v: View): void {
    const s = this.s.show; const x = BLOCK_X[cue.block] ?? 800; const live = cue.state === 'wait'; c.save(); c.globalCompositeOperation = 'lighter'; beam(c, x, v.y0, x, 600, 230, '#fff0c0', live ? 0.62 : 0.34); c.restore();
    if (live) { const bob = Math.sin(v.t * 13) * 9; glow(c, x, 214, 120, GOLD, 0.6); chevron(c, BLOCKS[cue.block]!, x + (cue.block - 1) * bob, 214 - (cue.block === 1 ? bob : 0), 58, GOLD); }
    else if (s.ms < cue.tell + s.score.beatMs * 4 && cue.state !== 'miss') hands(c, x, 214, 62, '#ffe2bd', (this.s.show.score.spells.find((q) => q.kind === 'clap' && s.ms >= q.from - 40 && s.ms < q.to) ? 0 : 0.5));
  }

  private stage(c: Ctx, v: View): void {
    const y = this.room.edge; const col = this.room.floor; rect(c, shadeOf(col, 0.3), v.x0, y - 34, v.x1 - v.x0, 34); rect(c, '#e8c27a', v.x0, y - 5, v.x1 - v.x0, 5); plankFloor(c, v, y, col); rect(c, fade(c, 0, y, 0, y + 120, 'rgba(255,214,150,0.34)', 'rgba(255,214,150,0)'), v.x0, y, v.x1 - v.x0, 120);
    if (this.s.config.place.id === 'studio') { c.fillStyle = '#8a2f34'; c.beginPath(); c.ellipse(560, 860, 520, 120, 0, 0, 7); c.fill(); c.strokeStyle = '#d9b04a'; c.lineWidth = 8; c.beginPath(); c.ellipse(560, 860, 470, 100, 0, 0, 7); c.stroke(); }
    for (const x of [250, 560, 1330]) { c.fillStyle = '#1d1a20'; c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(x - 62, y + 34); c.lineTo(x + 62, y + 34); c.lineTo(x + 46, y - 16); c.lineTo(x - 46, y - 16); c.closePath(); c.fill(); c.stroke(); c.fillStyle = '#2f2b34'; for (let i = 0; i < 4; i++) c.fillRect(x - 44 + i * 3, y - 6 + i * 9, 88 - i * 6 + 6, 4); }
  }

  /** Four strings and what is travelling along them. */
  private strings(c: Ctx, v: View, beat: number): void {
    const s = this.s.show; if (v.ending >= 0) return; const lost = s.twisted && s.score.twistKind === 'string' ? s.score.lostLane : -1; const [ax, ay] = lanePt(-0.62, 0); const [bx] = lanePt(3.62, 0); const [dx, dy] = lanePt(3.62, 1.32); const [ex] = lanePt(-0.62, 1.32);
    c.fillStyle = 'rgba(16,11,20,0.8)'; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, ay); c.lineTo(dx, dy); c.lineTo(ex, dy); c.closePath(); c.fill(); c.strokeStyle = 'rgba(255,220,160,0.35)'; c.lineWidth = 4; c.stroke();
    // Frets keep the time.
    for (let i = 0; i < 5; i++) { const q = along(clamp01(1 - (i + 1 - (beat % 1)) / 5 + 0.02)); const [l, y] = lanePt(-0.6, q); const [r] = lanePt(3.6, q); c.strokeStyle = `rgba(255,236,200,${0.07 + q * 0.16})`; c.lineWidth = 1 + q * 3; c.beginPath(); c.moveTo(l, y); c.lineTo(r, y); c.stroke(); }
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = lanePt(i, 0); const [x1, y1] = lanePt(i, 1.32); const a = this.ring[i]! * 13; c.strokeStyle = this.sour[i]! > 0.2 ? '#ff5a4a' : TINT[i]!; c.lineCap = 'round';
      if (i === lost) { c.lineWidth = 4; c.globalAlpha = 0.9; const q = 1 - this.curl * 0.62; c.beginPath(); c.moveTo(x1, y1); const mx = lerp(x1, x0, 1 - q * 0.55); const my = lerp(y1, y0, 1 - q * 0.55); c.quadraticCurveTo(x1 + 20, (y1 + my) / 2, mx + 14, my); c.bezierCurveTo(mx + 40, my - 46, mx - 44, my - 44, mx - 18 + Math.sin(v.t * 8) * 5, my - 8); c.stroke(); c.globalAlpha = 1; continue; }
      c.lineWidth = 3 + this.ring[i]! * 4; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2 + Math.sin(v.t * 90) * a, (y0 + y1) / 2, x1, y1); c.stroke();
      // Where it lands.
      const [px, py] = lanePt(i, 1); const live = s.score.cues.some((q) => q.state === 'wait' && (q.kind === 'note' || q.kind === 'solo') && q.slot === i && s.ms >= q.tell && s.ms <= q.to); if (live) glow(c, px, py, 80, TINT[i]!, 0.7); c.fillStyle = this.sour[i]! > 0.2 ? '#5a1c18' : live ? '#fff6dc' : 'rgba(30,22,34,0.94)'; c.strokeStyle = TINT[i]!; c.lineWidth = live ? 8 : 5; c.beginPath(); c.ellipse(px, py, 44 + this.ring[i]! * 12, 25 + this.ring[i]! * 7, 0, 0, 7); c.fill(); c.stroke(); chevron(c, LANES[i]!, px, py, 14, live ? INK : TINT[i]!, 'rgba(0,0,0,0)');
    }
    const cues = s.near(260).filter((q) => q.kind !== 'point').sort((p, q) => q.at - p.at); const hush = s.rule === 'hush';
    for (const q of cues) {
      if (q.state === 'clean' || q.state === 'loose') continue; const raw = 1 - (q.at - s.ms) / (q.at - q.show); const p = along(clamp(raw, 0, 1.16)); const dead = q.state !== 'wait'; if (dead && s.ms - q.done > 200) continue; c.globalAlpha = dead ? 0.3 : Math.min(1, raw * 6); const big = lerp(0.3, 1, Math.min(1, p));
      if (q.want === 'confirm') { const [l, y] = lanePt(-0.5, p); const [r] = lanePt(3.5, p); const h = 34 * big; const hot = s.ms >= q.tell; glow(c, (l + r) / 2, y, 200 * big, GOLD, hot ? 0.7 : 0.3); c.fillStyle = q.kind === 'echo' ? '#ffb765' : GOLD; c.strokeStyle = INK; c.lineWidth = 4 * big; c.beginPath(); c.rect(l, y - h / 2, r - l, h); c.fill(); c.stroke(); if (q.kind === 'echo') hands(c, (l + r) / 2, y - 4 * big, 46 * big, '#ffe2bd', 0.12); else for (let i = 0; i < 5; i++) { c.fillStyle = 'rgba(80,46,8,0.5)'; c.fillRect(lerp(l, r, 0.1 + i * 0.2) - 3 * big, y - h * 0.3, 6 * big, h * 0.6); } }
      else { const lane = q.kind === 'solo' ? LANES.indexOf(q.want as never) : q.slot; const free = q.kind === 'solo'; const slots = free ? [0, 1, 2, 3] : [lane]; for (const l of slots) { if (l === lost) continue; const [x, y] = lanePt(l, p); const pick = !free || l === lane; c.fillStyle = free ? (pick ? '#fff6dc' : 'rgba(255,246,220,0.35)') : TINT[l]!; c.strokeStyle = INK; c.lineWidth = 4 * big; c.beginPath(); c.ellipse(x, y, 40 * big, 23 * big, 0, 0, 7); c.fill(); c.stroke(); if (pick) chevron(c, LANES[l]!, x, y - 1, 14 * big, INK, 'rgba(0,0,0,0)'); } }
      c.globalAlpha = 1;
    }
    if (hush) { const q = s.score.cues.find((x) => x.state === 'wait' && x.want === 'confirm'); if (q) { const [x, y] = lanePt(1.5, 1); const z = clamp01((q.at - s.ms) / (q.at - q.show)); c.strokeStyle = '#fff6dc'; c.lineWidth = 5; c.strokeRect(x - 200 - z * 260, y - 24 - z * 90, 400 + z * 520, 48 + z * 180); } }
  }

  private company(c: Ctx, v: View, beat: number, won: boolean, gone: boolean): void {
    const s = this.s.show; const done = v.ending >= 0; const step = s.rule === 'hush' ? 0 : Math.sin(beat * Math.PI) * (4 + s.lively * 8); const still = this.dark > 0.5;
    // The drummer, seen past the cymbals.
    const dx = 1500; const hitA = still ? 0 : Math.abs(Math.sin(beat * Math.PI)); drawPerson(c, this.drummer, this.face.f, { x: dx, y: 838, s: 42, dir: -1, lean: 0, breath: 0, away: true, near: { x: dx - 96, y: 676 + hitA * 44, hold: 'fist' }, far: { x: dx + 76, y: 690 + (1 - hitA) * 40, hold: 'fist' } });
    for (const [x, y, r, col] of [[1372, 700, 54, '#d9b04a'], [1424, 806, 62, '#a8322e'], [1590, 830, 70, '#a8322e']] as const) { c.strokeStyle = '#2a2526'; c.lineWidth = 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x, 900); c.stroke(); if (col === '#d9b04a') { c.save(); c.translate(x, y); c.rotate(Math.sin(v.t * 24) * 0.05 * (still ? 0 : 1)); c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.ellipse(0, 0, r, 13, 0, 0, 7); c.fill(); c.stroke(); c.restore(); } else { c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.rect(x - r, y, r * 2, 80); c.fill(); c.stroke(); c.fillStyle = '#f0e8d4'; c.beginPath(); c.ellipse(x, y, r, 18, 0, 0, 7); c.fill(); c.stroke(); } }
    // The bass player keeps out of it.
    const by = 742 + step * 0.4; drawPerson(c, this.bass, this.face.f, { x: 1262, y: by, s: 44, dir: 1, lean: -0.04, legs: 'stand', away: true, near: { x: 1186, y: by - 86, hold: 'grip' }, far: { x: 1318, y: by - 40, hold: 'grip' } }); this.guitar(c, 1262, by - 34, 44, '#3a5a72', -0.24, true);
    // You.
    const x = 340 + step * 0.5; const y = 722 - (done && won ? Math.abs(Math.sin(v.ending / 150)) * 24 : 0) + this.wince * 10; const S = 58; const fist = Math.max(this.up, this.pointing > 0 ? 1 : 0); const px = this.pointing > 0 ? x + (this.pointAt - 1) * 150 - 30 : x + 70; const py = this.pointing > 0 ? y - 470 + Math.abs(this.pointAt - 1) * 60 : y - 480;
    glow(c, x, 860, 210, '#ffe2a8', 0.32); const spent = done && !won;
    drawPerson(c, this.player, this.face.f, { x, y, s: S, dir: 1, lean: spent ? 0.1 : this.wince * 0.12 + Math.sin(beat * Math.PI) * 0.02, tall: spent ? 0.94 : 1, breath: this.face.breath, legs: 'stand', away: true, far: { x: lerp(x + 74 + this.strum * 6, px, fist), y: lerp(y - 58 + (this.strumY + this.strum * 0.5) * 50, py, fist), hold: fist > 0.5 && this.pointing > 0 ? 'point' : 'fist' }, near: done && won ? { x: x - 110, y: y - 440, hold: 'open' } : { x: x - 178 + this.strum * 14, y: y - 128, hold: 'grip' } });
    this.guitar(c, x, y - 46, S, this.s.config.year < 1956 ? '#c98a3a' : ['#c8352e', '#e8b13c', '#2f8f86', '#f0e6d0'][this.fans.length % 4]!, -0.3, false); if (gone && done) glow(c, x, y - 300, 260, '#fff0c4', 0.2);
    const lead = this.s.config.place.id; if (lead !== 'studio') { c.strokeStyle = '#2a2628'; c.lineWidth = 7; c.beginPath(); c.moveTo(452, 880); c.lineTo(452, 470); c.lineTo(420, 446); c.stroke(); c.fillStyle = '#b8bcc0'; c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.ellipse(412, 440, 15, 21, -0.8, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#2a2628'; c.beginPath(); c.ellipse(452, 884, 44, 10, 0, 0, 7); c.fill(); }
  }
  /** From behind, a guitar is a neck sticking out of one side of you and a strap. */
  private guitar(c: Ctx, x: number, y: number, s: number, col: string, tilt: number, bass: boolean): void {
    const q = new Pen(c, x, y, s, tilt * -1); q.box(-(bass ? 4.6 : 3.9), -0.26, bass ? 3.3 : 2.6, 0.26, 0.06, '#7a5230', INK, 0.06).box(-(bass ? 5.3 : 4.6), -0.36, 0.78, 0.46, 0.1, col, INK, 0.06); for (let i = 0; i < 3; i++) q.oval(-(bass ? 5.1 : 4.4) + i * 0.24, -0.48, 0.07, 0.1, '#e8e0d0', INK, 0.03);
    q.shape([1.0, -0.72], [[1.9, -0.85, 1.85, 0.05], [1.95, 0.85, 1.0, 0.72]], col, INK, 0.07); const p = new Pen(c, x, y, s); p.line([-1.1, -2.0], [[-0.1, -1.4, 1.15, -0.1]], '#2a2020', 0.26);
  }
  private broom(c: Ctx, v: View): void { const x = 1040 - (v.ending / 1500) * 90; const y = 520; const w = Math.sin(v.ending / 130) * 12; drawPerson(c, this.bass, this.face.f, { x, y, s: 20, dir: -1, lean: 0.12, legs: 'walk', stride: v.ending / 900, near: { x: x - 34 + w, y: y - 24, hold: 'grip' }, far: { x: x - 26 + w, y: y - 48, hold: 'grip' } }); c.strokeStyle = '#c9a05a'; c.lineWidth = 5; c.beginPath(); c.moveTo(x - 22 + w, y - 74); c.lineTo(x - 48 + w * 1.6, y + 58); c.stroke(); c.fillStyle = '#d9b46a'; c.fillRect(x - 70 + w * 1.6, y + 54, 44, 16); }
}
