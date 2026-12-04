/**
 * Order Juggling — canvas presentation.
 *
 * The class owns the canvas, the animation loop and the hit-test geometry, so `destroy()` frees all
 * of it. Input only arrives through `handleAction` / `handlePointer`; no DOM listeners live here.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveOrderSkin, type OrderSkin } from './skins';
import {
  MAX_STEP_MS,
  advanceOrder,
  buildResult,
  computeScore,
  metricsFrom,
  createOrderConfig,
  createOrderState,
  cycleStation,
  cycleTask,
  executeSelected,
  nextStep,
  selectedTask,
  summarize,
  walkOutSelected,
  type OrderState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Layout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  timerBar: Rect;
  cardRects: Rect[];
  stationRects: Rect[];
  hint: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; huge: number };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeLayout(width: number, height: number, maxActive: number): Layout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.03, 14, 40);
  const heading = clamp(h * 0.05, 18, 34);
  const body = clamp(h * 0.028, 12, 19);
  const small = clamp(h * 0.022, 10, 15);
  const tiny = clamp(h * 0.018, 9, 12);
  const huge = clamp(h * 0.08, 26, 56);

  const headerH = clamp(h * 0.12, 54, 96);
  const hintH = clamp(h * 0.05, 26, 42);
  const header: Rect = { x: margin, y: margin * 0.6, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 8, w: header.w, h: 6 };

  const contentTop = header.y + header.h + margin * 0.55;
  const contentBottom = h - hintH - margin;
  const contentH = Math.max(80, contentBottom - contentTop);

  const gap = clamp(w * 0.012, 8, 18);
  const cardW = Math.max(190, (w - margin * 2 - gap) * 0.56);
  const stationX = margin + cardW + gap;
  const stationW = Math.max(120, w - margin - stationX);

  const cardH = Math.min(112, Math.max(44, contentH / Math.max(1, maxActive) - gap * 0.5));
  const cardRects: Rect[] = [];
  for (let i = 0; i < maxActive; i++) {
    cardRects.push({ x: margin, y: contentTop + i * (cardH + gap * 0.5), w: cardW, h: cardH });
  }

  const stationH = (contentH - gap * 2) / 3;
  const stationRects: Rect[] = [];
  for (let i = 0; i < 3; i++) {
    stationRects.push({ x: stationX, y: contentTop + i * (stationH + gap), w: stationW, h: Math.max(30, stationH) });
  }

  const hint: Rect = { x: margin, y: h - hintH - margin * 0.35, w: w - margin * 2, h: hintH };
  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    cardRects,
    stationRects,
    hint,
    fonts: { tiny, small, body, heading, huge },
  };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

export class OrderJugglingGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: OrderSkin;
  private readonly state: OrderState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: Layout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private flash: Flash | null = null;
  private pointerX = -1;
  private pointerY = -1;
  private size = { width: 0, height: 0 };
  private shake = 0;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveOrderSkin(input);
    this.state = createOrderState(createOrderConfig(input), this.skin);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'order_juggling';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ${this.skin.hint}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeLayout(measured.width, measured.height, this.state.config.maxActive);
    this.applyCanvasSize();
    if (!this.ctx) this.showFailure();
  }

  /* --------------------------------------------------------------- lifecycle */

  start(): void {
    if (this.destroyed) return;
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    this.lastFrame = performance.now();
  }

  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    const measured =
      width !== undefined && height !== undefined && width > 0 && height > 0
        ? { width: Math.round(width), height: Math.round(height) }
        : this.measure();
    if (measured.width === this.size.width && measured.height === this.size.height) return;
    this.size = measured;
    this.layout = computeLayout(measured.width, measured.height, this.state.config.maxActive);
    this.applyCanvasSize();
  }

  /** Live read-only view for the shared debug harness. */
  debugSnapshot(): { score: number; metrics: Record<string, number> } {
    const summary = summarize(this.state);
    return { score: computeScore(summary), metrics: metricsFrom(summary) };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /* ------------------------------------------------------------------- input */

  /**
   * Controls: ↑/↓ choose an order, ←/→ choose a station, Enter/Space works the next step,
   * X/Shift sends the selected order away, P/Start pauses. Only presses act.
   */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || !pressed) return;
    if (action === 'pause') {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) {
      if (action === 'confirm' || action === 'back') this.paused = false;
      return;
    }
    if (this.state.finished) return;

    switch (action) {
      case 'up':
        cycleTask(this.state, -1);
        break;
      case 'down':
        cycleTask(this.state, 1);
        break;
      case 'left':
        cycleStation(this.state, -1);
        break;
      case 'right':
        cycleStation(this.state, 1);
        break;
      case 'confirm':
        this.work();
        break;
      case 'alt':
        if (walkOutSelected(this.state)) this.setFlash('Order sent away', this.skin.palette.dim);
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    this.pointerX = pointer.x;
    this.pointerY = pointer.y;
    if (pointer.kind !== 'down' || this.paused || this.state.finished) return;

    const cardIndex = this.layout.cardRects.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (cardIndex >= 0) {
      const task = this.state.tasks[cardIndex];
      if (task) {
        this.state.selectedTaskId = task.id;
        return;
      }
    }

    const stationIndex = this.layout.stationRects.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (stationIndex >= 0) {
      this.state.selectedStation = stationIndex;
      this.work();
    }
  }

  /* -------------------------------------------------------------- simulation */

  private measure(): { width: number; height: number } {
    const rect = this.host.getBoundingClientRect();
    const width = Math.round(rect.width) || this.host.clientWidth || 1280;
    const height = Math.round(rect.height) || this.host.clientHeight || 720;
    return { width: Math.max(360, width), height: Math.max(260, height) };
  }

  private applyCanvasSize(): void {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(this.size.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.size.height * dpr));
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private readonly tick = (now: number): void => {
    if (this.destroyed) return;
    const dt = clamp(now - this.lastFrame, 0, MAX_STEP_MS);
    this.lastFrame = now;

    if (!this.paused && !this.state.finished) {
      advanceOrder(this.state, dt, this.callbacks.rng);
      this.callbacks.onProgress?.(clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1));
      if (this.state.finished) this.finish();
    }
    if (this.flash) {
      this.flash.life -= dt;
      if (this.flash.life <= 0) this.flash = null;
    }
    this.shake = Math.max(0, this.shake - dt);
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private work(): void {
    const outcome = executeSelected(this.state);
    if (outcome.kind === 'served') {
      this.setFlash('SERVED — order cleared', this.skin.palette.good);
    } else if (outcome.kind === 'step') {
      this.setFlash(outcome.label ?? 'Step done', this.skin.palette.accentSoft);
    } else if (outcome.kind === 'wrong') {
      this.setFlash('WRONG STATION', this.skin.palette.bad);
      this.shake = 160;
    } else if (outcome.kind === 'blocked') {
      this.setFlash('Station still busy', this.skin.palette.warn);
    }
  }

  private setFlash(text: string, color: string): void {
    this.flash = { text, color, life: 1400 };
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    const summary = summarize(this.state);
    const result = buildResult(this.input, summary, this.skin, {
      autoResolved: false,
      durationMs: this.state.elapsedMs,
      score: computeScore(summary),
    });
    this.callbacks.onFinish(result);
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Order Juggling: this display could not give the canvas a 2D context.';
    message.style.color = this.skin.palette.text;
    message.style.background = this.skin.palette.panel;
    message.style.padding = '24px';
    message.style.fontFamily = 'Arial, sans-serif';
    this.host.appendChild(message);
  }

  /* ---------------------------------------------------------------- drawing */

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const { width: w, height: h } = this.layout;
    const p = this.skin.palette;

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, p.bg);
    bg.addColorStop(1, p.bgDeep);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    this.drawHeader(ctx);
    this.drawTasks(ctx);
    this.drawStations(ctx);
    this.drawHint(ctx);

    if (this.paused && !this.state.finished) {
      ctx.fillStyle = 'rgba(10,10,10,0.55)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, 'PAUSED', w / 2, h / 2 - 10, {
        font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
      this.text(ctx, 'Enter or Escape resumes the shift', w / 2, h / 2 + 18, {
        font: `${this.layout.fonts.body}px Arial, sans-serif`,
        color: p.dim,
        align: 'center',
      });
    }
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, timerBar, fonts } = this.layout;
    const remaining = Math.max(0, this.state.config.sessionSeconds - this.state.elapsedMs / 1000);

    this.text(ctx, this.skin.venue, header.x, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.ink,
    });
    if (this.flash) {
      ctx.globalAlpha = clamp(this.flash.life / 400, 0, 1);
      this.text(ctx, this.flash.text, header.x, header.y + fonts.heading + fonts.small + 6, {
        font: `700 ${fonts.body}px Arial, sans-serif`,
        color: this.flash.color,
        maxWidth: header.w * 0.7,
      });
      ctx.globalAlpha = 1;
    } else {
      this.text(ctx, `${this.skin.nounPlural.toUpperCase()} · ${this.state.tasks.length}/${this.state.config.maxActive} WAITING`, header.x, header.y + fonts.heading + fonts.small + 6, {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: p.dim,
      });
    }

    const served = this.state.stats.served;
    const lost = this.state.stats.lost;
    const score = computeScore(summarize(this.state));
    this.text(ctx, `${Math.round(score * 100)}%`, header.x + header.w, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });
    this.text(ctx, `SERVED ${served} · LOST ${lost}`, header.x + header.w, header.y + fonts.heading + fonts.small + 6, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.dim,
      align: 'right',
    });

    ctx.fillStyle = p.panel;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w, timerBar.h);
    const elapsed = clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1);
    ctx.fillStyle = remaining < 10 ? p.bad : p.accent;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w * elapsed, timerBar.h);
    this.text(ctx, `${Math.ceil(remaining)}s`, timerBar.x + timerBar.w, timerBar.y - 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
    });
  }

  private drawTasks(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const selected = selectedTask(this.state);

    this.layout.cardRects.forEach((rect, index) => {
      const task = this.state.tasks[index];
      const isSelected = task !== undefined && selected?.id === task.id;
      ctx.save();
      if (isSelected && this.shake > 0 && this.flash?.color === p.bad) {
        ctx.translate(Math.sin(this.shake * 0.4) * 4, 0);
      }
      ctx.fillStyle = task ? (isSelected ? p.panel : p.card) : p.cardAlt;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = isSelected ? p.accent : p.line;
      ctx.lineWidth = isSelected ? 3 : 1;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
      ctx.restore();

      if (!task) {
        this.text(ctx, '— free —', rect.x + 12, rect.y + rect.h / 2 + fonts.small * 0.35, {
          font: `${fonts.small}px Arial, sans-serif`,
          color: p.dim,
        });
        return;
      }

      const step = nextStep(task);
      const ratio = clamp(task.patienceMs / task.maxPatienceMs, 0, 1);
      const barH = Math.max(6, rect.h * 0.1);
      const barY = rect.y + rect.h - barH;

      this.text(ctx, task.title, rect.x + 12, rect.y + fonts.body + 6, {
        font: `700 ${fonts.body}px Arial, sans-serif`,
        color: p.text,
        maxWidth: rect.w - 118,
      });
      this.text(ctx, `${task.steps.length} steps · ${task.stepIndex}/${task.steps.length} done`, rect.x + rect.w - 12, rect.y + fonts.body + 6, {
        font: `${fonts.tiny}px "Courier New", monospace`,
        color: p.dim,
        align: 'right',
      });

      if (step) {
        const label = `${this.skin.stationLabels[step.station]} · ${step.label}`;
        this.text(ctx, label, rect.x + 12, rect.y + fonts.body + fonts.small + 12, {
          font: `700 ${fonts.small}px Arial, sans-serif`,
          color: p.accentSoft,
          maxWidth: rect.w - 24,
        });
      }

      ctx.fillStyle = p.cardAlt;
      ctx.fillRect(rect.x, barY, rect.w, barH);
      ctx.fillStyle = ratio > 0.5 ? p.good : ratio > 0.25 ? p.warn : p.bad;
      ctx.fillRect(rect.x, barY, rect.w * ratio, barH);
    });
  }

  private drawStations(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const task = selectedTask(this.state);
    const step = task ? nextStep(task) : null;

    this.layout.stationRects.forEach((rect, index) => {
      const label = this.skin.stationLabels[index] ?? `Station ${index + 1}`;
      const cooldown = this.state.stations[index] ?? 0;
      const ready = cooldown <= 0;
      const needed = step?.station === index;
      const isSelected = this.state.selectedStation === index;

      ctx.fillStyle = ready ? p.card : p.cardAlt;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = needed ? p.accentSoft : isSelected ? p.accent : p.line;
      ctx.lineWidth = needed || isSelected ? 3 : 1;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

      this.text(ctx, label, rect.x + 14, rect.y + fonts.body + 4, {
        font: `800 ${fonts.body}px "Arial Black", Arial, sans-serif`,
        color: p.text,
        maxWidth: rect.w - 28,
      });
      this.text(ctx, needed ? 'NEEDED' : ready ? 'READY' : `${(cooldown / 1000).toFixed(1)}s`, rect.x + 14, rect.y + fonts.body + fonts.small + 10, {
        font: `700 ${fonts.small}px "Courier New", monospace`,
        color: needed ? p.accentSoft : ready ? p.good : p.warn,
      });

      if (!ready) {
        const ratio = clamp(cooldown / Math.max(1, this.state.config.cooldownMs), 0, 1);
        ctx.fillStyle = p.warn;
        ctx.fillRect(rect.x, rect.y + rect.h - 6, rect.w * ratio, 6);
      }
    });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(hint.x, hint.y, hint.w, hint.h);
    this.text(
      ctx,
      '↑↓ order · ←→ station · Enter work · X send away · P pause',
      hint.x + 12,
      hint.y + hint.h / 2 + fonts.small * 0.35,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.text, maxWidth: hint.w - 24 },
    );
  }

  private text(
    ctx: CanvasRenderingContext2D,
    value: string,
    x: number,
    y: number,
    options: { font: string; color: string; align?: CanvasTextAlign; maxWidth?: number },
  ): void {
    ctx.save();
    ctx.font = options.font;
    ctx.fillStyle = options.color;
    ctx.textAlign = options.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    if (options.maxWidth !== undefined) {
      ctx.fillText(value, x, y, options.maxWidth);
    } else {
      ctx.fillText(value, x, y);
    }
    ctx.restore();
  }
}
