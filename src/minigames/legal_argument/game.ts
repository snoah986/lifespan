/**
 * Legal Argument — canvas presentation.
 *
 * The class owns the canvas, the animation loop and the hit-test geometry, so `destroy()` frees all
 * of it. Input only arrives through `handleAction` / `handlePointer`; no DOM listeners live here.
 */
import {
  gradeForScore,
  type MinigameAction,
  type MinigameHandle,
  type MinigameInput,
  type MinigamePointer,
  type MinigameSessionCallbacks,
} from '../types';
import { resolveLegalSkin, type LegalOption, type LegalSkin } from './skins';
import {
  LAW_ROWS,
  MAX_STEP_MS,
  SUBMIT_POS,
  advanceFeedback,
  buildResult,
  clearChoice,
  computeScore,
  confirmFocus,
  createLegalState,
  currentRound,
  metricsFrom,
  moveFocus,
  selectAt,
  submitArgument,
  summarizeLegal,
  switchSide,
  tickLegal,
  type LegalState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LegalLayout {
  width: number;
  height: number;
  margin: number;
  gap: number;
  header: Rect;
  timerBar: Rect;
  challengeCard: Rect;
  columnsTop: number;
  columnsBottom: number;
  lawX: number;
  evidenceX: number;
  panelW: number;
  lawRects: Rect[];
  evidenceRects: Rect[];
  submitRect: Rect;
  hint: Rect;
  fonts: {
    tiny: number;
    small: number;
    body: number;
    title: number;
    challenge: number;
    heading: number;
    huge: number;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

/** Focus position for a point in canvas coordinates: 0–3 law, 4–7 evidence, 8 submit, -1 none. */
export function hitTestLegal(layout: LegalLayout, x: number, y: number): number {
  for (let i = 0; i < layout.lawRects.length; i++) {
    const rect = layout.lawRects[i];
    if (rect && inside(rect, x, y)) return i;
  }
  for (let i = 0; i < layout.evidenceRects.length; i++) {
    const rect = layout.evidenceRects[i];
    if (rect && inside(rect, x, y)) return LAW_ROWS + i;
  }
  if (inside(layout.submitRect, x, y)) return SUBMIT_POS;
  return -1;
}

export function computeLegalLayout(width: number, height: number): LegalLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.028, 14, 44);
  const gap = clamp(w * 0.014, 8, 20);
  const heading = clamp(h * 0.032, 17, 34);
  const challenge = clamp(h * 0.027, 13, 27);
  const title = clamp(h * 0.022, 11, 22);
  const body = clamp(h * 0.019, 10, 20);
  const small = clamp(h * 0.016, 10, 16);
  const tiny = clamp(h * 0.014, 9, 13);
  const huge = clamp(h * 0.065, 24, 60);

  const headerH = clamp(h * 0.13, 58, 130);
  const header: Rect = { x: margin, y: margin * 0.5, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 9, w: header.w, h: 8 };

  const challengeCard: Rect = {
    x: margin,
    y: header.y + header.h + gap * 0.7,
    w: w - margin * 2,
    h: clamp(h * 0.155, 80, 170),
  };

  const hintH = clamp(h * 0.062, 34, 58);
  const hint: Rect = { x: margin, y: h - margin * 0.55 - hintH, w: w - margin * 2, h: hintH };

  const columnsTop = challengeCard.y + challengeCard.h + gap * 0.8;
  const columnsBottom = hint.y - gap * 0.8;
  const panelHead = title * 1.35;
  const cardsTop = columnsTop + panelHead;
  const cardsH = Math.max(80, columnsBottom - cardsTop);
  const colGap = clamp(w * 0.02, 12, 32);
  const panelW = Math.max(120, (w - margin * 2 - colGap) / 2);
  const cardGap = clamp(h * 0.012, 5, 12);
  const optionH = Math.max(28, (cardsH - cardGap * 3) / 4);
  const lawX = margin;
  const evidenceX = margin + panelW + colGap;

  const lawRects: Rect[] = [];
  const evidenceRects: Rect[] = [];
  for (let i = 0; i < LAW_ROWS; i++) {
    const y = cardsTop + i * (optionH + cardGap);
    lawRects.push({ x: lawX, y, w: panelW, h: optionH });
    evidenceRects.push({ x: evidenceX, y, w: panelW, h: optionH });
  }

  const submitW = clamp(w * 0.15, 130, 280);
  const submitH = Math.max(24, hint.h - 10);
  const submitRect: Rect = {
    x: hint.x + hint.w - submitW,
    y: hint.y + (hint.h - submitH) / 2,
    w: submitW,
    h: submitH,
  };

  return {
    width: w,
    height: h,
    margin,
    gap,
    header,
    timerBar,
    challengeCard,
    columnsTop,
    columnsBottom,
    lawX,
    evidenceX,
    panelW,
    lawRects,
    evidenceRects,
    submitRect,
    hint,
    fonts: { tiny, small, body, title, challenge, heading, huge },
  };
}

function contrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return '#ffffff';
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luma > 0.6 ? '#141414' : '#ffffff';
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const candidate = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
      continue;
    }
    lines.push(line);
    line = word;
    if (lines.length >= maxLines) {
      const last = lines[maxLines - 1] ?? '';
      lines[maxLines - 1] = `${last}…`;
      return lines.slice(0, maxLines);
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function formatClock(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${String(secs).padStart(2, '0')}`;
}

export class LegalArgumentGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: LegalSkin;
  private readonly state: LegalState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: LegalLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveLegalSkin(input);
    // The room is dated by the life being lived, not by the year the skin was written for.
    this.skin = { ...this.skin, venue: this.skin.venue.replace(/· (19|20)\d\d$/, `· ${input.year}`) };
    this.state = createLegalState(input, this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'legal_argument';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ${this.skin.hint}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeLegalLayout(measured.width, measured.height);
    this.applyCanvasSize();
    if (!this.ctx) this.showFailure();
  }

  /* --------------------------------------------------------------- lifecycle */

  start(): void {
    if (this.destroyed) return;
    this.lastFrame = performance.now();
    this.callbacks.onProgress?.(0);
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
    this.layout = computeLegalLayout(measured.width, measured.height);
    this.state.hover = -1;
    this.applyCanvasSize();
  }

  /** Live read-only view for the shared debug harness. */
  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string } {
    const summary = summarizeLegal(this.state);
    return {
      score: computeScore(summary),
      metrics: metricsFrom(summary),
      status: this.paused ? 'paused' : this.state.phase,
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /* ------------------------------------------------------------------- input */

  /**
   * Controls: ↑/↓ move through the rule rows, evidence rows and Submit; ←/→ jump between the two
   * sides; Enter picks the focused row (or Submit); X submits from anywhere; Back clears a pick;
   * P/Start pauses. Only presses act.
   */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || !pressed) return;
    if (action === 'pause') {
      if (this.state.finished) return;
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
        moveFocus(this.state, -1);
        break;
      case 'down':
        moveFocus(this.state, 1);
        break;
      case 'left':
      case 'right':
      case 'tab_prev':
      case 'tab_next':
        switchSide(this.state);
        break;
      case 'confirm':
        confirmFocus(this.state);
        break;
      case 'alt':
        submitArgument(this.state);
        break;
      case 'back':
        clearChoice(this.state);
        break;
      default:
        break;
    }
    this.afterChange();
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    const pos = hitTestLegal(this.layout, pointer.x, pointer.y);
    if (pointer.kind === 'move') {
      this.state.hover = pos;
      return;
    }
    if (pointer.kind !== 'down') return;

    if (this.paused) {
      if (!this.state.finished) {
        this.paused = false;
        this.lastFrame = performance.now();
      }
      return;
    }
    if (this.state.phase === 'feedback') {
      advanceFeedback(this.state);
      this.state.hover = -1;
      this.afterChange();
      return;
    }
    if (this.state.finished || pos < 0) return;
    this.state.hover = pos;
    selectAt(this.state, pos);
    this.afterChange();
  }

  /* -------------------------------------------------------------- simulation */

  private afterChange(): void {
    if (this.state.finished) {
      this.finish();
      return;
    }
    this.notifyProgress();
  }

  private notifyProgress(): void {
    const planned = this.state.rounds.length;
    const resolved = Math.min(planned, this.state.records.length + this.state.stats.missed);
    this.callbacks.onProgress?.(planned > 0 ? clamp(resolved / planned, 0, 1) : 0);
  }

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
      tickLegal(this.state, dt);
      if (this.state.finished) this.finish();
      else this.notifyProgress();
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    const summary = summarizeLegal(this.state);
    const result = buildResult(this.input, summary, this.skin, {
      autoResolved: false,
      durationMs: this.state.elapsedMs,
      score: computeScore(summary),
    });
    this.callbacks.onProgress?.(1);
    this.callbacks.onFinish(result);
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Legal Argument: this display could not give the canvas a 2D context.';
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
    this.drawChallengeCard(ctx);
    if (this.state.phase === 'finished') {
      this.drawResultPanel(ctx);
    } else {
      this.drawPanel(ctx, 'law');
      this.drawPanel(ctx, 'evidence');
    }
    this.drawFooter(ctx);

    if (this.paused && !this.state.finished) this.drawPaused(ctx);
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, timerBar, fonts } = this.layout;
    const remaining = Math.max(
      0,
      this.state.config.sessionSeconds - this.state.elapsedMs / 1000,
    );
    const leftW = header.w * 0.62;
    const rightX = header.x + header.w;

    this.text(ctx, this.skin.venue, header.x, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      maxWidth: leftW,
    });
    const hintLines = wrapText(ctx, this.skin.hint, leftW, 2);
    hintLines.forEach((line, index) => {
      this.text(ctx, line, header.x, header.y + fonts.heading + fonts.small * (1.35 + index * 1.2), {
        font: `${fonts.small}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: leftW,
      });
    });

    const score = computeScore(summarizeLegal(this.state));
    const planned = this.state.rounds.length;
    const roundNo = Math.min(planned, this.state.roundIndex + 1);
    const clock = formatClock(remaining);
    const clockDanger = remaining <= 15 && this.state.phase === 'select';

    this.text(ctx, `${Math.round(score * 100)}%`, rightX, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
      align: 'right',
    });
    const progressLabel =
      this.state.phase === 'finished'
        ? `SESSION CLOSED · TIME ${clock}`
        : `CHALLENGE ${roundNo} OF ${planned} · TIME ${clock}`;
    this.text(ctx, progressLabel, rightX, header.y + fonts.heading + fonts.small * 1.35, {
      font: `700 ${fonts.small}px "Courier New", monospace`,
      color: clockDanger ? p.bad : p.dim,
      align: 'right',
    });

    ctx.fillStyle = p.line;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w, timerBar.h);
    const sessionMs = Math.max(1, this.state.config.sessionSeconds * 1000);
    const ratio = clamp(this.state.elapsedMs / sessionMs, 0, 1);
    ctx.fillStyle = clockDanger ? p.bad : p.accent;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w * ratio, timerBar.h);
  }

  private drawChallengeCard(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { challengeCard: rect, fonts } = this.layout;
    const pad = clamp(rect.h * 0.1, 10, 18);
    const stripe = clamp(this.layout.width * 0.004, 4, 8);
    const innerX = rect.x + pad + stripe;
    const maxW = rect.w - pad * 2 - stripe;
    const round = currentRound(this.state);

    ctx.fillStyle = p.card;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = p.accent;
    ctx.fillRect(rect.x, rect.y, stripe, rect.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

    const feedback = this.state.phase === 'feedback' ? this.state.feedback : null;
    if (feedback && round) {
      const good = feedback.outcome === 'both';
      const partial = feedback.outcome === 'law_only' || feedback.outcome === 'evidence_only';
      const tone = good ? p.good : partial ? p.warn : p.bad;
      this.text(ctx, feedback.title.toUpperCase(), innerX, rect.y + pad + fonts.challenge * 0.78, {
        font: `800 ${fonts.challenge}px "Arial Black", Arial, sans-serif`,
        color: tone,
        maxWidth: maxW,
      });
      const whyLines = wrapText(ctx, feedback.why, maxW, 3);
      const firstBaseline = rect.y + pad + fonts.challenge * 1.2 + fonts.body;
      whyLines.forEach((line, index) => {
        this.text(ctx, line, innerX, firstBaseline + index * fonts.body * 1.22, {
          font: `${fonts.body}px Arial, sans-serif`,
          color: p.cardText,
          maxWidth: maxW,
        });
      });
      return;
    }

    if (this.state.phase === 'finished') {
      const missed = this.state.stats.missed;
      const title = missed > 0 ? 'TIME IS UP' : 'SESSION CLOSED';
      this.text(ctx, title, innerX, rect.y + pad + fonts.challenge * 0.78, {
        font: `800 ${fonts.challenge}px "Arial Black", Arial, sans-serif`,
        color: missed > 0 ? p.bad : p.accent,
        maxWidth: maxW,
      });
      const summary =
        missed > 0
          ? `The court clock ran out. ${missed} unanswered challenge${missed === 1 ? '' : 's'} counted as missed.`
          : `You matched both rule and proof on ${this.state.stats.bothMatched} of ${this.state.rounds.length} challenge${this.state.rounds.length === 1 ? '' : 's'}.`;
      const lines = wrapText(ctx, summary, maxW, 2);
      const firstBaseline = rect.y + pad + fonts.challenge * 1.2 + fonts.body;
      lines.forEach((line, index) => {
        this.text(ctx, line, innerX, firstBaseline + index * fonts.body * 1.22, {
          font: `${fonts.body}px Arial, sans-serif`,
          color: p.cardText,
          maxWidth: maxW,
        });
      });
      return;
    }

    if (!round) return;
    this.text(ctx, round.issue, innerX, rect.y + pad + fonts.tiny, {
      font: `800 ${fonts.tiny}px "Courier New", monospace`,
      color: p.accent,
      maxWidth: maxW,
    });
    const challengeLines = wrapText(ctx, round.challenge, maxW, 3);
    const firstBaseline = rect.y + pad + fonts.tiny * 1.7 + fonts.challenge;
    challengeLines.forEach((line, index) => {
      this.text(ctx, line, innerX, firstBaseline + index * fonts.challenge * 1.24, {
        font: `700 ${fonts.challenge}px Arial, sans-serif`,
        color: p.cardText,
        maxWidth: maxW,
      });
    });
  }

  private drawPanel(ctx: CanvasRenderingContext2D, kind: 'law' | 'evidence'): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const round = currentRound(this.state);
    const x = kind === 'law' ? this.layout.lawX : this.layout.evidenceX;
    const heading = kind === 'law' ? this.skin.lawLabel : this.skin.proofLabel;
    const helper = kind === 'law' ? 'pick one rule' : 'pick one proof';

    this.text(ctx, heading, x, this.layout.columnsTop + fonts.title, {
      font: `800 ${fonts.title}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
    });
    this.text(ctx, helper, x + this.layout.panelW, this.layout.columnsTop + fonts.title, {
      font: `${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      align: 'right',
    });

    const rects = kind === 'law' ? this.layout.lawRects : this.layout.evidenceRects;
    const options: readonly LegalOption[] = round ? (kind === 'law' ? round.laws : round.proofs) : [];
    const answerIdx = round ? (kind === 'law' ? round.lawAnswer : round.evidenceAnswer) : -1;
    const chosenIdx = kind === 'law' ? this.state.lawChoice : this.state.evidenceChoice;
    const base = kind === 'law' ? 0 : LAW_ROWS;
    const selecting = this.state.phase === 'select';
    const showing = this.state.phase === 'feedback';

    rects.forEach((rect, index) => {
      const pos = base + index;
      const focused = selecting && this.state.focus === pos;
      const hovered = selecting && this.state.hover === pos;
      const chosen = chosenIdx === index;

      let border = p.line;
      let lineWidth = 1;
      let fill = p.card;
      let tag: string | null = null;
      let tagBg = p.accent;

      if (showing) {
        if (index === answerIdx) {
          border = p.good;
          lineWidth = 4;
          tag = chosen ? 'CORRECT · CHOSEN' : 'CORRECT';
          tagBg = p.good;
        } else if (chosen) {
          border = p.bad;
          lineWidth = 4;
          tag = 'YOUR PICK';
          tagBg = p.bad;
        }
      } else if (selecting) {
        if (chosen) {
          border = p.accent;
          lineWidth = focused ? 5 : 4;
          fill = p.cardAlt;
          tag = 'CHOSEN';
          tagBg = p.accent;
        } else if (focused) {
          border = p.accentSoft;
          lineWidth = 3;
        } else if (hovered) {
          border = p.accentSoft;
          lineWidth = 2;
        }
      }

      ctx.fillStyle = fill;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = border;
      ctx.lineWidth = lineWidth;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

      const option = options[index];
      const pad = clamp(rect.h * 0.14, 8, 16);
      if (!option) return;

      const tagFont = fonts.tiny;
      const tagW = tag ? Math.ceil(tag.length * tagFont * 0.66 + tagFont * 1.2) : 0;
      if (tag) {
        const tagH = Math.ceil(tagFont * 1.7);
        const tagX = rect.x + rect.w - pad - tagW;
        const tagY = rect.y + pad * 0.7;
        this.fillRound(ctx, tagX, tagY, tagW, tagH, 4, tagBg);
        this.text(ctx, tag, tagX + tagW / 2, tagY + tagH / 2 + tagFont * 0.36, {
          font: `800 ${tagFont}px Arial, sans-serif`,
          color: contrastText(tagBg),
          align: 'center',
        });
      }

      const titleMaxW = rect.w - pad * 2 - (tagW ? tagW + pad * 0.6 : 0);
      const titleLines = wrapText(ctx, option.title, titleMaxW, 2);
      const firstTitleBaseline = rect.y + pad + fonts.title * 0.92;
      const titleLineH = fonts.title * 1.18;
      titleLines.forEach((line, lineIndex) => {
        this.text(ctx, line, rect.x + pad, firstTitleBaseline + lineIndex * titleLineH, {
          font: `700 ${fonts.title}px Arial, sans-serif`,
          color: p.cardText,
          maxWidth: titleMaxW,
        });
      });

      const detailMaxW = rect.w - pad * 2;
      const detailLines = wrapText(ctx, option.detail, detailMaxW, 2);
      const detailBaseline =
        firstTitleBaseline + (titleLines.length - 1) * titleLineH + fonts.title * 0.3 + fonts.body;
      detailLines.forEach((line, lineIndex) => {
        this.text(ctx, line, rect.x + pad, detailBaseline + lineIndex * fonts.body * 1.2, {
          font: `${fonts.body}px Arial, sans-serif`,
          color: p.cardDim,
          maxWidth: detailMaxW,
        });
      });
    });
  }

  private drawFooter(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, submitRect, fonts } = this.layout;
    const pad = clamp(hint.h * 0.18, 6, 12);
    const bothChosen = this.state.lawChoice !== null && this.state.evidenceChoice !== null;
    const feedback = this.state.phase === 'feedback';
    const active = feedback || (this.state.phase === 'select' && bothChosen);
    const focused = this.state.phase === 'select' && this.state.focus === SUBMIT_POS;
    const hovered = this.state.phase === 'select' && this.state.hover === SUBMIT_POS;

    ctx.fillStyle = p.panel;
    ctx.fillRect(hint.x, hint.y, hint.w, hint.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(hint.x + 0.5, hint.y + 0.5, hint.w - 1, hint.h - 1);

    const textMaxW = submitRect.x - hint.x - pad * 2.5;
    this.text(ctx, this.skin.hint, hint.x + pad, hint.y + hint.h * 0.38, {
      font: `${fonts.small}px Arial, sans-serif`,
      color: p.text,
      maxWidth: textMaxW,
    });

    if (this.state.message) {
      this.text(ctx, this.state.message, hint.x + pad, hint.y + hint.h * 0.78, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: p.warn,
        maxWidth: textMaxW,
      });
    } else {
      this.text(
        ctx,
        '↑ ↓ move · ← → switch side · Enter pick · X submit · P pause',
        hint.x + pad,
        hint.y + hint.h * 0.78,
        { font: `700 ${fonts.tiny}px Arial, sans-serif`, color: p.dim, maxWidth: textMaxW },
      );
    }

    const label = feedback ? 'CONTINUE' : this.state.phase === 'finished' ? 'CLOSED' : this.skin.submitLabel;
    const fill = active ? p.accent : p.cardAlt;
    const border = focused || hovered ? p.accentSoft : active ? p.accent : p.line;
    this.fillRound(ctx, submitRect.x, submitRect.y, submitRect.w, submitRect.h, 6, fill, border, focused || hovered ? 3 : 1);
    this.text(ctx, label, submitRect.x + submitRect.w / 2, submitRect.y + submitRect.h / 2 + fonts.small * 0.36, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: active ? contrastText(fill) : p.cardDim,
      align: 'center',
      maxWidth: submitRect.w - 14,
    });
  }

  /** Closing breakdown shown in place of the two option columns once the session ends. */
  private drawResultPanel(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { columnsTop, columnsBottom, margin, width, fonts } = this.layout;
    const summary = summarizeLegal(this.state);
    const score = computeScore(summary);
    const missed = summary.stats.missed;
    const rect: Rect = {
      x: margin,
      y: columnsTop,
      w: width - margin * 2,
      h: Math.max(80, columnsBottom - columnsTop),
    };
    const docPad = clamp(rect.h * 0.07, 10, 26);
    const stripe = clamp(width * 0.004, 4, 8);

    ctx.fillStyle = p.card;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = missed > 0 ? p.warn : p.good;
    ctx.fillRect(rect.x, rect.y, stripe, rect.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

    const innerX = rect.x + docPad + stripe;
    const innerRight = rect.x + rect.w - docPad;
    const headerH = clamp(rect.h * 0.24, 40, 100);
    const grade = gradeForScore(score).toUpperCase();

    this.text(ctx, `${Math.round(score * 100)}%`, innerX, rect.y + docPad + fonts.heading * 0.95, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
    });
    this.text(ctx, grade, innerRight, rect.y + docPad + fonts.heading * 0.95, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: missed > 0 ? p.warn : p.good,
      align: 'right',
    });
    this.text(ctx, 'FINAL RECORD', innerX, rect.y + docPad + fonts.heading * 0.95 + fonts.small * 1.35, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.cardDim,
    });

    const dividerY = rect.y + headerH;
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerX, dividerY);
    ctx.lineTo(innerRight, dividerY);
    ctx.stroke();

    const stats = summary.stats;
    const rows: ReadonlyArray<readonly [string, string]> = [
      ['Challenges answered', `${stats.answered} of ${summary.plannedRounds}`],
      ['Both rule and proof matched', `${stats.bothMatched}`],
      ['Rule right / proof right', `${stats.lawMatched} / ${stats.evidenceMatched}`],
      ['Unanswered when the clock ran out', `${stats.missed}`],
      ['Time used', formatClock(summary.elapsedMs / 1000)],
    ];
    const rowsTop = dividerY + docPad * 0.4;
    const rowH = (rect.y + rect.h - docPad - rowsTop) / rows.length;
    rows.forEach(([label, value], index) => {
      const baseline = rowsTop + rowH * index + rowH * 0.64;
      this.text(ctx, label, innerX, baseline, {
        font: `${fonts.body}px Arial, sans-serif`,
        color: p.cardDim,
        maxWidth: rect.w * 0.62,
      });
      this.text(ctx, value, innerRight, baseline, {
        font: `700 ${fonts.body}px Arial, sans-serif`,
        color: p.cardText,
        align: 'right',
      });
    });
  }

  private drawPaused(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { width: w, height: h, fonts } = this.layout;
    ctx.fillStyle = p.bgDeep;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;

    const boxW = clamp(w * 0.36, 260, 640);
    const boxH = clamp(h * 0.2, 110, 220);
    const boxX = (w - boxW) / 2;
    const boxY = (h - boxH) / 2;
    this.fillRound(ctx, boxX, boxY, boxW, boxH, 10, p.panel, p.accent, 3);
    this.text(ctx, 'PAUSED', w / 2, boxY + boxH * 0.42, {
      font: `800 ${fonts.huge}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      align: 'center',
    });
    this.text(ctx, 'Enter or Escape resumes the session', w / 2, boxY + boxH * 0.7, {
      font: `${fonts.body}px Arial, sans-serif`,
      color: p.dim,
      align: 'center',
      maxWidth: boxW - 24,
    });
  }

  private fillRound(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: string,
    stroke?: string,
    lineWidth = 1,
  ): void {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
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
