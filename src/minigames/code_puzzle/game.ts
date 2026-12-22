/**
 * Code Puzzle — canvas presentation.
 *
 * The class owns the canvas, the animation loop and the hit-test geometry, so `destroy()` frees
 * all of it. Input only arrives through `handleAction` / `handlePointer`; no DOM listeners live
 * here. The machine is plain data (logic.ts), never JavaScript `eval`.
 */
import type {
  MinigameAction,
  MinigameDebugSnapshot,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { gradeForScore } from '../types';
import { resolveCodeSkin, type CodeSkin } from './skins';
import {
  MAX_STEP_MS,
  advanceCode,
  buildResult,
  clamp,
  clamp01,
  computeScore,
  createCodeConfig,
  createCodeState,
  currentInstructions,
  formatOutput,
  metricsFrom,
  moveSelected,
  pickLine,
  runCurrent,
  selectLine,
  skipPuzzle,
  summarize,
  type CodeState,
  type Instruction,
} from './logic';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RowLayout {
  rect: Rect;
  up: Rect;
  down: Rect;
}

export interface CodeLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  timerBar: Rect;
  hint: Rect;
  target: Rect;
  lastRun: Rect;
  list: Rect;
  rows: RowLayout[];
  run: Rect;
  skip: Rect;
  footer: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; row: number; chip: number; button: number };
}

export interface CodePreviewState {
  readonly order: readonly Instruction[];
  readonly selectedIndex: number;
  readonly solutionIds: readonly string[];
  readonly target: readonly number[];
  readonly finished: boolean;
  readonly score: number;
  readonly layout: CodeLayout;
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeCodeLayout(width: number, height: number, lineCount: number): CodeLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.03, 14, 48);
  const heading = clamp(h * 0.038, 15, 78);
  const body = clamp(h * 0.025, 11, 50);
  const small = clamp(h * 0.019, 10, 38);
  const tiny = clamp(h * 0.016, 9, 30);
  const rowFont = clamp(h * 0.036, 14, 72);
  const chip = clamp(h * 0.034, 13, 68);
  const button = clamp(h * 0.034, 13, 68);

  const headerH = clamp(h * 0.125, 60, 250);
  const hintH = clamp(h * 0.07, 38, 140);
  const footerH = clamp(h * 0.052, 28, 100);

  const header: Rect = { x: margin, y: margin * 0.6, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 8, w: header.w, h: 6 };
  const hint: Rect = { x: margin, y: header.y + header.h + margin * 0.25, w: w - margin * 2, h: hintH };
  const contentTop = hint.y + hint.h + margin * 0.35;
  const footer: Rect = { x: margin, y: h - footerH - margin * 0.35, w: w - margin * 2, h: footerH };
  const contentBottom = footer.y - margin * 0.3;
  const contentH = Math.max(100, contentBottom - contentTop);
  const gap = clamp(w * 0.012, 8, 20);

  const stripH = clamp(contentH * 0.15, 48, 130);
  const stripW = (w - margin * 2 - gap) / 2;
  const target: Rect = { x: margin, y: contentTop, w: stripW, h: stripH };
  const lastRun: Rect = { x: margin + stripW + gap, y: contentTop, w: stripW, h: stripH };

  const bodyTop = contentTop + stripH + gap;
  const bodyH = Math.max(70, contentBottom - bodyTop);
  const listW = Math.max(180, (w - margin * 2 - gap) * 0.7);
  const list: Rect = { x: margin, y: bodyTop, w: listW, h: bodyH };
  const sideX = margin + listW + gap;
  const sideW = Math.max(96, w - margin - sideX);

  const count = Math.max(1, Math.min(8, Math.round(lineCount)));
  const rowGap = clamp(bodyH * 0.018, 4, 14);
  const maxRowH = clamp(h * 0.14, 44, 300);
  const rowH = Math.max(26, Math.min(maxRowH, (bodyH - rowGap * (count - 1)) / count));
  const rows: RowLayout[] = [];
  for (let i = 0; i < count; i++) {
    const rect: Rect = { x: list.x, y: list.y + i * (rowH + rowGap), w: list.w, h: rowH };
    const pad = clamp(rowH * 0.12, 5, 24);
    const btnGap = clamp(rowH * 0.08, 4, 14);
    const btnSide = Math.min(rowH - pad, Math.max(20, rowH * 0.6));
    const btnY = rect.y + (rowH - btnSide) / 2;
    const down: Rect = { x: rect.x + rect.w - pad - btnSide, y: btnY, w: btnSide, h: btnSide };
    const up: Rect = { x: down.x - btnGap - btnSide, y: btnY, w: btnSide, h: btnSide };
    rows.push({ rect, up, down });
  }

  const runH = clamp(bodyH * 0.28, 56, 280);
  const skipH = clamp(bodyH * 0.18, 40, 180);
  const run: Rect = { x: sideX, y: bodyTop + bodyH * 0.12, w: sideW, h: runH };
  const skip: Rect = { x: sideX, y: run.y + run.h + gap * 1.2, w: sideW, h: skipH };

  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    hint,
    target,
    lastRun,
    list,
    rows,
    run,
    skip,
    footer,
    fonts: { tiny, small, body, heading, row: rowFont, chip, button },
  };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

export class CodePuzzleGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: CodeSkin;
  private readonly state: CodeState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: CodeLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private flash: Flash | null = null;
  private pointerX = -1;
  private pointerY = -1;
  private size = { width: 0, height: 0 };

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveCodeSkin(input);
    // The room is dated by the life being lived, not by the year the skin was written for.
    this.skin = { ...this.skin, venue: this.skin.venue.replace(/· (19|20)\d\d$/, `· ${input.year}`) };
    this.state = createCodeState(createCodeConfig(input), callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'code_puzzle';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ${this.skin.hint}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeCodeLayout(measured.width, measured.height, this.state.order.length);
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
    this.relayout();
    this.applyCanvasSize();
  }

  /** Live read-only view for the shared debug harness. */
  debugSnapshot(): MinigameDebugSnapshot {
    const summary = summarize(this.state);
    return {
      score: computeScore(summary),
      metrics: metricsFrom(summary),
      ...(this.state.lastMessage ? { status: this.state.lastMessage } : {}),
    };
  }

  /** Read-only view for the preview page's scripted QA driver (reads the board a player sees). */
  previewState(): CodePreviewState {
    return {
      order: currentInstructions(this.state),
      selectedIndex: this.state.selectedIndex,
      solutionIds: this.state.puzzle.solutionIds,
      target: this.state.puzzle.target,
      finished: this.state.finished,
      score: computeScore(summarize(this.state)),
      layout: this.layout,
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /* ------------------------------------------------------------------- input */

  /**
   * Controls: ↑/↓ move the picked line, ←/→ pick a line, Enter runs the order,
   * X skips the puzzle, P pauses. Only presses act.
   */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || !pressed) return;
    if (action === 'pause') {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) {
      if (action === 'confirm' || action === 'back') {
        this.paused = false;
        this.lastFrame = performance.now();
      }
      return;
    }
    if (this.state.finished) return;

    switch (action) {
      case 'up':
        moveSelected(this.state, -1);
        break;
      case 'down':
        moveSelected(this.state, 1);
        break;
      case 'left':
        pickLine(this.state, -1);
        break;
      case 'right':
        pickLine(this.state, 1);
        break;
      case 'confirm':
        this.run();
        break;
      case 'alt':
        this.skip();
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

    if (inside(this.layout.run, pointer.x, pointer.y)) {
      this.run();
      return;
    }
    if (inside(this.layout.skip, pointer.x, pointer.y)) {
      this.skip();
      return;
    }
    for (let i = 0; i < this.layout.rows.length; i++) {
      const row = this.layout.rows[i]!;
      if (inside(row.up, pointer.x, pointer.y)) {
        selectLine(this.state, i);
        moveSelected(this.state, -1);
        return;
      }
      if (inside(row.down, pointer.x, pointer.y)) {
        selectLine(this.state, i);
        moveSelected(this.state, 1);
        return;
      }
      if (inside(row.rect, pointer.x, pointer.y)) {
        selectLine(this.state, i);
        return;
      }
    }
  }

  /* -------------------------------------------------------------- simulation */

  private measure(): { width: number; height: number } {
    const rect = this.host.getBoundingClientRect();
    const width = Math.round(rect.width) || this.host.clientWidth || 1280;
    const height = Math.round(rect.height) || this.host.clientHeight || 720;
    return { width: Math.max(360, width), height: Math.max(260, height) };
  }

  private relayout(): void {
    this.layout = computeCodeLayout(this.size.width, this.size.height, this.state.order.length);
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
      advanceCode(this.state, dt);
      this.callbacks.onProgress?.(clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1));
      if (this.state.finished) this.finish();
    }
    if (this.flash) {
      this.flash.life -= dt;
      if (this.flash.life <= 0) this.flash = null;
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private run(): void {
    if (this.state.finished) return;
    const outcome = runCurrent(this.state, this.callbacks.rng);
    if (outcome.kind === 'idle') return;
    this.relayout();
    if (outcome.kind === 'solved') {
      this.setFlash(`Correct — it prints ${formatOutput(outcome.output)}`, this.skin.palette.good);
    } else {
      this.setFlash(`Not quite — it prints ${formatOutput(outcome.output)}`, this.skin.palette.bad);
    }
    if (this.state.finished) this.finish();
  }

  private skip(): void {
    if (!skipPuzzle(this.state, this.callbacks.rng)) return;
    this.relayout();
    this.setFlash('Puzzle skipped', this.skin.palette.dim);
  }

  private setFlash(text: string, color: string): void {
    this.flash = { text, color, life: 1800 };
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    const summary = summarize(this.state);
    this.callbacks.onProgress?.(1);
    const result = buildResult(this.input, summary, this.skin, {
      autoResolved: false,
      durationMs: summary.elapsedMs,
      score: computeScore(summary),
    });
    this.callbacks.onFinish(result);
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Code Puzzle: this display could not give the canvas a 2D context.';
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
    this.drawHint(ctx);
    this.drawOutputCards(ctx);
    this.drawList(ctx);
    this.drawSideButtons(ctx);
    this.drawFooter(ctx);

    if (this.paused && !this.state.finished) this.drawPauseOverlay(ctx);
    if (this.state.finished) this.drawFinishedOverlay(ctx);
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, timerBar, fonts } = this.layout;
    const sessionMs = this.state.config.sessionSeconds * 1000;
    const remaining = Math.max(0, sessionMs - this.state.elapsedMs) / 1000;

    this.text(ctx, this.skin.venue, header.x, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.ink,
      maxWidth: header.w * 0.62,
    });

    const subY = header.y + fonts.heading + fonts.small + 8;
    if (this.flash) {
      ctx.save();
      ctx.globalAlpha = clamp(this.flash.life / 450, 0, 1);
      this.text(ctx, this.flash.text, header.x, subY, {
        font: `700 ${fonts.body}px Arial, sans-serif`,
        color: this.flash.color,
        maxWidth: header.w * 0.68,
      });
      ctx.restore();
    } else {
      this.text(
        ctx,
        `${this.skin.deckLabel} · PUZZLE ${this.state.stats.puzzlesSeen + 1} · ${this.state.order.length} LINES`,
        header.x,
        subY,
        { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.dim, maxWidth: header.w * 0.68 },
      );
    }

    const score = computeScore(summarize(this.state));
    this.text(ctx, `${Math.round(score * 100)}%`, header.x + header.w, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });
    this.text(
      ctx,
      `SOLVED ${this.state.stats.solved} / ${this.state.config.expectedPuzzles}`,
      header.x + header.w,
      subY,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.dim, align: 'right' },
    );

    ctx.fillStyle = p.line;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w, timerBar.h);
    const ratio = clamp01(this.state.elapsedMs / sessionMs);
    ctx.fillStyle = remaining < 10 ? p.bad : p.accent;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w * ratio, timerBar.h);
    this.text(ctx, `${Math.ceil(remaining)}s`, timerBar.x + timerBar.w, timerBar.y - 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
    });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(hint.x, hint.y, hint.w, hint.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(hint.x + 0.5, hint.y + 0.5, hint.w - 1, hint.h - 1);
    ctx.fillStyle = p.accent;
    ctx.fillRect(hint.x, hint.y, Math.max(4, hint.w * 0.006), hint.h);
    this.text(ctx, this.skin.hint, hint.x + 18, hint.y + hint.h / 2, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: p.text,
      baseline: 'middle',
      maxWidth: hint.w - 36,
    });
  }

  private drawOutputCards(ctx: CanvasRenderingContext2D): void {
    this.drawOutputCard(ctx, this.layout.target, 'TARGET OUTPUT', this.state.puzzle.target, 'no target', this.skin.palette.accent);
    this.drawOutputCard(ctx, this.layout.lastRun, 'LAST RUN', this.state.lastRun, '— press RUN to test this order', this.skin.palette.warn);
  }

  private drawOutputCard(
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    label: string,
    values: readonly number[] | null,
    emptyText: string,
    borderColor: string,
  ): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    ctx.fillStyle = p.card;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

    const pad = clamp(rect.h * 0.14, 8, 22);
    this.text(ctx, label, rect.x + pad, rect.y + pad + fonts.small * 0.85, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.dim,
    });

    const chipH = clamp(rect.h * 0.42, 22, 80);
    const chipY = rect.y + rect.h - pad - chipH;
    const chipCy = chipY + chipH / 2;

    if (values === null || values.length === 0) {
      this.text(ctx, emptyText, rect.x + pad, chipCy, {
        font: `600 ${fonts.small}px Arial, sans-serif`,
        color: p.dim,
        baseline: 'middle',
        maxWidth: rect.w - pad * 2,
      });
      return;
    }

    const chipFont = `700 ${fonts.chip}px "Courier New", monospace`;
    ctx.save();
    ctx.font = chipFont;
    let x = rect.x + pad;
    for (const value of values) {
      const text = String(value);
      const measured = ctx.measureText(text).width;
      const chipW = Math.max(chipH, measured + pad * 1.4);
      if (x + chipW > rect.x + rect.w - pad) break;
      ctx.fillStyle = p.cardAlt;
      ctx.fillRect(x, chipY, chipW, chipH);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, chipY + 1, chipW - 2, chipH - 2);
      ctx.fillStyle = p.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + chipW / 2, chipCy, chipW - pad);
      x += chipW + pad * 0.6;
    }
    ctx.restore();
  }

  private drawList(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { rows, fonts } = this.layout;
    const lines = currentInstructions(this.state);
    const interactive = !this.paused && !this.state.finished;

    rows.forEach((row, index) => {
      const line = lines[index];
      if (!line) return;
      const selected = index === this.state.selectedIndex;
      const hovered = !selected && interactive && inside(row.rect, this.pointerX, this.pointerY);

      ctx.fillStyle = selected ? p.panel : hovered ? p.cardAlt : p.card;
      ctx.fillRect(row.rect.x, row.rect.y, row.rect.w, row.rect.h);
      ctx.strokeStyle = selected ? p.accent : hovered ? p.accentSoft : p.line;
      ctx.lineWidth = selected ? 3 : hovered ? 2 : 1;
      ctx.strokeRect(row.rect.x + 0.5, row.rect.y + 0.5, row.rect.w - 1, row.rect.h - 1);
      if (selected) {
        ctx.fillStyle = p.accent;
        ctx.fillRect(row.rect.x, row.rect.y, Math.max(4, row.rect.w * 0.006), row.rect.h);
      }

      const cy = row.rect.y + row.rect.h / 2;
      const textPad = clamp(fonts.row * 0.7, 12, 48);
      this.text(ctx, `${index + 1}`, row.rect.x + textPad, cy, {
        font: `700 ${fonts.small}px "Courier New", monospace`,
        color: p.dim,
        baseline: 'middle',
      });
      const instrX = row.rect.x + textPad + clamp(fonts.row * 1.15, 22, 84);
      this.text(ctx, line.text, instrX, cy, {
        font: `700 ${fonts.row}px "Courier New", monospace`,
        color: p.text,
        baseline: 'middle',
        maxWidth: Math.max(20, row.up.x - instrX - 10),
      });

      const canUp = index > 0 && !this.state.finished;
      const canDown = index < rows.length - 1 && !this.state.finished;
      this.drawArrowButton(ctx, row.up, canUp, true);
      this.drawArrowButton(ctx, row.down, canDown, false);
    });
  }

  private drawArrowButton(ctx: CanvasRenderingContext2D, rect: Rect, enabled: boolean, up: boolean): void {
    const p = this.skin.palette;
    const hover =
      enabled && !this.paused && !this.state.finished && inside(rect, this.pointerX, this.pointerY);
    ctx.fillStyle = enabled ? (hover ? p.accent : p.cardAlt) : p.panel;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = enabled ? (hover ? p.accentSoft : p.line) : p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
    const color = enabled ? (hover ? p.onAccent : p.text) : p.line;
    this.triangle(ctx, rect.x + rect.w / 2, rect.y + rect.h / 2, Math.min(rect.w, rect.h) * 0.2, up, color);
  }

  private drawSideButtons(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    this.drawSideButton(ctx, this.layout.run, true, 'RUN', 'test this order');
    this.drawSideButton(ctx, this.layout.skip, false, 'SKIP', 'next puzzle');
    void fonts;
  }

  private drawSideButton(
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    primary: boolean,
    title: string,
    sub: string,
  ): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const hover = !this.paused && !this.state.finished && inside(rect, this.pointerX, this.pointerY);

    ctx.fillStyle = primary ? p.accent : hover ? p.cardAlt : p.card;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = primary ? (hover ? p.onAccent : p.accentSoft) : hover ? p.accent : p.line;
    ctx.lineWidth = primary ? (hover ? 3 : 1) : hover ? 2 : 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

    const color = primary ? p.onAccent : p.text;
    this.text(ctx, title, rect.x + rect.w / 2, rect.y + rect.h * 0.43, {
      font: `800 ${fonts.button}px "Arial Black", Arial, sans-serif`,
      color,
      align: 'center',
      baseline: 'middle',
      maxWidth: rect.w - 16,
    });
    this.text(ctx, sub, rect.x + rect.w / 2, rect.y + rect.h * 0.72, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color,
      align: 'center',
      baseline: 'middle',
      maxWidth: rect.w - 16,
    });
  }

  private drawFooter(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { footer, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(footer.x, footer.y, footer.w, footer.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(footer.x + 0.5, footer.y + 0.5, footer.w - 1, footer.h - 1);
    this.text(
      ctx,
      '↑ ↓ move the picked line · ← → pick a line · Enter run · X skip · P pause    |    Mouse: click a line, its ▲▼ arrows, or RUN',
      footer.x + 12,
      footer.y + footer.h / 2,
      {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: p.text,
        baseline: 'middle',
        maxWidth: footer.w - 24,
      },
    );
  }

  private drawPauseOverlay(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { width: w, height: h, fonts } = this.layout;
    ctx.fillStyle = 'rgba(8, 10, 12, 0.62)';
    ctx.fillRect(0, 0, w, h);
    const panelW = clamp(w * 0.42, 280, 1400);
    const panelH = clamp(h * 0.3, 160, 700);
    const panel: Rect = { x: (w - panelW) / 2, y: (h - panelH) / 2, w: panelW, h: panelH };
    ctx.fillStyle = p.bgDeep;
    ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(panel.x + 1.5, panel.y + 1.5, panel.w - 3, panel.h - 3);
    this.text(ctx, 'PAUSED', w / 2, panel.y + panel.h * 0.38, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.ink,
      align: 'center',
      baseline: 'middle',
      maxWidth: panel.w - 40,
    });
    this.text(ctx, 'Press P or Enter to resume', w / 2, panel.y + panel.h * 0.64, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: p.text,
      align: 'center',
      baseline: 'middle',
      maxWidth: panel.w - 40,
    });
  }

  private drawFinishedOverlay(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { width: w, height: h, fonts } = this.layout;
    const summary = summarize(this.state);
    const score = computeScore(summary);
    const grade = gradeForScore(score);

    ctx.fillStyle = 'rgba(8, 10, 12, 0.66)';
    ctx.fillRect(0, 0, w, h);
    const panelW = clamp(w * 0.5, 320, 1500);
    const panelH = clamp(h * 0.42, 220, 900);
    const panel: Rect = { x: (w - panelW) / 2, y: (h - panelH) / 2, w: panelW, h: panelH };
    ctx.fillStyle = p.bgDeep;
    ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(panel.x + 1.5, panel.y + 1.5, panel.w - 3, panel.h - 3);

    const title = this.state.completedAll ? 'ALL PUZZLES SOLVED' : 'TIME UP';
    this.text(ctx, title, w / 2, panel.y + panel.h * 0.18, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.ink,
      align: 'center',
      baseline: 'middle',
      maxWidth: panel.w - 40,
    });
    this.text(ctx, `${Math.round(score * 100)}%`, w / 2, panel.y + panel.h * 0.44, {
      font: `800 ${Math.max(fonts.heading * 1.4, 30)}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'center',
      baseline: 'middle',
    });
    this.text(
      ctx,
      `${grade.toUpperCase()} · solved ${summary.stats.solved} of ${summary.config.expectedPuzzles} · runs ${summary.stats.runs}`,
      w / 2,
      panel.y + panel.h * 0.66,
      {
        font: `700 ${fonts.body}px Arial, sans-serif`,
        color: p.text,
        align: 'center',
        baseline: 'middle',
        maxWidth: panel.w - 40,
      },
    );
    this.text(ctx, 'The session is complete.', w / 2, panel.y + panel.h * 0.82, {
      font: `600 ${fonts.small}px Arial, sans-serif`,
      color: p.dim,
      align: 'center',
      baseline: 'middle',
      maxWidth: panel.w - 40,
    });
  }

  /* ---------------------------------------------------------------- helpers */

  private triangle(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    up: boolean,
    color: string,
  ): void {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    if (up) {
      ctx.moveTo(cx, cy - radius);
      ctx.lineTo(cx + radius, cy + radius);
      ctx.lineTo(cx - radius, cy + radius);
    } else {
      ctx.moveTo(cx, cy + radius);
      ctx.lineTo(cx + radius, cy - radius);
      ctx.lineTo(cx - radius, cy - radius);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private text(
    ctx: CanvasRenderingContext2D,
    value: string,
    x: number,
    y: number,
    options: {
      font: string;
      color: string;
      align?: CanvasTextAlign;
      baseline?: CanvasTextBaseline;
      maxWidth?: number;
    },
  ): void {
    ctx.save();
    ctx.font = options.font;
    ctx.fillStyle = options.color;
    ctx.textAlign = options.align ?? 'left';
    ctx.textBaseline = options.baseline ?? 'alphabetic';
    if (options.maxWidth !== undefined) {
      ctx.fillText(value, x, y, options.maxWidth);
    } else {
      ctx.fillText(value, x, y);
    }
    ctx.restore();
  }
}
