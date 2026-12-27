/**
 * Placement Puzzle — canvas presentation.
 *
 * Owns the canvas, animation loop and hit-test geometry. Input arrives only through
 * handleAction / handlePointer; no DOM listeners live here.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import type { BotWarning } from '../kit/bot';
import { resolvePlacementSkin, type PlacementSkin } from './skins';
import {
  BAY_AREA,
  MAX_STEP_MS,
  advancePlacement,
  anythingFits,
  buildResult,
  computeScore,
  createPlacementConfig,
  createPlacementState,
  cycleSelection,
  dimsOf,
  evaluatePlacement,
  fillRate,
  metricsFrom,
  moveCursor,
  placeSelected,
  placedAtCursor,
  removeAtCursor,
  removePiece,
  selectPiece,
  setCursorCell,
  summarize,
  toggleRotation,
  valueRate,
  type PlacementPiece,
  type PlacementState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  timerBar: Rect;
  bay: Rect;
  tray: Rect;
  grid: Rect;
  cellW: number;
  cellH: number;
  trayCards: Rect[];
  rotateButton: Rect;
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
  const heading = clamp(h * 0.052, 18, 38);
  const body = clamp(h * 0.028, 12, 22);
  const small = clamp(h * 0.021, 10, 16);
  const tiny = clamp(h * 0.018, 9, 13);

  const headerH = clamp(h * 0.15, 68, 140);
  const hintH = clamp(h * 0.05, 26, 44);
  const header: Rect = { x: margin, y: margin * 0.5, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 8, w: header.w, h: 6 };

  const contentTop = header.y + header.h + margin * 0.5;
  const contentBottom = h - hintH - margin * 0.8;
  const contentH = Math.max(140, contentBottom - contentTop);
  const gap = clamp(w * 0.014, 8, 20);

  const bay: Rect = { x: margin, y: contentTop, w: (w - margin * 2 - gap) * 0.6, h: contentH };
  const trayX = bay.x + bay.w + gap;
  const tray: Rect = { x: trayX, y: contentTop, w: Math.max(160, w - margin - trayX), h: contentH };

  const bayPad = clamp(bay.w * 0.025, 10, 24);
  const bayTitleH = clamp(bay.h * 0.1, 28, 58);
  const statusH = clamp(bay.h * 0.13, 36, 80);
  const gridAvailW = bay.w - bayPad * 2;
  const gridAvailH = bay.h - bayTitleH - statusH - bayPad * 1.2;
  const cellW = Math.max(18, Math.floor(Math.min(gridAvailW / 6, gridAvailH / 4)));
  const cellH = cellW;
  const gridW = cellW * 6;
  const gridH = cellH * 4;
  const grid: Rect = {
    x: bay.x + bayPad + (gridAvailW - gridW) / 2,
    y: bay.y + bayTitleH,
    w: gridW,
    h: gridH,
  };

  const trayPad = clamp(tray.w * 0.03, 10, 20);
  const trayTitleH = clamp(tray.h * 0.1, 28, 58);
  const rotateW = clamp(tray.w * 0.36, 110, 210);
  const rotateH = clamp(trayTitleH - 14, 28, 46);
  const rotateButton: Rect = {
    x: tray.x + tray.w - trayPad - rotateW,
    y: tray.y + Math.max(6, (trayTitleH - rotateH) / 2),
    w: rotateW,
    h: rotateH,
  };

  const cardsTop = tray.y + trayTitleH + trayPad * 0.5;
  const cardsBottom = tray.y + tray.h - trayPad;
  const cardGap = clamp(tray.w * 0.025, 6, 14);
  const cardW = Math.max(60, (tray.w - trayPad * 2 - cardGap) / 2);
  const cardH = Math.max(40, (cardsBottom - cardsTop - cardGap * 3) / 4);
  const trayCards: Rect[] = [];
  for (let i = 0; i < 8; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    trayCards.push({
      x: tray.x + trayPad + col * (cardW + cardGap),
      y: cardsTop + row * (cardH + cardGap),
      w: cardW,
      h: cardH,
    });
  }

  const hint: Rect = { x: margin, y: h - hintH - margin * 0.35, w: w - margin * 2, h: hintH };
  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    bay,
    tray,
    grid,
    cellW,
    cellH,
    trayCards,
    rotateButton,
    hint,
    fonts: { tiny, small, body, heading },
  };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

interface PlacementTarget {
  readonly x: number;
  readonly y: number;
  readonly rotated: boolean;
  readonly w: number;
  readonly h: number;
}

interface PlannedStep {
  readonly key: string;
  readonly action: MinigameAction;
  readonly target: PlacementTarget | null;
}

/** A stuck player is shown one place the piece fits after this long. */
const HINT_AFTER_MS = 9000;
/** Right across the bay, down it, a turn and a place: no piece needs more presses than this. */
const PRESSES_PER_PIECE = 10;

export class PlacementPuzzleGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: PlacementSkin;
  private readonly state: PlacementState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: Layout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private flash: Flash | null = null;
  private shake = 0;
  private pressPulse = 0;
  private warnings: BotWarning[] = [];
  private warningKey = '';
  private warningAtMs = -1000;
  private warningSerial = 0;
  /** Presses since the last piece went in, and when that was. */
  private pressesThisPiece = 0;
  private lastPlacedAtMs = 0;
  private size = { width: 0, height: 0 };

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolvePlacementSkin(input);
    this.state = createPlacementState(createPlacementConfig(input), this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'placement_puzzle';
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

  debugSnapshot(): { score: number; metrics: Record<string, number>; warnings: readonly BotWarning[] } {
    const summary = summarize(this.state);
    return { score: computeScore(summary), metrics: metricsFrom(summary), warnings: this.warnings };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /* ------------------------------------------------------------------- input */

  /** Controls: arrows move, Tab picks a piece, Enter places, X rotates, Backspace removes, P pauses. */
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
    this.noteInput();
    this.pressPulse = 220;

    switch (action) {
      case 'up':
        moveCursor(this.state, 0, -1);
        break;
      case 'down':
        moveCursor(this.state, 0, 1);
        break;
      case 'left':
        moveCursor(this.state, -1, 0);
        break;
      case 'right':
        moveCursor(this.state, 1, 0);
        break;
      case 'confirm':
        this.place();
        break;
      case 'alt':
        this.rotate();
        break;
      case 'back':
        this.remove();
        break;
      case 'tab_next': {
        const piece = cycleSelection(this.state, 1);
        if (piece) this.setFlash(`In hand: ${piece.label}`, this.skin.palette.accentSoft);
        break;
      }
      case 'tab_prev': {
        const piece = cycleSelection(this.state, -1);
        if (piece) this.setFlash(`In hand: ${piece.label}`, this.skin.palette.accentSoft);
        break;
      }
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    if (pointer.kind === 'move') {
      if (this.paused || this.state.finished) return;
      const cell = this.cellAt(pointer.x, pointer.y);
      if (cell) setCursorCell(this.state, cell.x, cell.y);
      return;
    }
    if (pointer.kind !== 'down' || this.paused || this.state.finished) return;
    this.pressPulse = 220;

    if (inside(this.layout.rotateButton, pointer.x, pointer.y)) {
      this.rotate();
      return;
    }

    const cardIndex = this.layout.trayCards.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (cardIndex >= 0) {
      const piece = this.state.pieces[cardIndex];
      if (!piece) return;
      if (piece.placed) {
        removePiece(this.state, cardIndex);
        this.setFlash(`${piece.label} returned to the tray`, this.skin.palette.dim);
      } else if (selectPiece(this.state, cardIndex)) {
        this.setFlash(`In hand: ${piece.label}`, this.skin.palette.accentSoft);
      }
      return;
    }

    const cell = this.cellAt(pointer.x, pointer.y);
    if (!cell) return;
    setCursorCell(this.state, cell.x, cell.y);
    const selected = this.state.selectedIndex >= 0 ? this.state.pieces[this.state.selectedIndex] : null;
    if (selected && !selected.placed && evaluatePlacement(this.state, this.state.selectedIndex, cell.x, cell.y).valid) {
      this.place();
      return;
    }
    if (placedAtCursor(this.state)) {
      this.remove();
      return;
    }
    this.place();
  }

  private cellAt(x: number, y: number): { x: number; y: number } | null {
    const { grid, cellW, cellH } = this.layout;
    if (x < grid.x || y < grid.y || x >= grid.x + grid.w || y >= grid.y + grid.h) return null;
    return {
      x: clamp(Math.floor((x - grid.x) / cellW), 0, 5),
      y: clamp(Math.floor((y - grid.y) / cellH), 0, 3),
    };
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
      advancePlacement(this.state, dt, this.callbacks.rng);
      this.updateWarnings();
      this.callbacks.onProgress?.(clamp(this.state.elapsedMs / Math.max(1, this.state.config.totalMs), 0, 1));
      if (this.state.finished) this.finish();
    }
    if (this.flash) {
      this.flash.life -= dt;
      if (this.flash.life <= 0) this.flash = null;
    }
    this.shake = Math.max(0, this.shake - dt);
    this.pressPulse = Math.max(0, this.pressPulse - dt);
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private place(): void {
    const outcome = placeSelected(this.state);
    const p = this.skin.palette;
    if (outcome.kind === 'placed') {
      this.setFlash(outcome.message, p.good);
      this.pressesThisPiece = 0;
      this.lastPlacedAtMs = this.state.elapsedMs;
    }
    else if (outcome.kind === 'invalid') {
      this.setFlash(outcome.message, p.bad);
      this.shake = 180;
    } else this.setFlash(outcome.message, p.dim);
  }

  private rotate(): void {
    const changed = toggleRotation(this.state);
    const p = this.skin.palette;
    this.setFlash(this.state.lastMessage ?? 'No piece in hand', changed ? p.accentSoft : p.warn);
  }

  private remove(): void {
    const piece = removeAtCursor(this.state);
    const p = this.skin.palette;
    if (piece) this.setFlash(`${piece.label} returned to the tray`, p.good);
    else this.setFlash(this.state.lastMessage ?? 'No piece to remove here', p.dim);
  }

  /** A bay cell where the selected piece fits. Shown as an outline only to a player who is stuck. */
  private targetFor(index: number): PlacementTarget | null {
    const piece = this.state.pieces[index];
    if (!piece || piece.placed) return null;
    const original = piece.rotated;
    const rotations = piece.baseW === piece.baseH ? [original] : [original, !original];
    try {
      for (const rotated of rotations) {
        piece.rotated = rotated;
        const dims = dimsOf(piece);
        const rows = piece.tag === 'fragile'
          ? Array.from({ length: 4 - dims.h + 1 }, (_, i) => i)
          : Array.from({ length: 4 - dims.h + 1 }, (_, i) => 4 - dims.h - i);
        for (const y of rows) {
          for (let x = 0; x <= 6 - dims.w; x += 1) {
            if (evaluatePlacement(this.state, index, x, y).valid) {
              return { x, y, rotated, w: dims.w, h: dims.h };
            }
          }
        }
      }
    } finally {
      piece.rotated = original;
    }
    return null;
  }

  /** A tiny, deterministic step plan keeps the target legible and gives the playability bot a fair cue. */
  private plannedStep(): PlannedStep | null {
    if (this.state.finished || this.state.selectedIndex < 0) return null;
    const piece = this.state.pieces[this.state.selectedIndex];
    if (!piece || piece.placed) return null;
    const target = this.targetFor(this.state.selectedIndex);
    if (!target) {
      return { key: `${piece.id}:next`, action: 'tab_next', target: null };
    }
    if (piece.rotated !== target.rotated) {
      return { key: `${piece.id}:turn:${target.x}:${target.y}`, action: 'alt', target };
    }
    if (this.state.cursor.x !== target.x) {
      const action = this.state.cursor.x < target.x ? 'right' : 'left';
      return { key: `${piece.id}:${action}:${this.state.cursor.x}:${this.state.cursor.y}:${target.x}:${target.y}`, action, target };
    }
    if (this.state.cursor.y !== target.y) {
      const action = this.state.cursor.y < target.y ? 'down' : 'up';
      return { key: `${piece.id}:${action}:${this.state.cursor.x}:${this.state.cursor.y}:${target.x}:${target.y}`, action, target };
    }
    return { key: `${piece.id}:place:${target.x}:${target.y}`, action: 'confirm', target };
  }

  /** Any tidy way of loading is fine. Only flailing costs: far more presses than a piece could need. */
  private noteInput(): void {
    // Once nothing left will fit, looking through the pieces while the van goes is not flailing.
    if (!anythingFits(this.state)) return;
    this.pressesThisPiece += 1;
    if (this.pressesThisPiece > PRESSES_PER_PIECE) this.state.stats.misinputs += 1;
  }

  private updateWarnings(): void {
    const step = this.plannedStep();
    if (!step) {
      this.warningKey = '';
      return;
    }
    if (this.warningKey === step.key && this.state.elapsedMs - this.warningAtMs < 700) return;
    this.warningKey = step.key;
    this.warningAtMs = this.state.elapsedMs;
    const opposite: Partial<Record<MinigameAction, MinigameAction[]>> = {
      up: ['down'], down: ['up'], left: ['right'], right: ['left'],
      confirm: ['back'], alt: ['confirm'], tab_next: ['tab_prev'],
    };
    this.warnings.push({
      id: `pack-${++this.warningSerial}`,
      atMs: this.state.elapsedMs,
      action: step.action,
      alternatives: opposite[step.action] ?? [],
    });
    if (this.warnings.length > 80) this.warnings.splice(0, this.warnings.length - 80);
  }

  private setFlash(text: string, color: string, life = 1300): void {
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
    message.textContent = 'Placement Puzzle: this display could not give the canvas a 2D context.';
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
    this.drawBay(ctx);
    this.drawTray(ctx);
    this.drawPressFx(ctx);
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
        `${Math.round(score * 100)}% · value ${Math.round(valueRate(summary) * 100)}% · fill ${Math.round(fillRate(summary) * 100)}%`,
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
      this.text(ctx, 'Enter or Escape resumes the load', w / 2, boxY + boxH * 0.74, {
        font: `${this.layout.fonts.body}px Arial, sans-serif`,
        color: p.dim,
        align: 'center',
      });
    }
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, timerBar, fonts } = this.layout;
    const totalMs = Math.max(1, this.state.config.totalMs);
    const remainingSec = Math.max(0, (totalMs - this.state.elapsedMs) / 1000);

    // A short view through the van's rear window: road dashes move beneath the load all shift.
    const roadY = header.y + header.h * 0.76;
    const dash = Math.max(12, Math.min(24, header.w / 46));
    const gap = dash * 1.8;
    const offset = (this.state.elapsedMs * 0.13) % gap;
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = p.accentSoft;
    for (let x = header.x - gap + offset; x < header.x + header.w; x += gap) {
      ctx.fillRect(x, roadY, dash, Math.max(3, fonts.tiny * 0.4));
    }
    ctx.restore();

    this.text(ctx, this.skin.venue, header.x, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      maxWidth: header.w * 0.7,
    });
    const summary = summarize(this.state);
    this.text(ctx, `${Math.round(computeScore(summary) * 100)}%`, header.x + header.w, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });
    this.text(
      ctx,
      `LOAD ${Math.min(this.state.config.loadsTotal, this.state.loadIndex + 1)}/${this.state.config.loadsTotal} · ${Math.ceil(this.state.loadRemainingMs / 1000)}s`,
      header.x + header.w,
      header.y + fonts.heading + fonts.small + 4,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.dim, align: 'right' },
    );

    ctx.fillStyle = p.panel;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w, timerBar.h);
    const elapsed = clamp(this.state.elapsedMs / totalMs, 0, 1);
    ctx.fillStyle = remainingSec < 10 ? p.bad : p.accent;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w * elapsed, timerBar.h);
  }

  private drawBay(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { bay, grid, cellW, cellH, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(bay.x, bay.y, bay.w, bay.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(bay.x + 0.5, bay.y + 0.5, bay.w - 1, bay.h - 1);

    const bayPad = clamp(bay.w * 0.025, 10, 24);
    this.text(ctx, 'BAY', bay.x + bayPad, bay.y + fonts.body + 6, {
      font: `800 ${fonts.body}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      maxWidth: bay.w * 0.6,
    });
    this.text(ctx, `TARGET ${this.state.targetValue}`, bay.x + bay.w - bayPad, bay.y + fonts.body + 6, {
      font: `800 ${fonts.small}px "Courier New", monospace`,
      color: p.accent,
      align: 'right',
    });
    this.text(ctx, 'F: nothing on top · H: on the floor', bay.x + bay.w - bayPad, bay.y + fonts.body + fonts.small + 8, {
      font: `${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      align: 'right',
    });

    // Grid cells.
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        const x = grid.x + c * cellW;
        const y = grid.y + r * cellH;
        ctx.fillStyle = p.card;
        ctx.fillRect(x, y, cellW, cellH);
        ctx.strokeStyle = p.line;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);
      }
    }
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(grid.x + 1, grid.y + 1, grid.w - 2, grid.h - 2);

    // Placed pieces.
    ctx.save();
    if (this.shake > 0) ctx.translate(Math.sin(this.shake * 0.4) * 4, 0);
    for (const piece of this.state.pieces) {
      if (!piece.placed) continue;
      this.drawPlacedPiece(ctx, piece);
    }
    ctx.restore();

    // Cursor cell and ghost preview.
    const selected = this.state.selectedIndex >= 0 ? this.state.pieces[this.state.selectedIndex] : null;
    const cursorX = grid.x + this.state.cursor.x * cellW;
    const cursorY = grid.y + this.state.cursor.y * cellH;
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(cursorX + 2, cursorY + 2, cellW - 4, cellH - 4);

    if (selected && !selected.placed && !this.state.finished) {
      const check = evaluatePlacement(this.state, this.state.selectedIndex, this.state.cursor.x, this.state.cursor.y);
      const dims = dimsOf(selected);
      const color = check.valid ? p.good : p.bad;
      ctx.save();
      ctx.globalAlpha = check.valid ? 0.38 : 0.32;
      ctx.fillStyle = color;
      for (let dy = 0; dy < dims.h; dy++) {
        for (let dx = 0; dx < dims.w; dx++) {
          const c = this.state.cursor.x + dx;
          const r = this.state.cursor.y + dy;
          if (c < 0 || c >= 6 || r < 0 || r >= 4) continue;
          ctx.fillRect(grid.x + c * cellW, grid.y + r * cellH, cellW, cellH);
        }
      }
      ctx.restore();
      if (this.state.cursor.x + dims.w <= 6 && this.state.cursor.y + dims.h <= 4) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.strokeRect(
          grid.x + this.state.cursor.x * cellW + 2,
          grid.y + this.state.cursor.y * cellH + 2,
          dims.w * cellW - 4,
          dims.h * cellH - 4,
        );
      }
    }

    const stuck = this.state.elapsedMs - this.lastPlacedAtMs >= HINT_AFTER_MS;
    const plan = stuck && selected && !selected.placed ? this.targetFor(this.state.selectedIndex) : null;
    if (plan && (plan.x !== this.state.cursor.x || plan.y !== this.state.cursor.y || plan.rotated !== selected?.rotated)) {
      const targetX = grid.x + plan.x * cellW;
      const targetY = grid.y + plan.y * cellH;
      const targetW = plan.w * cellW;
      const targetH = plan.h * cellH;
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = p.warn;
      ctx.fillRect(targetX, targetY, targetW, targetH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = p.warn;
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(targetX + 2, targetY + 2, targetW - 4, targetH - 4);
      ctx.setLineDash([]);
      const fromX = grid.x + (this.state.cursor.x + 0.5) * cellW;
      const fromY = grid.y + (this.state.cursor.y + 0.5) * cellH;
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(targetX + targetW / 2, targetY + targetH / 2);
      ctx.stroke();
      if (plan.rotated !== selected?.rotated) this.text(ctx, '↻', targetX + targetW / 2, targetY + targetH / 2, {
        font: `800 ${fonts.heading}px Arial, sans-serif`, color: p.text, align: 'center',
      });
      ctx.restore();
    }

    // In-hand line stays compact.
    const statusY = grid.y + grid.h + fonts.small + 8;
    if (selected && !selected.placed) {
      const dims = dimsOf(selected);
      this.text(
        ctx,
        `${dims.w}×${dims.h} · ${selected.value}${selected.tag === 'fragile' ? ' · F' : selected.tag === 'heavy' ? ' · H' : ''}`,
        bay.x + bayPad,
        statusY,
        { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.text, maxWidth: bay.w - bayPad * 2 },
      );
    }
    if (this.flash) this.text(ctx, this.flash.text, bay.x + bayPad, statusY + fonts.body + 4, {
      font: `700 ${fonts.body}px Arial, sans-serif`, color: this.flash.color, maxWidth: bay.w - bayPad * 2,
    });
  }

  private drawPlacedPiece(ctx: CanvasRenderingContext2D, piece: PlacementPiece): void {
    if (!piece.placed) return;
    const p = this.skin.palette;
    const { grid, cellW, cellH } = this.layout;
    const dims = dimsOf(piece);
    const x = grid.x + piece.placed.x * cellW;
    const y = grid.y + piece.placed.y * cellH;
    const w = dims.w * cellW;
    const h = dims.h * cellH;

    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = p.accentSoft;
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);

    if (piece.tag !== 'none') {
      const letter = piece.tag === 'fragile' ? 'F' : 'H';
      const box = clamp(Math.min(cellW, cellH) * 0.26, 14, 26);
      ctx.fillStyle = p.ink;
      ctx.fillRect(x + 7, y + 7, box, box);
      this.text(ctx, letter, x + 7 + box / 2, y + 7 + box * 0.74, {
        font: `800 ${box * 0.72}px "Arial Black", Arial, sans-serif`,
        color: p.card,
        align: 'center',
      });
    }

    const valueSize = clamp(Math.min(cellW, cellH) * 0.34, 14, 38);
    this.text(ctx, String(piece.value), x + w / 2, y + h * 0.54, {
      font: `800 ${valueSize}px "Arial Black", Arial, sans-serif`,
      color: p.ink,
      align: 'center',
      maxWidth: w - 12,
    });
    ctx.restore();
  }

  private drawTray(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { tray, trayCards, rotateButton, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(tray.x, tray.y, tray.w, tray.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(tray.x + 0.5, tray.y + 0.5, tray.w - 1, tray.h - 1);

    const trayPad = clamp(tray.w * 0.03, 10, 20);
    this.text(ctx, 'LOAD', tray.x + trayPad, tray.y + fonts.body + 6, {
      font: `800 ${fonts.body}px "Arial Black", Arial, sans-serif`,
      color: p.text,
    });

    // Rotate button.
    ctx.fillStyle = p.card;
    ctx.fillRect(rotateButton.x, rotateButton.y, rotateButton.w, rotateButton.h);
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(rotateButton.x + 1, rotateButton.y + 1, rotateButton.w - 2, rotateButton.h - 2);
    this.text(ctx, 'TURN', rotateButton.x + rotateButton.w / 2, rotateButton.y + rotateButton.h / 2 + fonts.small * 0.36, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
      align: 'center',
    });

    for (let i = 0; i < trayCards.length; i++) {
      const rect = trayCards[i]!;
      const piece = this.state.pieces[i];
      if (!piece) continue;
      const sway = Math.sin(this.state.elapsedMs / 145 + i * 1.17) * 7;
      ctx.save();
      ctx.translate(0, sway);
      const isSelected = i === this.state.selectedIndex && !piece.placed;
      ctx.fillStyle = piece.placed ? p.cardAlt : isSelected ? p.panel : p.card;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = isSelected ? p.accent : p.line;
      ctx.lineWidth = isSelected ? 3 : 1;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

      const padX = 9;
      const dims = dimsOf(piece);
      const iconW = Math.min(rect.w * 0.34, dims.w * 12);
      const iconH = Math.min(rect.h * 0.35, dims.h * 9);
      const iconX = rect.x + padX;
      const iconY = rect.y + rect.h * 0.46 - iconH / 2;
      ctx.fillStyle = piece.placed ? p.cardAlt : p.accentSoft;
      ctx.fillRect(iconX, iconY, iconW, iconH);
      ctx.strokeStyle = piece.placed ? p.dim : p.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(iconX, iconY, iconW, iconH);
      this.text(ctx, `${dims.w}×${dims.h}`, rect.x + rect.w * 0.62, rect.y + rect.h * 0.44, {
        font: `700 ${fonts.small}px "Courier New", monospace`,
        color: p.dim,
      });
      this.text(ctx, String(piece.value), rect.x + rect.w - padX, rect.y + rect.h * 0.44, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: p.accent,
        align: 'right',
      });
      if (piece.tag !== 'none') this.text(ctx, piece.tag === 'fragile' ? 'F' : 'H', rect.x + padX, rect.y + rect.h - 5, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: piece.tag === 'fragile' ? p.warn : p.accent,
      });
      if (isSelected) {
        this.text(ctx, '›', rect.x + rect.w - padX, rect.y + rect.h - 5, {
          font: `800 ${fonts.tiny}px "Courier New", monospace`,
          color: p.accentSoft,
          align: 'right',
        });
      }
      ctx.restore();
    }
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(hint.x, hint.y, hint.w, hint.h);
    this.text(
      ctx,
      'ARROWS MOVE · TAB PICK · X TURN · ENTER PLACE',
      hint.x + 12,
      hint.y + hint.h / 2 + fonts.small * 0.35,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.text, maxWidth: hint.w - 24 },
    );
  }

  private drawPressFx(ctx: CanvasRenderingContext2D): void {
    if (this.pressPulse <= 0) return;
    const { grid, cellW, cellH } = this.layout;
    const cx = grid.x + (this.state.cursor.x + 0.5) * cellW;
    const cy = grid.y + (this.state.cursor.y + 0.5) * cellH;
    const strength = this.pressPulse / 220;
    const inner = Math.min(cellW, cellH) * 0.36;
    const outer = inner + (1 - strength) * Math.min(cellW, cellH) * 0.28;
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.strokeStyle = this.skin.palette.accentSoft;
    ctx.lineWidth = Math.max(2, 3 * this.layout.width / 1280);
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.stroke();
    }
    ctx.restore();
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

export { BAY_AREA };
