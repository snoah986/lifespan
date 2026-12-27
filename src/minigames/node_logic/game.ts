/**
 * Node Logic — canvas presentation.
 *
 * The class owns the canvas, the animation loop and the hit-test geometry, so `destroy()` frees
 * all of it. Input only arrives through `handleAction` / `handlePointer`; no DOM listeners live
 * here.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import type { BotWarning } from '../kit/bot';
import { resolveNodeSkin, type NodeSkin } from './skins';
import {
  BOARD_SOLVED_PAUSE_MS,
  NODE_INSTRUCTION,
  MAX_STEP_MS,
  advanceNode,
  analyzeBoard,
  buildResult,
  clearBoard,
  computeScore,
  createNodeConfig,
  createNodeState,
  cursorNeighbour,
  metricsFrom,
  moveCursor,
  summarize,
  toggleLink,
  type BoardAnalysis,
  type BoardLink,
  type CursorDirection,
  type NodeState,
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
  boardRect: Rect;
  panelRect: Rect;
  hint: Rect;
  /** Pixel centre of each junction, indexed like board nodes. */
  nodeX: number[];
  nodeY: number[];
  cellW: number;
  cellH: number;
  loadBox: { w: number; h: number };
  /** 1 at 1080p, scales line weights and radii together with the type. */
  ui: number;
  fonts: { heading: number; body: number; small: number; tiny: number };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeLayout(width: number, height: number, cols: number, rows: number): Layout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const ui = clamp(h / 1080, 0.55, 3);
  const margin = clamp(w * 0.03, 14, 64);
  const heading = clamp(h * 0.036, 18, 72);
  const body = clamp(h * 0.026, 13, 52);
  const small = clamp(h * 0.021, 11, 42);
  const tiny = clamp(h * 0.018, 10, 34);

  const headerH = clamp(h * 0.14, 84, 260);
  const hintH = clamp(h * 0.052, 30, 92);
  const header: Rect = { x: margin, y: margin * 0.45, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 10, w: header.w, h: Math.max(6, 8 * ui) };

  const contentTop = header.y + header.h + margin * 0.45;
  const hint: Rect = { x: margin, y: h - hintH - margin * 0.3, w: w - margin * 2, h: hintH };
  const contentBottom = hint.y - margin * 0.4;
  const contentH = Math.max(120, contentBottom - contentTop);
  const gap = clamp(w * 0.018, 10, 36);
  const panelW = clamp(w * 0.26, 200, 560);
  const boardRect: Rect = { x: margin, y: contentTop, w: Math.max(160, w - margin * 2 - gap - panelW), h: contentH };
  const panelRect: Rect = { x: boardRect.x + boardRect.w + gap, y: contentTop, w: panelW, h: contentH };

  const padX = clamp(boardRect.w * 0.075, 40, 130);
  const padY = clamp(boardRect.h * 0.13, 44, 150);
  const innerW = Math.max(40, boardRect.w - padX * 2);
  const innerH = Math.max(40, boardRect.h - padY * 2);
  const nodeX: number[] = [];
  const nodeY: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      nodeX.push(cols <= 1 ? boardRect.x + boardRect.w / 2 : boardRect.x + padX + (innerW * c) / (cols - 1));
      nodeY.push(rows <= 1 ? boardRect.y + boardRect.h / 2 : boardRect.y + padY + (innerH * r) / (rows - 1));
    }
  }
  const cellW = cols > 1 ? innerW / (cols - 1) : innerW;
  const cellH = rows > 1 ? innerH / (rows - 1) : innerH;
  const loadBox = { w: clamp(cellW * 0.62, 96, 166), h: clamp(cellH * 0.42, 40, 80) };

  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    boardRect,
    panelRect,
    hint,
    nodeX,
    nodeY,
    cellW,
    cellH,
    loadBox,
    ui,
    fonts: { heading, body, small, tiny },
  };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function pointSegmentDistance(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** A stuck player gets a hint after this long without getting anywhere. */
const HINT_AFTER_MS = 9000;

export class NodeLogicGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: NodeSkin;
  private readonly state: NodeState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: Layout;
  private analysis: BoardAnalysis;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private flash: Flash | null = null;
  private shake = 0;
  private warnings: BotWarning[] = [];
  private warningKey = '';
  private warningAtMs = -1000;
  private warningSerial = 0;
  /** When the board last moved on; the glowing hint waits HINT_AFTER_MS from here. */
  private progressKey = '';
  private progressAtMs = 0;
  private size = { width: 0, height: 0 };

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveNodeSkin(input);
    this.state = createNodeState(createNodeConfig(input), this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'node_logic';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ${NODE_INSTRUCTION}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeLayout(measured.width, measured.height, this.state.board.cols, this.state.board.rows);
    this.analysis = analyzeBoard(this.state.board, this.state.on);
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
    this.layout = computeLayout(measured.width, measured.height, this.state.board.cols, this.state.board.rows);
    this.applyCanvasSize();
  }

  /** Live read-only view for the shared debug harness. */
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

  /**
   * Controls: arrows select a wire, Enter/Space switches it on or off, X/Shift clears the board,
   * P/Start pauses. Only presses act.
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
      case 'down':
      case 'left':
      case 'right':
        this.state.hover = null;
        moveCursor(this.state, action as CursorDirection);
        break;
      case 'confirm':
        this.activate(this.state.cursor);
        break;
      case 'alt':
        this.testSelectedLink();
        break;
      case 'back':
        if (clearBoard(this.state)) this.setFlash('BOARD CLEAR', this.skin.palette.warn);
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    const hit = this.linkAt(pointer.x, pointer.y);
    this.state.hover = hit;
    if (pointer.kind !== 'down' || this.paused || this.state.finished) return;
    if (hit === null) return;
    this.state.cursor = hit;
    this.activate(hit);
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
      advanceNode(this.state, dt, this.callbacks.rng);
      this.updateWarnings();
      this.callbacks.onProgress?.(clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1));
      if (this.state.finished) this.finish();
    }
    if (!this.paused) {
      if (this.flash) {
        this.flash.life -= dt;
        if (this.flash.life <= 0) this.flash = null;
      }
      this.shake = Math.max(0, this.shake - dt);
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private activate(linkId: number): void {
    const outcome = toggleLink(this.state, linkId);
    const p = this.skin.palette;
    if (outcome.kind === 'on' && outcome.solved) {
      this.setFlash('LIGHTS ON', p.good);
    } else if (outcome.kind === 'on') {
      this.setFlash('WIRE ON', p.accentSoft);
    } else if (outcome.kind === 'off') {
      this.setFlash('WIRE OFF', p.dim);
    } else if (outcome.kind === 'overload') {
      this.setFlash('TRIP', p.bad);
      this.shake = 160;
    } else if (outcome.kind === 'loop') {
      this.setFlash('LOOP', p.warn);
    }
  }

  /** Probe a switch without changing the circuit or counting it as a failed attempt. */
  private testSelectedLink(): void {
    const link = this.state.board.links[this.state.cursor];
    if (!link) return;
    const p = this.skin.palette;
    if (this.state.on[link.id]) {
      const amps = this.analysis.current[link.id] ?? 0;
      this.setFlash(this.analysis.powered[link.id] ? `LIVE ${amps}A` : 'NO FEED', p.warn);
      return;
    }
    const probe: NodeState = {
      ...this.state,
      on: this.state.on.slice(),
      stats: { ...this.state.stats, boardTimes: this.state.stats.boardTimes.slice() },
    };
    const result = toggleLink(probe, link.id);
    if (result.kind === 'on') this.setFlash('SAFE', p.good);
    else if (result.kind === 'overload') this.setFlash(`TRIP ${result.current}/${result.rating}A`, p.bad);
    else if (result.kind === 'loop') this.setFlash('LOOP', p.warn);
  }

  /** The hint: one good wire glows, but only for a player who has been stuck for a while. */
  private hintedWire(): number | null {
    return this.state.elapsedMs - this.progressAtMs >= HINT_AFTER_MS ? this.safeTarget() : null;
  }

  /** The next wire on a route that works. The test players read this; people only see it through hintedWire. */
  private safeTarget(): number | null {
    if (this.state.solvedAtMs !== null || this.state.finished) return null;
    return this.state.board.solution.find((id) => !this.state.on[id]) ?? null;
  }

  private directionTo(linkId: number): MinigameAction | null {
    if (this.state.cursor === linkId) return 'confirm';
    const directions: CursorDirection[] = ['up', 'down', 'left', 'right'];
    const queue: Array<{ id: number; first: CursorDirection | null }> = [{ id: this.state.cursor, first: null }];
    const seen = new Set<number>([this.state.cursor]);
    for (let head = 0; head < queue.length; head += 1) {
      const current = queue[head];
      if (!current) continue;
      for (const direction of directions) {
        const next = cursorNeighbour(this.state.board, current.id, direction);
        if (next === current.id || seen.has(next)) continue;
        const first = current.first ?? direction;
        if (next === linkId) return first;
        seen.add(next);
        queue.push({ id: next, first });
      }
    }
    return null;
  }

  private updateWarnings(): void {
    const target = this.safeTarget();
    const progress = `${this.state.board.index}:${target}`;
    if (progress !== this.progressKey) {
      this.progressKey = progress;
      this.progressAtMs = this.state.elapsedMs;
    }
    if (target === null) {
      this.warningKey = '';
      return;
    }
    const action = this.directionTo(target);
    if (!action) return;
    const key = `${this.state.board.index}:${target}:${this.state.cursor}:${action}`;
    if (this.warningKey === key && this.state.elapsedMs - this.warningAtMs < 700) return;
    this.warningKey = key;
    this.warningAtMs = this.state.elapsedMs;
    const alternatives: MinigameAction[] = action === 'confirm'
      ? ['left', 'right', 'alt']
      : ['up', 'down', 'left', 'right', 'confirm'].filter((candidate) => candidate !== action) as MinigameAction[];
    this.warnings.push({
      id: `fuse-${++this.warningSerial}`,
      atMs: this.state.elapsedMs,
      action,
      alternatives,
    });
    if (this.warnings.length > 80) this.warnings.splice(0, this.warnings.length - 80);
  }

  private setFlash(text: string, color: string): void {
    this.flash = { text, color, life: 1600 };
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

  private linkAt(x: number, y: number): number | null {
    const { boardRect, nodeX, nodeY, cellW, cellH } = this.layout;
    if (!inside(boardRect, x, y)) return null;
    const radius = clamp(Math.min(cellW, cellH) * 0.22, 14, 40);
    let best: number | null = null;
    let bestDist = radius;
    for (const link of this.state.board.links) {
      const x1 = nodeX[link.a] ?? 0;
      const y1 = nodeY[link.a] ?? 0;
      const x2 = nodeX[link.b] ?? 0;
      const y2 = nodeY[link.b] ?? 0;
      const dist = pointSegmentDistance(x, y, x1, y1, x2, y2);
      if (dist < bestDist) {
        bestDist = dist;
        best = link.id;
      }
    }
    return best;
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Node Logic: this display could not give the canvas a 2D context.';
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

    this.analysis = analyzeBoard(this.state.board, this.state.on);
    this.drawHeader(ctx);
    this.drawBoard(ctx);
    this.drawPanel(ctx);
    this.drawHint(ctx);

    if (this.paused && !this.state.finished) this.drawPauseOverlay(ctx);
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, timerBar, fonts, ui } = this.layout;
    const summary = summarize(this.state);
    const score = computeScore(summary);
    const board = this.state.board;
    const remaining = Math.max(0, this.state.config.sessionSeconds - this.state.elapsedMs / 1000);

    const baseA = header.y + fonts.heading;
    this.text(ctx, this.skin.venue, header.x, baseA, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      maxWidth: header.w * 0.62,
    });
    this.text(ctx, `${Math.round(score * 100)}%`, header.x + header.w, baseA, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });

    const baseB = baseA + fonts.body + 6 * ui;
    this.text(ctx, `LIGHTS ${this.state.fedLoads}/${board.loads.length}`, header.x + header.w, baseB, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });

    const baseC = baseB + fonts.small + 8 * ui;
    if (this.flash) {
      ctx.save();
      ctx.globalAlpha = clamp(this.flash.life / 350, 0, 1);
      this.text(ctx, this.flash.text, header.x, baseC, {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: this.flash.color,
        maxWidth: header.w * 0.7,
      });
      ctx.restore();
    }
    this.text(ctx, `${Math.ceil(remaining)}s`, header.x + header.w, baseC, {
      font: `700 ${fonts.small}px "Courier New", monospace`,
      color: remaining <= 10 ? p.bad : p.dim,
      align: 'right',
    });

    ctx.save();
    roundRectPath(ctx, timerBar.x, timerBar.y, timerBar.w, timerBar.h, timerBar.h / 2);
    ctx.fillStyle = p.line;
    ctx.fill();
    const elapsed = clamp01(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000));
    if (elapsed > 0) {
      roundRectPath(ctx, timerBar.x, timerBar.y, Math.max(timerBar.h, timerBar.w * elapsed), timerBar.h, timerBar.h / 2);
      ctx.fillStyle = remaining <= 10 ? p.bad : p.accent;
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBoard(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { boardRect, nodeX, nodeY, fonts, ui } = this.layout;
    const board = this.state.board;
    const boost = this.shake > 0 && this.flash?.color === p.bad ? Math.sin(this.shake * 0.4) * 4 : 0;

    ctx.save();
    ctx.translate(boost, 0);
    roundRectPath(ctx, boardRect.x, boardRect.y, boardRect.w, boardRect.h, 12 * ui);
    ctx.fillStyle = p.panel;
    ctx.fill();
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Wires: plain first, then hovered, then the selected wire on top.
    const order = board.links
      .map((link) => link.id)
      .filter((id) => id !== this.state.cursor && id !== this.state.hover);
    const hovered = this.state.hover !== null && this.state.hover !== this.state.cursor ? this.state.hover : null;
    if (hovered !== null) order.push(hovered);
    if (board.links[this.state.cursor]) order.push(this.state.cursor);
    for (const id of order) {
      const link = board.links[id];
      if (link) this.drawWire(ctx, link, id === this.state.cursor, id === hovered);
    }
    this.drawTestTrace(ctx);

    // Junctions, loads and the mains feed.
    const loadAt = new Map<number, { demand: number; nameIndex: number }>();
    for (const load of board.loads) loadAt.set(load.node, { demand: load.demand, nameIndex: load.nameIndex });

    for (let node = 0; node < board.nodeCount; node++) {
      const cx = nodeX[node] ?? 0;
      const cy = nodeY[node] ?? 0;
      const load = loadAt.get(node);
      if (load) {
        this.drawLoad(ctx, cx, cy, load.demand, load.nameIndex, this.analysis.fedNode[node] === true);
        continue;
      }
      if (node === board.source) {
        this.drawSource(ctx, cx, cy);
        continue;
      }
      ctx.beginPath();
      ctx.arc(cx, cy, clamp(fonts.small * 0.32, 6, 14 * ui), 0, Math.PI * 2);
      ctx.fillStyle = p.card;
      ctx.fill();
      ctx.strokeStyle = p.line;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawWire(ctx: CanvasRenderingContext2D, link: BoardLink, selected: boolean, hovered: boolean): void {
    const p = this.skin.palette;
    const { nodeX, nodeY, fonts, ui } = this.layout;
    const x1 = nodeX[link.a] ?? 0;
    const y1 = nodeY[link.a] ?? 0;
    const x2 = nodeX[link.b] ?? 0;
    const y2 = nodeY[link.b] ?? 0;
    const isOn = this.state.on[link.id] === true;
    const powered = this.analysis.powered[link.id] === true;
    const amps = this.analysis.current[link.id] ?? 0;
    const hinted = this.hintedWire() === link.id;
    const thick = clamp(3.5 + link.rating * 0.17, 4, 10) * ui;

    ctx.save();
    ctx.lineCap = 'round';
    if (selected || hovered || hinted) {
      ctx.globalAlpha = hinted ? 0.25 : selected ? 0.4 : 0.2;
      ctx.strokeStyle = hinted ? p.good : p.accentSoft;
      ctx.lineWidth = thick + (hinted ? 17 : 12) * ui;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (isOn && powered) {
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = thick;
    } else if (isOn) {
      ctx.strokeStyle = p.dim;
      ctx.lineWidth = thick;
      ctx.setLineDash([8 * ui, 6 * ui]);
    } else {
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = p.dim;
      ctx.lineWidth = thick * 0.7;
    }
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    {
      const label = isOn ? (powered ? `${amps}/${link.rating}` : 'OFF') : `${link.rating}`;
      const font = `700 ${fonts.small}px Arial, sans-serif`;
      ctx.font = font;
      const textW = ctx.measureText(label).width || label.length * fonts.small * 0.58;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const padX = 4 * ui;
      const pillW = textW + padX * 2;
      const pillH = fonts.small * 1.28;
      roundRectPath(ctx, midX - pillW / 2, midY - pillH / 2, pillW, pillH, pillH * 0.28);
      ctx.fillStyle = p.panel;
      ctx.fill();
      if (selected || hinted) {
        ctx.strokeStyle = hinted ? p.good : p.accent;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      this.text(ctx, label, midX, midY + fonts.small * 0.34, {
        font,
        color: isOn && powered ? p.text : p.dim,
        align: 'center',
      });
    }
    ctx.restore();
  }

  /** The tester's trace crawls along the dark wiring before a hand reaches for the switch. */
  private drawTestTrace(ctx: CanvasRenderingContext2D): void {
    const links = this.state.board.links;
    if (links.length === 0) return;
    const { nodeX, nodeY, ui } = this.layout;
    const count = Math.min(18, links.length);
    const phase = this.state.elapsedMs * 0.00046;
    ctx.save();
    for (let i = 0; i < count; i += 1) {
      const linkIndex = Math.floor((i * links.length) / count);
      const link = links[linkIndex];
      if (!link) continue;
      const progress = (phase + i / count) % 1;
      const x1 = nodeX[link.a] ?? 0;
      const y1 = nodeY[link.a] ?? 0;
      const x2 = nodeX[link.b] ?? 0;
      const y2 = nodeY[link.b] ?? 0;
      const x = x1 + (x2 - x1) * progress;
      const y = y1 + (y2 - y1) * progress;
      const live = this.analysis.powered[link.id] === true;
      const radius = clamp(4 * ui, 2.5, 10);
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = live ? this.skin.palette.accent : this.skin.palette.accentSoft;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSource(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    const p = this.skin.palette;
    const { fonts, ui } = this.layout;
    const r = clamp(fonts.small * 0.62, 9, 24 * ui);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = p.accent;
    ctx.fill();
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = p.bg;
    ctx.fill();
    this.text(ctx, this.skin.sourceLabel, cx, cy - r - fonts.small * 0.55, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.text,
      align: 'center',
    });
  }

  private drawLoad(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    demand: number,
    nameIndex: number,
    fed: boolean,
  ): void {
    const p = this.skin.palette;
    const { loadBox, fonts, ui } = this.layout;
    const w = loadBox.w;
    const h = loadBox.h;
    const name = this.skin.loadNames[nameIndex % this.skin.loadNames.length] ?? 'Load';

    ctx.save();
    roundRectPath(ctx, cx - w / 2, cy - h / 2, w, h, 8 * ui);
    ctx.fillStyle = fed ? p.card : p.cardAlt;
    ctx.fill();
    ctx.strokeStyle = fed ? p.good : p.line;
    ctx.lineWidth = fed ? 3 : 2;
    ctx.stroke();

    this.text(ctx, name, cx, cy - h * 0.08, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: fed ? p.text : p.dim,
      align: 'center',
      maxWidth: w - 10 * ui,
    });
    const lampPulse = fed ? 0.6 + 0.4 * Math.sin(this.state.elapsedMs * 0.008 + nameIndex) : 0.18 + 0.1 * Math.sin(this.state.elapsedMs * 0.004 + nameIndex);
    ctx.globalAlpha = lampPulse;
    ctx.fillStyle = fed ? p.good : p.warn;
    ctx.beginPath();
    ctx.arc(cx + w * 0.38, cy - h * 0.15, Math.max(3 * ui, h * 0.08), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    this.text(ctx, `${demand}A`, cx, cy + h * 0.3, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: fed ? p.good : p.dim,
      align: 'center',
      maxWidth: w - 10 * ui,
    });
    ctx.restore();
  }

  private drawPanel(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { panelRect: panel, fonts, ui } = this.layout;

    ctx.save();
    roundRectPath(ctx, panel.x, panel.y, panel.w, panel.h, 12 * ui);
    ctx.fillStyle = p.panel;
    ctx.fill();
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    const pad = clamp(panel.w * 0.06, 10, 30);
    const x = panel.x + pad;
    const right = panel.x + panel.w - pad;
    const innerW = panel.w - pad * 2;
    const progress = this.state.board.loads.length > 0
      ? this.state.fedLoads / this.state.board.loads.length
      : 0;
    const centerX = panel.x + panel.w / 2;
    const centerY = panel.y + panel.h * 0.32;
    const radius = clamp(Math.min(panel.w, panel.h) * 0.24, 38, 150);
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, -Math.PI / 2, Math.PI * 1.5);
    ctx.strokeStyle = p.cardAlt;
    ctx.lineWidth = Math.max(8 * ui, fonts.body * 0.55);
    ctx.stroke();
    if (progress > 0) {
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.strokeStyle = p.good;
      ctx.lineWidth = Math.max(8 * ui, fonts.body * 0.55);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    this.text(ctx, `${this.state.fedLoads}/${this.state.board.loads.length}`, centerX, centerY + fonts.heading * 0.35, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      align: 'center',
    });

    const meterY = panel.y + panel.h * 0.66;
    const barH = Math.max(10 * ui, fonts.small * 0.65);
    roundRectPath(ctx, x, meterY, innerW, barH, barH / 2);
    ctx.fillStyle = p.cardAlt;
    ctx.fill();
    const demandRatio = this.state.board.totalDemand > 0
      ? clamp01(this.state.fedDemand / this.state.board.totalDemand)
      : 0;
    if (demandRatio > 0) {
      roundRectPath(ctx, x, meterY, Math.max(barH, innerW * demandRatio), barH, barH / 2);
      ctx.fillStyle = p.accent;
      ctx.fill();
    }
    const link = this.state.board.links[this.state.cursor];
    if (link) {
      const current = this.analysis.current[link.id] ?? 0;
      const readout = this.state.on[link.id] && this.analysis.powered[link.id]
        ? `${current}/${link.rating}A`
        : `${link.rating}A`;
      this.text(ctx, readout, right, panel.y + panel.h - pad, {
        font: `800 ${fonts.body}px "Courier New", monospace`,
        color: this.hintedWire() === link.id ? p.good : p.text,
        align: 'right',
      });
    }
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts, ui } = this.layout;
    ctx.save();
    roundRectPath(ctx, hint.x, hint.y, hint.w, hint.h, 8 * ui);
    ctx.fillStyle = p.panel;
    ctx.fill();
    ctx.restore();
    this.text(
      ctx,
      'ARROWS PICK · ALT TEST · ENTER SWITCH · BACK CLEAR · P PAUSE',
      hint.x + 14 * ui,
      hint.y + hint.h / 2 + fonts.small * 0.35,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.text, maxWidth: hint.w - 28 * ui },
    );
  }

  private drawPauseOverlay(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { width: w, height: h, fonts, ui } = this.layout;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(0, 0, w, h);
    const pw = clamp(w * 0.34, 300, 760);
    const ph = clamp(h * 0.22, 150, 320);
    const px = (w - pw) / 2;
    const py = (h - ph) / 2;
    ctx.save();
    roundRectPath(ctx, px, py, pw, ph, 16 * ui);
    ctx.fillStyle = p.panel;
    ctx.fill();
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    this.text(ctx, 'PAUSED', w / 2, py + ph * 0.44, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      align: 'center',
    });
    this.text(ctx, 'Enter or P resumes', w / 2, py + ph * 0.44 + fonts.body + 12 * ui, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: p.dim,
      align: 'center',
    });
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
