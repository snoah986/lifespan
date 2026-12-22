/**
 * Swipe Moment — canvas presentation and input. The chance is drawn as a diagram in a matchday programme: a printed
 * half-pitch, numbered discs, and the player's own pen line for the ball.
 *
 * Input arrives only through `handleAction` / `handlePointer`. "Back" leaves it to ability straight away.
 */
import type { MinigameAction, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import {
  AFTERMATH, CHARGE_TIME, END_WORDS, GOAL_HALF, PITCH, aimedPath, buildSwipeResult, createSwipe, instruction, metricsOf, scoreOf, stepSwipe, strike, succeeded,
  type Point, type SwipeState,
} from './logic';
import { resolveSwipeSkin, type SwipeSkin } from './skins';

export interface SwipeLayout { width: number; height: number; scale: number; pitch: { x: number; y: number; w: number; h: number }; goalY: number; font: { small: number; body: number; title: number } }

/** A stroke that began near the ball is slid on to it: the start moves, the end stays where the pen left it. */
export function fromBall(ball: Point, drawn: readonly Point[]): Point[] {
  const first = drawn[0];
  if (!first) return [];
  const n = Math.max(1, drawn.length - 1);
  return drawn.map((p, i) => ({ x: p.x + (ball.x - first.x) * (1 - i / n), y: p.y + (ball.y - first.y) * (1 - i / n) }));
}

/** Fits the half-pitch between a title strip and a caption strip at any size from a small window to 4K. */
export function computeSwipeLayout(width: number, height: number): SwipeLayout {
  const w = Math.max(320, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const body = Math.min(34, Math.max(14, h * 0.024));
  const top = body * 5.2;
  const bottom = body * 5.4;
  const behind = 2.6;
  const scale = Math.min((h - top - bottom) / (PITCH.depth + behind), (w - body * 2) / (PITCH.halfWidth * 2));
  const pw = PITCH.halfWidth * 2 * scale;
  const ph = (PITCH.depth + behind) * scale;
  const x = (w - pw) / 2;
  return { width: w, height: h, scale, pitch: { x, y: top, w: pw, h: ph }, goalY: top + behind * scale, font: { small: body * 0.86, body, title: body * 1.7 } };
}

export class SwipeMomentGame implements MinigameHandle {
  private readonly state: SwipeState;
  private readonly skin: SwipeSkin;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: SwipeLayout;
  private raf = 0;
  private last = 0;
  private elapsed = 0;
  private paused = false;
  private destroyed = false;
  private reported = false;
  private pointerDown = false;
  private keys = false;
  private stroke: { at: number; p: Point }[] = [];
  private lastDrawn: Point[] = [];

  constructor(private readonly host: HTMLElement, private readonly input: MinigameInput, private readonly callbacks: MinigameSessionCallbacks) {
    this.state = createSwipe(input, callbacks.rng);
    this.skin = resolveSwipeSkin(input);
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'swipe_moment';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${input.skin.label}. ${instruction(this.state)}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.layout = computeSwipeLayout(host.clientWidth, host.clientHeight);
    this.fit();
  }

  start(): void {
    this.last = performance.now();
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  }

  private readonly frame = (): void => {
    if (this.destroyed) return;
    const now = performance.now();
    const dt = Math.min(250, Math.max(0, now - this.last));
    this.last = now;
    if (!this.paused) {
      this.elapsed += dt;
      stepSwipe(this.state, dt / 1000);
      const s = this.state;
      this.callbacks.onProgress?.(s.phase === 'aim' ? 1 - s.left / s.limit : 1);
      if (s.phase === 'over' && s.t - (s.endAt ?? s.t) >= AFTERMATH) this.report();
    }
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  private report(): void {
    if (this.reported) return;
    this.reported = true;
    this.callbacks.onFinish(buildSwipeResult(this.state, this.input, this.elapsed));
  }

  handleAction(action: MinigameAction, pressed: boolean): void {
    const s = this.state;
    if (this.destroyed || this.reported) return;
    if (action === 'pause') {
      if (pressed) { if (this.paused) this.resume(); else this.pause(); }
      return;
    }
    if (action === 'back') {
      if (pressed) { this.reported = true; this.callbacks.onAbandon(this.elapsed); }
      return;
    }
    if (this.paused) return;
    if (s.phase === 'over') { if (pressed && action === 'confirm') this.report(); return; }
    if (s.phase !== 'aim') return;
    if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
      s.held[action] = pressed;
      this.keys = true;
    } else if ((action === 'tab_prev' || action === 'tab_next') && pressed) {
      s.bend = Math.max(-1, Math.min(1, s.bend + (action === 'tab_next' ? 0.25 : -0.25)));
      this.keys = true;
    } else if (action === 'confirm') {
      this.keys = true;
      if (pressed) s.charge ??= 0;
      else if (s.charge !== undefined) {
        const line = aimedPath(s);
        if (strike(s, line, s.charge / CHARGE_TIME, this.callbacks.rng)) this.lastDrawn = line;
        else s.charge = undefined;
      }
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    const s = this.state;
    if (this.destroyed || this.paused || this.reported) return;
    if (s.phase === 'over') { if (pointer.kind === 'down') this.report(); return; }
    if (s.phase !== 'aim') return;
    const p = this.toPitch(pointer);
    if (pointer.kind === 'down') {
      this.pointerDown = true;
      this.keys = false;
      this.stroke = [{ at: s.t, p }];
      s.drawing = [p];
    } else if (pointer.kind === 'move' && this.pointerDown) {
      const last = s.drawing.at(-1);
      if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 0.25) { s.drawing.push(p); this.stroke.push({ at: s.t, p }); }
    } else if (pointer.kind === 'up' && this.pointerDown) {
      this.pointerDown = false;
      s.drawing.push(p);
      const took = Math.max(0.05, s.t - this.stroke[0]!.at);
      let length = 0;
      for (let i = 1; i < s.drawing.length; i++) length += Math.hypot(s.drawing[i]!.x - s.drawing[i - 1]!.x, s.drawing[i]!.y - s.drawing[i - 1]!.y);
      // A slow careful line is a placed ball; a flick across the pitch in a fifth of a second is everything you have.
      const power = Math.min(1, Math.max(0.1, (length / took - 12) / 88));
      const drawn = fromBall(s.start, s.drawing);
      if (strike(s, drawn, power, this.callbacks.rng)) this.lastDrawn = drawn;
      else s.drawing = [];
    }
  }

  private toPitch(p: { x: number; y: number }): Point {
    return { x: (p.x - this.layout.width / 2) / this.layout.scale, y: (p.y - this.layout.goalY) / this.layout.scale };
  }

  debugSnapshot() {
    return { score: scoreOf(this.state), metrics: metricsOf(this.state), status: this.state.end ?? this.state.phase };
  }

  resize(width: number, height: number): void {
    this.layout = computeSwipeLayout(width, height);
    this.fit();
    this.draw();
  }
  private fit(): void {
    const dpr = Math.min(3, Math.max(1, globalThis.devicePixelRatio || 1));
    this.canvas.width = Math.round(this.layout.width * dpr);
    this.canvas.height = Math.round(this.layout.height * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  pause(): void { this.paused = true; }
  resume(): void { this.paused = false; this.last = performance.now(); }
  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  // -------------------------------------------------------------------------------------------------------------------

  private draw(): void {
    const c = this.ctx;
    if (!c || this.destroyed) return;
    const { layout: l, skin, state: s } = this;
    const px = (p: Point) => ({ x: l.width / 2 + p.x * l.scale, y: l.goalY + p.y * l.scale });
    c.fillStyle = skin.paper;
    c.fillRect(0, 0, l.width, l.height);

    // Title strip, as printed.
    const params = this.input.params as { club?: string; opponent?: string; home?: number; away?: number };
    c.fillStyle = skin.ink;
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.font = `700 ${l.font.title}px "Newsreader Variable", Georgia, serif`;
    c.fillText(this.input.skin.label, l.pitch.x, l.font.title * 1.55);
    c.font = `${l.font.body}px "Inter Variable", system-ui, sans-serif`;
    c.fillText(instruction(s), l.pitch.x, l.font.title * 1.55 + l.font.body * 1.45, l.pitch.w * 0.76);
    c.textAlign = 'right';
    if (params.club) c.fillText(`${params.club} ${params.home ?? 0}–${params.away ?? 0} ${params.opponent ?? ''}`, l.pitch.x + l.pitch.w, l.font.title * 1.4);
    c.fillText(`Chance ${s.ctx.chainIndex + 1} of ${s.ctx.chainLength}`, l.pitch.x + l.pitch.w, l.font.title * 1.55 + l.font.body * 1.45);

    this.drawPitch(c, px);

    const r = Math.max(6, l.scale * 0.62);
    const disc = (p: Point, fill: string, ring = false) => {
      const q = px(p);
      c.beginPath();
      c.arc(q.x, q.y, r, 0, Math.PI * 2);
      c.fillStyle = fill;
      c.fill();
      c.lineWidth = Math.max(1.5, r * 0.16);
      c.strokeStyle = ring ? skin.line : skin.ink;
      c.stroke();
    };

    // The pen line: what is being drawn now, or what was drawn.
    const pen = (path: readonly Point[], alpha: number, dash: number[]) => {
      if (path.length < 2) return;
      c.save();
      c.globalAlpha = alpha;
      c.strokeStyle = skin.accent;
      c.lineWidth = Math.max(3, l.scale * 0.22);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.setLineDash(dash);
      c.beginPath();
      path.forEach((p, i) => { const q = px(p); if (i === 0) c.moveTo(q.x, q.y); else c.lineTo(q.x, q.y); });
      c.stroke();
      c.restore();
    };
    for (const m of s.mates) {
      // Where the run is going, as the arrows in a programme diagram.
      if (s.phase === 'aim') {
        const a = px(m);
        const b = px({ x: m.x + m.vx * 1.5, y: m.y + m.vy * 1.5 });
        c.strokeStyle = skin.line;
        c.lineWidth = Math.max(2, l.scale * 0.12);
        c.setLineDash([6, 6]);
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        c.setLineDash([]);
      }
      disc(m, skin.us);
    }
    for (const d of s.defenders) disc(d, skin.them);
    if (s.keeper) disc(s.keeper, skin.keeper);

    if (s.phase === 'aim') {
      if (this.keys) {
        pen(aimedPath(s), 0.85, [10, 8]);
        const q = px(s.aim);
        c.strokeStyle = skin.ink;
        c.lineWidth = 2.5;
        c.beginPath();
        c.moveTo(q.x - r, q.y); c.lineTo(q.x + r, q.y); c.moveTo(q.x, q.y - r); c.lineTo(q.x, q.y + r);
        c.stroke();
        if (s.charge !== undefined) {
          const b = px(s.start);
          c.lineWidth = Math.max(4, r * 0.4);
          c.strokeStyle = skin.accent;
          c.beginPath();
          c.arc(b.x, b.y, r * 1.8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (s.charge / CHARGE_TIME));
          c.stroke();
        }
      } else pen(fromBall(s.start, s.drawing), 0.9, []);
    } else pen(this.lastDrawn, 0.35, [4, 9]);

    const ball = px(s.ball);
    c.beginPath();
    c.arc(ball.x, ball.y, Math.max(4, l.scale * 0.34), 0, Math.PI * 2);
    c.fillStyle = '#fffdf6';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = skin.ink;
    c.stroke();

    // Caption strip: the verdict, or how to do it.
    const y = l.pitch.y + l.pitch.h + l.font.body * 1.9;
    c.textAlign = 'center';
    c.fillStyle = skin.ink;
    if (s.end) {
      c.font = `700 ${l.font.title}px "Newsreader Variable", Georgia, serif`;
      c.fillStyle = succeeded(s) ? skin.accent : skin.ink;
      c.fillText(END_WORDS[s.end], l.width / 2, y + l.font.body * 0.6);
    } else {
      c.font = `${l.font.small}px "Inter Variable", system-ui, sans-serif`;
      c.fillText('Mouse or touch: draw from the ball and let go. A quick stroke is a harder kick.', l.width / 2, y);
      c.fillText('Pad or keys: move the cross, shoulder buttons or [ ] bend it, hold A or Enter and release.  B or Esc: leave it to ability.', l.width / 2, y + l.font.small * 1.5);
      if (this.paused) c.fillText('Paused', l.width / 2, y + l.font.small * 3);
    }
  }

  private drawPitch(c: CanvasRenderingContext2D, px: (p: Point) => Point): void {
    const { layout: l, skin } = this;
    const { x, w } = l.pitch;
    if (skin.crowd) {
      // Halftone crowd behind the goal.
      c.fillStyle = skin.ink;
      const gap = Math.max(5, l.scale * 0.42);
      let row = 0;
      for (let yy = l.pitch.y + gap / 2; yy < l.goalY - gap * 0.6; yy += gap, row++) {
        for (let xx = x + (row % 2 ? gap / 2 : gap); xx < x + w; xx += gap) {
          c.globalAlpha = 0.16 + (((xx * 7 + yy * 13) | 0) % 5) * 0.05;
          c.beginPath(); c.arc(xx, yy, gap * 0.26, 0, Math.PI * 2); c.fill();
        }
      }
      c.globalAlpha = 1;
    }
    const bands = 7;
    const bandH = (PITCH.depth * l.scale) / bands;
    for (let i = 0; i < bands; i++) {
      c.fillStyle = i % 2 ? skin.stripe : skin.grass;
      c.fillRect(x, l.goalY + i * bandH, w, bandH + 1);
    }
    c.strokeStyle = skin.line;
    c.lineWidth = Math.max(2, l.scale * 0.12);
    const box = (half: number, depth: number) => { const a = px({ x: -half, y: 0 }); c.strokeRect(a.x, a.y, half * 2 * l.scale, depth * l.scale); };
    c.save();
    c.beginPath();
    c.rect(x, l.goalY - 2, w, PITCH.depth * l.scale + 2);
    c.clip();
    box(PITCH.halfWidth + 1, PITCH.depth + 1);
    box(16.5, 16.5);
    box(9.16, 5.5);
    const spot = px({ x: 0, y: 11 });
    c.beginPath(); c.arc(spot.x, spot.y, 9.15 * l.scale, Math.PI * 0.205, Math.PI * 0.795); c.stroke();
    c.beginPath(); c.arc(spot.x, spot.y, Math.max(2, l.scale * 0.15), 0, Math.PI * 2); c.fillStyle = skin.line; c.fill();
    c.restore();
    // The goal, with a net.
    const g = px({ x: -GOAL_HALF, y: -1.7 });
    const gw = GOAL_HALF * 2 * l.scale;
    const gh = 1.7 * l.scale;
    c.fillStyle = skin.paper;
    c.fillRect(g.x, g.y, gw, gh);
    c.strokeStyle = skin.ink;
    c.globalAlpha = 0.35;
    c.lineWidth = 1;
    c.beginPath();
    for (let i = 1; i < 16; i++) { c.moveTo(g.x + (gw * i) / 16, g.y); c.lineTo(g.x + (gw * i) / 16, g.y + gh); }
    for (let i = 1; i < 4; i++) { c.moveTo(g.x, g.y + (gh * i) / 4); c.lineTo(g.x + gw, g.y + (gh * i) / 4); }
    c.stroke();
    c.globalAlpha = 1;
    c.lineWidth = Math.max(3, l.scale * 0.2);
    c.beginPath(); c.moveTo(g.x, l.goalY); c.lineTo(g.x, g.y); c.lineTo(g.x + gw, g.y); c.lineTo(g.x + gw, l.goalY); c.stroke();
  }
}
