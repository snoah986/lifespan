/**
 * Resource Management — canvas presentation.
 *
 * Owns the canvas, animation loop and hit-test geometry. Input arrives only through handleAction /
 * handlePointer; no DOM listeners live here.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveResourceSkin, type ResourceSkin } from './skins';
import {
  MAX_STEP_MS,
  adjustAllocation,
  advanceResource,
  beatRemainingMs,
  buildResult,
  clearPlan,
  commitPlan,
  computeScore,
  createResourceConfig,
  createResourceState,
  efficiencyOf,
  lastBeatMessage,
  metricsFrom,
  moveSelection,
  remainingStock,
  selectNeed,
  serviceRate,
  stewardshipOf,
  summarize,
  type ResourceState,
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
  cards: Rect[];
  cardMinus: Rect[];
  cardPlus: Rect[];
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

  const metersH = contentH * 0.26;
  const meters: Rect = { x: margin, y: contentTop, w: w - margin * 2, h: metersH };

  const stageY = contentTop + metersH + gap;
  const stageH = contentH * 0.42;
  const stage: Rect = { x: margin, y: stageY, w: w - margin * 2, h: stageH };

  const pad = clamp(w * 0.012, 10, 24);
  const cardGap = gap;
  const cardW = Math.max(60, (stage.w - pad * 2 - cardGap * 2) / 3);
  const cardTop = stage.y + stage.h * 0.14;
  const cardH = stage.h * 0.68;
  const cards: Rect[] = [];
  const cardMinus: Rect[] = [];
  const cardPlus: Rect[] = [];
  const stepperSize = clamp(cardH * 0.3, 30, 76);
  for (let i = 0; i < 3; i++) {
    const card: Rect = { x: stage.x + pad + i * (cardW + cardGap), y: cardTop, w: cardW, h: cardH };
    cards.push(card);
    const stepperY = card.y + card.h - stepperSize - card.h * 0.12;
    cardMinus.push({ x: card.x + card.w * 0.1, y: stepperY, w: stepperSize, h: stepperSize });
    cardPlus.push({ x: card.x + card.w - card.w * 0.1 - stepperSize, y: stepperY, w: stepperSize, h: stepperSize });
  }

  const btnY = stageY + stageH + gap;
  const btnH = clamp(contentH * 0.15, 52, 120);
  const btnW = Math.max(100, (w - margin * 2 - gap) / 2);
  const buttons: Rect[] = [
    { x: margin, y: btnY, w: btnW, h: btnH },
    { x: margin + btnW + gap, y: btnY, w: btnW, h: btnH },
  ];

  const hint: Rect = { x: margin, y: h - hintH - margin * 0.35, w: w - margin * 2, h: hintH };
  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    meters,
    stage,
    cards,
    cardMinus,
    cardPlus,
    buttons,
    hint,
    fonts: { tiny, small, body, heading },
  };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

const BUTTONS = [
  { title: 'CLEAR PLAN', caption: 'Set every allocation back to zero (X)' },
  { title: 'SERVE NOW', caption: 'Commit this beat before the clock runs out (Enter)' },
] as const;

export class ResourceManagementGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: ResourceSkin;
  private readonly state: ResourceState;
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

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveResourceSkin(input);
    this.state = createResourceState(createResourceConfig(input), this.skin);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'resource_management';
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

  /** Controls: ←/→ pick a need, ↑/↓ set units, Enter serves, X clears, P pauses. */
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
    if (this.state.finished || !pressed) return;

    switch (action) {
      case 'left':
        moveSelection(this.state, -1);
        break;
      case 'right':
        moveSelection(this.state, 1);
        break;
      case 'up':
        this.applyAdjust(1);
        break;
      case 'down':
        this.applyAdjust(-1);
        break;
      case 'confirm':
        this.commit();
        break;
      case 'alt':
        if (!this.state.settled) {
          clearPlan(this.state);
          this.setFlash('Plan cleared', this.skin.palette.dim);
        }
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || pointer.kind !== 'down' || this.paused || this.state.finished) return;
    const p = this.skin.palette;
    const { x, y } = pointer;

    if (inside(this.layout.buttons[0]!, x, y)) {
      if (!this.state.settled) {
        clearPlan(this.state);
        this.setFlash('Plan cleared', p.dim);
      }
      return;
    }
    if (inside(this.layout.buttons[1]!, x, y)) {
      this.commit();
      return;
    }
    for (let i = 0; i < 3; i++) {
      if (inside(this.layout.cardMinus[i]!, x, y)) {
        if (!this.state.settled) {
          selectNeed(this.state, i);
          this.applyAdjust(-1);
        }
        return;
      }
      if (inside(this.layout.cardPlus[i]!, x, y)) {
        if (!this.state.settled) {
          selectNeed(this.state, i);
          this.applyAdjust(1);
        }
        return;
      }
      if (inside(this.layout.cards[i]!, x, y)) {
        if (!this.state.settled) {
          selectNeed(this.state, i);
          this.setFlash(`${this.state.needs[i]?.label ?? 'Need'} selected`, p.dim, 600);
        }
        return;
      }
    }
  }

  private applyAdjust(delta: number): void {
    const result = adjustAllocation(this.state, delta);
    const p = this.skin.palette;
    if (result.kind === 'adjusted') this.setFlash(result.message, p.accent, 700);
    else if (result.kind === 'empty' || result.kind === 'capped') this.setFlash(result.message, p.warn, 800);
    else if (result.kind === 'at_zero') this.setFlash(result.message, p.dim, 600);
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
      advanceResource(this.state, dt, this.callbacks.rng);
      this.callbacks.onProgress?.(
        clamp(this.state.elapsedMs / Math.max(1, this.state.config.totalDurationMs), 0, 1),
      );
      if (this.state.finished) this.finish();
    }
    if (this.flash) {
      this.flash.life -= dt;
      if (this.flash.life <= 0) this.flash = null;
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private commit(): void {
    const p = this.skin.palette;
    const result = commitPlan(this.state);
    if (result.kind === 'idle') this.setFlash(result.message, p.dim);
    else if (result.kind === 'blocked') this.setFlash(result.message, p.warn);
    else if (result.outcome) {
      const color =
        result.outcome.wasted > 0
          ? p.warn
          : result.outcome.satisfaction >= 0.85
            ? p.good
            : p.accentSoft;
      this.setFlash(result.message.toUpperCase(), color, 1600);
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
    message.textContent = 'Resource Management: this display could not give the canvas a 2D context.';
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
      const boxW = clamp(w * 0.5, 380, 820);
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
        `${Math.round(score * 100)}% · service ${Math.round(serviceRate(summary) * 100)}% · reserve ${Math.round(stewardshipOf(summary) * 100)}%`,
        w / 2,
        boxY + boxH * 0.74,
        { font: `${this.layout.fonts.body}px Arial, sans-serif`, color: p.accentSoft, align: 'center' },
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
    const state = this.state;
    const elapsed = clamp(state.elapsedMs / Math.max(1, state.config.totalDurationMs), 0, 1);
    const beatLeft = Math.ceil(beatRemainingMs(state) / 1000);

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

    const summary = summarize(state);
    this.text(ctx, `${Math.round(computeScore(summary) * 100)}%`, header.x + header.w, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });
    this.text(
      ctx,
      `BEAT ${Math.min(state.beatIndex + 1, state.config.totalBeats)}/${state.config.totalBeats} · STOCK ${state.settled ? state.stock : remainingStock(state)}/${state.stock}`,
      header.x + header.w,
      header.y + fonts.heading + fonts.small + 4,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.dim, align: 'right' },
    );

    ctx.fillStyle = p.panel;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w, timerBar.h);
    ctx.fillStyle = beatLeft <= 3 && !state.settled ? p.bad : p.accent;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w * elapsed, timerBar.h);
    this.text(ctx, state.settled ? 'served' : `${beatLeft}s`, timerBar.x + timerBar.w, timerBar.y - 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: state.settled ? p.good : beatLeft <= 3 ? p.bad : p.dim,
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
    const service = serviceRate(summary);
    const efficiency = efficiencyOf(summary);
    const stewardship = stewardshipOf(summary);
    const rows: Array<{ label: string; value: number; color: string; note: string }> = [
      { label: 'Service', value: service, color: p.accent, note: 'urgent needs served first' },
      { label: 'Efficiency', value: efficiency, color: efficiency > 0.85 ? p.good : efficiency > 0.6 ? p.warn : p.bad, note: 'units used, not wasted' },
      { label: 'Stewardship', value: stewardship, color: stewardship > 0.5 ? p.good : stewardship > 0.25 ? p.warn : p.bad, note: 'reserve kept against the opening stock' },
    ];

    const pad = clamp(meters.h * 0.07, 8, 16);
    const rowH = (meters.h - pad * 2) / rows.length;
    rows.forEach((row, index) => {
      const top = meters.y + pad + index * rowH;
      const barH = Math.max(8, rowH * 0.26);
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
    const { stage, cards, cardMinus, cardPlus, fonts } = this.layout;
    const state = this.state;
    ctx.fillStyle = p.card;
    ctx.fillRect(stage.x, stage.y, stage.w, stage.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(stage.x + 0.5, stage.y + 0.5, stage.w - 1, stage.h - 1);

    this.text(ctx, 'REQUESTS THIS BEAT', stage.x + 16, stage.y + fonts.small + 4, {
      font: `800 ${fonts.tiny}px "Arial Black", Arial, sans-serif`,
      color: p.dim,
    });
    this.text(ctx, state.settled ? 'SERVED' : 'OPEN', stage.x + stage.w - 16, stage.y + fonts.small + 4, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: state.settled ? p.good : p.accent,
      align: 'right',
    });

    state.needs.forEach((need, index) => {
      const card = cards[index]!;
      const selected = state.selected === index && !state.settled;
      ctx.fillStyle = selected ? p.cardAlt : p.panel;
      ctx.fillRect(card.x, card.y, card.w, card.h);
      ctx.strokeStyle = selected ? p.accent : p.line;
      ctx.lineWidth = selected ? 3 : 1;
      ctx.strokeRect(card.x + 1.5, card.y + 1.5, card.w - 3, card.h - 3);

      const padX = 14;
      const labelLines = this.wrapLines(ctx, need.label, card.w - padX * 2, `800 ${fonts.body}px Arial, sans-serif`);
      labelLines.slice(0, 2).forEach((line, lineIndex) => {
        this.text(ctx, line, card.x + padX, card.y + fonts.body + 6 + lineIndex * (fonts.body + 2), {
          font: `800 ${fonts.body}px Arial, sans-serif`,
          color: p.text,
          maxWidth: card.w - padX * 2,
        });
      });

      const detailY = card.y + fonts.body + 10 + Math.min(2, labelLines.length) * (fonts.body + 2) + fonts.small;
      this.text(ctx, `Need ${need.demand} · Urgency ${need.urgency}/3`, card.x + padX, detailY, {
        font: `700 ${fonts.small}px "Courier New", monospace`,
        color: need.urgency >= 3 ? p.bad : need.urgency === 2 ? p.warn : p.dim,
        maxWidth: card.w - padX * 2,
      });

      const outcome = state.lastOutcome;
      const shown = state.settled && outcome ? (outcome.served[index] ?? 0) : (state.alloc[index] ?? 0);
      const minus = cardMinus[index]!;
      const plus = cardPlus[index]!;
      const numberY = minus.y - fonts.heading * 0.35;
      const numberSize = clamp(fonts.heading * 1.5, 24, 60);
      this.text(ctx, `${shown}`, card.x + card.w / 2, numberY, {
        font: `800 ${numberSize}px "Arial Black", Arial, sans-serif`,
        color: shown > need.demand && !state.settled ? p.warn : p.text,
        align: 'center',
      });
      this.text(ctx, state.settled ? 'SERVED' : 'UNITS PLANNED', card.x + card.w / 2, card.y + card.h - 10, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: p.dim,
        align: 'center',
      });

      this.drawStepper(ctx, minus, '−', selected, state.settled);
      this.drawStepper(ctx, plus, '+', selected, state.settled);
    });

    const message =
      this.flash?.text ??
      (state.settled
        ? lastBeatMessage(state)
        : 'Pick a need with Left/Right. Set units with Up/Down. Press Enter to serve the plan.');
    this.text(ctx, message, stage.x + stage.w / 2, stage.y + stage.h - 12, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: this.flash?.color ?? p.dim,
      align: 'center',
      maxWidth: stage.w - 32,
    });
  }

  private drawStepper(
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    symbol: string,
    selected: boolean,
    settled: boolean,
  ): void {
    const p = this.skin.palette;
    ctx.save();
    if (settled) ctx.globalAlpha = 0.45;
    ctx.fillStyle = selected ? p.panel : p.card;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = selected ? p.accent : p.line;
    ctx.lineWidth = selected ? 2 : 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
    ctx.restore();
    this.text(ctx, symbol, rect.x + rect.w / 2, rect.y + rect.h * 0.72, {
      font: `800 ${Math.round(rect.h * 0.62)}px "Arial Black", Arial, sans-serif`,
      color: settled ? p.dim : selected ? p.accent : p.text,
      align: 'center',
    });
  }

  private drawButtons(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { buttons, fonts } = this.layout;
    const colors = [p.accent, p.good];
    buttons.forEach((rect, index) => {
      const button = BUTTONS[index]!;
      ctx.save();
      if (this.state.settled) ctx.globalAlpha = 0.62;
      ctx.fillStyle = p.card;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = p.line;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
      ctx.restore();

      const titleSize = Math.min(fonts.heading, rect.h * 0.42);
      this.text(ctx, button.title, rect.x + 16, rect.y + titleSize + 4, {
        font: `800 ${titleSize}px "Arial Black", Arial, sans-serif`,
        color: colors[index] ?? p.accent,
        maxWidth: rect.w - 32,
      });
      this.text(ctx, button.caption, rect.x + 16, rect.y + titleSize + fonts.small + 12, {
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
    this.text(
      ctx,
      '← → pick need · ↑ ↓ units · Enter / A serve · X clear · P pause · click cards and ± buttons',
      hint.x + 12,
      hint.y + hint.h / 2 + fonts.small * 0.35,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.text, maxWidth: hint.w - 24 },
    );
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
