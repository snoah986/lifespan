/** Hairdresser: the back of a head in the chair, the face in the mirror, and the look on it at the end. */
import { Fx, drawBust, drawPerson, drawSpeechBubble, lookFor, shadeColor, type InputState, type PersonLook } from '../../kit';
import type { MinigameAction } from '../../types';
import { clamp01, ease, mix, type Desired, type Scene, type SceneSetup, type SceneView } from '../logic';
import { arm, bend, box, callOut, help, oval, stroke } from '../shapes';
import { HairdresserRules, SIDES, type Side } from './logic';

const HEAD = { x: 960, y: 640, rx: 200, ry: 226 } as const;
/** Where each part of the head starts and ends round the outline, clockwise from the right, in radians. */
const ARC: Record<Side, readonly [number, number]> = { left: [2.55, 3.95], up: [3.95, 5.47], right: [5.47, 6.87] };
const SPOT: Record<Side, readonly [number, number]> = { left: [640, 560], up: [960, 330], right: [1_280, 560] };
const STRANDS = 44;

interface Lock { x: number; y: number; vx: number; vy: number; turn: number }

export class HairdresserScene implements Scene {
  readonly rules: HairdresserRules;
  private readonly fx: Fx;
  private readonly client: PersonLook;
  private readonly me: PersonLook;
  private readonly walkers: readonly PersonLook[];
  private readonly rough: Record<Side, number[]>;
  private readonly tool: 'scissors' | 'clippers';
  private readonly locks: Lock[] = [];
  private readonly pile: { x: number; y: number; r: number; turn: number }[] = [];
  private snipAtMs = -9_999;
  private snipSide: Side = 'right';
  private sway = 0;
  private liftedAtMs = -9_999;
  private lumpAtMs = -9_999;
  private missedAtMs = -9_999;

  constructor(private readonly setup: SceneSetup) {
    this.rules = new HairdresserRules(setup);
    const { rng, year } = setup;
    this.fx = new Fx({ seed: rng.int(1, 9_999), max: 160 });
    this.client = lookFor(year, rng.int(1, 9_999), { age: 0.4, hairStyle: rng.next() < 0.5 ? 'short' : 'curly' });
    this.me = lookFor(year, rng.int(1, 9_999), { age: 0.4 });
    this.walkers = [1, 2, 3].map(() => lookFor(year, rng.int(1, 9_999)));
    this.rough = { left: [], up: [], right: [] };
    for (const side of SIDES) this.rough[side] = Array.from({ length: STRANDS }, () => 0.7 + rng.next() * 0.6);
    this.tool = year >= 2010 ? 'clippers' : 'scissors';
  }

  get warnings() { return this.rules.cues.warnings; }
  desired(): Desired { return {}; }
  score(): number { return this.rules.score(); }
  metrics(): Record<string, number> { const r = this.rules; return { cuts_right: r.cues.counts.right, warnings: r.plan.length, tufts: r.tufts, lumps: r.lumps }; }
  incidents(): string[] { return this.score() < 0.35 ? ['spoiled_work'] : this.score() >= 0.85 ? ['clean_run'] : []; }

  step(input: InputState, stepMs: number, nowMs: number): void {
    const told = this.rules.step(input, nowMs);
    const { sound } = this.setup;
    if (told === 'stray') { this.snip(input.wasPressed('left') ? 'left' : input.wasPressed('up') ? 'up' : 'right', nowMs, 1); sound.play('click'); }
    else if (told && told.kind === 'turn') {
      if (told.good) { this.liftedAtMs = nowMs; sound.play('swish'); } else { this.lumpAtMs = nowMs; sound.play('boo', { volume: 0.5 }); }
    } else if (told && told.good) { this.snip(told.kind as Side, nowMs, 5); sound.play('swish', { pitch: 1.5 }); }
    else if (told) { this.missedAtMs = nowMs; sound.play('thud', { volume: 0.5 }); }
    this.settle(stepMs);
  }

  private snip(side: Side, nowMs: number, count: number): void {
    this.snipAtMs = nowMs; this.snipSide = side;
    const [x, y] = SPOT[side];
    for (let i = 0; i < count; i++) this.locks.push({ x: x + i * 16 - 30, y: y + i * 9, vx: (side === 'left' ? -40 : side === 'right' ? 40 : (i - 2) * 95) + i * 9, vy: -90 + i * 22, turn: i });
    this.fx.dust(x, y, { count: 6 + count, speed: 170, size: 5, lifeMs: 500, color: this.client.hairColor });
  }

  settle(stepMs: number): void {
    const sec = stepMs / 1000;
    this.sway += stepMs;
    for (let i = this.locks.length - 1; i >= 0; i--) {
      const l = this.locks[i]!;
      l.vy += 640 * sec; l.x += l.vx * sec; l.y += l.vy * sec; l.turn += sec * 5;
      if (l.y > 985) {
        const side = l.x < 960 ? -1 : 1;
        this.pile.push({ x: 960 + side * (330 + ((this.pile.length * 67) % 380)), y: 1_000 + ((this.pile.length * 31) % 60), r: 20 + (this.pile.length % 4) * 5, turn: l.turn });
        this.locks.splice(i, 1);
      }
    }
    this.fx.update(sec);
  }

  pointerAction(x: number, y: number): MinigameAction { return Math.hypot(x - 960, y - 190) < 165 && this.rules.cues.current?.kind === 'turn' ? 'confirm' : y < 430 && Math.abs(x - 960) < 260 ? 'up' : x < 960 ? 'left' : 'right'; }

  draw(c: CanvasRenderingContext2D, view: SceneView): void {
    const now = view.elapsedMs;
    this.drawShop(c, this.sway);
    if (view.endingMs !== undefined) { this.drawEnding(c, view.endingMs); return; }
    const cue = this.rules.cues.current;
    const turning = cue?.kind === 'turn';
    const shift = Math.sin(this.sway / 900) * 7 + (turning ? 24 * ease((now - cue.atMs) / 140) : 0);

    // The mirror, and the face in it.
    box(c, 650, 0, 620, 410, 26, this.setup.palette.wallTrim);
    box(c, 676, 22, 568, 364, 16, '#c9dbe0');
    c.save();
    c.beginPath(); c.rect(676, 22, 568, 364); c.clip();
    for (let i = 0; i < 3; i++) stroke(c, [[720 + i * 190, 400], [860 + i * 190, 10]], 26, 'rgba(255,255,255,0.22)');
    const cross = now - this.lumpAtMs < 1_500;
    const worried = now - this.missedAtMs < 700;
    drawBust(c, { x: 960 - shift, y: 172, radius: 88, look: this.client, expression: cross ? 'angry' : worried ? 'worried' : turning ? 'happy' : 'neutral', blink: this.sway % 3_100 < 130 ? 1 : 0, lookAt: { x: turning ? 1 : cross ? 0 : Math.sin(this.sway / 1_300) * 0.25, y: 0 }, mouthOpen: turning ? 0.5 + Math.sin(this.sway / 70) * 0.4 : 0 });
    c.restore();

    // Chair, cape, neck, then the head itself.
    box(c, 690, 930, 540, 300, 60, shadeColor(this.setup.palette.accent, 0.62));
    c.fillStyle = this.setup.year < 1970 ? '#dfe6ea' : this.setup.year < 2000 ? '#7d3f63' : '#25292e';
    c.beginPath(); c.moveTo(560, 1_300); c.quadraticCurveTo(600, 930, 850, 868); c.lineTo(1_070, 868); c.quadraticCurveTo(1_320, 930, 1_360, 1_300); c.fill();
    box(c, 886 + shift * 0.4, 800, 148, 110, 40, this.client.skinShade);
    this.drawHead(c, 960 + shift);

    if (cue && !turning) this.drawLifted(c, cue.kind as Side, shift);
    this.drawHands(c, now);
    for (const l of this.locks) bend(c, l.x - Math.cos(l.turn) * 26, l.y - Math.sin(l.turn) * 26, l.x + 12, l.y + 12, l.x + Math.cos(l.turn) * 26, l.y + Math.sin(l.turn) * 26, 11, this.client.hairColor);
    this.fx.draw(c);
    if (cue) {
      const left = clamp01((cue.untilMs - now) / (cue.untilMs - cue.atMs));
      if (turning) { drawSpeechBubble(c, { x: 1_180, y: 90, text: '…', fontSize: 58 }); callOut(c, 960 - shift, 178, 150, left, this.setup.palette.warn, 'Enter', 690, 210); }
      else { const [x, y] = SPOT[cue.kind as Side]; callOut(c, x, y, 92, left, this.setup.palette.warn, cue.kind === 'left' ? '←' : cue.kind === 'right' ? '→' : '↑', cue.kind === 'left' ? x - 140 : x + 140, y - 26); }
    }
    help(c, view.helpAlpha, ['←', '↑', '→'], 'Cut the lock that is lifted');
  }

  private strand(c: CanvasRenderingContext2D, x: number, side: Side, i: number, length: number, width: number, wild: number): void {
    const [from, to] = ARC[side];
    const a = mix(from, to, (i + 0.5) / STRANDS);
    const sx = x + Math.cos(a) * HEAD.rx * 0.9; const sy = HEAD.y + Math.sin(a) * HEAD.ry * 0.9;
    const move = Math.sin(this.sway / 420 + i * 1.3) * wild;
    const droop = side === 'up' ? 0 : length * 0.55;
    bend(c, sx, sy, sx + Math.cos(a) * length * 0.7 + move, sy + Math.sin(a) * length * 0.7, sx + Math.cos(a) * length + move * 2, sy + Math.sin(a) * length + droop, width, i % 3 ? this.client.hairColor : shadeColor(this.client.hairColor, 1.35));
  }

  private drawHead(c: CanvasRenderingContext2D, x: number): void {
    const { year } = this.setup;
    const long = year >= 1980 && year < 1990 ? 128 : year < 1970 ? 74 : 92;
    for (const dx of [-1, 1]) oval(c, x + dx * (HEAD.rx - 4), HEAD.y + 34, 27, 48, this.client.skin);
    for (const side of SIDES) {
      const done = this.rules.hair[side];
      const planned = Math.max(1, this.rules.planned(side));
      for (let i = 0; i < STRANDS; i++) {
        const n = Math.floor((i / STRANDS) * planned);
        const state = done[n];
        const wild = this.rough[side][i]!;
        this.strand(c, x, side, i, state === 'neat' ? 16 : state === 'tuft' ? long * 1.15 : long * wild, state === 'neat' ? 15 : 12, state === 'neat' ? 1 : 7);
      }
    }
    // Short back and sides when it is a fade; otherwise one head of hair with a crown to it.
    oval(c, x, HEAD.y, HEAD.rx, HEAD.ry, this.client.hairColor);
    if (year >= 2010) { c.save(); c.beginPath(); c.ellipse(x, HEAD.y, HEAD.rx, HEAD.ry, 0, 0, Math.PI * 2); c.clip(); for (let i = 0; i < 6; i++) { c.fillStyle = this.client.skin; c.globalAlpha = 0.16; c.fillRect(x - 220, HEAD.y + 60 + i * 28, 440, 200); } c.restore(); c.globalAlpha = 1; }
    const shine = shadeColor(this.client.hairColor, 1.5);
    for (let i = -4; i <= 4; i++) bend(c, x + i * 8, HEAD.y - 96, x + i * 46, HEAD.y - 40, x + i * 38, HEAD.y + 130, 5, i % 2 ? shine : shadeColor(this.client.hairColor, 0.7));
    if (year < 1970) for (let r = 0; r < 4; r++) for (let i = -2; i <= 2; i++) { c.strokeStyle = shine; c.lineWidth = 7; c.beginPath(); c.arc(x + i * 66 + (r % 2) * 28 - 14, HEAD.y - 70 + r * 58, 27, 0.2, Math.PI - 0.2); c.stroke(); }
    for (let i = 0; i < this.rules.lumps; i++) { const lx = x - 90 + ((i * 97) % 200); const ly = HEAD.y - 30 + ((i * 61) % 150); oval(c, lx, ly, 36, 27, this.client.skinShade); oval(c, lx, ly, 29, 21, this.client.skin); }
  }

  private drawLifted(c: CanvasRenderingContext2D, side: Side, shift: number): void {
    const [x, y] = SPOT[side];
    const hx = 960 + shift + (side === 'left' ? -150 : side === 'right' ? 150 : 0); const hy = side === 'up' ? 450 : 580;
    for (let i = -7; i <= 7; i++) bend(c, hx + (side === 'up' ? i * 7 : 0), hy + (side === 'up' ? 0 : i * 7), (hx + x) / 2, (hy + y) / 2 - 26, x + (side === 'up' ? i * 5 : 0), y + (side === 'up' ? 0 : i * 5), 9, i % 2 ? this.client.hairColor : shadeColor(this.client.hairColor, 1.35));
    const dir = side === 'left' ? -1 : 1;
    // The comb that holds it up.
    c.save(); c.translate(x, y); c.rotate(side === 'up' ? 0 : dir * 1.35); box(c, -64, -40, 128, 20, 6, '#20242a'); for (let i = 0; i < 11; i++) c.fillRect(-60 + i * 11.4, -24, 5, 32); c.restore();
  }

  private drawHands(c: CanvasRenderingContext2D, now: number): void {
    const t = clamp01((now - this.snipAtMs) / 260);
    const lift = 1 - clamp01((now - this.liftedAtMs) / 620);
    const [tx, ty] = SPOT[this.snipSide];
    const reach = 1 - ease(t);
    const right = this.snipSide !== 'left';
    const homeX = right ? 1_490 : 430; const homeY = 800 + Math.sin(this.sway / 500) * 8 - lift * 380;
    const x = mix(homeX, tx + (right ? 62 : -62), reach); const y = mix(homeY, ty + 46, reach);
    const open = t < 1 ? Math.abs(Math.cos(t * Math.PI * 2)) * 0.5 : 0.24 + Math.sin(this.sway / 210) * 0.12;
    const way = right ? -1 : 1;
    c.save();
    c.translate(x, y);
    c.scale(way, 1);
    c.rotate(-0.5);
    if (this.tool === 'clippers' && this.snipSide !== 'up') { box(c, -60, -34, 160, 68, 24, '#23272c'); box(c, 92, -30, 26, 60, 4, '#c9d0d4'); for (let i = 0; i < 6; i++) { c.fillStyle = '#e8edef'; c.fillRect(116, -28 + i * 10 + (Math.floor(this.sway / 30) % 2) * 3, 16, 5); } }
    else for (const s of [-1, 1]) { c.save(); c.rotate(s * open * 0.5); stroke(c, [[0, 0], [150, s * 3]], 15, '#cfd6da'); stroke(c, [[8, -s * 3], [146, 0]], 4, '#f5f8f9'); c.strokeStyle = '#2b2f34'; c.lineWidth = 12; c.beginPath(); c.arc(-54, -s * 26, 27, 0, Math.PI * 2); c.stroke(); stroke(c, [[0, 0], [-30, -s * 14]], 12, '#2b2f34'); c.restore(); }
    c.restore();
    arm(c, right ? 1_860 : 60, 1_280, x - way * 46, y + 34, this.me.top, this.me.skin, 92);
    const other = right ? 1 : -1;
    arm(c, 960 - other * 900, 1_290, 960 - other * 400, 880 + Math.sin(this.sway / 700) * 10, this.me.top, this.me.skin, 92);
  }

  private drawShop(c: CanvasRenderingContext2D, now: number): void {
    const { palette, year } = this.setup;
    c.fillStyle = palette.wall; c.fillRect(-2_000, -2_000, 6_000, 6_000);
    if (year < 1970) for (let i = -3; i < 26; i++) { c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(i * 90, -2_000, 40, 2_900); }
    c.fillStyle = palette.wallTrim; c.fillRect(-2_000, 850, 6_000, 20);
    for (let row = 0; row < 3; row++) for (let i = -8; i < 30; i++) { c.fillStyle = (row + i) % 2 ? '#e8e2d4' : shadeColor(palette.wallDark, 0.8); c.fillRect(i * 90 - row * 30, 870 + row * 90, 90, 90); }
    // The street goes by outside.
    box(c, 60, 90, 440, 470, 10, palette.wallTrim); c.fillStyle = palette.skyBottom; c.fillRect(82, 112, 396, 426);
    c.save(); c.beginPath(); c.rect(82, 112, 396, 426); c.clip();
    c.fillStyle = palette.wallDark; c.fillRect(82, 260, 396, 190); for (let i = 0; i < 5; i++) { c.fillStyle = palette.windowLit; c.fillRect(100 + i * 78, 290, 40, 56); }
    c.fillStyle = palette.road; c.fillRect(82, 450, 396, 100);
    this.walkers.forEach((look, i) => { const t = (now / (7_000 + i * 1_900) + i * 0.37) % 1; drawPerson(c, { x: i % 2 ? 520 - t * 500 : 40 + t * 500, y: 532, scale: 240, facing: i % 2 ? -1 : 1, pose: 'walk', phase: (now / 700 + i * 0.3) % 1, time: now / 1000, look }); });
    c.restore();
    box(c, 1_440, 470, 440, 20, 6, palette.wallTrim);
    if (year < 1970) { stroke(c, [[1_640, 900], [1_640, 250]], 20, '#9aa3a8'); oval(c, 1_640, 260, 130, 122, '#d5dde0'); c.fillStyle = '#aeb8bd'; c.fillRect(1_510, 262, 260, 46); }
    else for (let i = 0; i < 7; i++) { const h = 70 + ((i * 37) % 60); box(c, 1_470 + i * 56, 470 - h, 38, h, 9, i % 3 ? palette.accent : i % 2 ? palette.accentAlt : '#eef0ea'); }
    this.pile.slice(-90).forEach((p) => bend(c, p.x - Math.cos(p.turn) * p.r, p.y, p.x, p.y - 16, p.x + Math.cos(p.turn) * p.r, p.y + 6, 12, this.client.hairColor));
  }

  private drawEnding(c: CanvasRenderingContext2D, t: number): void {
    const score = this.score();
    const good = score >= 0.65; const bad = score < 0.4;
    const spin = ease(t / 420);
    const hat = bad && t > 880;
    box(c, 650, 0, 620, 410, 26, this.setup.palette.wallTrim); box(c, 676, 22, 568, 364, 16, '#c9dbe0');
    c.save();
    c.translate(960, 0); c.scale(Math.max(0.06, Math.abs(Math.cos((1 - spin) * Math.PI))), 1); c.translate(-960, 0);
    box(c, 610, 640, 700, 700, 90, shadeColor(this.setup.palette.accent, 0.62));
    const look: PersonLook = hat ? { ...this.client, hairStyle: 'hat' } : this.client;
    if (!hat && !good) for (let i = 0; i < Math.min(40, this.rules.tufts * 3 + 3); i++) { const a = Math.PI + 0.35 + (((i * 11) % 40) / 40) * (Math.PI - 0.7); bend(c, 960 + Math.cos(a) * 170, 560 + Math.sin(a) * 190, 960 + Math.cos(a) * 250, 560 + Math.sin(a) * 240, 960 + Math.cos(a) * 290 + 20, 560 + Math.sin(a) * 270, 12, this.client.hairColor); }
    drawBust(c, { x: 960, y: 560, radius: 205, look, expression: good ? 'happy' : bad ? (t < 700 ? 'surprised' : 'sad') : 'neutral', tilt: good ? Math.sin(t / 260) * 0.09 : 0, lookAt: { x: bad ? 0 : Math.sin(t / 300) * 0.5, y: bad ? 0.4 : -0.3 }, mouthOpen: good ? 0.35 : 0 });
    c.restore();
    if (good && t > 480) { arm(c, 1_500, 1_250, 1_178, 520 + Math.sin(t / 120) * 24, this.client.top, this.client.skin, 100); this.fx.draw(c); }
  }
}
