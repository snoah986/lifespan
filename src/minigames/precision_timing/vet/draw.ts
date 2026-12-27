/** Vet: an animal on the table with a splinter in its paw, its owner behind, and a close look at the paw. Never any blood. */
import { Fx, drawBust, drawPerson, lookFor, shadeColor, type InputState, type PersonLook } from '../../kit';
import type { MinigameAction } from '../../types';
import { clamp01, ease, mix, type Desired, type Scene, type SceneSetup, type SceneView } from '../logic';
import { arm, bend, box, callOut, help, oval, stroke } from '../shapes';
import { VetRules } from './logic';

const TABLE = 760;
const LENS = { x: 1_610, y: 790, r: 170 } as const;
const COATS = { big_dog: ['#8a5a30', '#3a2c22', '#c9a063'], small_dog: ['#e6ddcb', '#9c6a3c', '#4a4038'], cat: ['#c98242', '#6d6a68', '#2c2a2c'] } as const;

interface Pose { readonly lean: number; readonly ears: number; readonly paw: number; readonly tail: number; readonly snap: number; readonly lick: number; readonly flip?: boolean; readonly low?: number }

export class VetScene implements Scene {
  readonly rules: VetRules;
  private readonly fx: Fx;
  private readonly me: PersonLook;
  private readonly owner: PersonLook;
  private readonly coat: string;
  private readonly size: number;
  private clock = 0;
  private lean = 0; private ears = 0; private paw = 0; private wag = 0;

  constructor(private readonly setup: SceneSetup) {
    this.rules = new VetRules(setup);
    const { rng, year } = setup;
    this.fx = new Fx({ seed: rng.int(1, 9_999), max: 120 });
    this.me = { ...lookFor(year, rng.int(1, 9_999), { age: 0.4, outfit: 'doctor', hairStyle: rng.next() < 0.5 ? 'bun' : 'short' }), top: '#eef1ef' };
    this.owner = lookFor(year, rng.int(1, 9_999), { age: 0.5, hairStyle: rng.next() < 0.5 ? 'long' : 'curly', outfit: rng.next() < 0.5 ? 'coat' : 'dress' });
    this.coat = COATS[this.rules.animal][Math.min(2, Math.floor(rng.next() * 3))]!;
    this.size = this.rules.animal === 'big_dog' ? 1.12 : this.rules.animal === 'small_dog' ? 0.82 : 0.86;
  }

  get warnings() { return this.rules.cues.warnings; }
  desired(): Desired { return this.rules.desired(); }
  score(): number { return this.rules.score(); }
  metrics(): Record<string, number> { const r = this.rules; return { splinter_out: Math.round(r.splinter * 100) / 100, soothed: r.done.ears, held_steady: Math.round(r.steady * 100) / 100, trust: Math.round(r.trust * 100) / 100 }; }
  incidents(): string[] { return this.score() < 0.35 ? ['spoiled_work'] : this.score() >= 0.85 ? ['clean_run'] : []; }

  step(input: InputState, stepMs: number, nowMs: number): void {
    const r = this.rules;
    const told = r.step(input, stepMs, nowMs);
    const { sound, palette } = this.setup;
    if (told === 'calm') { sound.play('pop'); this.fx.sparks(LENS.x, LENS.y, { count: 14, color: '#ffe9a8' }); }
    if (told === 'ears') { sound.play('swish', { volume: 0.7 }); this.fx.ring(this.headX(), 470, { size: 70, color: palette.good }); }
    if (told === 'snap') { sound.play('hit', { volume: 0.7 }); this.fx.dust(this.headX() + 90, 490, { count: 10, speed: 260, size: 9, color: '#f4eedf' }); }
    if (told === 'stray' || told === 'fumble') { sound.play('click'); this.fx.dust(this.headX(), 700, { count: 10, speed: 200, size: 7, color: this.coat }); }
    const near = 1 - Math.exp(-stepMs / 70);
    const cue = r.cues.current?.kind;
    this.lean = mix(this.lean, r.leaning * (r.pulling ? 1 : 0.7), near);
    this.ears = mix(this.ears, cue === 'ears' || nowMs - r.snappedAtMs < 500 ? 1 : 0, near);
    this.paw = mix(this.paw, cue === 'calm' || nowMs - r.tuggedAtMs < 380 ? 1 : 0.25, near);
    this.wag = mix(this.wag, cue === 'calm' ? 0 : r.trust, near * 0.5);
    this.settle(stepMs);
  }
  settle(stepMs: number): void { this.clock += stepMs; this.fx.update(stepMs / 1000); }

  private bodyX(): number { return 900 + this.rules.at * 210; }
  private headX(): number { return this.bodyX() + 205 * this.size + this.lean * 26; }
  pointerAction(x: number, y: number): MinigameAction {
    if (Math.hypot(x - LENS.x, y - LENS.y) < LENS.r) return 'confirm';
    if (this.rules.cues.current?.kind === 'ears' && Math.hypot(x - this.headX(), y - 470) < 170) return 'alt';
    return x < 960 ? 'left' : 'right';
  }

  draw(c: CanvasRenderingContext2D, view: SceneView): void {
    this.drawRoom(c);
    if (view.endingMs !== undefined) { this.drawEnding(c, view.endingMs); return; }
    const r = this.rules;
    const now = view.elapsedMs;
    const cue = r.cues.current;
    const snap = 1 - clamp01((now - r.snappedAtMs) / 340);
    drawBust(c, { x: 440, y: 505, radius: 98, look: this.owner, expression: snap > 0 ? 'afraid' : r.trust < 0.4 ? 'worried' : r.trust > 0.8 ? 'happy' : 'worried', blink: this.clock % 3_700 < 140 ? 1 : 0, lookAt: { x: 0.8, y: 0.45 }, tilt: Math.sin(this.clock / 800) * 0.05 });
    this.drawTable(c);
    // The hand that keeps it on the table goes behind the side it is pushing from.
    const x = this.bodyX();
    if (r.holding === 1) arm(c, 40, 1_260, x - 205 * this.size, 600, this.me.top, this.me.skin, 92);
    this.drawAnimal(c, x, TABLE, this.size, { lean: this.lean, ears: this.ears, paw: this.paw, tail: this.wag, snap, lick: 0 });
    if (r.holding === -1) arm(c, 1_330, 1_290, x + 190 * this.size, 640, this.me.top, this.me.skin, 92);
    if (r.holding === 0) arm(c, 40, 1_260, 420, 850 + Math.sin(this.clock / 500) * 8, this.me.top, this.me.skin, 92);
    const stroking = 1 - clamp01((now - r.strokedAtMs) / 620);
    if (stroking > 0) arm(c, 900, -120, this.headX() - 30 + Math.sin(now / 70) * 34, 392, this.me.top, this.me.skin, 86);
    this.drawLens(c, now, stroking > 0 || cue?.kind === 'ears');
    this.fx.draw(c);
    if (cue) {
      const left = clamp01((cue.untilMs - now) / (cue.untilMs - cue.atMs));
      if (cue.kind === 'calm') callOut(c, LENS.x, LENS.y, LENS.r + 14, left, this.setup.palette.good, 'Enter');
      else callOut(c, this.headX() + 8, 462, 138, left, this.setup.palette.bad, 'Shift');
    }
    help(c, view.helpAlpha, ['←', '→'], 'Hold it against the pull');
  }

  private drawRoom(c: CanvasRenderingContext2D): void {
    const { palette, year } = this.setup;
    c.fillStyle = palette.wall; c.fillRect(-2_000, -2_000, 6_000, 6_000);
    if (year < 1990) for (let y = 0; y < 5; y++) for (let x = -12; x < 32; x++) { c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x * 84 + 3, 500 + y * 84, 78, 78); }
    c.fillStyle = shadeColor(palette.wallDark, 0.7); c.fillRect(-2_000, 920, 6_000, 3_000);
    // A clock that ticks, a shelf, and what each decade kept on it.
    oval(c, 960, 150, 82, 82, palette.wallTrim); oval(c, 960, 150, 68, 68, '#f5f2e8');
    const s = Math.floor(this.clock / 1000);
    stroke(c, [[960, 150], [960 + Math.sin(s / 9.55) * 56, 150 - Math.cos(s / 9.55) * 56]], 4, palette.bad); stroke(c, [[960, 150], [990, 122]], 9, '#22242a'); stroke(c, [[960, 150], [952, 102]], 7, '#22242a');
    box(c, 1_300, 300, 500, 18, 5, palette.wallTrim);
    for (let i = 0; i < 8; i++) { const h = 56 + ((i * 41) % 66); box(c, 1_322 + i * 59, 300 - h, 42, h, year < 1970 ? 16 : 5, year < 1970 ? (i % 2 ? '#6b3f22' : '#8fb0a5') : i % 3 ? '#eef2f3' : palette.accent); }
    if (year >= 2000) { box(c, 1_330, 390, 260, 170, 10, '#15181c'); box(c, 1_342, 402, 236, 146, 4, '#0c3a3d'); let px = 1_346; let py = 475; for (let i = 1; i < 12; i++) { const nx = 1_346 + i * 20; const beat = (i + Math.floor(this.clock / 110)) % 6; const ny = 475 + (beat === 0 ? -52 : beat === 1 ? 30 : 0); stroke(c, [[px, py], [nx, ny]], 5, '#6ff0a0'); px = nx; py = ny; } }
    else { box(c, 1_340, 390, 200, 200, 8, '#f3ecd8'); this.drawAnimal(c, 1_430, 560, 0.3, { lean: 0, ears: 0, paw: 0, tail: 0.5, snap: 0, lick: 0 }, '#6f7f86'); }
  }

  private drawTable(c: CanvasRenderingContext2D): void {
    const metal = this.setup.year < 1960 ? '#b9a78a' : '#b8c2c7';
    stroke(c, [[330, TABLE + 20], [310, 1_150]], 32, shadeColor(metal, 0.6)); stroke(c, [[1_640, TABLE + 20], [1_660, 1_150]], 32, shadeColor(metal, 0.6));
    box(c, 210, TABLE, 1_560, 46, 14, metal); box(c, 210, TABLE, 1_560, 13, 6, shadeColor(metal, 1.2));
  }

  /** Side view, facing right. `y` is the ground under its feet. */
  private drawAnimal(c: CanvasRenderingContext2D, x: number, y: number, size: number, p: Pose, coatIn?: string): void {
    const coat = coatIn ?? this.coat;
    const dark = shadeColor(coat, 0.72); const light = shadeColor(coat, 1.3);
    const cat = this.rules.animal === 'cat';
    const now = this.clock;
    const breath = Math.sin(now / 330) * 4;
    c.save();
    c.translate(x, y); c.scale(p.flip ? -size : size, size); c.rotate((p.flip ? -1 : 1) * p.lean * 0.075); c.transform(1, 0, -p.lean * 0.12, 1, 0, 0);
    const low = p.low ?? 0;
    // Tail: high and quick when it likes you, down between the legs when it does not.
    const wag = Math.sin(now / (cat ? 420 : 95)) * p.tail * (cat ? 22 : 46);
    if (cat) bend(c, -176, -170, -300, -120 - p.tail * 60, -270 + wag, -190 - p.tail * 170, 24, dark);
    else bend(c, -176, -196, -260, -150 - p.tail * 110, -268 + wag, -90 - p.tail * 250, 34, dark);
    for (const [lx, front] of [[-128, false], [118, true]] as const) stroke(c, [[lx, -120], [lx + (front ? 8 : -14), -62], [lx + 6, -12]], cat ? 34 : 44, dark);
    oval(c, 0, -178 + low * 60, 196, (cat ? 82 : 96) + breath, coat); oval(c, 20, -124 + low * 60, 140, 40, light);
    stroke(c, [[-92, -120], [-108, -62], [-86, -12]], cat ? 38 : 48, coat); oval(c, -72, -12, 34, 17, coat);
    // The sore paw comes up when it is calm enough to give it.
    const up = p.paw;
    const px = 150 + up * 88; const py = -14 - up * 96;
    stroke(c, [[110, -140], [138 + up * 10, -72 - up * 20], [px, py]], cat ? 38 : 48, coat); oval(c, px + 14, py + 2, 36, 21, light);
    // Head.
    c.translate(196 + p.snap * 54, -302 + low * 70 + breath * 0.6 + p.ears * 12); c.rotate(p.ears * 0.13 + p.lick * Math.sin(now / 90) * 0.06);
    stroke(c, [[-74, 96], [-14, 20]], cat ? 74 : 96, coat);
    if (cat) {
      for (const s of [0, 1]) { c.fillStyle = s ? coat : dark; c.save(); c.translate(-34 + s * 62, -54); c.rotate(-p.ears * 1.15); c.beginPath(); c.moveTo(-26, 16); c.lineTo(0, -58); c.lineTo(28, 16); c.fill(); c.restore(); }
      oval(c, 0, 0, 84, 74, coat); oval(c, 42, 28, 40, 28, light);
      for (const s of [-1, 0, 1]) stroke(c, [[56, 26 + s * 7], [128, 22 + s * 18]], 3, '#f4f0e6');
      oval(c, 76, 14, 10, 7, '#c4707a');
    } else {
      oval(c, 0, 0, 86, 74, coat); oval(c, 78, 24, 58, 36, light); oval(c, 128, 6, 17, 14, '#1b1716');
      // Ears hang forward; frightened, they go flat back.
      c.save(); c.translate(-26, -40); c.rotate(p.ears * 1.25); oval(c, -10, 46, 30, 62, dark, 0.22); c.restore();
    }
    const calm = this.rules.trust;
    if (now % 2_900 < 130 && p.ears < 0.3) stroke(c, [[18, -14], [44, -14]], 6, '#1b1716');
    else { oval(c, 32, -14, 17, 18 + p.ears * 5, '#f8f5ec'); oval(c, 36 + p.ears * 5, -12, cat ? 5 : 11, 13, '#16120f'); oval(c, 40, -17, 4, 4, '#ffffff'); }
    stroke(c, [[8, -44 + (calm - 0.5) * -10], [50, -44 + (calm - 0.5) * 14 + p.ears * 12]], 8, dark);
    if (p.snap > 0.05) { c.fillStyle = '#5c1f22'; c.beginPath(); c.moveTo(58, 40); c.lineTo(136, 22); c.lineTo(122, 62); c.fill(); for (let i = 0; i < 4; i++) { c.fillStyle = '#fffdf4'; c.beginPath(); c.moveTo(74 + i * 15, 38 - i * 3); c.lineTo(80 + i * 15, 50 - i * 3); c.lineTo(86 + i * 15, 36 - i * 3); c.fill(); } }
    else if (!cat && (calm > 0.7 || p.lick)) { bend(c, 62, 48, 90, 64, 124, 42, 6, '#2a1a16'); oval(c, 96 + p.lick * 40, 66 - p.lick * 10, 15 + p.lick * 26, 24 - p.lick * 8, '#e0808a'); }
    else bend(c, 58, 46, 90, 46 + (calm - 0.45) * 40, 116, 42, 6, '#2a1a16');
    c.restore();
  }

  /** The paw close up. The splinter is what you came for, so it is always in view. */
  private drawLens(c: CanvasRenderingContext2D, now: number, away: boolean): void {
    const r = this.rules;
    const { x, y } = LENS;
    const tug = 1 - clamp01((now - r.tuggedAtMs) / 300);
    oval(c, x + 6, y + 10, LENS.r + 16, LENS.r + 16, 'rgba(0,0,0,0.28)'); oval(c, x, y, LENS.r + 14, LENS.r + 14, '#39414a'); oval(c, x, y, LENS.r, LENS.r, '#e9f0ee');
    c.save();
    c.beginPath(); c.arc(x, y, LENS.r, 0, Math.PI * 2); c.clip();
    const drift = (1 - this.paw) * 46 + this.lean * 22 + Math.sin(this.clock / 160) * 4;
    c.translate(x - 26 + drift, y + 20 + (1 - this.paw) * 34);
    oval(c, 0, 10, 122, 106, this.coat); oval(c, 0, 44, 60, 44, '#5b4240');
    for (const [px, py] of [[-72, -14], [-28, -54], [28, -54], [72, -14]] as const) oval(c, px, py, 24, 30, '#5b4240');
    if (r.splinter < 1) { const out = 26 + r.splinter * 76 + tug * 16; stroke(c, [[2, 38], [2 + out * 0.86, 38 - out * 0.74]], 13, '#c08a48'); stroke(c, [[2, 38], [2 + out * 0.86, 38 - out * 0.74]], 4, '#e8c48a'); }
    else { stroke(c, [[-16, 30], [18, 58]], 17, '#f1dcc0'); stroke(c, [[18, 30], [-16, 58]], 17, '#f1dcc0'); }
    const hand = away ? 210 : r.splinter >= 1 ? 170 : 0;
    const gx = 26 + r.splinter * 66 + tug * 34 + hand + (this.paw < 0.6 ? 60 : 0); const gy = 18 - r.splinter * 56 - tug * 26 - hand * 0.5;
    for (const s of [-1, 1]) stroke(c, [[gx, gy + s * 7], [gx + 130, gy - 96 + s * 24]], 10, '#8f9aa1');
    c.restore();
  }

  private drawEnding(c: CanvasRenderingContext2D, t: number): void {
    const score = this.score();
    const good = score >= 0.65; const bad = score < 0.4;
    if (bad) {
      const hide = ease(t / 420);
      this.drawAnimal(c, 880, 1_050, this.size * 0.92, { lean: 0, ears: 1, paw: 0, tail: 0, snap: 0, lick: 0, low: hide });
      drawPerson(c, { x: mix(120, 560, hide), y: 1_050, scale: 430, facing: 1, pose: hide < 1 ? 'walk' : 'duck', phase: t / 420, time: t / 1000, look: this.owner });
      this.drawTable(c);
      drawBust(c, { x: 1_480, y: 440, radius: 120, look: this.me, expression: 'tired', lookAt: { x: -0.8, y: 0.9 } });
      return;
    }
    drawBust(c, { x: 440, y: 505, radius: 98, look: this.owner, expression: good ? 'happy' : 'neutral', lookAt: { x: 0.8, y: 0.3 } });
    if (good) drawBust(c, { x: 1_340, y: 380, radius: 150, look: this.me, expression: 'happy', blink: t > 250 ? 1 : 0, facing: -1, tilt: 0.12 + Math.sin(t / 90) * 0.05, mouthOpen: 0.3 });
    else drawBust(c, { x: 1_480, y: 415, radius: 130, look: this.me, expression: 'thinking', facing: -1, lookAt: { x: 0.8, y: 0.2 } });
    this.drawTable(c);
    this.drawAnimal(c, good ? mix(820, 905, ease(t / 400)) : 900, TABLE, this.size * (good ? 1.12 : 1), { lean: good ? 0.5 : 0, ears: 0, paw: 0, tail: good ? 1 : 0.05, snap: 0, lick: good ? ease((t - 250) / 250) : 0, flip: !good && t > 380 });
    this.fx.draw(c);
  }
}
