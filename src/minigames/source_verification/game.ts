/**
 * Source Verification — canvas presentation.
 *
 * Owns the canvas, animation loop and hit-test geometry. Input arrives only through
 * handleAction / handlePointer; no DOM input listeners live here.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { FINDING_VERDICTS } from './claims';
import { resolveSourceSkin, type SourceSkin } from './skins';
import {
  MAX_STEP_MS,
  accuracyOf,
  advanceVerification,
  buildResult,
  computeScore,
  confirmSelection,
  createSourceConfig,
  createSourceState,
  evidenceRate,
  goBack,
  metricsFrom,
  moveSelection,
  sourcingOf,
  summarize,
  type SourceState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SourceLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  timerBar: Rect;
  meters: Rect;
  stage: Rect;
  controls: Rect;
  buttons: Rect[];
  sourceCards: Rect[];
  verdictCards: Rect[];
  evidence: Rect;
  hint: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; claim: number };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeLayout(width: number, height: number): SourceLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.03, 14, 48);
  const heading = clamp(h * 0.055, 18, 40);
  const body = clamp(h * 0.03, 12, 24);
  const small = clamp(h * 0.022, 10, 16);
  const tiny = clamp(h * 0.018, 9, 13);
  const claim = clamp(h * 0.031, 15, 32);

  const headerH = clamp(h * 0.15, 70, 150);
  const hintH = clamp(h * 0.05, 28, 46);
  const header: Rect = { x: margin, y: margin * 0.5, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 8, w: header.w, h: 6 };

  const contentTop = header.y + header.h + margin * 0.5;
  const contentBottom = h - hintH - margin * 0.8;
  const contentH = Math.max(140, contentBottom - contentTop);
  const gap = clamp(w * 0.014, 8, 20);
  const metersH = contentH * 0.22;
  const controlsH = clamp(contentH * 0.15, 52, 120);

  const meters: Rect = { x: margin, y: contentTop, w: w - margin * 2, h: metersH };
  const stageY = contentTop + metersH + gap;
  const stageH = Math.max(120, contentH - metersH - controlsH - gap * 2);
  const stage: Rect = { x: margin, y: stageY, w: w - margin * 2, h: stageH };
  const controls: Rect = { x: margin, y: stageY + stageH + gap, w: w - margin * 2, h: controlsH };

  const btnGap = gap;
  const btnW = Math.max(70, (w - margin * 2 - btnGap * 3) / 4);
  const buttons: Rect[] = [];
  for (let i = 0; i < 4; i++) {
    buttons.push({ x: margin + i * (btnW + btnGap), y: controls.y, w: btnW, h: controls.h });
  }

  const hint: Rect = { x: margin, y: h - hintH - margin * 0.35, w: w - margin * 2, h: hintH };

  const pad = clamp(stage.h * 0.05, 10, 20);
  const cg = clamp(w * 0.008, 6, 14);
  const vg = clamp(w * 0.014, 10, 24);

  const sourceTop = stage.y + stage.h * 0.48;
  const sourceH = Math.max(40, stage.h - stage.h * 0.48 - pad);
  const sourceW = Math.max(60, (stage.w - pad * 2 - cg * 3) / 4);
  const sourceCards: Rect[] = [];
  for (let i = 0; i < 4; i++) {
    sourceCards.push({ x: stage.x + pad + i * (sourceW + cg), y: sourceTop, w: sourceW, h: sourceH });
  }

  const verdictTop = stage.y + stage.h * 0.72;
  const verdictH = Math.max(36, stage.h - stage.h * 0.72 - pad);
  const verdictW = Math.max(80, (stage.w - pad * 2 - vg * 2) / 3);
  const verdictCards: Rect[] = [];
  for (let i = 0; i < 3; i++) {
    verdictCards.push({ x: stage.x + pad + i * (verdictW + vg), y: verdictTop, w: verdictW, h: verdictH });
  }

  const evidence: Rect = {
    x: stage.x + pad,
    y: stage.y + stage.h * 0.46,
    w: stage.w - pad * 2,
    h: stage.h * 0.22,
  };

  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    meters,
    stage,
    controls,
    buttons,
    sourceCards,
    verdictCards,
    evidence,
    hint,
    fonts: { tiny, small, body, heading, claim },
  };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

const LETTERS = ['A', 'B', 'C'] as const;
const CONTROLS = [
  { title: 'LEFT', caption: 'Previous option' },
  { title: 'LOCK', caption: 'Confirm selection' },
  { title: 'RIGHT', caption: 'Next option' },
  { title: 'BACK', caption: 'Step back' },
] as const;

const VERDICT_TITLES = ['VERIFIED', 'FALSE', 'UNVERIFIABLE'] as const;
const VERDICT_CAPTIONS = [
  'An exhibit clearly backs the claim',
  'An exhibit clearly contradicts it',
  'No exhibit settles the claim',
] as const;

export class SourceVerificationGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: SourceSkin;
  private readonly state: SourceState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: SourceLayout;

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
    this.skin = resolveSourceSkin(input);
    this.state = createSourceState(createSourceConfig(input), this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'source_verification';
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

  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string } {
    const summary = summarize(this.state);
    return {
      score: computeScore(summary),
      metrics: metricsFrom(summary),
      status: this.state.phase,
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /* ------------------------------------------------------------------- input */

  /** Controls: ←/→ move, Enter/Space locks, Backspace/Escape steps back, P pauses. */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause') {
      if (!pressed) return;
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) {
      if (pressed && (action === 'confirm' || action === 'back')) this.paused = false;
      return;
    }
    if (!pressed || this.state.finished) return;

    switch (action) {
      case 'left':
        moveSelection(this.state, -1);
        break;
      case 'right':
        moveSelection(this.state, 1);
        break;
      case 'confirm':
        this.confirm();
        break;
      case 'back':
        this.back();
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || pointer.kind !== 'down') return;
    if (this.paused || this.state.finished) return;

    if (this.state.phase === 'source') {
      const card = this.layout.sourceCards.findIndex((rect) => inside(rect, pointer.x, pointer.y));
      if (card >= 0) {
        this.state.sourceSelection = card;
        this.confirm();
        return;
      }
    } else {
      const card = this.layout.verdictCards.findIndex((rect) => inside(rect, pointer.x, pointer.y));
      if (card >= 0) {
        this.state.verdictSelection = card;
        this.confirm();
        return;
      }
    }

    const control = this.layout.buttons.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (control === 0) moveSelection(this.state, -1);
    else if (control === 1) this.confirm();
    else if (control === 2) moveSelection(this.state, 1);
    else if (control === 3) this.back();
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
      advanceVerification(this.state, dt, this.callbacks.rng);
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

  private confirm(): void {
    const outcome = confirmSelection(this.state, this.callbacks.rng);
    const p = this.skin.palette;
    if (outcome.kind === 'idle') this.setFlash(outcome.message, p.dim);
    else if (outcome.kind === 'blocked') this.setFlash(outcome.message, p.warn);
    else if (outcome.kind === 'advance') this.setFlash(outcome.message, p.accentSoft);
    else if (outcome.overclaim) {
      this.setFlash('OVERCLAIMED — NO EXHIBIT SETTLES THAT CLAIM', p.bad, 1300);
      this.shake = 220;
    } else if (outcome.underclaim) this.setFlash('CAUTIOUS — BUT A RECORD DOES SETTLE THIS CLAIM', p.warn, 1300);
    else if (outcome.quality >= 0.999) this.setFlash('FILED — THE RECORD MATCHES THE VERDICT', p.good, 1200);
    else if (outcome.verdictCorrect) this.setFlash('Filed — right verdict, wrong exhibit', p.accentSoft, 1200);
    else if (outcome.sourceCorrect) this.setFlash('Filed — right exhibit, wrong verdict', p.accentSoft, 1200);
    else this.setFlash('Filed — the record was against you', p.bad, 1200);
  }

  private back(): void {
    if (goBack(this.state)) this.setFlash('Pick the exhibit again', this.skin.palette.accentSoft, 900);
    else this.setFlash('Already at the first step', this.skin.palette.dim, 900);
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
    message.textContent = 'Source Verification: this display could not give the canvas a 2D context.';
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
    this.drawControls(ctx);
    this.drawHint(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(10,10,10,0.62)';
      ctx.fillRect(0, 0, w, h);
      const summary = summarize(this.state);
      const score = computeScore(summary);
      const boxW = clamp(w * 0.5, 360, 820);
      const boxH = clamp(h * 0.2, 120, 210);
      const boxX = w / 2 - boxW / 2;
      const boxY = h / 2 - boxH / 2;
      ctx.fillStyle = p.panel;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX + 1, boxY + 1, boxW - 2, boxH - 2);
      this.text(ctx, 'DESK CLOSED', w / 2, boxY + boxH * 0.44, {
        font: `800 ${this.layout.fonts.heading}px "Arial Black", Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
      this.text(
        ctx,
        `${Math.round(score * 100)}% · evidence ${Math.round(evidenceRate(summary) * 100)}% · verdicts ${Math.round(accuracyOf(summary) * 100)}%`,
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
    const remaining = Math.max(0, this.state.config.sessionSeconds - this.state.elapsedMs / 1000);

    this.text(ctx, this.skin.venue, header.x, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
    });
    const lines = this.wrapLines(ctx, this.skin.hint, header.w * 0.64, `${fonts.body}px Arial, sans-serif`);
    lines.slice(0, 2).forEach((line, index) => {
      this.text(ctx, line, header.x, header.y + fonts.heading + fonts.small + 4 + index * (fonts.body + 4), {
        font: `${fonts.body}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: header.w * 0.64,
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
      `FILED ${this.state.stats.filed} · OVERCLAIMS ${this.state.stats.overclaims}`,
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
    const accuracy = accuracyOf(summary);
    const sourcing = sourcingOf(summary);
    const evidence = evidenceRate(summary);
    const rows: Array<{ label: string; value: number; color: string; note: string }> = [
      { label: 'Verdicts', value: accuracy, color: accuracy > 0.6 ? p.good : accuracy > 0.3 ? p.warn : p.bad, note: 'verdicts that match the record' },
      { label: 'Sourcing', value: sourcing, color: sourcing > 0.6 ? p.good : sourcing > 0.3 ? p.warn : p.bad, note: 'decisive exhibit selected' },
      { label: 'Evidence', value: evidence, color: p.accent, note: 'useful filings against the expected load' },
    ];

    const pad = clamp(meters.h * 0.07, 8, 16);
    const rowH = (meters.h - pad * 2) / rows.length;
    rows.forEach((row, index) => {
      const top = meters.y + pad + index * rowH;
      const barH = Math.max(6, rowH * 0.22);
      const barY = top + rowH * 0.5;
      this.text(ctx, row.label, meters.x + 16, top + fonts.small, {
        font: `800 ${fonts.small}px Arial, sans-serif`,
        color: p.text,
      });
      this.text(ctx, row.note, meters.x + 16 + fonts.small * 7.5, top + fonts.small, {
        font: `${fonts.tiny}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: meters.w * 0.6,
      });
      this.text(ctx, `${Math.round(row.value * 100)}%`, meters.x + meters.w - 16, top + fonts.small, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: row.color,
        align: 'right',
      });
      ctx.fillStyle = p.cardAlt;
      ctx.fillRect(meters.x + 16, barY, meters.w - 32, barH);
      ctx.fillStyle = row.color;
      ctx.fillRect(meters.x + 16, barY, (meters.w - 32) * clamp(row.value, 0, 1), barH);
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

    const pad = clamp(stage.h * 0.05, 10, 20);
    this.text(ctx, 'CLAIM', stage.x + pad, stage.y + pad + fonts.tiny, {
      font: `800 ${fonts.tiny}px "Arial Black", Arial, sans-serif`,
      color: p.accent,
    });

    const claimFont = `800 ${fonts.claim}px "Arial Black", Arial, sans-serif`;
    const claimLines = this.wrapLines(ctx, this.state.currentClaim.statement, stage.w - pad * 2, claimFont);
    claimLines.slice(0, 2).forEach((line, index) => {
      this.text(ctx, line, stage.x + pad, stage.y + pad + fonts.tiny + fonts.claim + 4 + index * (fonts.claim + 4), {
        font: claimFont,
        color: p.text,
        maxWidth: stage.w - pad * 2,
      });
    });

    // Prompt or feedback line above the exhibits.
    const defaultPrompt =
      this.state.phase === 'source' ? 'WHICH EXHIBIT SETTLES THE CLAIM?' : 'FILE YOUR VERDICT';
    const feedback = this.flash?.text ?? this.state.lastMessage;
    const promptColor = this.flash?.color ?? (this.state.lastMessage ? p.dim : p.accent);
    const promptY = stage.y + stage.h * 0.43;
    ctx.save();
    if (this.shake > 0) ctx.translate(Math.sin(this.shake * 0.4) * 4, 0);
    this.text(ctx, feedback ?? defaultPrompt, stage.x + pad, promptY, {
      font: `700 ${feedback ? fonts.body : fonts.small}px Arial, sans-serif`,
      color: promptColor,
      maxWidth: stage.w - pad * 2,
    });
    ctx.restore();

    const status = this.stageStatus();
    const claimLeft = Math.max(
      1,
      Math.ceil((this.state.leadInRemainingMs + Math.max(0, this.state.claimRemainingMs)) / 1000),
    );
    this.text(ctx, `${claimLeft}s · ${status.text}`, stage.x + stage.w - pad, stage.y + pad + fonts.tiny, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: status.color,
      align: 'right',
    });

    if (this.state.phase === 'source') {
      this.layout.sourceCards.forEach((rect, index) => this.drawSourceCard(ctx, rect, index));
    } else {
      this.drawEvidence(ctx);
      this.layout.verdictCards.forEach((rect, index) => this.drawVerdictCard(ctx, rect, index));
    }
  }

  private stageStatus(): { text: string; color: string } {
    const p = this.skin.palette;
    if (this.state.leadInRemainingMs > 0) return { text: 'SETTING UP', color: p.warn };
    if (this.state.phase === 'source') {
      if (this.state.claimElapsedMs < this.state.config.reviewMs) {
        const seconds = Math.ceil((this.state.config.reviewMs - this.state.claimElapsedMs) / 1000);
        return { text: `REVIEWING ${seconds}s`, color: p.warn };
      }
      return { text: 'READY', color: p.good };
    }
    return { text: 'FILE VERDICT', color: p.accent };
  }

  private drawSourceCard(ctx: CanvasRenderingContext2D, rect: Rect, index: number): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const selected = this.state.sourceSelection === index;
    const noSource = index === 3;
    const source = noSource ? null : this.state.currentClaim.sources[index];
    const label = noSource ? this.skin.noSourceLabel : `${this.skin.sourceLabel} ${LETTERS[index]}`;
    const title = source ? source.title : 'None of these settles it';
    const body = source ? source.text : 'Use this when no exhibit decides the claim.';

    const pad = clamp(rect.w * 0.035, 8, 16);
    ctx.fillStyle = selected ? p.cardAlt : p.panel;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = selected ? p.accent : p.line;
    ctx.lineWidth = selected ? 3 : 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

    this.text(ctx, label, rect.x + pad, rect.y + pad + fonts.small, {
      font: `800 ${fonts.small}px "Arial Black", Arial, sans-serif`,
      color: selected ? p.accent : p.accentSoft,
      maxWidth: rect.w - pad * 2,
    });
    if (selected) {
      this.text(ctx, 'SELECTED', rect.x + rect.w - pad, rect.y + pad + fonts.small, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: p.accent,
        align: 'right',
      });
    }

    const titleFont = `700 ${fonts.small}px Arial, sans-serif`;
    const titleLines = this.wrapLines(ctx, title, rect.w - pad * 2, titleFont).slice(0, 2);
    let y = rect.y + pad + fonts.small + fonts.tiny + 6;
    titleLines.forEach((line) => {
      this.text(ctx, line, rect.x + pad, y, { font: titleFont, color: p.text, maxWidth: rect.w - pad * 2 });
      y += fonts.small + 3;
    });

    const bodyFont = `${fonts.tiny + 1}px Arial, sans-serif`;
    const bodyLines = this.wrapLines(ctx, body, rect.w - pad * 2, bodyFont);
    const lineH = fonts.tiny + 5;
    const maxLines = Math.max(1, Math.floor((rect.y + rect.h - pad - y) / lineH) + 1);
    y += fonts.tiny;
    bodyLines.slice(0, maxLines).forEach((line) => {
      if (y > rect.y + rect.h - pad + 2) return;
      this.text(ctx, line, rect.x + pad, y, { font: bodyFont, color: p.dim, maxWidth: rect.w - pad * 2 });
      y += lineH;
    });
  }

  private drawEvidence(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { evidence, fonts } = this.layout;
    const selected = this.state.sourceSelection;
    const noSource = selected === 3;
    const source = noSource ? null : this.state.currentClaim.sources[selected];
    const pad = clamp(evidence.h * 0.1, 8, 16);

    ctx.fillStyle = p.panel;
    ctx.fillRect(evidence.x, evidence.y, evidence.w, evidence.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(evidence.x + 0.5, evidence.y + 0.5, evidence.w - 1, evidence.h - 1);

    const chosenLabel = noSource
      ? `CHOSEN: ${this.skin.noSourceLabel}`
      : `CHOSEN: ${this.skin.sourceLabel} ${LETTERS[selected]} · ${source?.title ?? ''}`;
    this.text(ctx, chosenLabel, evidence.x + pad, evidence.y + pad + fonts.small, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
      maxWidth: evidence.w - pad * 2,
    });
    const bodyFont = `${fonts.small}px Arial, sans-serif`;
    const body = source ? source.text : 'No exhibit is decisive. An honest desk says so.';
    const lines = this.wrapLines(ctx, body, evidence.w - pad * 2, bodyFont).slice(0, 2);
    lines.forEach((line, index) => {
      this.text(ctx, line, evidence.x + pad, evidence.y + pad + fonts.small + fonts.tiny + 8 + index * (fonts.small + 4), {
        font: bodyFont,
        color: p.dim,
        maxWidth: evidence.w - pad * 2,
      });
    });
  }

  private drawVerdictCard(ctx: CanvasRenderingContext2D, rect: Rect, index: number): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const selected = this.state.verdictSelection === index;
    const colors = [p.good, p.bad, p.warn];
    const pad = clamp(rect.w * 0.035, 8, 16);

    ctx.fillStyle = selected ? p.cardAlt : p.panel;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = selected ? p.accent : p.line;
    ctx.lineWidth = selected ? 3 : 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

    const titleSize = Math.max(11, Math.min(fonts.heading, rect.h * 0.42, rect.w * 0.115));
    this.text(ctx, VERDICT_TITLES[index] ?? '', rect.x + pad, rect.y + pad + titleSize, {
      font: `800 ${titleSize}px "Arial Black", Arial, sans-serif`,
      color: colors[index] ?? p.accent,
      maxWidth: rect.w - pad * 2,
    });
    const caption = VERDICT_CAPTIONS[index] ?? '';
    this.text(ctx, caption, rect.x + pad, rect.y + pad + titleSize + fonts.small + 8, {
      font: `${fonts.small}px Arial, sans-serif`,
      color: p.dim,
      maxWidth: rect.w - pad * 2,
    });
    if (selected) {
      this.text(ctx, 'SELECTED', rect.x + rect.w - pad, rect.y + pad + fonts.tiny, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: p.accent,
        align: 'right',
      });
    }
  }

  private drawControls(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const colors = [p.accent, p.good, p.accent, p.dim];

    this.layout.buttons.forEach((rect, index) => {
      const button = CONTROLS[index]!;
      const isBack = index === 3;
      const active = isBack && this.state.phase === 'verdict';
      ctx.fillStyle = active ? p.cardAlt : p.card;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = active ? p.accent : p.line;
      ctx.lineWidth = 1;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

      const titleSize = Math.min(fonts.heading, rect.h * 0.42);
      this.text(ctx, button.title, rect.x + 14, rect.y + titleSize + 4, {
        font: `800 ${titleSize}px "Arial Black", Arial, sans-serif`,
        color: colors[index] ?? p.accent,
        maxWidth: rect.w - 28,
      });
      this.text(ctx, button.caption, rect.x + 14, rect.y + titleSize + fonts.small + 12, {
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
    this.text(
      ctx,
      '← → choose · Enter / A lock · Backspace / B back · click cards or buttons · P pause',
      hint.x + 12,
      hint.y + hint.h / 2 + fonts.small * 0.35,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.text, maxWidth: hint.w - 24 },
    );
  }

  private wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, font: string): string[] {
    ctx.save();
    ctx.font = font;
    const words = text.split(/\s+/).filter(Boolean);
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

export { FINDING_VERDICTS };
