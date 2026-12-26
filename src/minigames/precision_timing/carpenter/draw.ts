/** Carpenter: the board from above, the saw and the hands on it, and the chair at the end. */
import { Fx, drawPerson, lookFor, shadeColor, type InputState, type PersonLook } from '../../kit';
import type { MinigameAction } from '../../types';
import { clamp01, ease, mix, type Desired, type Scene, type SceneSetup, type SceneView } from '../logic';
import { arm, box, callOut, help, oval, stroke } from '../shapes';
import { CarpenterRules, FEED } from './logic';

const BLADE_X = 760;
const MIDDLE = 560;
const TOP = 250;
const BOTTOM = 880;

export class CarpenterScene implements Scene {
  readonly rules: CarpenterRules;
  private readonly fx: Fx;
  private readonly me: PersonLook;
  private readonly sitter: PersonLook;
  private readonly tool: 'hand' | 'jigsaw' | 'cordless';
  private readonly grain: readonly { y: number; phase: number; dark: boolean }[];
  private stroke = 0;
  private dustMs = 0;

  constructor(private readonly setup: SceneSetup) {
    this.rules = new CarpenterRules(setup);
    const { rng, year } = setup;
    this.fx = new Fx({ seed: rng.int(1, 9_999), max: 260 });
    this.me = lookFor(year, rng.int(1, 9_999), { age: 0.4 });
    this.sitter = lookFor(year, rng.int(1, 9_999), { age: 0.5 });
    this.tool = year < 1965 ? 'hand' : year < 2000 ? 'jigsaw' : 'cordless';
    this.grain = Array.from({ length: 17 }, (_, i) => ({ y: TOP + 22 + i * 36 + rng.next() * 12, phase: rng.next() * 6, dark: rng.next() < 0.4 }));
  }

  get warnings() { return this.rules.cues.warnings; }
  desired(): Desired { return this.rules.desired(); }
  score(): number { return this.rules.score(); }
  metrics(): Record<string, number> {
    const r = this.rules;
    return { on_the_line: Math.round(r.onLine * 100) / 100, knots: r.knots.length, knots_eased: r.cues.counts.right, splits: r.cues.counts.wrong + r.cues.counts.missed };
  }
  incidents(): string[] { return this.score() < 0.35 ? ['spoiled_work'] : this.score() >= 0.85 ? ['clean_run'] : []; }

  step(input: InputState, stepMs: number, nowMs: number): void {
    const told = this.rules.step(input, stepMs, nowMs);
    const y = this.sawY();
    const eased = nowMs - this.rules.easedAtMs < 450;
    this.stroke += stepMs * (eased ? 0.006 : 0.017);
    this.dustMs += stepMs;
    if (this.dustMs > 45) {
      this.dustMs = 0;
      this.fx.dust(BLADE_X + 6, y, { count: 2, angle: Math.PI + this.rules.steering * 0.7, spread: 0.8, speed: 190, size: 7, lifeMs: 700, colors: ['#e9cf9c', '#d8b67a', '#f3e2bd'] });
    }
    if (told === 'eased') { this.setup.sound.play('swish'); this.fx.ring(BLADE_X + 90, y, { size: 60, color: this.setup.palette.good }); }
    if (told === 'jumped') { this.setup.sound.play('thud'); this.fx.sparks(BLADE_X, y, { count: 16, color: '#f0d9a6' }); }
    if (told === 'stray') { this.setup.sound.play('click'); this.fx.dust(BLADE_X, y, { count: 12, speed: 260, size: 10, color: '#c79f63' }); }
    this.fx.update(stepMs / 1000);
  }
  settle(stepMs: number): void { this.fx.update(stepMs / 1000); }

  private sawY(): number { return MIDDLE + this.rules.line(this.rules.at) + this.rules.off; }
  pointerAction(x: number, y: number): MinigameAction {
    const knot = this.rules.cues.current ? this.rules.knots.find((k) => k.state === 'ahead') : undefined;
    if (knot) { const kx = BLADE_X + knot.at - this.rules.at; if (Math.hypot(x - kx, y - MIDDLE - this.rules.line(knot.at)) < 110) return 'confirm'; }
    return y < this.sawY() ? 'up' : 'down';
  }

  draw(c: CanvasRenderingContext2D, view: SceneView): void {
    if (view.endingMs !== undefined) { this.drawChair(c, view.endingMs); return; }
    const { palette, year } = this.setup;
    const r = this.rules;
    const wood = year < 1965 ? '#c98f4e' : year < 2000 ? '#d8a662' : '#e2c08a';
    // The bench underneath, and what lives on it.
    c.fillStyle = shadeColor(palette.wallDark, 0.62);
    c.fillRect(-2_000, -2_000, 6_000, 6_000);
    for (let i = -4; i < 14; i++) { c.fillStyle = i % 2 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.03)'; c.fillRect(-2_000, i * 120 - 40, 6_000, 112); }
    this.drawMug(c, view.elapsedMs);
    stroke(c, [[1_390, 975], [1_640, 1_010]], 17, '#d8a02e'); stroke(c, [[1_640, 1_010], [1_672, 1_014]], 9, '#2a2018');
    box(c, 1_060, 40, 330, 26, 4, '#8d9296'); box(c, 1_060, 40, 26, 150, 4, '#8d9296');

    // The board slides under the blade.
    const sx = (at: number): number => BLADE_X + at - r.at;
    const endAt = (this.setup.durationMs / 1000) * FEED;
    const left = Math.max(-2_000, sx(-40)); const right = Math.min(4_000, sx(endAt + 20));
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(left + 10, TOP + 20, right - left, BOTTOM - TOP);
    c.fillStyle = wood; c.fillRect(left, TOP, right - left, BOTTOM - TOP);
    c.save();
    c.beginPath(); c.rect(left, TOP, right - left, BOTTOM - TOP); c.clip();
    for (const g of this.grain) {
      c.strokeStyle = g.dark ? 'rgba(110,66,28,0.42)' : 'rgba(130,84,40,0.22)'; c.lineWidth = g.dark ? 4 : 3;
      c.beginPath();
      for (let x = -40; x <= 1_980; x += 60) { const at = r.at + x - BLADE_X; const y = g.y + Math.sin(at / 260 + g.phase) * 12 + Math.sin(at / 90 + g.phase * 2) * 3; if (x === -40) c.moveTo(x, y); else c.lineTo(x, y); }
      c.stroke();
    }
    for (const k of r.knots) {
      const x = sx(k.at);
      if (x < -260 || x > 2_200) continue;
      const y = MIDDLE + r.line(k.at);
      for (let i = 4; i > 0; i--) oval(c, x, y, k.size * (0.3 + i * 0.28), k.size * (0.2 + i * 0.2), i % 2 ? '#6d4220' : '#8a5a2e');
      if (k.state === 'split') stroke(c, [[x, y], [x + 34, y + k.crack * 40], [x + 20, y + k.crack * 86], [x + 62, y + k.crack * 150], [x + 48, y + k.crack * 210]], 9, '#3a2210');
    }
    // The pencil line, and the real cut behind the blade.
    c.setLineDash([26, 12]);
    c.strokeStyle = '#33302c'; c.lineWidth = 5;
    c.beginPath();
    for (let x = Math.max(0, left); x <= Math.min(1_960, right); x += 20) { const y = MIDDLE + r.line(r.at + x - BLADE_X); if (x === Math.max(0, left)) c.moveTo(x, y); else c.lineTo(x, y); }
    c.stroke();
    c.setLineDash([]);
    c.strokeStyle = '#1f150c'; c.lineWidth = 12;
    c.beginPath();
    let first = true;
    for (const p of r.cut) { const x = sx(p.at); if (x < -60) continue; if (first) c.moveTo(x, MIDDLE + p.y); else c.lineTo(x, MIDDLE + p.y); first = false; }
    c.lineTo(BLADE_X, this.sawY());
    c.stroke();
    c.restore();

    this.drawSaw(c, view.elapsedMs);
    this.fx.draw(c);
    const cue = r.cues.current;
    const knot = cue && r.knots.find((k) => k.state === 'ahead');
    if (cue && knot) callOut(c, sx(knot.at), MIDDLE + r.line(knot.at), 72, clamp01((cue.untilMs - view.elapsedMs) / (cue.untilMs - cue.atMs)), palette.warn, 'Enter');
    help(c, view.helpAlpha, ['↑', '↓'], 'Keep the saw on the pencil line');
  }

  private drawMug(c: CanvasRenderingContext2D, now: number): void {
    oval(c, 250, 150, 74, 74, 'rgba(0,0,0,0.25)'); oval(c, 244, 142, 70, 70, this.setup.palette.accent); oval(c, 244, 142, 56, 56, '#5a3418');
    c.strokeStyle = this.setup.palette.accent; c.lineWidth = 16; c.beginPath(); c.arc(318, 142, 30, -1.2, 1.2); c.stroke();
    for (let i = 0; i < 3; i++) { const t = (now / 1_600 + i / 3) % 1; c.strokeStyle = `rgba(255,255,255,${(0.3 * (1 - t)).toFixed(3)})`; c.lineWidth = 7; c.beginPath(); c.arc(224 + i * 20 + Math.sin(now / 300 + i) * 8, 130 - t * 70, 12 + t * 14, 0, 4); c.stroke(); }
  }

  private drawSaw(c: CanvasRenderingContext2D, now: number): void {
    const r = this.rules;
    const y = this.sawY();
    const jump = now - r.jumpedAtMs < 260 ? Math.sin(now / 14) * 14 : 0;
    const slope = Math.atan2(r.line(r.at + 40) - r.line(r.at - 40), 80) + r.steering * 0.09;
    const sleeve = this.me.top;
    const push = Math.sin(this.stroke);
    if (this.tool === 'hand') {
      const slide = push * 62;
      // The blade seen from above: a long thin back, with the teeth in the cut.
      c.save(); c.translate(BLADE_X + jump * 0.4, y + jump); c.rotate(slope * 0.6);
      box(c, -330 + slide, -9, 470, 18, 7, '#c3c9cc'); box(c, -330 + slide, -9, 470, 6, 3, '#eef1f2');
      box(c, -452 + slide, -44, 150, 88, 30, '#7c4522'); box(c, -418 + slide, -18, 78, 36, 16, '#4d2912');
      c.restore();
      const turn = slope * 0.6; const back = -372 + slide;
      arm(c, 60, 1_260, BLADE_X + Math.cos(turn) * back, y + Math.sin(turn) * back + 12, sleeve, this.me.skin, 96);
    } else {
      const buzz = push * 3;
      const body = this.tool === 'jigsaw' ? '#2f6f73' : this.setup.palette.accent;
      if (this.tool === 'jigsaw') { c.strokeStyle = '#17181a'; c.lineWidth = 15; c.beginPath(); c.moveTo(-100, 330); c.bezierCurveTo(140, 180, 260, y + 160, 440, y + 8); c.stroke(); }
      c.save(); c.translate(BLADE_X + jump * 0.4, y + jump + buzz); c.rotate(slope * 0.7);
      box(c, -250, -66, 290, 132, 14, '#a9b0b4');
      box(c, -330, -48, 300, 96, 34, body); box(c, -300, -22, 180, 44, 20, shadeColor(body, 0.62));
      if (this.tool === 'cordless') { box(c, -404, -58, 100, 116, 14, '#22262b'); box(c, -388, -10, 26, 20, 6, '#6ee08d'); }
      box(c, -14, -7, 34, 14, 3, '#e8edef');
      c.restore();
      arm(c, 60, 1_260, 540, y + 24 + buzz, sleeve, this.me.skin, 96);
    }
    // The other hand holds the work flat, well clear of the blade.
    arm(c, 1_060, 1_300, 1_000, 806 + Math.sin(now / 420) * 4, sleeve, this.me.skin, 96);
  }

  private drawChair(c: CanvasRenderingContext2D, t: number): void {
    const { palette } = this.setup;
    const score = this.score();
    const good = score >= 0.65; const bad = score < 0.4;
    c.fillStyle = palette.wall; c.fillRect(-2_000, -2_000, 6_000, 2_820);
    c.fillStyle = shadeColor(palette.wallDark, 0.7); c.fillRect(-2_000, 820, 6_000, 3_000);
    box(c, 230, 150, 360, 420, 8, palette.wallTrim); box(c, 254, 174, 312, 372, 4, palette.skyBottom);
    stroke(c, [[410, 174], [410, 546]], 12, palette.wallTrim); stroke(c, [[254, 360], [566, 360]], 12, palette.wallTrim);

    const sat = ease((t - 380) / 420);
    const fell = bad ? ease((t - 820) / 330) : 0;
    const wobble = !good && !bad ? Math.sin(t / 90) * 0.025 * sat : 0;
    const old = '#7a4a24'; const mine = this.setup.year < 1965 ? '#c98f4e' : '#d8a662';
    c.save();
    c.translate(790, 850); c.rotate(-fell * 0.34 + wobble); c.translate(-790, -850);
    // Three old legs and ours. The new one drops into its place.
    stroke(c, [[1_100, 640], [1_124, 850]], 30, old); stroke(c, [[870, 620], [850, 805]], 24, shadeColor(old, 0.8)); stroke(c, [[1_060, 620], [1_074, 805]], 24, shadeColor(old, 0.8));
    stroke(c, [[1_096, 630], [1_132, 300]], 28, old); stroke(c, [[1_050, 612], [1_076, 290]], 22, shadeColor(old, 0.8));
    for (let i = 0; i < 3; i++) stroke(c, [[1_058 + i * 7, 530 - i * 88], [1_108 + i * 10, 540 - i * 88]], 22, old);
    box(c, 790, 622, 350, 40, 14, old);
    const drop = (1 - ease(t / 320)) * -170;
    const gap = good ? 0 : bad ? 40 : 20;
    c.save(); c.translate(822 - (1 - ease(t / 320)) * 160, 658 + drop + gap); c.rotate(bad ? 0.2 : good ? 0 : 0.05);
    stroke(c, [[0, 14], [-24, 190 - gap]], 32, mine); c.restore();
    c.restore();

    const from = 420;
    const x = mix(from, 1_010, sat) - fell * 230;
    if (sat < 1) drawPerson(c, { x, y: 850, scale: 610, facing: 1, pose: 'walk', phase: t / 420, time: t / 1000, look: this.sitter });
    else if (fell < 0.45) drawPerson(c, { x, y: 850, scale: 610, facing: -1, pose: 'sit', time: t / 1000, look: this.sitter });
    else drawPerson(c, { x: x + 90, y: 860, scale: 610, facing: -1, pose: 'fall', phase: fell, time: t / 1000, look: this.sitter });
    this.fx.draw(c);
  }
}
