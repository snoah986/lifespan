/**
 * Training Circuit — canvas presentation.
 *
 * The class owns the canvas, the animation loop and the button hit-test geometry, so `destroy()`
 * frees all of it. Input only arrives through `handleAction` / `handlePointer`; no DOM listeners
 * live here.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveTrainingSkin, type TrainingSkin } from './skins';
import {
  MAX_STEP_MS,
  TRAINING_ACTIONS,
  advanceTraining,
  buildResult,
  computeScore,
  createTrainingConfig,
  createTrainingState,
  cycleAction,
  formAverageOf,
  metricsFrom,
  performSelected,
  selectedActionId,
  summarize,
  type TrainingState,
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
  meters: Rect;
  stage: Rect;
  buttons: Rect[];
  hint: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; big: number };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeLayout(width: number, height: number): Layout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.03, 14, 48);
  const heading = clamp(h * 0.055, 18, 40);
  const body = clamp(h * 0.03, 12, 24);
  const small = clamp(h * 0.022, 10, 16);
  const tiny = clamp(h * 0.018, 9, 13);
  const big = clamp(h * 0.085, 24, 60);

  const headerH = clamp(h * 0.16, 70, 150);
  const hintH = clamp(h * 0.055, 28, 48);

  const header: Rect = { x: margin, y: margin * 0.5, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 8, w: header.w, h: 6 };

  const contentTop = header.y + header.h + margin * 0.5;
  const contentBottom = h - hintH - margin * 0.8;
  const contentH = Math.max(120, contentBottom - contentTop);
  const gap = clamp(w * 0.014, 8, 20);

  const metersH = contentH * 0.4;
  const meters: Rect = { x: margin, y: contentTop, w: w - margin * 2, h: metersH };

  const stageY = contentTop + metersH + gap;
  const stageH = contentH * 0.2;
  const stage: Rect = { x: margin, y: stageY, w: w - margin * 2, h: stageH };

  const btnY = stageY + stageH + gap;
  const btnH = Math.max(50, contentBottom - btnY);
  const btnW = Math.max(72, (w - margin * 2 - gap * 2) / 3);
  const buttons: Rect[] = [];
  for (let i = 0; i < 3; i++) {
    buttons.push({ x: margin + i * (btnW + gap), y: btnY, w: btnW, h: btnH });
  }

  const hint: Rect = { x: margin, y: h - hintH - margin * 0.35, w: w - margin * 2, h: hintH };
  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    meters,
    stage,
    buttons,
    hint,
    fonts: { tiny, small, body, heading, big },
  };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

const ACTION_TITLES = ['PUSH', 'FORM', 'REST'] as const;
const ACTION_CAPTIONS = [
  'More work · costs energy and form',
  'Rebuild form · light work',
  'Recover energy · no work',
] as const;

export class TrainingCircuitGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: TrainingSkin;
  private readonly state: TrainingState;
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
    this.skin = resolveTrainingSkin(input);
    this.state = createTrainingState(createTrainingConfig(input), this.skin);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'training_circuit';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ${this.skin.hint}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeLayout(measured.width, measured.height);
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
    this.layout = computeLayout(measured.width, measured.height);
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
   * Controls: ←/→ choose Push, Form or Rest, Enter/Space does it, P/Start pauses.
   * Only presses act.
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
      case 'left':
      case 'tab_prev':
        cycleAction(this.state, -1);
        break;
      case 'right':
      case 'tab_next':
        cycleAction(this.state, 1);
        break;
      case 'confirm':
        this.perform();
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

    const index = this.layout.buttons.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (index >= 0) {
      this.state.selectedAction = index;
      this.perform();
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
      advanceTraining(this.state, dt);
      this.callbacks.onProgress?.(
        clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1),
      );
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

  private perform(): void {
    const outcome = performSelected(this.state, this.callbacks.rng);
    const p = this.skin.palette;
    if (outcome.kind === 'blocked') {
      this.setFlash(outcome.message, p.warn);
    } else if (outcome.injured) {
      this.setFlash('TWINGE — form was too low', p.bad);
      this.shake = 220;
    } else if (outcome.wallHit) {
      this.setFlash('Empty tank — weak rep', p.warn);
      this.shake = 120;
    } else if (outcome.kind === 'push') {
      this.setFlash(outcome.message, p.accentSoft);
    } else if (outcome.kind === 'form') {
      this.setFlash(outcome.message, p.good);
    } else if (outcome.kind === 'rest') {
      this.setFlash(outcome.message, p.accentSoft);
    }
  }

  private setFlash(text: string, color: string, life = 1100): void {
    this.flash = { text, color, life };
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
    message.textContent = 'Training Circuit: this display could not give the canvas a 2D context.';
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
    this.drawMeters(ctx);
    this.drawStage(ctx);
    this.drawButtons(ctx);
    this.drawHint(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(10,10,10,0.62)';
      ctx.fillRect(0, 0, w, h);
      const summary = summarize(this.state);
      const score = computeScore(summary);
      this.text(ctx, 'SESSION COMPLETE', w / 2, h / 2 - this.layout.fonts.heading * 0.5, {
        font: `800 ${this.layout.fonts.heading}px "Arial Black", Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
      this.text(
        ctx,
        `${Math.round(score * 100)}% · work ${Math.round(clamp(this.state.progress / this.state.config.progressGoal, 0, 1) * 100)}% · form ${Math.round(formAverageOf(summary) * 100)}%`,
        w / 2,
        h / 2 + this.layout.fonts.body,
        { font: `${this.layout.fonts.body}px Arial, sans-serif`, color: p.accentSoft, align: 'center' },
      );
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(10,10,10,0.55)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, 'PAUSED', w / 2, h / 2 - 10, {
        font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
      this.text(ctx, 'Enter or Escape resumes the session', w / 2, h / 2 + 18, {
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
      color: p.text,
    });

    const lines = this.wrapLines(ctx, this.skin.hint, header.w * 0.66, `${fonts.body}px Arial, sans-serif`);
    lines.slice(0, 2).forEach((line, index) => {
      this.text(ctx, line, header.x, header.y + fonts.heading + fonts.small + 4 + index * (fonts.body + 4), {
        font: `${fonts.body}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: header.w * 0.66,
      });
    });

    const summary = summarize(this.state);
    const score = computeScore(summary);
    this.text(ctx, `${Math.round(score * 100)}%`, header.x + header.w, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });
    this.text(
      ctx,
      `PUSH ${this.state.stats.pushes} · FORM ${this.state.stats.forms} · REST ${this.state.stats.rests}`,
      header.x + header.w,
      header.y + fonts.heading + fonts.small + 4,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.dim, align: 'right' },
    );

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

  private drawMeters(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { meters, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(meters.x, meters.y, meters.w, meters.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(meters.x + 0.5, meters.y + 0.5, meters.w - 1, meters.h - 1);

    const work = clamp(this.state.progress / Math.max(0.0001, this.state.config.progressGoal), 0, 1);
    const form = clamp(this.state.form, 0, 1);
    const energy = clamp(this.state.energy, 0, 1);

    const rows: Array<{ label: string; value: number; color: string; note: string }> = [
      { label: 'Work done', value: work, color: p.accent, note: 'full circuit' },
      { label: 'Form', value: form, color: form > 0.5 ? p.good : form > 0.25 ? p.warn : p.bad, note: 'push only when high' },
      { label: 'Energy', value: energy, color: energy > 0.35 ? p.accentSoft : energy > 0.15 ? p.warn : p.bad, note: 'rest to refill' },
    ];

    const pad = clamp(meters.h * 0.07, 8, 16);
    const rowH = (meters.h - pad * 2) / rows.length;
    rows.forEach((row, index) => {
      const top = meters.y + pad + index * rowH;
      const barH = Math.max(8, rowH * 0.28);
      const barY = top + rowH * 0.5;

      this.text(ctx, row.label, meters.x + 16, top + fonts.small, {
        font: `800 ${fonts.small}px Arial, sans-serif`,
        color: p.text,
      });
      this.text(ctx, row.note, meters.x + 16 + fonts.small * 7.5, top + fonts.small, {
        font: `${fonts.tiny}px Arial, sans-serif`,
        color: p.dim,
      });
      this.text(ctx, `${Math.round(row.value * 100)}%`, meters.x + meters.w - 16, top + fonts.small, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: row.color,
        align: 'right',
      });

      ctx.fillStyle = p.cardAlt;
      ctx.fillRect(meters.x + 16, barY, meters.w - 32, barH);
      ctx.fillStyle = row.color;
      ctx.fillRect(meters.x + 16, barY, (meters.w - 32) * row.value, barH);
    });
  }

  private drawStage(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { stage, fonts } = this.layout;
    ctx.fillStyle = p.card;
    ctx.fillRect(stage.x, stage.y, stage.w, stage.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(stage.x + 0.5, stage.y + 0.5, stage.w - 1, stage.h - 1);

    const busy = this.state.beatRemainingMs > 0;
    const centerY = stage.y + stage.h * 0.46;
    ctx.save();
    if (this.shake > 0) ctx.translate(Math.sin(this.shake * 0.4) * 4, 0);
    this.text(ctx, this.state.currentExercise, stage.x + stage.w / 2, centerY, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      align: 'center',
      maxWidth: stage.w - 32,
    });
    ctx.restore();

    const message = this.flash?.text ?? this.state.lastMessage ?? 'Choose Push, Form or Rest.';
    const messageColor = this.flash?.color ?? p.dim;
    this.text(ctx, message, stage.x + stage.w / 2, stage.y + stage.h * 0.78, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: messageColor,
      align: 'center',
      maxWidth: stage.w - 32,
    });
    this.text(
      ctx,
      busy ? `next rep in ${(this.state.beatRemainingMs / 1000).toFixed(1)}s` : 'READY',
      stage.x + stage.w - 14,
      stage.y + fonts.small + 6,
      {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: busy ? p.warn : p.good,
        align: 'right',
      },
    );
  }

  private drawButtons(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const busy = this.state.beatRemainingMs > 0;
    const selected = selectedActionId(this.state);

    this.layout.buttons.forEach((rect, index) => {
      const title = ACTION_TITLES[index] ?? `ACTION ${index + 1}`;
      const caption = ACTION_CAPTIONS[index] ?? '';
      const id = TRAINING_ACTIONS[index];
      const isSelected = id === selected;

      ctx.save();
      if (busy) ctx.globalAlpha = 0.62;
      ctx.fillStyle = isSelected ? p.panel : p.card;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = isSelected ? p.accent : p.line;
      ctx.lineWidth = isSelected ? 3 : 1;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
      ctx.restore();

      this.text(ctx, title, rect.x + 14, rect.y + fonts.heading, {
        font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
        color: isSelected ? p.accent : p.text,
        maxWidth: rect.w - 28,
      });
      this.text(ctx, caption, rect.x + 14, rect.y + fonts.heading + fonts.small + 6, {
        font: `${fonts.small}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: rect.w - 28,
      });
    });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(hint.x, hint.y, hint.w, hint.h);
    this.text(ctx, '← → choose · Enter / A do it · click a button · P pause', hint.x + 12, hint.y + hint.h / 2 + fonts.small * 0.35, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.text,
      maxWidth: hint.w - 24,
    });
  }

  private wrapLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number,
    font: string,
  ): string[] {
    ctx.save();
    ctx.font = font;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const attempt = current ? `${current} ${word}` : word;
      const width = ctx.measureText(attempt).width || attempt.length * 8;
      if (width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = attempt;
      }
    }
    if (current) lines.push(current);
    ctx.restore();
    return lines;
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
    if (options.maxWidth !== undefined) ctx.fillText(value, x, y, options.maxWidth);
    else ctx.fillText(value, x, y);
    ctx.restore();
  }
}
