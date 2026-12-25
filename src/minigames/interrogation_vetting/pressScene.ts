/** The Press Room — from behind the lectern: five faces that want something, four more behind, and your own two hands. */
import { byCity } from '../../world/countries';
import type { RandomStream } from '../../engine/rng';
import { FEELINGS, Living, calmMood, castPerson, drawChest, drawHead, inShade, type Feeling, type Person } from './face';
import { drawHand, drawSleeve } from './hands';
import { drawIcon } from './icons';
import type { InterrogationConfig } from './logic';
import { FRONT, LIPS, type PressSim } from './pressSim';
import { balloon, closeIn, drawThought, fade, frontPage, glow, line, oval, poly, rect, round, shadeColor, tag, withAlpha, SERIF, type Ctx, type Scene, type View } from './stage';
import type { Cue, Thought } from './core';
import { LINES, headlineFor } from './words';
import type { City } from '../../world/historyTypes';

export const paperName = (city: City): string => byCity(city, { london: 'The Daily Lamp', new_york: 'The Morning Lamp', berlin: 'Das Abendlicht' });

export class PressScene implements Scene {
  private readonly people: Person[] = []; private readonly shade: Person[]; private readonly live: Living[] = []; private readonly you: Person; private readonly yourLive = new Living(5);
  private aim = 800; private raise = 0; private near = 0; private clip = 0; private clipText = ''; private flash = 0; private flashAt = 0; private flashIn = 700; private picked: { t: Thought; at: number } | null = null; private others: Thought[] = []; private gulpT = 0; private tap = 0; private jolt = 0; private warm = 0; private n = 0;
  constructor(private readonly s: PressSim, private readonly c: InterrogationConfig, rng: RandomStream) {
    const y = c.year; for (let i = 0; i < 9; i++) { this.people.push(castPerson(rng, { year: y, woman: y < 1970 ? 0.22 : 0.48, age: i % 2 ? [0.15, 0.5] : [0.45, 0.9], clothes: y < 1970 ? ['suit', 'mac', 'tweed', 'twinset'] : ['suit', 'mac', 'leather', 'knit', 'open', 'blouse'], mixed: y < 1965 ? 0.08 : 0.35 }, this.people.slice(Math.max(0, i - 3)))); this.live.push(new Living(i * 3 + 2)); }
    this.shade = this.people.map((p) => inShade(p, 0.82)); this.you = castPerson(rng, { year: y, age: [0.3, 0.6], clothes: ['suit'], mixed: 0.3 });
  }
  cue(q: Cue): void {
    if (q.type === 'headline') { this.clip = 1100; this.clipText = this.s.headlines.at(-1) ?? ''; this.flash = 1; this.jolt = 1; } if (q.type === 'swallow') this.gulpT = 380; if (q.type === 'say' && this.s.chosen) this.picked = { t: this.s.chosen, at: 0 }; if (q.type === 'think') this.picked = null;
    if (q.type === 'caught') { this.flash = 1; this.jolt = 1; }
  }
  step(dt: number): void {
    const s = this.s; const ph = s.phase; this.n += dt;
    this.live.forEach((L, i) => {
      const r = s.crowd[i]!; let f: Feeling = i % 3 === 0 ? 'bored' : 'waiting'; const extra: Living['extra'] = {}; L.talking = false; const up = s.up.includes(i);
      if (up) f = r.manner === 'shark' ? 'hard' : r.manner === 'smiler' ? 'grin' : 'warm'; else if (r.sour > 0.5) f = 'delighted';
      if (i === s.asker) { f = ph === 'paper' ? (s.paper?.real ? 'waiting' : 'smug') : r.manner === 'shark' ? 'hard' : r.manner === 'smiler' ? 'grin' : 'warm'; L.talking = ph === 'ask' || (ph === 'paper' && s.at < 900); if (ph === 'paper') { if (s.paper?.real) { extra.gazeY = 0.95; extra.nod = 0.35; } else { extra.gazeY = 0; extra.open = 1.02; extra.outer = 0.45; extra.sweat = 0.3 + this.c.insight * 0.5; } } if (ph === 'react' && s.tilt >= 0.9) { f = 'shaken'; } if (ph === 'react' && s.tilt <= -0.9) f = 'delighted'; }
      if (ph === 'speech' || ph === 'final') { if ((i + s.word) % 3 === 0) f = 'writing'; } if ((ph === 'last' || ph === 'line') && i < FRONT) { f = i % 2 ? 'doubtful' : 'waiting'; L.talking = (Math.floor(s.at / 260) + i) % 5 === 0; } if (this.clip > 500) f = i % 2 ? 'delighted' : 'startled';
      extra.turn = (800 - r.x) / 1500; L.feeling = f; L.extra = extra; L.step(dt);
    });
    const at = ph === 'hands' ? s.crowd[s.up[s.finger] ?? 2]!.x : 800; this.aim += (at - this.aim) * Math.min(1, dt / 55); this.raise += ((ph === 'hands' ? 1 : 0) - this.raise) * Math.min(1, dt / 100); this.near += ((s.act === 3 ? 1 : 0) - this.near) * Math.min(1, dt / 420);
    this.clip = Math.max(0, this.clip - dt); this.gulpT = Math.max(0, this.gulpT - dt); this.jolt *= Math.exp(-dt / 180); this.warm += (s.tilt - this.warm) * Math.min(1, dt / 240); this.flash = Math.max(0, this.flash - dt / 240); this.tap = ph === 'paper' && !s.paper?.real ? this.tap + dt / 1000 : 0;
    // A flashgun at the back, a little less than once a second.
    this.flashIn -= dt; if (this.flashIn < 0) { this.flashIn = 1300 + ((this.n * 7) % 1100); this.flashAt = 5 + Math.floor(this.n / 100) % 4; this.flash = Math.max(this.flash, 0.55); }
    if (ph === 'line' || ph === 'last' || ph === 'paper') this.others = s.thoughts; if (this.picked) { this.picked.at += dt; if (this.picked.at > 420) this.picked = null; }
  }

  draw(c: Ctx, v: View): void {
    const s = this.s; if (v.ending > 260) { this.last(c, v); return; }
    c.save(); if (Math.abs(this.warm) > 0.02) { c.translate(800, 450); c.rotate(this.warm * 0.01); c.scale(1.01, 1.01); c.translate(-800, -450); }
    this.hall(c, v); for (const i of [5, 6, 7, 8, 0, 1, 2, 3, 4]) this.reporter(c, v, i);
    if (s.act === 3) this.exit(c, v);
    this.lectern(c, v); c.restore();
    closeIn(c, v, Math.max(0, s.doubt - 0.1) * 0.8 + (s.act === 3 ? 0.15 : 0), 800, 400); if (this.flash > 0.02) { c.fillStyle = `rgba(255,255,250,${(this.flash * 0.26).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
    this.say(c, v);
    if (s.phase === 'line' || s.phase === 'last' || (s.phase === 'paper' && s.answerable)) for (const t of s.thoughts) drawThought(c, t, s.phase === 'paper' ? s.at - 520 : s.at, Math.min(1, s.at / s.length), v.t, -1);
    else if (this.picked) for (const t of this.others) { const k = this.picked.at / 420; c.save(); c.globalAlpha = Math.max(0, t === this.picked.t ? 1 - k * k : 1 - k * 3); drawThought(c, t, 999, 0, v.t, t === this.picked.t ? k : -1); c.restore(); }
    if (this.clip > 0) { const k = Math.min(1, (1100 - this.clip) / 130) * Math.min(1, this.clip / 200); c.save(); c.translate(800, 215); c.rotate(-0.05 * k); c.scale(k, k); rect(c, 'rgba(0,0,0,0.4)', -242, -58, 500, 126); rect(c, '#efeadb', -250, -66, 500, 126); rect(c, '#b3241d', -250, -66, 500, 14); c.fillStyle = '#17130f'; c.font = '900 52px "Arial Black", Impact, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(headlineFor(this.clipText), 0, 8, 460); c.restore(); }
    if (v.ending >= 0) { c.fillStyle = `rgba(10,8,8,${Math.min(1, v.ending / 240).toFixed(3)})`; c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); }
  }

  /** A hotel function room, a club in the afternoon, or a cinema foyer. */
  private hall(c: Ctx, v: View): void {
    const W = v.x1 - v.x0; const venue = this.s.venue; const wall = venue === 'sting' ? '#7c5a4a' : venue === 'feud' ? '#2b2440' : '#7a2430'; c.fillStyle = fade(c, 0, v.y0, 0, 620, shadeColor(wall, 0.6), wall, shadeColor(wall, 0.7)); c.fillRect(v.x0, v.y0, W, v.y1 - v.y0);
    if (venue === 'sting') { for (let x = Math.floor(v.x0 / 200) * 200; x < v.x1; x += 200) { c.strokeStyle = 'rgba(255,230,180,0.16)'; c.lineWidth = 4; c.strokeRect(x + 18, v.y0 + 30, 164, 330); } for (const x of [420, 1180]) { line(c, '#caa35a', 4, [x, v.y0], [x, 50]); for (let i = -3; i <= 3; i++) { const g = 0.8 + 0.2 * Math.sin(v.t * 3 + i); oval(c, withAlpha('#fff2c0', g), x + i * 24, 72 - Math.abs(i) * 7, 7, 11); line(c, '#caa35a', 3, [x, 50], [x + i * 24, 84 - Math.abs(i) * 7]); } glow(c, x, 80, 280, '#ffe2a0', 0.4); } }
    if (venue === 'feud') { for (let i = 0; i < 9; i++) poly(c, i % 2 ? '#3a2f5a' : '#33294f', [v.x0 + (i * W) / 9, v.y0], [v.x0 + ((i + 1) * W) / 9, v.y0], [v.x0 + ((i + 1) * W) / 9 - 10, 620], [v.x0 + (i * W) / 9 + 10, 620]); for (const [x, col] of [[300, '#ff4f9b'], [800, '#5fd0ff'], [1300, '#ffc94f']] as const) { const a = 0.24 + 0.08 * Math.sin(v.t * 2 + x); poly(c, withAlpha(col, a), [x - 14, v.y0], [x + 14, v.y0], [x + 170 + Math.sin(v.t + x) * 60, 620], [x - 170 + Math.sin(v.t + x) * 60, 620]); } }
    if (venue === 'junket') for (const [x, a, b] of [[250, '#2f5a6a', '#f2c14e'], [800, '#1f2a4a', '#e2604a'], [1350, '#5a3a6a', '#8fd0a0']] as const) { rect(c, '#d9b45a', x - 116, 6, 232, 316); rect(c, a, x - 104, 18, 208, 292); oval(c, b, x + 30, 110, 60); poly(c, '#141018', [x - 104, 310], [x - 60, 190], [x - 10, 240], [x + 50, 170], [x + 104, 310]); for (let i = 0; i < 12; i++) oval(c, (Math.floor(v.t * 3) + i) % 3 ? '#8a6a3a' : '#fff0b0', x - 110 + i * 20, 2, 6); }
    rect(c, 'rgba(0,0,0,0.25)', v.x0, 470, W, 400);
    // Lights and lenses at the back.
    for (const [i, x] of [[0, 120], [1, 560], [2, 1040], [3, 1490]] as const) { const pop = this.flashAt === 5 + i ? this.flash : 0; rect(c, '#15120f', x - 30, 168, 60, 42); oval(c, '#2a2622', x, 190, 17); oval(c, '#7fa0b0', x - 4, 186, 6); rect(c, '#15120f', x - 13, 150, 26, 18); if (pop > 0.02) glow(c, x, 154, 210, '#ffffff', Math.min(1, pop * 1.4)); }
  }

  private reporter(c: Ctx, v: View, i: number): void {
    const s = this.s; const r = s.crowd[i]!; const p = i < FRONT ? this.people[i]! : this.shade[i]!; const L = this.live[i]!; const front = i < FRONT; const grow = 1 + this.near * 0.1; const size = (front ? 92 : 74) * r.s * grow; const asking = i === s.asker; const rise = (asking ? 34 : 0) + r.hand * 16 + this.near * 14 + (this.clip > 0 && front ? 12 * Math.sin(this.clip / 60 + i) : 0); const x = 800 + (r.x - 800) * (1 + this.near * 0.05); const y = r.y - 60 - rise + Math.sin(v.t * 1.5 + i * 1.9) * 3;
    // What the smiling one has behind their back.
    if (front && r.manner === 'smiler' && r.hand > 0.1) { c.save(); c.translate(x - size * 1.35, y + size * 1.7 - r.hand * 26); c.rotate(-0.3 + Math.sin(v.t * 3) * 0.05); rect(c, '#fbf7ec', -52, -60, 104, 120); rect(c, '#3a3a44', -43, -50, 86, 74); drawIcon(c, 'lady', 0, -14, 66); c.restore(); }
    drawChest(c, p, x, y, size, L.m, front ? 7.5 : 3.4);
    drawHead(c, p, x, y, size, L.m);
    if (!front) return;
    // The hand in the air.
    if (r.hand > 0.04) { const side = i % 2 ? 1 : -1; const k = r.manner === 'smiler' ? 1 : side; const thrust = r.manner === 'shark' ? Math.sin(v.t * 13 + i) * 9 : Math.sin(v.t * 4 + i) * 4; const hx = x + k * size * 1.36 + (r.manner === 'shark' ? thrust : 0); const hy = y + size * (1.6 - r.hand * 2.0) + thrust; drawSleeve(c, [x + k * size * 1.35, y + size * 2.3], [x + k * size * 1.65, y + size * 1.2], [hx, hy + 14], size * 0.42, p.cloth, p.shirt); drawHand(c, hx, hy, -Math.PI / 2 + k * 0.1, size * 0.82, p.skin, r.manner === 'shark' ? { curl: 0.95, point: 1, thumb: 0.2 } : { curl: 0.05, spread: 0.2, thumb: 0.8 }, k > 0); }
    // A fair one has an open notebook and means to write in it.
    if (s.phase !== 'paper' || !asking) { const fair = r.manner === 'fair' && (r.hand > 0.2 || asking); const bx = x + (fair ? 0 : (i % 2 ? -1 : 1) * size * 0.8); const by = y + size * (fair ? 2.0 : 2.35); if (fair || r.hand < 0.2) { poly(c, '#f5efdc', [bx - 52, by - 22], [bx, by - 12], [bx + 52, by - 22], [bx + 56, by + 40], [bx, by + 50], [bx - 56, by + 40]); line(c, '#b9ae94', 3, [bx, by - 12], [bx, by + 50]); const w = L.feeling === 'writing' || fair ? v.t * 6 + i : 0; for (let k = 0; k < 3; k++) line(c, '#59606e', 2.5, [bx + 8, by + 2 + k * 12], [bx + 44 - (k * 9) % 14, by - 2 + k * 12]); const px = bx + 26 + Math.sin(w) * 16; line(c, '#b3241d', 6, [px, by + 28], [px + 26, by - 14]); drawHand(c, px + 34, by + 26, -2.4, size * 0.5, p.skin, { curl: 0.75, thumb: 0.7 }); } }
    if (s.phase === 'paper' && asking || (s.phase === 'react' && asking && s.paper)) { const real = s.paper?.real; const opened = s.phase === 'react'; const down = !real ? Math.max(0, Math.sin(this.tap * 15)) * 10 : 0; const bx = x + 8; const by = y + size * 2.02; c.save(); c.translate(bx, by); c.rotate(real ? 0.09 : -0.02); rect(c, 'rgba(0,0,0,0.3)', -76, -72, 164, 154); rect(c, '#f7f1e0', -82, -78, 164, 154); if (real) { /* Writing, showing through from the far side. */ for (let k = 0; k < 6; k++) line(c, 'rgba(80,80,100,0.55)', 4, [-62, -54 + k * 20], [58 - (k * 23) % 40, -54 + k * 20]); drawIcon(c, 'letter', 36, 50, 38, true, 0.6); } else if (opened) { c.font = `700 90px ${SERIF}`; c.fillStyle = '#8a8272'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 0, 6); } c.restore(); drawHand(c, bx - 110, by + 46, -0.35, size * 0.75, p.skin, { curl: 0.55, thumb: 0.8 }); if (!real && !opened) drawHand(c, bx + 100, by + 30 - down, -2.7, size * 0.82, p.skin, { curl: 0.85, point: 1 }, true); }
  }

  private lectern(c: Ctx, v: View): void {
    const s = this.s; const lift = this.gulpT / 380; const y = 690; const wood = s.venue === 'feud' ? '#2b2b33' : s.venue === 'junket' ? '#4a3022' : '#6b4327';
    poly(c, 'rgba(0,0,0,0.35)', [330, v.y1], [420, y + 20], [1180, y + 20], [1270, v.y1]); poly(c, shadeColor(wood, 1.15), [400, y + 60], [450, y], [1150, y], [1200, y + 60]); c.fillStyle = fade(c, 0, y + 60, 0, v.y1, wood, shadeColor(wood, 0.6)); c.fillRect(400, y + 60, 800, v.y1 - y); rect(c, 'rgba(255,255,255,0.18)', 400, y + 60, 800, 4);
    // Your line, written on the card in front of you, where only you can see it.
    if (s.line) { const l = LINES.find((q) => q.id === s.line)!; c.save(); c.translate(800, 846); c.rotate(-0.03); rect(c, 'rgba(0,0,0,0.3)', -148, -40, 306, 92); rect(c, '#fff8e2', -154, -46, 306, 92); drawIcon(c, l.icon, -108, 0, 66); c.fillStyle = '#2a221c'; c.font = `italic 700 29px ${SERIF}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(l.say[s.venue], 34, 2, 208); c.restore(); }
    // Microphones, a bunch of them, all leaning in.
    const old = this.c.year < 1975; [590, 690, 800, 910, 1010].forEach((x, i) => { const hot = s.phase === 'speech' || s.phase === 'final'; const top = 618 - (i % 2) * 26 + (hot ? Math.sin(v.t * 19 + i) * 2 : 0); line(c, '#1c1a19', 7, [800 + (x - 800) * 1.25, 720], [x, top + 30]); if (old) { round(c, x - 17, top - 26, 34, 58, 12); c.fillStyle = '#c7ccd0'; c.fill(); for (let k = 0; k < 4; k++) line(c, '#59626a', 3, [x - 13, top - 14 + k * 11], [x + 13, top - 14 + k * 11]); } else { oval(c, '#24262a', x, top, 19, 25); rect(c, ['#c5352c', '#2f6fb0', '#e2a52c', '#3f8a5a', '#7a4a9a'][i]!, x - 17, top + 20, 34, 26); } });
    for (const k of [-1, 1]) { if (k > 0 && this.raise > 0.05) continue; const x = 800 + k * 392; drawSleeve(c, [800 + k * 620, v.y1 + 90], [800 + k * 520, 870], [x + k * 24, 800], 96, this.you.cloth, this.you.shirt); drawHand(c, x + k * 6, 790 - lift * 10 + Math.sin(v.t * 6) * (s.doubt > 0.6 ? 3 : 1), k < 0 ? -1.05 : -2.1, 150, this.you.skin, { curl: 0.62 + lift * 0.35, thumb: 0.7 }, k > 0); }
    if (this.raise > 0.05) { const hx = 800 + (this.aim - 800) * 0.5 + 60; const hy = 905 - this.raise * 190; const tx = this.aim; const a = Math.atan2(400 - hy, tx - hx); drawSleeve(c, [hx + 330, v.y1 + 130], [hx + 130, 930], [hx + 12, hy + 30], 92, this.you.cloth, this.you.shirt); drawHand(c, hx, hy, a, 172, this.you.skin, { curl: 0.92, point: 1, thumb: 0.8 }, true); }
    if (s.phase === 'hands') { const x = this.aim; const top = 150; const b = Math.sin(v.t * 6) * 6; poly(c, '#ffd45e', [x - 26, top + b], [x + 26, top + b], [x, top + 34 + b]); c.strokeStyle = '#2a221c'; c.lineWidth = 3; c.stroke(); glow(c, x, 360, 210, '#ffe9a0', 0.3); s.up.forEach((_, i) => { if (i !== s.finger) return; tag(c, i > 0 ? 'left' : 'right', x - (i > 0 ? 66 : -66), top + 14); if (i === 1) tag(c, 'right', x + 66, top + 14); }); }
  }

  /** Half out of the door, with the pack closing. */
  private exit(c: Ctx, v: View): void { const k = this.near; const x = v.x1 - 170 * k; rect(c, '#2a1d15', x - 14, v.y0, 14, v.y1 - v.y0); rect(c, '#ffe9b8', x, v.y0, 200, v.y1 - v.y0); glow(c, x + 80, 400, 380, '#ffe9b8', 0.4 * k); }

  private say(c: Ctx, v: View): void {
    const s = this.s; const ph = s.phase; const top = Math.max(v.y0 + 18, 22);
    if (s.question && (ph === 'line' || ph === 'last' || ph === 'ask' || ph === 'paper')) { const r = s.asker >= 0 ? s.crowd[s.asker]! : s.crowd[2]!; const left = r.x > 800; const x = s.asker >= 0 ? (left ? r.x - 330 : r.x + 330) : 800; balloon(c, s.question, clampX(x), s.asker >= 0 ? top + 10 + (v.t < 6.4 ? 100 : 0) : top, [r.x + (s.asker >= 0 ? (left ? -70 : 70) : 0), r.y - (s.asker >= 0 ? 60 : 160)], { pop: Math.min(1, 0.6 + s.at / 240), max: 460 }); }
    if (ph === 'react' && s.spoken && s.paper) balloon(c, s.spoken, 800, 560, [800, 700], { size: 38 });
    if (ph !== 'speech' && ph !== 'final') return;
    // Your own mouth. Each mouthful climbs to the microphones; past the red line it is out.
    const w = s.speech[s.word]; if (!w) return; const k = s.wordAt / s.wordMs; const lips = 642; line(c, 'rgba(255,120,90,0.65)', 3, [560, lips - 60], [1040, lips - 60]);
    for (let j = Math.max(0, s.word - 2); j <= Math.min(s.speech.length - 1, s.word + 1); j++) {
      const q = s.speech[j]!; const p = j - s.word; const rise = (k - p) / LIPS; const y = 702 - rise * 120; if (p > 0 && k < 0.74) continue; const a = p > 0 ? (k - 0.74) * 2.4 : rise > 1.3 ? Math.max(0, 1 - (rise - 1.3) * 2.4) : 1; if (a <= 0) continue; const jit = q.hot && !q.swallowed ? Math.sin(v.t * 44) * 3.5 : 0;
      c.save(); c.globalAlpha = a; c.font = `italic 700 ${p === 0 ? 46 : 36}px ${SERIF}`; const width = c.measureText(q.words).width + 60; const sh = q.swallowed ? Math.max(0, this.gulpT / 380) : 1; if (sh <= 0.02) { c.restore(); continue; } c.translate(800 + jit, q.swallowed ? y + (1 - sh) * 90 : y); c.scale(sh, sh); round(c, -width / 2, -40, width, 80, 34); c.fillStyle = q.hot ? '#ffd9c4' : '#fffaf0'; c.fill(); c.strokeStyle = q.hot ? '#c5352c' : '#2a221c'; c.lineWidth = q.hot ? 5 : 3; c.stroke(); c.fillStyle = q.hot ? '#a01f18' : '#241d18'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(q.words, 0, 2);
      if (q.hot) for (const e of [-1, 1]) for (let i = 0; i < 2; i++) { const m = (v.t * 1.8 + i / 2) % 1; oval(c, `rgba(255,240,230,${(0.6 * (1 - m)).toFixed(2)})`, e * (width / 2 + 8 + m * 26), -14 - m * 34, 6 + m * 11); } c.restore();
    }
  }

  private last(c: Ctx, v: View): void {
    const a = Math.min(1, (v.ending - 260) / 260); const s = this.s; const t = v.ending / 1000; const spin = Math.max(0, 1 - (v.ending - 260) / 480);
    c.fillStyle = fade(c, 0, v.y0, 0, v.y1, '#5b4a3a', '#2c221b'); c.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0); for (let i = 0; i < 9; i++) line(c, 'rgba(0,0,0,0.16)', 4, [v.x0, v.y0 + i * 118 + 40], [v.x1, v.y0 + i * 118 + 52]);
    oval(c, '#e9e1cc', 1270, 690, 118, 34); round(c, 1200, 560, 140, 124, 24); c.fillStyle = '#dfe8ee'; c.fill(); oval(c, '#7a4a28', 1270, 566, 60, 13); for (let i = 0; i < 4; i++) { const q = (t * 0.6 + i / 4) % 1; oval(c, `rgba(245,240,230,${(0.3 * (1 - q)).toFixed(2)})`, 1250 + i * 14 + Math.sin(q * 6 + i) * 12, 540 - q * 150, 10 + q * 14, 14 + q * 18); }
    const quote = s.headlines.at(-1); const lastLine = LINES.find((l) => l.id === s.line)?.say[s.venue] ?? 'No comment'; const head = v.end === 'clear' ? (quote ? headlineFor(lastLine) : 'Polite. Dull. Gone.') : quote ? headlineFor(quote) : 'What aren’t they saying?';
    const f: Feeling = v.end === 'clear' ? 'warm' : v.end === 'caught' ? 'wince' : 'startled'; const mood = { ...calmMood(), ...FEELINGS[f] };
    c.save(); c.translate(720, 450); c.rotate(spin * 5); c.scale(1 - spin * 0.7, 1 - spin * 0.7); frontPage(c, 0, 0, 620, -0.05, paperName(this.c.city), head, (w, h) => { rect(c, v.end === 'clear' ? '#b9c4c8' : '#8a8f94', -w / 2, -h / 2, w, h); c.save(); c.translate(0, -h * 0.02); drawChest(c, this.you, 0, 0, h * 0.34, mood, 4); drawHead(c, this.you, 0, 0, h * 0.34, mood); c.restore(); }); c.restore();
    if (v.end === 'clear' && a >= 1) drawIcon(c, 'toast', 1270, 270, 190);
  }
}
const clampX = (x: number): number => Math.max(300, Math.min(1300, x));
