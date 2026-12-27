/** The Doorstep — walking backwards in front of you, as the cameras do: your face, your front door, and the pack. */
import { byCity } from '../../world/countries';
import type { RandomStream } from '../../engine/rng';
import { FEELINGS, Living, calmMood, castPerson, drawChest, drawHead, type Feeling, type Person } from './face';
import { drawHand, drawSleeve } from './hands';
import { drawIcon } from './icons';
import type { InterrogationConfig } from './logic';
import { paperName } from './pressScene';
import { skyline } from './rooms';
import type { Side, StepSim } from './stepSim';
import { balloon, closeIn, drawPulse, drawThought, fade, frontPage, glow, holdTag, line, oval, poly, rect, round, shadeColor, tag, withAlpha, type Ctx, type Scene, type View } from './stage';
import type { Cue, Thought } from './core';

const at: Readonly<Record<Side, readonly [number, number]>> = { left: [215, 380], right: [1385, 380], down: [1010, 690] };

export class StepScene implements Scene {
  private readonly you: Person; private readonly live = new Living(4); private readonly pack: Person[] = []; private readonly packLive: Living[] = []; private readonly fan: Person; private readonly fanLive = new Living(8);
  private turn = 0; private down = 0; private wave = 0; private inCar = 0; private raise: Record<Side, number> = { left: 0, right: 0, down: 0 }; private picked: { t: Thought; at: number } | null = null; private others: Thought[] = []; private seen = 0; private flashes: { side: Side; k: number } | null = null; private ouch = 0;
  constructor(private readonly s: StepSim, private readonly c: InterrogationConfig, rng: RandomStream) {
    const y = c.year; this.you = castPerson(rng, { year: y, age: [0.25, 0.6], clothes: ['mac', 'leather', 'suit'], mixed: 0.35 });
    for (let i = 0; i < 4; i++) { this.pack.push(castPerson(rng, { year: y, woman: y < 1980 ? 0.05 : 0.25, age: [0.2, 0.7], clothes: ['leather', 'mac', 'open', 'knit'], mixed: 0.3 }, [this.you, ...this.pack])); this.packLive.push(new Living(i * 5 + 1)); }
    this.fan = castPerson(rng, { year: y, woman: 0.8, age: [0.6, 0.95], clothes: ['twinset', 'knit'], mixed: 0.3 }, [this.you]);
  }
  cue(q: Cue): void { if (q.type === 'flash') { const p = this.s.pictures.at(-1); if (p) this.flashes = { side: p.side, k: 1 }; } if (q.type === 'wave') this.wave = 1; if (q.type === 'ruined' || (q.type === 'bump' && q.n)) this.ouch = 700; if (q.type === 'say' && this.s.chosen) this.picked = { t: this.s.chosen, at: 0 }; if (q.type === 'think') this.picked = null; }
  step(dt: number): void {
    const s = this.s; const hot = s.pulse.level; let f: Feeling = s.answerable ? 'waiting' : 'bored'; const extra: Living['extra'] = {}; this.ouch = Math.max(0, this.ouch - dt);
    if (s.pose) { f = 'warm'; extra.turn = s.pose === 'left' ? -0.95 : s.pose === 'right' ? 0.95 : 0; extra.gazeX = s.pose === 'left' ? -0.8 : s.pose === 'right' ? 0.8 : 0.25; if (s.pose === 'down') { extra.gazeY = 0.8; extra.nod = 0.35; } } else if (s.answerable) { extra.turn = -0.35; extra.gazeX = -0.5; }
    if (hot > 0.25 && !s.pose) { f = 'snarl'; extra.flush = hot; } if (s.pulse.live && s.pulse.grip > 0.5) { f = 'waiting'; extra.press = 1; extra.curve = 0.12; extra.squint = 0.3; } if (s.ms - s.replyAt < 1100) f = 'snarl'; if (this.ouch > 0) f = s.pictures.at(-1)?.feeling ?? 'wince'; if (s.clash && s.phase === 'last') f = 'wince'; if (this.wave > 0.3) f = 'grin';
    this.live.feeling = f; this.live.extra = extra; this.live.talking = s.ms - s.replyAt < 900 || (!!s.chosen && !s.answerable && s.at < s.length - 300); this.live.step(dt);
    this.packLive.forEach((L, i) => { L.feeling = i === s.heckler && s.question ? 'hard' : this.ouch > 0 ? 'delighted' : 'grin'; L.talking = i === s.heckler && !!s.question && s.at % 2000 < 1200; L.extra = { turn: i % 2 ? -0.5 : 0.5 }; L.step(dt); }); this.fanLive.feeling = 'delighted'; this.fanLive.extra = { turn: -0.3 }; this.fanLive.step(dt);
    for (const k of ['left', 'right', 'down'] as const) this.raise[k] += ((s.lens?.side === k ? 1 : 0) - this.raise[k]) * Math.min(1, dt / 110); this.wave = Math.max(0, this.wave - dt / 1000); this.inCar += ((s.phase === 'in' ? 1 : 0) - this.inCar) * Math.min(1, dt / 220); this.seen += ((s.friend ? 1 : 0) - this.seen) * Math.min(1, dt / 130);
    if (this.flashes) { this.flashes.k -= dt / 300; if (this.flashes.k <= 0) this.flashes = null; } if (s.answerable) this.others = s.thoughts; if (this.picked) { this.picked.at += dt; if (this.picked.at > 420) this.picked = null; }
  }

  draw(c: Ctx, v: View): void {
    const s = this.s; if (v.ending > 260) { this.last(c, v); return; } const bob = s.walking ? Math.abs(Math.sin(s.stride)) * 14 : Math.sin(v.t * 1.6) * 3; const sway = s.walking ? Math.sin(s.stride) * 9 : 0;
    this.street(c, v, bob);
    // Everyone else, jostling.
    for (const [i, x, y] of [[2, 430, 300], [3, 1165, 300]] as const) this.snapper(c, v, i, x + Math.sin(v.t * 1.4 + i) * 12, y + Math.sin(v.t * 3 + i) * 6 + (i === 3 ? this.seen * 190 : 0), 58, 0.35, i === 2 ? 1 : -1, 0);
    if (this.seen > 0.02) this.friend(c, v);
    this.self(c, v, bob, sway);
    for (const side of ['left', 'right'] as const) { const [x, y] = at[side]; this.snapper(c, v, side === 'left' ? 0 : 1, x + Math.sin(v.t * 1.7 + x) * 9, y + 30 + Math.sin(v.t * 4 + x) * (s.walking ? 9 : 4), 92, this.raise[side], side === 'left' ? 1 : -1, this.flashes?.side === side ? this.flashes.k : 0); this.ring(c, side); }
    this.kneeler(c, v); if (s.block) this.blocker(c, v);
    if (s.act === 3) this.car(c, v);
    closeIn(c, v, Math.max(0, s.doubt - 0.15) * 0.7, 800, 330); if (s.flash > 0.02) { c.fillStyle = `rgba(255,255,255,${(s.flash * 0.34).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
    this.strip(c, v); this.words(c, v);
    if (s.answerable) for (const t of s.thoughts) drawThought(c, t, s.at, Math.min(1, s.at / s.length), v.t, -1); else if (this.picked) for (const t of this.others) { const k = this.picked.at / 420; c.save(); c.globalAlpha = Math.max(0, t === this.picked.t ? 1 - k * k : 1 - k * 3); drawThought(c, t, 999, 0, v.t, t === this.picked.t ? k : -1); c.restore(); }
    if (s.pulse.live) { drawPulse(c, s.pulse, v.t, 500, 800, 600); holdTag(c, 800, 730, v.t, s.pulse.grip > 0.5); }
    if (v.ending >= 0) { c.fillStyle = `rgba(255,255,255,${Math.min(1, v.ending / 200).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
  }

  /** Your house, getting smaller, and the street going past. */
  private street(c: Ctx, v: View, bob: number): void {
    const s = this.s; const city = this.c.city; const W = v.x1 - v.x0; const k = 1.55 - s.far * 0.95; const y = 610 - bob * 0.3; skyline(c, city, v.x0, v.y0, W, 640 - v.y0, false); rect(c, '#8f8b84', v.x0, 600, W, v.y1 - 600); poly(c, '#a8a39a', [800 - 120 * k, 600], [800 + 120 * k, 600], [1500, v.y1], [100, v.y1]);
    const move = (s.stride * 0.11) % 1; for (let i = 0; i < 6; i++) { const q = 1 - (i + move) / 6; if (q <= 0) continue; const e = q * q; line(c, 'rgba(60,55,50,0.35)', 2 + e * 5, [800 - 160 - e * 620, 600 + e * 330], [800 + 160 + e * 620, 600 + e * 330]); }
    const brick = byCity(city, { london: '#9a5b45', new_york: '#7a4636', berlin: '#c2ad86' }); const trim = byCity(city, { london: '#f0ebdf', new_york: '#5c3428', berlin: '#e6dcc2' });
    for (const o of [-2, -1, 1, 2, 0]) { const w = 520 * k; const x = 800 + o * w; const h = 900 * k; const col = o ? shadeColor(brick, 0.86 + (o % 2) * 0.05) : brick; rect(c, col, x - w / 2, y - h, w - 3, h); for (let r = 0; r < 14; r++) line(c, 'rgba(0,0,0,0.09)', 2, [x - w / 2, y - r * h / 14], [x + w / 2, y - r * h / 14]);
      for (const wx of [-0.3, 0.3]) for (const wy of [0.62, 0.92]) { rect(c, trim, x + wx * w - 48 * k, y - wy * 620 * k, 96 * k, 140 * k); rect(c, (o + wx * 10 + wy * 10 | 0) % 2 ? '#3f4b56' : '#5a6a74', x + wx * w - 39 * k, y - wy * 620 * k + 9 * k, 78 * k, 120 * k); rect(c, trim, x + wx * w - 3 * k, y - wy * 620 * k, 6 * k, 134 * k); } }
    const dw = 150 * k; const dh = 300 * k; const door = byCity(city, { london: '#1f3a5a', new_york: '#3a2018', berlin: '#4a5a42' }); rect(c, trim, 800 - dw * 0.66, y - dh * 1.12, dw * 1.32, dh * 1.12); if (byCity(city, { london: true, new_york: false, berlin: true })) oval(c, '#dfe8ea', 800, y - dh, dw * 0.48, dh * 0.13); rect(c, s.phase === 'door' && s.at < 500 ? '#ffdf9a' : door, 800 - dw / 2, y - dh, dw, dh); for (const px of [-0.26, 0.26]) for (const py of [0.88, 0.45]) { c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 3; c.strokeRect(800 + px * dw - dw * 0.17, y - py * dh, dw * 0.34, dh * 0.33); } oval(c, '#e2c06a', 800 + dw * 0.36, y - dh * 0.5, 7 * k);
    byCity(city, { london: () => { for (const q of [-1, 1]) for (let i = 0; i < 6; i++) rect(c, '#1c1c1c', 800 + q * (dw * 0.8 + i * 26 * k) - 3, y - 92 * k, 6, 92 * k); }, new_york: () => { for (let i = 0; i < 4; i++) rect(c, shadeColor('#8a6a5a', 1 - i * 0.09), 800 - dw * (0.8 + i * 0.14), y - 34 * k + i * 12 * k, dw * (1.6 + i * 0.28), 12 * k); }, berlin: () => { for (const q of [-1, 1]) oval(c, '#4f6a42', 800 + q * dw * 1.05, y - 30 * k, 34 * k, 44 * k); } })();
  }

  private self(c: Ctx, v: View, bob: number, sway: number): void {
    const s = this.s; const x = 800 + sway; const stumble = Math.min(1, s.stumble / 500); const y = 285 - bob + stumble * 40; const r = 122; const p = this.you; const m = this.live.m;
    // Hands: one up against the light, one on your collar, one waving at somebody nice.
    drawChest(c, p, x, y, r, m, 6); drawHead(c, p, x, y, r, m); const swing = s.walking ? Math.sin(s.stride) * 40 : 0;
    if (this.inCar < 0.5) { drawSleeve(c, [x - 205, 560], [x - 268, 700], [x - 190 - swing * 0.4, 850], 74, p.cloth, p.shirt); drawHand(c, x - 186 - swing * 0.4, 852, 1.4, 104, p.skin, { curl: 0.55 }); }
    if (this.wave > 0.02 || stumble > 0.1) { const a = this.wave > 0.02 ? Math.sin(v.t * 14) * 0.3 : 0.4; drawSleeve(c, [x + 200, 600], [x + 330, 640], [x + 292, 420], 74, p.cloth, p.shirt); drawHand(c, x + 292, 412, -Math.PI / 2 + a, 128, p.skin, { curl: 0, spread: 0.26, thumb: 0.9 }, true); } else if (this.inCar < 0.5) { drawSleeve(c, [x + 205, 560], [x + 268, 700], [x + 190 - swing * 0.4, 850], 74, p.cloth, p.shirt); drawHand(c, x + 188 - swing * 0.4, 852, 1.75, 104, p.skin, { curl: 0.55 }, true); }
    if (s.phase === 'walk' && !s.walking && !s.block && s.stumble <= 0 && !s.pulse.live && !s.friend && Math.sin(v.t * 5) > -0.3) tag(c, 'up', 800, 850);
  }

  /** A man with a camera. The camera goes up; then it goes off. */
  private snapper(c: Ctx, v: View, i: number, x: number, y: number, r: number, up: number, face: number, flash: number): void {
    const p = this.pack[i]!; const m = this.packLive[i]!.m; const hold = r * (1.75 - up * 1.62); drawChest(c, p, x, y, r, m, 6); drawHead(c, p, x, y, r, m); const cx = x + face * r * 0.2; const cy = y + hold; const old = this.c.year < 1975;
    for (const k of [-1, 1]) drawSleeve(c, [x + k * r * 1.45, y + r * 2.4], [x + k * r * 1.75, y + r * 1.6], [cx + k * r * 0.72, cy + r * 0.38], r * 0.44, p.cloth, p.shirt);
    round(c, cx - r * 0.66, cy - r * 0.34, r * 1.32, r * 0.72, r * 0.1); c.fillStyle = old ? '#3a332c' : '#1b1c1f'; c.fill(); rect(c, old ? '#a89a80' : '#33363b', cx - r * 0.66, cy - r * 0.34, r * 1.32, r * 0.13); oval(c, '#0d0e10', cx + face * r * 0.06, cy + r * 0.06, r * 0.34); oval(c, '#4a6a80', cx + face * r * 0.06, cy + r * 0.06, r * 0.22); oval(c, '#d8ecf5', cx + face * r * 0.06 - r * 0.08, cy - r * 0.02, r * 0.07);
    if (old) { line(c, '#c9c2b0', r * 0.07, [cx + r * 0.74, cy + r * 0.2], [cx + r * 0.74, cy - r * 0.5]); oval(c, '#d9dfe2', cx + r * 0.74, cy - r * 0.62, r * 0.3, r * 0.26); oval(c, '#fffbe6', cx + r * 0.74, cy - r * 0.62, r * 0.11); } else rect(c, '#26282c', cx - r * 0.22, cy - r * 0.62, r * 0.44, r * 0.28);
    for (const k of [-1, 1]) drawHand(c, cx + k * r * 0.86, cy + r * 0.36, k < 0 ? -0.75 : -2.4, r * 0.62, p.skin, { curl: 0.7, thumb: 0.8 }, k > 0); if (flash > 0.02) { glow(c, cx, cy - r * 0.5, 460, '#ffffff', Math.min(1, flash)); for (let q = 0; q < 8; q++) { const a = (q * Math.PI) / 4 + 0.2; line(c, `rgba(255,255,255,${flash.toFixed(2)})`, 7, [cx + Math.cos(a) * 40, cy - r * 0.5 + Math.sin(a) * 40], [cx + Math.cos(a) * (70 + flash * 130), cy - r * 0.5 + Math.sin(a) * (70 + flash * 130)]); } }
  }
  /** The third kind lies down for it. We see his back. */
  private kneeler(c: Ctx, v: View): void {
    const up = this.raise.down; const f = this.flashes?.side === 'down' ? this.flashes.k : 0; const x = 1010 + Math.sin(v.t * 1.3) * 5; const y = 905 - up * 90; oval(c, '#4d4a3a', x, y + 60, 118, 118); c.strokeStyle = '#2f2d24'; c.lineWidth = 4; c.stroke(); oval(c, '#8a6a4a', x - 12, y - 78, 47, 54); round(c, x - 66, y - 142, 110, 52, 24); c.fillStyle = '#5a5648'; c.fill(); rect(c, '#494638', x - 76, y - 102, 70, 13);
    if (up > 0.1 || f > 0) { rect(c, '#1b1c1f', x - 134, y - 122, 66, 58); rect(c, '#33363b', x - 152, y - 110, 22, 36); drawHand(c, x - 60, y - 40, -2.2, 62, '#d9a883', { curl: 0.7 }); this.ring(c, 'down', x - 142, y - 92); if (f > 0.02) glow(c, x - 140, y - 110, 420, '#ffffff', Math.min(1, f)); }
  }
  /** How long until it goes off: a ring closing on the glass. */
  private ring(c: Ctx, side: Side, x?: number, y?: number): void {
    const l = this.s.lens; if (!l || l.side !== side || l.gone) return; const k = Math.max(0, (l.at - this.s.ms) / (l.at - l.from)); const [ax, ay] = at[side]; const cx = x ?? ax + (side === 'left' ? 18 : -18); const cy = y ?? ay + 44; c.strokeStyle = this.s.pose === side ? '#8fe0a0' : '#ffd45e'; c.lineWidth = 7; c.beginPath(); c.arc(cx, cy, 38 + k * 78, 0, Math.PI * 2); c.stroke(); tag(c, side, cx, side === 'down' ? cy - 96 : cy - 146);
  }
  private blocker(c: Ctx, v: View): void {
    const b = this.s.block!; const k = Math.min(1, Math.max(0, (this.s.ms - b.from) / 260 + 0.3)); const out = Math.max(0, (this.s.ms - b.until + 260) / 260); const x = 560 - (1 - k) * 420 + out * 260; c.save();
    if (b.kind === 'dog') { const t = v.t * 13; const y = 800; line(c, '#8a2f28', 5, [x - 120, 700], [x - 380, 560]); c.lineCap = 'round'; for (const [q, o] of [[-70, 0], [-45, 2], [55, 1], [80, 3]] as const) line(c, '#7a4a28', 17, [x + q, y + 20], [x + q + Math.sin(t + o * 1.6) * 20, y + 78]); oval(c, '#a86a38', x, y, 108, 46); oval(c, '#f1e6d2', x + 30, y + 16, 60, 24); line(c, '#a86a38', 15, [x - 96, y - 16], [x - 140, y - 62 + Math.sin(v.t * 20) * 16]); oval(c, '#a86a38', x + 116, y - 40, 46, 38); oval(c, '#7a4a28', x + 98, y - 40, 15, 34, 0.3); oval(c, '#f1e6d2', x + 146, y - 28, 24, 16); oval(c, '#1a1210', x + 166, y - 34, 8); oval(c, '#1a1210', x + 126, y - 50, 6); }
    else { const y = 790; const fall = Math.min(1, k * 1.1) * 0.5; c.translate(x, y); c.rotate(-fall); for (const q of [-1, 1]) { line(c, '#2d3440', 38, [q * 24, 60], [q * 44, 170]); } round(c, -78, -90, 156, 170, 40); c.fillStyle = '#6a5a3a'; c.fill(); c.strokeStyle = '#3a3020'; c.lineWidth = 4; c.stroke(); for (const q of [-1, 1]) { line(c, '#6a5a3a', 38, [q * 70, -60], [q * 140, -130 + Math.sin(v.t * 17) * 16]); oval(c, '#d9a883', q * 146, -146 + Math.sin(v.t * 17) * 16, 19); } oval(c, '#5a3a24', 0, -126, 44, 50); round(c, 20, -40, 92, 56, 8); c.fillStyle = '#1b1c1f'; c.fill(); oval(c, '#4a6a80', 92, -12, 19); }
    c.restore(); if (!b.hit && b.until - this.s.ms > 300) { c.save(); round(c, 700, 838, 200, 50, 14); c.fillStyle = '#a8322a'; c.fill(); c.strokeStyle = '#fff3d6'; c.lineWidth = 3; c.stroke(); c.fillStyle = '#fff3d6'; c.font = '700 26px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Stop!', 800, 864); c.restore(); }
  }
  /** Next door, over the hedge. She has known you for years and does not read the papers. */
  private friend(c: Ctx, v: View): void {
    const f = this.s.friend; const k = this.seen; const x = 1225; const y = 260 + (1 - k) * 330; drawChest(c, this.fan, x, y, 78, this.fanLive.m, 5); drawHead(c, this.fan, x, y, 78, this.fanLive.m); drawSleeve(c, [x + 96, y + 190], [x + 150, y + 90], [x + 112, y + 10], 40, this.fan.cloth, this.fan.shirt); drawHand(c, x + 112, y + 4, -Math.PI / 2 + Math.sin(v.t * 15) * 0.4, 76, this.fan.skin, { curl: 0, spread: 0.28, thumb: 0.9 }, true);
    for (let i = 0; i < 9; i++) oval(c, i % 2 ? '#4f6a42' : '#5d7a4c', x - 150 + i * 40, 520 + (i % 3) * 8, 38, 46); if (f && !f.waved) tag(c, 'alt', x - 8, y - 118); else if (k > 0.5) drawIcon(c, 'heart', x - 90, y - 70 - Math.sin(v.t * 5) * 6, 54);
  }
  private car(c: Ctx, v: View): void {
    const s = this.s; const k = this.inCar; const paint = this.c.year < 1965 ? '#1c1c22' : this.c.year < 1985 ? '#5a2a2a' : '#22262e';
    if (k < 0.98) { const x = 1040 + (1 - Math.min(1, s.at / 500)) * (s.phase === 'car' ? 600 : 0) + k * 500; c.fillStyle = paint; c.beginPath(); c.moveTo(x - 60, v.y1 + 10); c.lineTo(x - 40, 700); c.quadraticCurveTo(x + 60, 640, x + 160, 640); c.lineTo(v.x1 + 700, 640); c.lineTo(v.x1 + 700, v.y1 + 10); c.closePath(); c.fill(); rect(c, 'rgba(255,255,255,0.25)', x + 40, 652, 900, 6); oval(c, '#c9c5b8', x + 60, 790, 40, 10); poly(c, '#8fa4b0', [x + 90, 660], [x + 700, 660], [x + 700, 730], [x + 70, 730]); }
    if (k > 0.02) { c.save(); c.globalAlpha = k; rect(c, paint, v.x0, v.y0, v.x1 - v.x0, 110 - v.y0); rect(c, paint, v.x0, 690, v.x1 - v.x0, v.y1 - 690); for (const q of [-1, 1]) poly(c, paint, [q < 0 ? v.x0 : v.x1, v.y0], [800 + q * 610, v.y0], [800 + q * 680, 700], [q < 0 ? v.x0 : v.x1, 700]); c.strokeStyle = '#b9b6ac'; c.lineWidth = 9; round(c, 128, 106, 1344, 588, 60); c.stroke(); poly(c, 'rgba(255,255,255,0.12)', [330, 110], [500, 110], [260, 690], [130, 690], [130, 600]); poly(c, 'rgba(255,255,255,0.08)', [1130, 110], [1190, 110], [950, 690], [890, 690]); rect(c, 'rgba(255,255,255,0.2)', v.x0, 706, v.x1 - v.x0, 5); round(c, 720, 760, 160, 34, 14); c.fillStyle = '#c9c5b8'; c.fill(); c.restore(); }
  }

  /** The roll of film so far. Any one of these could be tomorrow. */
  private strip(c: Ctx, v: View): void {
    const pics = this.s.pictures.slice(-4); const x0 = v.x0 + 34; const y = v.y1 - 116; pics.forEach((p, i) => { const x = x0 + i * 92; rect(c, '#16130f', x - 4, y - 12, 92, 104); for (let h = 0; h < 5; h++) { rect(c, '#efe9d8', x + h * 18, y - 8, 9, 6); rect(c, '#efe9d8', x + h * 18, y + 82, 9, 6); } c.save(); c.beginPath(); c.rect(x + 2, y + 2, 80, 76); c.clip(); rect(c, p.good ? '#c9d6cf' : '#d6b9ae', x + 2, y + 2, 80, 76); const m = { ...calmMood(), ...FEELINGS[p.feeling], turn: p.side === 'left' ? -0.6 : p.side === 'right' ? 0.6 : 0 }; drawChest(c, this.you, x + 42, y + 36, 26, m, 3); drawHead(c, this.you, x + 42, y + 36, 26, m); c.restore(); });
  }
  private words(c: Ctx, v: View): void {
    const s = this.s; const top = Math.max(v.y0 + 16, 20) + (v.t < 6.4 ? 100 : 0); if (s.question) { const left = s.heckler % 2 === 0; const x = s.answerable || s.phase === 'reply' || s.phase === 'last' ? 420 : left ? 420 : 1180; balloon(c, s.question, x, top, [x < 800 ? 250 : 1350, 290], { max: 480 }); }
    if (s.pulse.live && s.retort) { const k = s.pulse.level; const jit = Math.sin(v.t * 40) * 4 * k; c.save(); c.globalAlpha = 0.45 + 0.55 * Math.min(1, k * 1.5); balloon(c, s.retort, 800 + jit, 560 - k * 40, [800, 400], { size: 34 + k * 14, max: 520, fill: '#ffd9c4', ink: '#a01f18' }); c.restore(); }
    if (s.ms - s.replyAt < 1100) balloon(c, s.reply, 800, 470, [800, 380], { size: 50, max: 620, fill: '#ffb8a0', ink: '#8a1610' });
  }

  private last(c: Ctx, v: View): void {
    const s = this.s; const t = (v.ending - 260) / 1000; const drop = Math.max(0, 1 - t * 2.6); c.fillStyle = fade(c, 0, v.y0, 0, v.y1, '#77705f', '#3c372e'); c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); for (let i = 0; i < 12; i++) line(c, 'rgba(0,0,0,0.12)', 5, [v.x0 + i * 190, v.y0], [v.x0 + i * 190 - 120, v.y1]);
    const bad = s.pictures.filter((p) => !p.good).at(-1); const good = s.pictures.filter((p) => p.good).at(-1); const pick = v.end === 'clear' ? good ?? bad : bad ?? good; const f: Feeling = pick?.feeling ?? (v.end === 'clear' ? 'warm' : 'startled'); const m = { ...calmMood(), ...FEELINGS[f], turn: pick?.side === 'left' ? -0.5 : pick?.side === 'right' ? 0.5 : 0 };
    const head = v.end === 'clear' ? 'Lovely day for it' : v.end === 'caught' ? 'Whose umbrella?' : f === 'snarl' ? 'Who’s rattled, then?' : 'Feeling unwell?'; c.save(); c.translate(0, -drop * 700); frontPage(c, 800, 455, 660, 0.04 + drop * 0.3, paperName(this.c.city), head, (w, h) => { rect(c, v.end === 'clear' ? '#bcd0d6' : '#94979a', -w / 2, -h / 2, w, h); for (let i = 0; i < 5; i++) rect(c, withAlpha('#5a4a40', 0.35), -w / 2 + i * w * 0.22, -h / 2, w * 0.03, h); drawChest(c, this.you, 0, 6, h * 0.36, m, 4); drawHead(c, this.you, 0, 6, h * 0.36, m); }); c.restore();
    // The doormat it landed on, with the milk.
    drawIcon(c, 'milk', 1330, 640, 230); if (drop > 0.95) glow(c, 800, 450, 900, '#ffffff', drop - 0.4);
  }
}
