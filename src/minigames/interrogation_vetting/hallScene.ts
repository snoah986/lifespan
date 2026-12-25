/** The Corridor — two people walking and talking down the length of a building, and whoever happens to be behind them. */
import { byCity } from '../../world/countries';
import type { RandomStream } from '../../engine/rng';
import { Living, castPerson, drawChest, drawHead, inShade, type Clothes, type Feeling, type Person } from './face';
import { drawHand, drawSleeve } from './hands';
import type { HallSim } from './hallSim';
import { drawIcon } from './icons';
import type { InterrogationConfig } from './logic';
import { balloon, closeIn, drawPulse, drawThought, fade, glow, holdTag, line, oval, poly, rect, round, shadeColor, SERIF, type Ctx, type Scene, type View } from './stage';
import type { Cue, Thought } from './core';

const ROW = [400, 800, 1200] as const;

export class HallScene implements Scene {
  private readonly them: Person[] = []; private readonly shade: Person[]; private readonly live: Living[] = []; private readonly you: Person; private readonly yourLive = new Living(4); private readonly ears: Person[] = []; private readonly earLive = new Living(9);
  private come = 0; private shown = 0; private leaving: number | null = null; private leaveK = 0; private row = 0; private shake = 0; private warm = 0; private lean = 0; private bell = 0; private picked: { t: Thought; at: number } | null = null; private others: Thought[] = []; private readonly place = [0, 0, 0];
  constructor(private readonly s: HallSim, private readonly c: InterrogationConfig, rng: RandomStream) {
    const y = c.year; const old = y < 1975; this.you = castPerson(rng, { year: y, age: [0.3, 0.55], clothes: ['suit'], mixed: 0.25 }); const dress: Clothes[][] = [['tweed'], ['suit'], [old ? 'tweed' : 'blouse', 'knit']];
    for (let i = 0; i < 3; i++) { this.them.push(castPerson(rng, { year: y, woman: i === 1 ? 0 : old ? 0.2 : 0.65, age: ([[0.7, 0.95], [0.2, 0.45], [0.45, 0.65]] as const)[i], clothes: dress[i], mixed: old ? 0.05 : 0.4 }, [this.you, ...this.them])); this.live.push(new Living(i * 4 + 1)); }
    this.shade = this.them.map((p) => inShade(p)); for (let i = 0; i < 3; i++) this.ears.push(castPerson(rng, { year: y, age: [0.3, 0.9], clothes: ['mac', 'suit', 'uniform'], mixed: 0.2 }, this.ears));
  }
  cue(q: Cue): void { if (q.type === 'enter') { this.leaving = this.shown; this.leaveK = 0; this.shown = this.s.who; this.come = 0; } if (q.type === 'promise') this.shake = 900; if (q.type === 'bell') this.bell = 1600; if (q.type === 'say' && this.s.chosen) this.picked = { t: this.s.chosen, at: 0 }; if (q.type === 'think') this.picked = null; }
  step(dt: number): void {
    const s = this.s; const ph = s.phase; const claim = s.beat === 'threat' && (ph === 'ask' || ph === 'reply');
    this.live.forEach((L, i) => {
      const p = s.people[i]!; const on = i === s.who; let f: Feeling = p.warm > 0.65 ? 'warm' : p.warm < 0.3 ? 'hard' : 'waiting'; const extra: Living['extra'] = { turn: s.act === 3 ? 0 : -0.5, gazeX: s.act === 3 ? 0 : -0.7 }; L.talking = on && ph === 'ask';
      if (on && s.beat === 'coy' && ph !== 'shake') { f = 'smug'; extra.gazeX = 0.8; extra.gazeY = 0.7; } if (on && ph === 'react') { f = s.tilt >= 0.9 ? 'sorry' : s.tilt > 0 ? 'warm' : s.tilt < -0.8 ? 'hard' : 'doubtful'; L.talking = !!s.reply && s.at < 700; } if (on && ph === 'shake') f = s.tilt > 0 ? 'delighted' : 'doubtful';
      if (on && claim) { if (s.real) { f = 'hard'; extra.gazeY = 0.8; extra.gazeX = 0.5; extra.nod = 0.25; } else { f = 'smug'; extra.gazeX = s.act === 3 ? 0 : -0.45; extra.turn = -0.25; extra.open = 1.02; extra.outer = 0.45; extra.sweat = 0.25 + this.c.insight * 0.5; } } if (s.doubled.has(i) && s.act === 3) f = 'hard'; if (ph === 'hush') { f = 'startled'; extra.gazeX = 0.6; extra.mouth = 0; } L.feeling = f; L.extra = extra; L.step(dt);
    });
    this.yourLive.feeling = ph === 'hush' ? (s.pulse.level > 0.4 ? 'startled' : 'waiting') : s.tilt < -0.5 ? 'wince' : ph === 'shake' ? 'grin' : 'warm'; this.yourLive.extra = { turn: 0.72, gazeX: ph === 'hush' ? -0.8 : 0.8 }; this.yourLive.talking = ph === 'join' || (ph === 'shake' && s.at < 500); this.yourLive.step(dt); this.earLive.feeling = s.pulse.grip > 0.5 ? 'bored' : 'delighted'; this.earLive.extra = { turn: s.pulse.grip > 0.5 ? 0.6 : -0.8, gazeX: s.pulse.grip > 0.5 ? 0.8 : 0 }; this.earLive.step(dt);
    this.come += (1 - this.come) * Math.min(1, dt / 130); this.leaveK = Math.min(1, this.leaveK + dt / 420); if (this.leaveK >= 1) this.leaving = null; this.row += ((s.act === 3 && ph !== 'bell' ? 1 : 0) - this.row) * Math.min(1, dt / 170); this.shake = Math.max(0, this.shake - dt); this.warm += (s.tilt - this.warm) * Math.min(1, dt / 220); this.lean += ((ph === 'hush' ? 1 : 0) - this.lean) * Math.min(1, dt / 150); this.bell = Math.max(0, this.bell - dt);
    const v = s.votes(); for (let i = 0; i < 3; i++) this.place[i]! += (((ph === 'file' || s.over) ? (v[i] ? -1 : 1) : 0) - this.place[i]!) * Math.min(1, dt / (700 + i * 260)); if (s.answerable) this.others = s.thoughts; if (this.picked) { this.picked.at += dt; if (this.picked.at > 420) this.picked = null; }
  }

  draw(c: Ctx, v: View): void {
    const s = this.s; if (v.ending > 240) { this.last(c, v); return; } this.corridor(c, v); if (this.row < 0.98) { c.save(); c.globalAlpha = 1 - this.row; this.walkers(c, v); c.restore(); } if (this.row > 0.02) { c.save(); c.globalAlpha = this.row; this.line(c, v); c.restore(); }
    closeIn(c, v, Math.max(0, s.doubt - 0.1) * 0.7 + this.lean * 0.3, 800, 380); if (this.warm > 0.05) { c.fillStyle = `rgba(255,205,110,${(this.warm * 0.12).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
    this.words(c, v); if (s.answerable) for (const t of s.thoughts) drawThought(c, t, s.at, Math.min(1, s.at / s.length), v.t, -1); else if (this.picked) for (const t of this.others) { const k = this.picked.at / 420; c.save(); c.globalAlpha = Math.max(0, t === this.picked.t ? 1 - k * k : 1 - k * 3); drawThought(c, t, 999, 0, v.t, t === this.picked.t ? k : -1); c.restore(); }
    if (s.pulse.live) { drawPulse(c, s.pulse, v.t, 480, 806, 640); holdTag(c, 800, 730, v.t, s.pulse.grip > 0.5); }
    if (s.answerable && s.act < 3) { /* On your cuff, for those with a memory for favours. */ const got = s.people.filter((p) => p.got).slice(-this.c.pins + 1 || 9).slice(0, this.c.pins - 1); got.forEach((p, i) => { const x = v.x0 + 80 + i * 150; const y = v.y1 - 70; rect(c, 'rgba(0,0,0,0.3)', x - 54, y - 40, 132, 86); rect(c, '#fff2a8', x - 60, y - 46, 132, 86); drawHead(c, this.them[p.n]!, x - 24, y - 4, 26, this.live[p.n]!.m); drawIcon(c, p.got!.icon, x + 36, y - 3, 56, true); }); }
    if (v.ending >= 0) { c.fillStyle = `rgba(10,8,8,${Math.min(1, v.ending / 220).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
  }

  /** It goes on for ever, and it was built to. */
  private corridor(c: Ctx, v: View): void {
    const city = this.c.city; const look = byCity(city, { london: { wall: '#7a5a34', low: '#4c3520', floor: '#5a2a2a', ceil: '#a88a56', trim: '#d9b45a' }, new_york: { wall: '#cfc6b2', low: '#9c927c', floor: '#7d7a78', ceil: '#e8e0cc', trim: '#a8813c' }, berlin: { wall: '#aab4b4', low: '#79868a', floor: '#6a6458', ceil: '#d3d9d6', trim: '#5a676c' } }); const sway = this.s.act < 3 ? Math.sin(v.t * 6.2) * 4 : 0; const cx = 800; const cy = 300 + sway * 0.4; const fw = 150; const fh = 130; const at = (q: number, x: number, y: number): [number, number] => [cx + (x - cx) * q, cy + (y - cy) * q]; const F = 0.12; const X0 = v.x0 - 200; const X1 = v.x1 + 200; const Y0 = v.y0 - 160; const Y1 = v.y1 + 100;
    rect(c, look.wall, v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); poly(c, look.ceil, [X0, Y0], [X1, Y0], at(F, X1, Y0), at(F, X0, Y0)); poly(c, look.floor, [X0, Y1], [X1, Y1], at(F, X1, Y1), at(F, X0, Y1)); poly(c, shadeColor(look.floor, 1.25), [cx - 330, Y1], [cx + 330, Y1], at(F, cx + 330, Y1), at(F, cx - 330, Y1)); const mid = 560; for (const X of [X0, X1]) { poly(c, look.low, [X, mid], [X, Y1], at(F, X, Y1), at(F, X, mid)); line(c, look.trim, 6, [X, mid], at(F, X, mid)); }
    // Doors, portraits and lamps, going past.
    const m = (this.s.gone * 0.62) % 1; for (let i = 7; i >= 0; i--) { const z = i + m; const q = 1 / (1 + z * 0.95) ; const q2 = 1 / (1 + (z + 0.42) * 0.95); const n = i - Math.floor(this.s.gone * 0.62); for (const X of [X0, X1]) { const kind = ((n % 3) + 3 + (X > 0 ? 1 : 0)) % 3; if (kind === 0) { poly(c, shadeColor(look.low, 0.7), at(q, X, 60), at(q2, X, 60), at(q2, X, Y1), at(q, X, Y1)); const h = at((q + q2 * 3) / 4, X, 480); oval(c, look.trim, h[0], h[1], 9 * q + 2); } else { poly(c, look.trim, at(q, X, 80), at(q2, X, 80), at(q2, X, 420), at(q, X, 420)); const i1 = q - (q - q2) * 0.12; const i2 = q2 + (q - q2) * 0.12; poly(c, kind === 1 ? '#3a2f2a' : '#2f3d44', at(i1, X, 115), at(i2, X, 115), at(i2, X, 385), at(i1, X, 385)); const f = at((q + q2) / 2, X, 215); oval(c, '#c99a74', f[0], f[1], 34 * (q - q2) * 3.4, 44 * q); const b = at((q + q2) / 2, X, 330); oval(c, kind === 1 ? '#7a2430' : '#1d1d24', b[0], b[1], 70 * (q - q2) * 3.4, 60 * q); } } const lamp = at(q, cx, Y0 + 60); oval(c, '#fff2c4', lamp[0], lamp[1], 60 * q, 16 * q); glow(c, lamp[0], lamp[1], 240 * q, '#ffe9b0', 0.4); }
    const e = at(F, cx, cy); rect(c, '#fff0c8', e[0] - fw * 0.36, e[1] - fh * 0.5, fw * 0.72, fh * 1.1); glow(c, cx, cy, 260, '#fff0c8', 0.5);
    if (this.bell > 0) { const bx = 800; const by = Math.max(v.y0 + 70, 70); const sw = Math.sin(v.t * 60) * 5; oval(c, '#c9a24a', bx + sw, by, 46); oval(c, '#8a6a2a', bx + sw, by, 15); line(c, '#3a3a3a', 9, [bx + 52, by + 40], [bx + 34 + sw, by + 14]); for (const k of [-1, 1]) for (let i = 0; i < 3; i++) { c.strokeStyle = `rgba(255,240,190,${(0.9 - i * 0.25).toFixed(2)})`; c.lineWidth = 6; c.beginPath(); c.arc(bx, by, 74 + i * 26 + (v.t * 60) % 20, k < 0 ? Math.PI - 0.5 : -0.5, k < 0 ? Math.PI + 0.5 : 0.5); c.stroke(); } }
  }

  /** You on the left; them on the right, with whatever it is under their arm. */
  private walkers(c: Ctx, v: View): void {
    const s = this.s; const step = s.act < 3 ? v.t * 6.2 : 0; const bob = (o: number): number => Math.abs(Math.sin(step + o)) * 9; const lean = this.lean * 60;
    // Somebody behind, who had no reason to be walking this way.
    if (s.ear > 0.02) { const k = s.ear; const p = this.ears[s.earKind]!; const r = 34 + k * 62; const x = 800; const y = 300 - k * 30; drawChest(c, p, x, y + bob(1) * k, r, this.earLive.m, 6); drawHead(c, p, x, y + bob(1) * k, r, this.earLive.m); if (k > 0.5 && s.pulse.grip < 0.5) { drawHand(c, x + r * 1.3, y + r * 0.6, -1.9, r * 0.8, p.skin, { curl: 0.35, spread: 0.05 }, true); } }
    if (this.leaving !== null && s.people[this.leaving]!.met) this.waverer(c, v, this.leaving, 1090 + this.leaveK * 560, 285 - bob(2), 128);
    if (s.people[this.shown]!.met) this.waverer(c, v, this.shown, 1090 + (1 - this.come) * 600 - lean, 285 - bob(1.4) + lean * 0.3, 128);
    const x = 480 + lean; const y = 305 - bob(0) + lean * 0.3; const p = this.you; drawChest(c, p, x, y, 118, this.yourLive.m, 6); drawHead(c, p, x, y, 118, this.yourLive.m);
    if (this.lean > 0.3) { const a = this.lean; drawSleeve(c, [x + 190, 640], [x + 230, 540], [x + 120, 470], 60, p.cloth, p.shirt); drawHand(c, x + 118, 474 - a * 20, -2.0, 96, p.skin, { curl: 0.9, point: 1 }, true); }
    if (this.shake > 0) this.clasp(c, v, x + 190, 1090 - 190, 640, this.them[s.who]!);
  }
  private clasp(c: Ctx, v: View, xa: number, xb: number, y: number, p: Person): void { const k = Math.min(1, (900 - this.shake) / 160) * Math.min(1, this.shake / 160); const mid = (xa + xb) / 2; const up = Math.sin(v.t * 17) * 13 * k; drawSleeve(c, [xb + 40, y + 60], [xb, y + 60], [mid + 78, y + up + 8], 62, p.cloth, p.shirt); drawSleeve(c, [xa - 40, y + 60], [xa, y + 60], [mid - 78, y + up + 8], 62, this.you.cloth, this.you.shirt); drawHand(c, mid + 74, y + up, Math.PI, 112, p.skin, { curl: 0.5, thumb: 0.9 }, true); drawHand(c, mid - 74, y + up, 0, 112, this.you.skin, { curl: 0.55, thumb: 0.9 }); const t = this.s.chosen; if (t && t.value !== 'vague') { oval(c, 'rgba(255,248,226,0.95)', mid, y - 150, 70); drawIcon(c, t.icon, mid, y - 150, 96); } }

  private waverer(c: Ctx, v: View, i: number, x: number, y: number, r: number): void {
    const s = this.s; const p = this.them[i]!; const w = s.people[i]!; const m = this.live[i]!.m; const on = i === s.who; const threat = on && s.beat === 'threat' && (s.phase === 'ask' || s.phase === 'reply'); drawChest(c, p, x, y, r, m, 6); drawHead(c, p, x, y, r, m);
    // Under the arm: what they would really like. On the lapel: what they would settle for.
    const px = x + r * 1.08; const py = y + r * 2.35; const peek = on && s.beat === 'coy' ? Math.sin(v.t * 5) * 7 : 0; c.save(); c.translate(px, py - 34 - peek); c.rotate(0.12); rect(c, '#fbf7ec', -62, -62, 124, 130); drawIcon(c, w.wants.icon, 0, -8, 100); c.restore(); poly(c, '#7a4a2c', [px - 86, py + 6], [px + 78, py + 24], [px + 70, py + 120], [px - 92, py + 104]); c.strokeStyle = '#3a2114'; c.lineWidth = 4; c.stroke(); drawSleeve(c, [x + r * 1.5, y + r * 1.75], [x + r * 1.95, y + r * 2.9], [px + 26, py + 72], r * 0.46, p.cloth, p.shirt); drawHand(c, px + 22, py + 72, 3.0, r * 0.74, p.skin, { curl: 0.45, thumb: 0.8 }, true);
    oval(c, '#f4ecd6', x - r * 0.92, y + r * 1.9, r * 0.27); c.strokeStyle = '#b08a3a'; c.lineWidth = 4; c.stroke(); drawIcon(c, w.also.icon, x - r * 0.92, y + r * 1.9, r * 0.4);
    if (threat) { /* A real walk-out has a letter in it. The other sort has a finger drumming on nothing. */ const hx = x - r * 0.2; const hy = y + r * 2.7; const tap = s.real ? 0 : Math.max(0, Math.sin(v.t * 15)) * 14; if (s.real) { c.save(); c.translate(hx, hy); c.rotate(-0.1); rect(c, '#f7f1e0', -60, -50, 120, 96); for (let k = 0; k < 4; k++) line(c, '#6a6a7a', 3, [-44, -32 + k * 17], [36 - (k * 13) % 24, -32 + k * 17]); c.restore(); drawHand(c, hx - 74, hy + 20, -0.2, r * 0.72, p.skin, { curl: 0.55, thumb: 0.8 }); } else drawHand(c, px - 118, py + 40 - tap, 0.1, r * 0.76, p.skin, { curl: 0.85, point: 1 }); }
  }

  /** The three of them together, outside the two doors, comparing notes. */
  private line(c: Ctx, v: View): void {
    const s = this.s; this.doors(c, v, 1); s.people.forEach((w, i) => {
      const on = i === s.who && (s.phase === 'ask' || s.phase === 'reply' || s.phase === 'react'); const go = this.place[i]!; const x = ROW[i]! * (1 - Math.abs(go)) + (go < 0 ? 330 + i * 60 : 1270 - (2 - i) * 60) * Math.abs(go); const r = (on ? 100 : 86) * (1 - Math.abs(go) * 0.34); const y = (on ? 292 : 312) + Math.abs(go) * 6 - (s.phase === 'file' ? Math.abs(Math.sin(v.t * 8 + i)) * 8 : 0); const p = (on || s.phase === 'file' ? this.them : this.shade)[i]!; const m = this.live[i]!.m; drawChest(c, p, x, y, r, m, 7); drawHead(c, p, x, y, r, m); if (on && s.phase === 'react' && w.got) { oval(c, 'rgba(255,248,226,0.95)', x + 130, y - 40, 52); drawIcon(c, w.got.icon, x + 130, y - 40, 74); }
    });
  }
  private doors(c: Ctx, v: View, a: number): void {
    const names = byCity(this.c.city, { london: ['Aye', 'No'], new_york: ['Yea', 'Nay'], berlin: ['Ja', 'Nein'] }) as readonly [string, string]; const wall = byCity(this.c.city, { london: '#5c4224', new_york: '#b9ae96', berlin: '#8f9b9c' }); c.save(); c.globalAlpha *= a; c.fillStyle = fade(c, 0, v.y0, 0, v.y1, shadeColor(wall, 0.7), wall, shadeColor(wall, 0.55)); c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); for (let x = Math.floor(v.x0 / 160) * 160; x < v.x1; x += 160) { c.strokeStyle = 'rgba(0,0,0,0.2)'; c.lineWidth = 4; c.strokeRect(x + 12, v.y0 + 20, 136, 540); }
    for (const [k, x] of [[0, 330], [1, 1270]] as const) { const tone = k ? '#7a2a26' : '#2f5a3c'; rect(c, '#d9b45a', x - 176, 70, 352, 830); rect(c, '#fff0c4', x - 158, 90, 316, 810); glow(c, x, 420, 380, '#fff0c4', 0.4); for (const q of [-1, 1]) poly(c, tone, [x + q * 158, 90], [x + q * 104, 112], [x + q * 104, 890], [x + q * 158, 900]); round(c, x - 96, 14, 192, 66, 10); c.fillStyle = tone; c.fill(); c.strokeStyle = '#d9b45a'; c.lineWidth = 4; c.stroke(); c.fillStyle = '#fff3d6'; c.font = `700 44px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(names[k]!, x, 49); } poly(c, '#5a2a2a', [v.x0, v.y1], [v.x0, 760], [v.x1, 760], [v.x1, v.y1]); c.restore();
  }
  private words(c: Ctx, v: View): void {
    const s = this.s; const hint = v.t < 6.4 ? 100 : 0; const top = Math.max(v.y0 + 16, 20); let text = ''; if (s.phase === 'ask' || s.phase === 'reply') text = s.question; else if (s.phase === 'react') text = s.reply; if (!text) return; const pop = Math.min(1, 0.6 + s.at / 240);
    if (s.act === 3) { const x = ROW[s.who]!; balloon(c, text, x, top, [x, 185], { pop, max: 460 }); } else balloon(c, text, 800, top + hint, [985, 235], { pop, max: 440 });
  }

  private last(c: Ctx, v: View): void {
    const s = this.s; const t = (v.ending - 240) / 1000; const votes = s.votes(); this.doors(c, v, 1); const a = Math.min(1, t * 4);
    if (v.end === 'caught') { // All three, with what you promised each of them, and it does not add up.
      const same = s.people.find((p) => s.doubled.has(p.n))?.got ?? s.people.find((p) => p.got)?.got; s.people.forEach((w, i) => { const x = ROW[i]!; const p = this.them[i]!; const L = this.live[i]!; L.feeling = 'hard'; L.extra = {}; drawChest(c, p, x, 350, 118, L.m, 6); drawHead(c, p, x, 350, 118, L.m); const icon = (s.doubled.has(i) ? same : w.got)?.icon ?? 'cross'; const up = Math.min(1, Math.max(0, t * 3 - i * 0.4)); c.save(); c.translate(x, 700 + (1 - up) * 220); c.rotate((i - 1) * 0.06); rect(c, '#fbf7ec', -92, -92, 184, 184); drawIcon(c, icon, 0, 0, 150); if (s.doubled.has(i) || i === s.who) { c.strokeStyle = '#c02a22'; c.lineWidth = 11; c.beginPath(); c.ellipse(0, 0, 84, 78, 0.1, 0.3, 6.9); c.stroke(); } c.restore(); drawHand(c, x - 120, 760 + (1 - up) * 220, -0.4, 88, p.skin, { curl: 0.55, thumb: 0.8 }); });
    } else { s.people.forEach((_, i) => { const yes = votes[i]!; const x = (yes ? 330 : 1270) + (i - 1) * 96; const p = this.them[i]!; const L = this.live[i]!; L.feeling = yes ? 'warm' : 'hard'; L.extra = { turn: yes ? 0.4 : -0.4 }; const y = 350 - Math.abs(Math.sin(v.t * 6 + i)) * 7; drawChest(c, p, x, y, 66, L.m, 9); drawHead(c, p, x, y, 66, L.m);  }); const p = this.you; const L = this.yourLive; L.feeling = v.end === 'clear' ? 'grin' : 'shaken'; L.extra = { turn: v.end === 'clear' ? -0.4 : 0.5 }; drawChest(c, p, 800, 420, 130, L.m, 5); drawHead(c, p, 800, 420, 130, L.m); if (v.end === 'clear') { drawSleeve(c, [1010, 800], [1090, 700], [1010, 610], 78, p.cloth, p.shirt); drawHand(c, 1008, 612, -1.5, 130, p.skin, { curl: 0.95, thumb: 1 }, true); } else drawIcon(c, 'cross', 800, 150, 110, false, a); }
    if (a < 1) { c.fillStyle = `rgba(10,8,8,${(1 - a).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
  }
}
