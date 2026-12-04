/**
 * Evidence Builder — canvas presentation.
 *
 * The board, the paper cards, the pin/evidence marks and the case clock live here. Input arrives
 * only through `handleAction` / `handlePointer`; no window or document listeners.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveEvidenceSkin, type EvidenceSkin } from './skins';
import {
  MAX_STEP_MS,
  buildEvidenceResult,
  summarizeEvidence,
  clearPin,
  createEvidenceState,
  fileCase,
  linkSelected,
  moveSelection,
  selectDoc,
  tickEvidence,
  toggleMark,
  type EvidenceState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EvidenceLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  timerBar: Rect;
  cards: Rect[];
  markBoxes: Rect[];
  hint: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeEvidenceLayout(
  width: number,
  height: number,
  docCount: number,
  cols: number,
): EvidenceLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.025, 12, 34);
  const heading = clamp(h * 0.034, 16, 26);
  const title = clamp(h * 0.026, 12, 18);
  const body = clamp(h * 0.021, 11, 16);
  const small = clamp(h * 0.018, 9, 13);
  const tiny = clamp(h * 0.015, 8, 11);

  const headerH = clamp(h * 0.17, 84, 150);
  const hintH = clamp(h * 0.055, 28, 46);
  const header: Rect = { x: margin, y: margin * 0.7, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 7, w: header.w, h: 7 };

  const top = header.y + header.h + margin * 0.5;
  const bottom = h - hintH - margin * 0.5;
  const gap = clamp(w * 0.008, 6, 12);
  const gridW = w - margin * 2;
  const safeCols = Math.max(1, Math.min(cols, Math.max(1, docCount)));
  const rows = Math.max(1, Math.ceil(docCount / safeCols));
  const cardW = (gridW - gap * (safeCols - 1)) / safeCols;
  const cardH = Math.max(70, (bottom - top - gap * (rows - 1)) / rows);

  const cards: Rect[] = [];
  const markBoxes: Rect[] = [];
  for (let i = 0; i < docCount; i++) {
    const row = Math.floor(i / safeCols);
    const col = i % safeCols;
    const rect = { x: margin + col * (cardW + gap), y: top + row * (cardH + gap), w: cardW, h: cardH };
    cards.push(rect);
    const size = clamp(small * 1.25, 12, 18);
    markBoxes.push({ x: rect.x + rect.w - size - 8, y: rect.y + 8, w: size, h: size });
  }

  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    cards,
    markBoxes,
    hint: { x: margin, y: h - hintH - margin * 0.3, w: gridW, h: hintH },
    fonts: { tiny, small, body, heading, title },
  };
}

export class EvidenceBuilderGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: EvidenceSkin;
  private readonly state: EvidenceState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: EvidenceLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private pointer = { x: -1, y: -1 };
  private size = { width: 0, height: 0 };
  private statusLife = 2400;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveEvidenceSkin(input);
    this.state = createEvidenceState(input, this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'evidence_builder';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: link the contradictory documents`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeEvidenceLayout(
      measured.width,
      measured.height,
      this.state.current.docs.length,
      this.state.config.gridCols,
    );
    this.applyCanvasSize();
    if (!this.ctx) this.showFailure();
  }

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
    this.layout = computeEvidenceLayout(
      measured.width,
      measured.height,
      this.state.current.docs.length,
      this.state.config.gridCols,
    );
    this.applyCanvasSize();
  }

  /** Live read-only view for the shared debug harness. */
  debugSnapshot(): { score: number; metrics: Record<string, number> } {
    const summary = summarizeEvidence(this.state);
    return { score: summary.score, metrics: summary.metrics };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /** ↑/↓/←/→ move · Enter link · X mark · Tab file · Shift+Tab clear pin. */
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
        moveSelection(this.state, 0, -1);
        break;
      case 'down':
        moveSelection(this.state, 0, 1);
        break;
      case 'left':
        moveSelection(this.state, -1, 0);
        break;
      case 'right':
        moveSelection(this.state, 1, 0);
        break;
      case 'confirm':
        linkSelected(this.state);
        this.statusLife = 2200;
        break;
      case 'alt':
        toggleMark(this.state);
        this.statusLife = 1600;
        break;
      case 'tab_next':
        this.fileCurrent();
        break;
      case 'tab_prev':
        clearPin(this.state);
        this.statusLife = 1200;
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    this.pointer = { x: pointer.x, y: pointer.y };
    if (pointer.kind !== 'down' || this.paused || this.state.finished) return;

    const markIndex = this.layout.markBoxes.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (markIndex >= 0) {
      selectDoc(this.state, markIndex);
      toggleMark(this.state);
      this.statusLife = 1600;
      return;
    }
    const cardIndex = this.layout.cards.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (cardIndex < 0) return;
    if (this.state.selected === cardIndex) {
      linkSelected(this.state);
      this.statusLife = 2200;
    } else {
      selectDoc(this.state, cardIndex);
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
      const before = this.state.current.title;
      tickEvidence(this.state, dt, this.callbacks.rng);
      if (this.state.current.title !== before) this.statusLife = 2600;
      this.statusLife = Math.max(0, this.statusLife - dt);
      this.callbacks.onProgress?.(
        clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1),
      );
      if (this.state.finished) this.finish();
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private fileCurrent(): void {
    if (this.state.finished) return;
    const tick = fileCase(this.state, this.callbacks.rng);
    this.statusLife = 2400;
    if (tick.finished) this.finish();
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    const result = buildEvidenceResult(
      this.state,
      this.input,
      this.state.elapsedMs,
      false,
    );
    this.callbacks.onFinish(result);
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Evidence Builder: this display could not give the canvas a 2D context.';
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
    this.drawCards(ctx);
    this.drawHint(ctx);

    if (this.paused && !this.state.finished) {
      ctx.fillStyle = 'rgba(8,10,9,0.6)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, 'PAUSED', w / 2, h / 2, {
        font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
    }
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, timerBar, fonts } = this.layout;
    const { current, config, skin, elapsedMs } = this.state;

    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 10);
    ctx.fill();

    const caseNo = current.index + 1;
    this.text(ctx, `${skin.venue}  ·  ${skin.caseLabel} ${caseNo}/${config.caseCount}`, header.x + 14, header.y + fonts.small + 8, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.accentSoft,
    });

    const remaining = Math.max(0, current.endsMs - elapsedMs) / 1000;
    const clockColor = remaining < 8 ? p.bad : remaining < 16 ? p.warn : p.text;
    this.text(ctx, `${remaining.toFixed(1)}s`, header.x + header.w - 14, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: clockColor,
      align: 'right',
    });

    this.text(ctx, current.title, header.x + 14, header.y + fonts.small + fonts.heading + 10, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      maxWidth: header.w * 0.76,
    });

    this.text(ctx, current.question, header.x + 14, header.y + fonts.small + fonts.heading * 2 + 8, {
      font: `600 ${fonts.body}px Arial, sans-serif`,
      color: p.dim,
      maxWidth: header.w - 28,
    });

    const attemptsLabel = `CHALLENGES ${current.attemptsLeft}/${current.attempts}`;
    const foundLabel = `CONTRADICTIONS ${current.found.length}/${current.conflictKeys.length}`;
    this.text(ctx, attemptsLabel, header.x + 14, header.y + header.h - 18, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: current.attemptsLeft === 0 ? p.bad : p.dim,
    });
    this.text(ctx, foundLabel, header.x + header.w - 14, header.y + header.h - 18, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: current.found.length === current.conflictKeys.length ? p.good : p.dim,
      align: 'right',
    });

    const progress = clamp(1 - remaining / config.caseSeconds, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    this.roundRect(ctx, timerBar.x, timerBar.y, timerBar.w, timerBar.h, 3);
    ctx.fill();
    ctx.fillStyle = clockColor;
    this.roundRect(ctx, timerBar.x, timerBar.y, timerBar.w * progress, timerBar.h, 3);
    ctx.fill();
  }

  private drawCards(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const { current, selected, pinned } = this.state;

    this.layout.cards.forEach((rect, index) => {
      const doc = current.docs[index];
      if (!doc) return;
      const isSelected = index === selected;
      const isPinned = index === pinned;
      const linked = doc.role === 'conflict' && doc.conflictKey !== undefined && current.found.includes(doc.conflictKey);
      const marked = doc.marked;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = isSelected ? 14 : 6;
      ctx.shadowOffsetY = 3;

      ctx.fillStyle = linked ? '#e6f0dd' : marked ? p.card : p.card;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 7);
      ctx.fill();
      ctx.restore();

      // Pin/selection/evidence borders.
      if (linked) {
        ctx.strokeStyle = p.good;
        ctx.lineWidth = 3;
      } else if (isPinned) {
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 3;
      } else if (isSelected) {
        ctx.strokeStyle = p.accentSoft;
        ctx.lineWidth = 3;
      } else {
        ctx.strokeStyle = p.line;
        ctx.lineWidth = 1;
      }
      this.roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 6);
      ctx.stroke();

      const pad = clamp(rect.w * 0.04, 6, 12);
      const groupY = rect.y + pad + fonts.tiny;
      this.text(ctx, doc.group.toUpperCase(), rect.x + pad, groupY, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: linked ? '#2b5a33' : '#6d6152',
        maxWidth: rect.w - pad * 2 - fonts.small * 1.6,
      });

      const titleY = groupY + fonts.title + 2;
      const titleLineHeight = fonts.title * 1.15;
      const titleLines = this.wrappedText(
        ctx,
        doc.title,
        rect.x + pad,
        titleY,
        rect.w - pad * 2 - fonts.small * 1.6,
        {
          font: `800 ${fonts.title}px Arial, sans-serif`,
          color: linked ? '#1d3f24' : '#231d17',
          lineHeight: titleLineHeight,
          maxLines: 2,
        },
      );

      const bodyTop = titleY + titleLines * titleLineHeight + 4;
      const bodyLines = Math.max(
        0,
        Math.floor((rect.y + rect.h - bodyTop - pad) / (fonts.body * 1.2)),
      );
      if (bodyLines > 0) {
        this.wrappedText(ctx, doc.text, rect.x + pad, bodyTop, rect.w - pad * 2, {
          font: `${fonts.body}px Georgia, serif`,
          color: '#3a332b',
          lineHeight: fonts.body * 1.2,
          maxLines: bodyLines,
        });
      }

      // Evidence check box.
      const box = this.layout.markBoxes[index]!;
      ctx.fillStyle = marked ? p.good : 'rgba(0,0,0,0.06)';
      this.roundRect(ctx, box.x, box.y, box.w, box.h, 3);
      ctx.fill();
      ctx.fill();
      ctx.strokeStyle = marked ? p.good : '#8b7f6c';
      ctx.lineWidth = 1.5;
      this.roundRect(ctx, box.x, box.y, box.w, box.h, 3);
      ctx.stroke();
      if (marked) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(box.x + box.w * 0.22, box.y + box.h * 0.52);
        ctx.lineTo(box.x + box.w * 0.44, box.y + box.h * 0.74);
        ctx.lineTo(box.x + box.w * 0.8, box.y + box.h * 0.26);
        ctx.stroke();
      }

      const tag = linked ? 'LINKED' : isPinned ? 'PINNED' : marked ? 'EVIDENCE' : '';
      if (tag) {
        this.text(ctx, tag, rect.x + pad, rect.y + rect.h - pad * 0.5, {
          font: `800 ${fonts.tiny}px Arial, sans-serif`,
          color: linked ? '#2b5a33' : isPinned ? '#7a5310' : '#2b5a33',
        });
      }
    });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    const showStatus = this.statusLife > 0 || this.state.lastOutcome === 'bad';
    const text = showStatus
      ? this.state.status
      : `↑↓←→ read  ·  Enter${this.state.pinned === null ? ' pin' : ' link'}  ·  X mark  ·  Tab ${this.skin.fileLabel.toLowerCase()}`;
    this.text(ctx, text, hint.x, hint.y + fonts.body, {
      font: `600 ${fonts.small}px Arial, sans-serif`,
      color:
        this.state.lastOutcome === 'good'
          ? p.good
          : this.state.lastOutcome === 'bad'
            ? p.bad
            : p.accentSoft,
      maxWidth: hint.w,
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
    if (options.maxWidth !== undefined) ctx.fillText(value, x, y, options.maxWidth);
    else ctx.fillText(value, x, y);
    ctx.restore();
  }

  private wrappedText(
    ctx: CanvasRenderingContext2D,
    value: string,
    x: number,
    y: number,
    maxWidth: number,
    options: { font: string; color: string; lineHeight: number; maxLines: number },
  ): number {
    ctx.save();
    ctx.font = options.font;
    ctx.fillStyle = options.color;
    ctx.textAlign = 'left';
    const words = value.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line);
        line = word;
        if (lines.length === options.maxLines) break;
      } else {
        line = next;
      }
    }
    if (line && lines.length < options.maxLines) lines.push(line);
    if (lines.length === options.maxLines) {
      const used = lines.join(' ').split(/\s+/).length;
      if (used < words.length) {
        let last = lines[lines.length - 1]!;
        while (ctx.measureText(`${last}…`).width > maxWidth && last.length > 1) last = last.slice(0, -1);
        lines[lines.length - 1] = `${last}…`;
      }
    }
    lines.forEach((entry, index) => ctx.fillText(entry, x, y + index * options.lineHeight));
    ctx.restore();
    return lines.length;
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
  ): void {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
