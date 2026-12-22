/**
 * Athletic Match — canvas presentation.
 *
 * Owns the canvas, animation loop and button hit-test geometry. Input arrives only through
 * handleAction / handlePointer; no DOM listeners live here.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveAthleticSkin, type AthleticSkin } from './skins';
import {
  MAX_STEP_MS,
  accuracyOf,
  advanceAthletic,
  buildResult,
  computeScore,
  createAthleticConfig,
  createAthleticState,
  effectiveZoneWidth,
  markerPosition,
  metricsFrom,
  performRest,
  performTry,
  summarize,
  timingRate,
  type AthleticState,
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
  fonts: { tiny: number; small: number; body: number; heading: number };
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

  const headerH = clamp(h * 0.16, 70, 150);
  const hintH = clamp(h * 0.055, 28, 48);

  const header: Rect = { x: margin, y: margin * 0.5, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 8, w: header.w, h: 6 };

  const contentTop = header.y + header.h + margin * 0.5;
  const contentBottom = h - hintH - margin * 0.8;
  const contentH = Math.max(120, contentBottom - contentTop);
  const gap = clamp(w * 0.014, 8, 20);

  const metersH = contentH * 0.3;
  const meters: Rect = { x: margin, y: contentTop, w: w - margin * 2, h: metersH };

  const stageY = contentTop + metersH + gap;
  const stageH = contentH * 0.36;
  const stage: Rect = { x: margin, y: stageY, w: w - margin * 2, h: stageH };

  const btnY = stageY + stageH + gap;
  const btnH = clamp(contentH * 0.2, 60, 150);
  const btnW = Math.max(120, (w - margin * 2 - gap) / 2);
  const buttons: Rect[] = [
    { x: margin, y: btnY, w: btnW, h: btnH },
    { x: margin + btnW + gap, y: btnY, w: btnW, h: btnH },
  ];

  const hint: Rect = { x: margin, y: h - hintH - margin * 0.35, w: w - margin * 2, h: hintH };
  return { width: w, height: h, margin, header, timerBar, meters, stage, buttons, hint, fonts: { tiny, small, body, heading } };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

export class AthleticMatchGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: AthleticSkin;
  private readonly state: AthleticState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: Layout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private flash: Flash | null = null;
  private size = { width: 0, height: 0 };
  private shake = 0;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveAthleticSkin(input);
    this.state = createAthleticState(createAthleticConfig(input), this.skin);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'athletic_match';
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

  /** Controls: Enter/Space = GO, X/Shift = breathe, P/Start pauses. Only presses act. */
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
    if (action === 'confirm') this.go();
    else if (action === 'alt') this.breathe();
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    if (pointer.kind !== 'down' || this.paused || this.state.finished) return;
    if (inside(this.layout.buttons[0]!, pointer.x, pointer.y)) this.go();
    else if (inside(this.layout.buttons[1]!, pointer.x, pointer.y)) this.breathe();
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
      advanceAthletic(this.state, dt);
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

  private go(): void {
    const outcome = performTry(this.state, this.callbacks.rng);
    const p = this.skin.palette;
    if (outcome.kind === 'blocked') this.setFlash(outcome.message, p.warn);
    else if (outcome.kind === 'idle') this.setFlash(outcome.message, p.dim);
    else if (outcome.kind === 'miss') {
      this.setFlash(outcome.exhausted ? 'Empty tank — wide of the zone' : 'WIDE OF THE ZONE', p.bad);
      this.shake = 160;
    } else if (outcome.kind === 'hit') {
      if (outcome.exhausted) this.setFlash('Empty tank — weak effort', p.warn);
      else if (outcome.quality > 0.85) this.setFlash('CLEAN EFFORT', p.good);
      else this.setFlash('Good timing — inside the zone', p.accentSoft);
    }
  }

  private breathe(): void {
    const outcome = performRest(this.state, this.callbacks.rng);
    const p = this.skin.palette;
    if (outcome.kind === 'blocked') this.setFlash(outcome.message, p.warn);
    else this.setFlash(outcome.message, p.accentSoft);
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
    message.textContent = 'Athletic Match: this display could not give the canvas a 2D context.';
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
      const boxW = clamp(w * 0.46, 360, 760);
      const boxH = clamp(h * 0.2, 120, 210);
      const boxX = w / 2 - boxW / 2;
      const boxY = h / 2 - boxH / 2;
      ctx.fillStyle = p.panel;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX + 1, boxY + 1, boxW - 2, boxH - 2);
      this.text(ctx, 'SESSION COMPLETE', w / 2, boxY + boxH * 0.44, {
        font: `800 ${this.layout.fonts.heading}px "Arial Black", Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
      this.text(
        ctx,
        `${Math.round(score * 100)}% · timing ${Math.round(timingRate(summary) * 100)}% · accuracy ${Math.round(accuracyOf(summary) * 100)}%`,
        w / 2,
        boxY + boxH * 0.74,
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
    this.text(ctx, `${Math.round(computeScore(summary) * 100)}%`, header.x + header.w, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });
    this.text(
      ctx,
      `HITS ${this.state.stats.hits} · MISSES ${this.state.stats.misses} · RESTS ${this.state.stats.rests}`,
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

    const summary = summarize(this.state);
    const timing = timingRate(summary);
    const accuracy = accuracyOf(summary);
    const energy = clamp(this.state.energy, 0, 1);
    const rows: Array<{ label: string; value: number; color: string; note: string }> = [
      { label: 'Timing', value: timing, color: p.accent, note: 'zoom the marker into the zone' },
      { label: 'Accuracy', value: accuracy, color: accuracy > 0.6 ? p.good : accuracy > 0.3 ? p.warn : p.bad, note: 'efforts on target' },
      { label: 'Energy', value: energy, color: energy > 0.35 ? p.accentSoft : energy > 0.15 ? p.warn : p.bad, note: 'breathe to refill' },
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
    ctx.save();
    if (this.shake > 0) ctx.translate(Math.sin(this.shake * 0.4) * 4, 0);
    this.text(ctx, this.state.currentEvent, stage.x + stage.w / 2, stage.y + stage.h * 0.3, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      align: 'center',
      maxWidth: stage.w - 32,
    });
    ctx.restore();

    const barX = stage.x + 28;
    const barW = stage.w - 56;
    const barH = clamp(stage.h * 0.18, 16, 36);
    const barY = stage.y + stage.h * 0.44;
    ctx.fillStyle = p.cardAlt;
    ctx.fillRect(barX, barY, barW, barH);

    const zoneW = effectiveZoneWidth(this.state) * barW;
    const zoneX = barX + this.state.zoneCenter * barW - zoneW / 2;
    ctx.save();
    ctx.globalAlpha = busy ? 0.4 : 0.8;
    ctx.fillStyle = p.accentSoft;
    ctx.fillRect(zoneX, barY, zoneW, barH);
    ctx.strokeStyle = p.good;
    ctx.lineWidth = 2;
    ctx.strokeRect(zoneX + 1, barY + 1, Math.max(1, zoneW - 2), Math.max(1, barH - 2));
    ctx.restore();

    if (!busy) {
      const markerX = barX + markerPosition(this.state) * barW;
      ctx.fillStyle = p.text;
      ctx.fillRect(markerX - 2, barY - 10, 4, barH + 20);
    }

    const message = this.flash?.text ?? this.state.lastMessage ?? 'Wait for the marker, then press GO inside the zone.';
    this.text(ctx, message, stage.x + stage.w / 2, stage.y + stage.h * 0.86, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: this.flash?.color ?? p.dim,
      align: 'center',
      maxWidth: stage.w - 32,
    });
    this.text(
      ctx,
      busy ? `next effort in ${(this.state.beatRemainingMs / 1000).toFixed(1)}s` : 'READY',
      stage.x + stage.w - 14,
      stage.y + fonts.small + 6,
      { font: `700 ${fonts.tiny}px "Courier New", monospace`, color: busy ? p.warn : p.good, align: 'right' },
    );
  }

  private drawButtons(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const busy = this.state.beatRemainingMs > 0;
    const buttons = [
      { title: 'GO', caption: 'Time the effort', color: p.accent },
      { title: 'BREATHE', caption: 'Recover energy · no effort', color: p.accentSoft },
    ];

    this.layout.buttons.forEach((rect, index) => {
      const button = buttons[index]!;
      const isBreathe = index === 1;
      ctx.save();
      if (busy) ctx.globalAlpha = 0.62;
      ctx.fillStyle = p.panel;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = button.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
      ctx.restore();

      this.text(ctx, button.title, rect.x + 16, rect.y + Math.min(fonts.heading, rect.h * 0.45), {
        font: `800 ${Math.min(fonts.heading, rect.h * 0.45)}px "Arial Black", Arial, sans-serif`,
        color: isBreathe ? p.accentSoft : p.accent,
        maxWidth: rect.w - 32,
      });
      this.text(ctx, button.caption, rect.x + 16, rect.y + Math.min(fonts.heading, rect.h * 0.45) + fonts.small + 8, {
        font: `${fonts.small}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: rect.w - 32,
      });
    });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(hint.x, hint.y, hint.w, hint.h);
    this.text(ctx, 'Enter / A GO · X breathe · click GO or BREATHE · P pause', hint.x + 12, hint.y + hint.h / 2 + fonts.small * 0.35, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.text,
      maxWidth: hint.w - 24,
    });
  }

  private wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, font: string): string[] {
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
