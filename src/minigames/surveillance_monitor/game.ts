/**
 * Surveillance Monitor — canvas presentation.
 *
 * Owns the canvas, animation loop and pointer hit-test geometry. Input arrives only through
 * handleAction / handlePointer; no DOM listeners live here.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveSurveillanceSkin, type SurveillanceSkin } from './skins';
import {
  MAX_STEP_MS,
  advanceMonitor,
  buildResult,
  computeScore,
  createMonitorState,
  createSurveillanceConfig,
  cycleFeed,
  detectionRate,
  disciplineRate,
  metricsFrom,
  precisionRate,
  resolveSelected,
  selectFeed,
  selectedFeed,
  summarize,
  type MonitorState,
  type ResolveDecision,
  type ResolveOutcome,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface TileRect extends Rect {
  index: number;
}

interface Layout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  timerBar: Rect;
  meters: Rect;
  stage: Rect;
  tiles: TileRect[];
  notice: Rect;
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

  const metersH = contentH * 0.22;
  const meters: Rect = { x: margin, y: contentTop, w: w - margin * 2, h: metersH };

  const stageY = contentTop + metersH + gap;
  const stageH = contentH * 0.46;
  const stage: Rect = { x: margin, y: stageY, w: w - margin * 2, h: stageH };
  const tileGap = gap * 0.6;
  const tileW = (stage.w - tileGap) / 2;
  const tileH = (stage.h - tileGap) / 2;
  const tiles: TileRect[] = [];
  for (let i = 0; i < 4; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    tiles.push({ index: i, x: stage.x + col * (tileW + tileGap), y: stage.y + row * (tileH + tileGap), w: tileW, h: tileH });
  }

  const noticeH = clamp(contentH * 0.07, 22, 40);
  const notice: Rect = { x: margin, y: stageY + stageH + gap * 0.6, w: w - margin * 2, h: noticeH };

  const btnY = notice.y + notice.h + gap * 0.6;
  const btnH = clamp(contentH * 0.15, 54, 110);
  const btnW = Math.max(100, (w - margin * 2 - gap) / 2);
  const buttons: Rect[] = [
    { x: margin, y: btnY, w: btnW, h: btnH },
    { x: margin + btnW + gap, y: btnY, w: btnW, h: btnH },
  ];

  const hint: Rect = { x: margin, y: h - hintH - margin * 0.35, w: w - margin * 2, h: hintH };
  return { width: w, height: h, margin, header, timerBar, meters, stage, tiles, notice, buttons, hint, fonts: { tiny, small, body, heading } };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

const BUTTONS = [
  { title: 'FLAG INCIDENT', caption: 'Log this as a real incident (Enter / A)' },
  { title: 'DISMISS AS ROUTINE', caption: 'Clear this as routine activity (X)' },
] as const;

export class SurveillanceMonitorGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: SurveillanceSkin;
  private readonly state: MonitorState;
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
  private aria = '';

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveSurveillanceSkin(input);
    this.state = createMonitorState(createSurveillanceConfig(input), this.skin);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'surveillance_monitor';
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

  /** Controls: ←/→ select a feed, Enter/Space flags, X dismisses, P pauses. */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause' && pressed) {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) {
      if (pressed && (action === 'confirm' || action === 'back')) this.paused = false;
      return;
    }
    if (this.state.finished) return;

    switch (action) {
      case 'left':
        if (pressed) cycleFeed(this.state, -1);
        break;
      case 'right':
        if (pressed) cycleFeed(this.state, 1);
        break;
      case 'confirm':
        if (pressed) this.resolve('flag');
        break;
      case 'alt':
        if (pressed) this.resolve('dismiss');
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || pointer.kind !== 'down' || this.paused || this.state.finished) return;

    const tile = this.layout.tiles.find((rect) => inside(rect, pointer.x, pointer.y));
    if (tile) {
      selectFeed(this.state, tile.index);
      return;
    }
    if (inside(this.layout.buttons[0]!, pointer.x, pointer.y)) this.resolve('flag');
    else if (inside(this.layout.buttons[1]!, pointer.x, pointer.y)) this.resolve('dismiss');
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
      advanceMonitor(this.state, this.callbacks.rng, dt);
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

  private resolve(decision: ResolveDecision): void {
    const outcome: ResolveOutcome = resolveSelected(this.state, decision);
    const p = this.skin.palette;
    if (outcome.kind === 'caught') this.setFlash(outcome.message, p.good);
    else if (outcome.kind === 'cleared') this.setFlash(outcome.message, p.accentSoft);
    else if (outcome.kind === 'quiet') this.setFlash(outcome.message, p.warn);
    else if (outcome.kind === 'idle') this.setFlash(outcome.message, p.dim);
    else {
      this.setFlash(outcome.message, p.bad);
      this.shake = 220;
    }
  }

  private setFlash(text: string, color: string, life = 1200): void {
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
    message.textContent = 'Surveillance Monitor: this display could not give the canvas a 2D context.';
    message.style.color = this.skin.palette.text;
    message.style.background = this.skin.palette.panel;
    message.style.padding = '24px';
    message.style.fontFamily = 'Arial, sans-serif';
    this.host.appendChild(message);
  }

  /* ---------------------------------------------------------------- drawing */

  private updateAriaLabel(): void {
    const feed = selectedFeed(this.state);
    const current = feed.event ? `${feed.label}: ${feed.event.label} — ${feed.event.detail}` : `${feed.label}: quiet`;
    const label = `${this.skin.venue}: ${this.skin.hint} Selected feed ${current}`;
    if (this.aria !== label) {
      this.aria = label;
      this.canvas.setAttribute('aria-label', label);
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.updateAriaLabel();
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
    this.drawNotice(ctx);
    this.drawButtons(ctx);
    this.drawHint(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(10,10,10,0.62)';
      ctx.fillRect(0, 0, w, h);
      const summary = summarize(this.state);
      const score = computeScore(summary);
      const { stats } = summary;
      const boxW = clamp(w * 0.5, 380, 820);
      const boxH = clamp(h * 0.22, 130, 230);
      const boxX = w / 2 - boxW / 2;
      const boxY = h / 2 - boxH / 2;
      ctx.fillStyle = p.panel;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX + 1, boxY + 1, boxW - 2, boxH - 2);
      this.text(ctx, 'SESSION COMPLETE', w / 2, boxY + boxH * 0.38, {
        font: `800 ${this.layout.fonts.heading}px "Arial Black", Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
      this.text(
        ctx,
        `${Math.round(score * 100)}% · caught ${stats.caught} · missed ${stats.missed} · false alarms ${stats.falseAlarms}`,
        w / 2,
        boxY + boxH * 0.64,
        { font: `${this.layout.fonts.body}px Arial, sans-serif`, color: p.accentSoft, align: 'center', maxWidth: boxW - 40 },
      );
      this.text(
        ctx,
        `cleared ${stats.cleared} · ignored ${stats.ignored}`,
        w / 2,
        boxY + boxH * 0.82,
        { font: `${this.layout.fonts.small}px Arial, sans-serif`, color: p.dim, align: 'center' },
      );
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(10,10,10,0.55)';
      ctx.fillRect(0, 0, w, h);
      const boxW = clamp(w * 0.36, 320, 600);
      const boxH = clamp(h * 0.17, 110, 180);
      const boxX = w / 2 - boxW / 2;
      const boxY = h / 2 - boxH / 2;
      ctx.fillStyle = p.panel;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX + 1, boxY + 1, boxW - 2, boxH - 2);
      this.text(ctx, 'PAUSED', w / 2, boxY + boxH * 0.46, {
        font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
      this.text(ctx, 'Enter or Escape resumes the session', w / 2, boxY + boxH * 0.74, {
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
      maxWidth: header.w * 0.6,
    });
    const lines = this.wrapLines(ctx, this.skin.hint, header.w * 0.62, `${fonts.body}px Arial, sans-serif`);
    lines.slice(0, 2).forEach((line, index) => {
      this.text(ctx, line, header.x, header.y + fonts.heading + fonts.small + 4 + index * (fonts.body + 4), {
        font: `${fonts.body}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: header.w * 0.62,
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
      `CAUGHT ${this.state.stats.caught} · FALSE ${this.state.stats.falseAlarms} · MISSED ${this.state.stats.missed}`,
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
    const detection = detectionRate(summary);
    const precision = precisionRate(summary);
    const discipline = disciplineRate(summary);
    const rows: Array<{ label: string; value: number; color: string; note: string }> = [
      { label: 'Detection', value: detection, color: p.accent, note: 'incidents caught, less false alarms' },
      {
        label: 'Precision',
        value: precision,
        color: precision > 0.7 ? p.good : precision > 0.4 ? p.warn : p.bad,
        note: 'flags that were real incidents',
      },
      {
        label: 'Discipline',
        value: discipline,
        color: discipline > 0.7 ? p.good : discipline > 0.4 ? p.warn : p.bad,
        note: 'false alarms avoided',
      },
    ];

    const pad = clamp(meters.h * 0.07, 8, 16);
    const rowH = (meters.h - pad * 2) / rows.length;
    rows.forEach((row, index) => {
      const top = meters.y + pad + index * rowH;
      const barH = Math.max(6, rowH * 0.22);
      const barY = top + rowH * 0.55;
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
    const { tiles, fonts } = this.layout;
    ctx.save();
    if (this.shake > 0) ctx.translate(Math.sin(this.shake * 0.4) * 4, 0);

    tiles.forEach((tile) => {
      const feed = this.state.feeds[tile.index]!;
      const selected = this.state.selected === tile.index;
      const event = feed.event;

      ctx.fillStyle = selected ? p.cardAlt : p.card;
      ctx.fillRect(tile.x, tile.y, tile.w, tile.h);
      ctx.strokeStyle = selected ? p.accent : p.line;
      ctx.lineWidth = selected ? 3 : 1;
      ctx.strokeRect(tile.x + (selected ? 1.5 : 0.5), tile.y + (selected ? 1.5 : 0.5), tile.w - (selected ? 3 : 1), tile.h - (selected ? 3 : 1));

      this.text(ctx, feed.label, tile.x + 16, tile.y + fonts.body + 6, {
        font: `800 ${fonts.body}px "Arial Black", Arial, sans-serif`,
        color: p.text,
        maxWidth: tile.w * 0.58,
      });
      if (event) {
        const secs = Math.max(0, event.remainingMs / 1000);
        this.text(ctx, `${secs.toFixed(1)}s`, tile.x + tile.w - 16, tile.y + fonts.body + 6, {
          font: `800 ${fonts.body}px "Courier New", monospace`,
          color: p.accentSoft,
          align: 'right',
        });
      } else {
        this.text(ctx, 'QUIET', tile.x + tile.w - 16, tile.y + fonts.body + 6, {
          font: `700 ${fonts.small}px "Courier New", monospace`,
          color: p.dim,
          align: 'right',
        });
      }

      if (event) {
        const titleSize = Math.min(fonts.heading * 0.85, tile.h * 0.27);
        this.text(ctx, event.label, tile.x + tile.w / 2, tile.y + tile.h * 0.47, {
          font: `800 ${titleSize}px "Arial Black", Arial, sans-serif`,
          color: p.text,
          align: 'center',
          maxWidth: tile.w - 32,
        });
        const lines = this.wrapLines(ctx, event.detail, tile.w - 36, `${fonts.small}px Arial, sans-serif`);
        lines.slice(0, 2).forEach((line, index) => {
          this.text(ctx, line, tile.x + tile.w / 2, tile.y + tile.h * 0.68 + index * (fonts.small + 3), {
            font: `${fonts.small}px Arial, sans-serif`,
            color: p.dim,
            align: 'center',
            maxWidth: tile.w - 32,
          });
        });
        const barX = tile.x + 16;
        const barW = tile.w - 32;
        const barH = clamp(tile.h * 0.06, 6, 12);
        const barY = tile.y + tile.h - barH - 14;
        const frac = clamp(event.remainingMs / Math.max(1, event.patienceMs), 0, 1);
        ctx.fillStyle = p.card;
        ctx.fillRect(barX, barY, barW, barH);
        ctx.fillStyle = frac < 0.25 ? p.bad : frac < 0.5 ? p.warn : p.accentSoft;
        ctx.fillRect(barX, barY, barW * frac, barH);
      } else {
        this.text(ctx, 'No activity on this feed.', tile.x + tile.w / 2, tile.y + tile.h * 0.6, {
          font: `${fonts.small}px Arial, sans-serif`,
          color: p.dim,
          align: 'center',
          maxWidth: tile.w - 32,
        });
      }
    });
    ctx.restore();
  }

  private drawNotice(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { notice, fonts } = this.layout;
    const message =
      this.flash?.text ?? this.state.lastMessage ?? 'Select a feed. Flag real incidents; dismiss routine activity.';
    this.text(ctx, message, notice.x + notice.w / 2, notice.y + notice.h / 2 + fonts.small * 0.35, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: this.flash?.color ?? p.dim,
      align: 'center',
      maxWidth: notice.w,
    });
  }

  private drawButtons(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const colors = [p.accent, p.good];

    this.layout.buttons.forEach((rect, index) => {
      const button = BUTTONS[index]!;
      ctx.fillStyle = p.card;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = p.line;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

      const titleSize = Math.min(fonts.heading * 0.8, rect.h * 0.42);
      this.text(ctx, button.title, rect.x + 14, rect.y + titleSize + 4, {
        font: `800 ${titleSize}px "Arial Black", Arial, sans-serif`,
        color: colors[index] ?? p.accent,
        maxWidth: rect.w - 28,
      });
      this.text(ctx, button.caption, rect.x + 14, rect.y + titleSize + fonts.small + 10, {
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
    this.text(ctx, '← → select feed · click a feed · Enter / A flag · X dismiss · P pause', hint.x + 12, hint.y + hint.h / 2 + fonts.small * 0.35, {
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
