/**
 * Diagnostic Puzzle — canvas presentation.
 *
 * Owns the canvas, animation loop and card hit-test rectangles. Input arrives only through
 * handleAction / handlePointer; no DOM listeners live here.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveDiagnosticSkin, type DiagnosticSkin } from './skins';
import {
  MAX_STEP_MS,
  accuracyOf,
  advanceDiagnostic,
  buildResult,
  careOf,
  commitDiagnosis,
  computeScore,
  createDiagnosticConfig,
  createDiagnosticState,
  currentSymptoms,
  isCandidate,
  metricsFrom,
  runTest,
  stepSelection,
  summarize,
  switchFocus,
  timingRate,
  type DiagnosticState,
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
  pad: number;
  header: Rect;
  timerBar: Rect;
  stats: Rect;
  stage: Rect;
  causes: Rect[];
  tests: Rect[];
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
  const h = Math.max(320, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.03, 14, 64);
  const heading = clamp(h * 0.05, 18, 84);
  const body = clamp(h * 0.028, 12, 46);
  const small = clamp(h * 0.021, 10, 32);
  const tiny = clamp(h * 0.017, 9, 24);

  const headerH = clamp(h * 0.125, 62, 176);
  const hintH = clamp(h * 0.052, 28, 76);

  const header: Rect = { x: margin, y: margin * 0.5, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 8, w: header.w, h: 6 };

  const contentTop = header.y + header.h + margin * 0.4;
  const contentBottom = h - hintH - margin * 0.8;
  const contentH = Math.max(180, contentBottom - contentTop);
  const gap = clamp(w * 0.014, 8, 24);
  const statsH = clamp(contentH * 0.17, 56, 190);

  const stats: Rect = { x: margin, y: contentTop, w: w - margin * 2, h: statsH };
  const stage: Rect = { x: margin, y: contentTop + statsH + gap, w: w - margin * 2, h: contentH - statsH - gap };

  const pad = clamp(w * 0.018, 12, 42);
  const cardGap = clamp(w * 0.012, 8, 22);

  const causeGap = cardGap;
  const causeW = Math.max(60, (stage.w - pad * 2 - causeGap * 4) / 5);
  const causeTop = stage.y + stage.h * 0.315;
  const causeH = stage.h * 0.27;
  const causes: Rect[] = [];
  for (let i = 0; i < 5; i++) {
    causes.push({ x: stage.x + pad + i * (causeW + causeGap), y: causeTop, w: causeW, h: causeH });
  }

  const testGap = cardGap;
  const testW = Math.max(60, (stage.w - pad * 2 - testGap * 3) / 4);
  const testTop = stage.y + stage.h * 0.655;
  const testH = stage.h * 0.2;
  const tests: Rect[] = [];
  for (let i = 0; i < 4; i++) {
    tests.push({ x: stage.x + pad + i * (testW + testGap), y: testTop, w: testW, h: testH });
  }

  const hint: Rect = { x: margin, y: h - hintH - margin * 0.3, w: w - margin * 2, h: hintH };
  return { width: w, height: h, margin, pad, header, timerBar, stats, stage, causes, tests, hint, fonts: { tiny, small, body, heading } };
}

interface Flash {
  text: string;
  color: string;
  life: number;
}

export class DiagnosticPuzzleGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: DiagnosticSkin;
  private readonly state: DiagnosticState;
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
    this.skin = resolveDiagnosticSkin(input);
    this.state = createDiagnosticState(createDiagnosticConfig(input), this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'diagnostic_puzzle';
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

  /** Controls: ←/→ select in row, ↑/↓ switch between Causes and Tests, Enter acts, P pauses. */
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
        stepSelection(this.state, -1);
        break;
      case 'right':
        stepSelection(this.state, 1);
        break;
      case 'up':
      case 'tab_prev':
        switchFocus(this.state, 'causes');
        break;
      case 'down':
      case 'tab_next':
        switchFocus(this.state, 'tests');
        break;
      case 'confirm':
        if (this.state.focus === 'tests') this.actRun(this.state.testSelected);
        else this.actCommit(this.state.causeSelected);
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || pointer.kind !== 'down' || this.paused || this.state.finished) return;
    const testIndex = this.layout.tests.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (testIndex >= 0) {
      this.state.focus = 'tests';
      this.state.testSelected = testIndex;
      this.actRun(testIndex);
      return;
    }
    const causeIndex = this.layout.causes.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (causeIndex >= 0) {
      const wasSelected = this.state.focus === 'causes' && this.state.causeSelected === causeIndex;
      this.state.focus = 'causes';
      this.state.causeSelected = causeIndex;
      if (wasSelected) this.actCommit(causeIndex);
    }
  }

  /* -------------------------------------------------------------- simulation */

  private measure(): { width: number; height: number } {
    const rect = this.host.getBoundingClientRect();
    const width = Math.round(rect.width) || this.host.clientWidth || 1280;
    const height = Math.round(rect.height) || this.host.clientHeight || 720;
    return { width: Math.max(360, width), height: Math.max(320, height) };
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
      advanceDiagnostic(this.state, dt);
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

  private actRun(testIndex: number): void {
    const outcome = runTest(this.state, testIndex);
    const p = this.skin.palette;
    if (outcome.kind === 'already') this.flashOutcome(outcome.message, p.dim, 900);
    else if (outcome.kind === 'tested') {
      const test = this.skin.tests[testIndex];
      const result = this.state.results[testIndex];
      this.flashOutcome(outcome.message, result ? p.warn : p.good, 1100, test?.name);
    }
    if (this.state.finished) this.finish();
  }

  private actCommit(causeIndex: number): void {
    const outcome = commitDiagnosis(this.state, causeIndex, this.callbacks.rng);
    const p = this.skin.palette;
    if (outcome.kind === 'correct') this.flashOutcome(outcome.message, p.good, 1200);
    else if (outcome.kind === 'wrong') {
      this.flashOutcome(outcome.message, p.bad, 1300);
      this.shake = 260;
    }
    if (this.state.finished) this.finish();
  }

  private flashOutcome(message: string, color: string, life: number, _hint?: string): void {
    this.flash = { text: message, color, life };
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
    message.textContent = 'Diagnostic Puzzle: this display could not give the canvas a 2D context.';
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
    this.drawStats(ctx);
    this.drawStage(ctx);
    this.drawHint(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(10,10,10,0.62)';
      ctx.fillRect(0, 0, w, h);
      const summary = summarize(this.state);
      const score = computeScore(summary);
      const boxW = clamp(w * 0.46, 360, 900);
      const boxH = clamp(h * 0.22, 130, 260);
      const boxX = w / 2 - boxW / 2;
      const boxY = h / 2 - boxH / 2;
      ctx.fillStyle = p.panel;
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX + 1, boxY + 1, boxW - 2, boxH - 2);
      this.text(ctx, 'SESSION COMPLETE', w / 2, boxY + boxH * 0.34, {
        font: `800 ${this.layout.fonts.heading}px "Arial Black", Arial, sans-serif`,
        color: p.text,
        align: 'center',
        maxWidth: boxW - 24,
      });
      this.text(
        ctx,
        `${Math.round(score * 100)}% · solved ${summary.stats.casesSolved} · missed ${summary.stats.casesWrong}`,
        w / 2,
        boxY + boxH * 0.6,
        { font: `700 ${this.layout.fonts.body}px Arial, sans-serif`, color: p.accentSoft, align: 'center', maxWidth: boxW - 24 },
      );
      this.text(
        ctx,
        `timing ${Math.round(timingRate(summary) * 100)}% · accuracy ${Math.round(accuracyOf(summary) * 100)}% · care ${Math.round(careOf(summary) * 100)}%`,
        w / 2,
        boxY + boxH * 0.79,
        { font: `${this.layout.fonts.small}px Arial, sans-serif`, color: p.dim, align: 'center', maxWidth: boxW - 24 },
      );
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(10,10,10,0.55)';
      ctx.fillRect(0, 0, w, h);
      const boxW = clamp(w * 0.36, 320, 680);
      const boxH = clamp(h * 0.17, 110, 210);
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
        maxWidth: boxW - 24,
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
      `SOLVED ${this.state.stats.casesSolved} · MISSED ${this.state.stats.casesWrong}`,
      header.x + header.w,
      header.y + fonts.heading + fonts.small + 4,
      { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.dim, align: 'right' },
    );

    ctx.fillStyle = p.panel;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w, timerBar.h);
    const elapsed = clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1);
    ctx.fillStyle = remaining < 10 ? p.bad : p.accent;
    ctx.fillRect(timerBar.x, timerBar.y, timerBar.w * elapsed, timerBar.h);
    this.text(ctx, `case ${this.state.caseIndex} · ${Math.ceil(remaining)}s`, timerBar.x + timerBar.w, timerBar.y - 4, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
    });
  }

  private drawStats(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { stats: rect, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

    const summary = summarize(this.state);
    const timing = timingRate(summary);
    const accuracy = accuracyOf(summary);
    const care = careOf(summary);
    const cols: Array<{ label: string; value: number; color: string; note: string }> = [
      { label: 'Timing', value: timing, color: p.accent, note: 'cases closed well against the clock' },
      { label: 'Accuracy', value: accuracy, color: accuracy > 0.6 ? p.good : accuracy > 0.3 ? p.warn : p.bad, note: 'calls that named the real fault' },
      { label: 'Care', value: care, color: care > 0.75 ? p.good : care > 0.5 ? p.warn : p.bad, note: 'proof behind the call, no shotgun tests' },
    ];
    const pad = clamp(rect.h * 0.13, 8, 22);
    const colW = (rect.w - pad * 2) / 3;
    cols.forEach((col, index) => {
      const x = rect.x + pad + index * colW;
      const barW = colW - pad;
      const barY = rect.y + pad + fonts.small + 8;
      const barH = clamp(rect.h * 0.17, 8, 24);
      this.text(ctx, col.label, x, rect.y + pad + fonts.small, {
        font: `800 ${fonts.small}px Arial, sans-serif`,
        color: p.text,
      });
      this.text(ctx, `${Math.round(col.value * 100)}%`, x + barW, rect.y + pad + fonts.small, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: col.color,
        align: 'right',
      });
      ctx.fillStyle = p.cardAlt;
      ctx.fillRect(x, barY, barW, barH);
      ctx.fillStyle = col.color;
      ctx.fillRect(x, barY, barW * col.value, barH);
      this.text(ctx, col.note, x, barY + barH + fonts.tiny + 4, {
        font: `${fonts.tiny}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: barW,
      });
    });
  }

  private drawStage(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { stage, fonts, pad } = this.layout;
    ctx.fillStyle = p.card;
    ctx.fillRect(stage.x, stage.y, stage.w, stage.h);
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(stage.x + 0.5, stage.y + 0.5, stage.w - 1, stage.h - 1);

    this.text(ctx, `CASE ${this.state.caseIndex}`, stage.x + pad, stage.y + stage.h * 0.055, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
    });
    this.text(
      ctx,
      `ROW: ${this.state.focus === 'tests' ? 'TESTS' : 'CAUSES'}`,
      stage.x + stage.w - pad,
      stage.y + stage.h * 0.055,
      { font: `700 ${fonts.small}px "Courier New", monospace`, color: p.dim, align: 'right' },
    );

    const symptoms = currentSymptoms(this.state);
    this.text(ctx, `• ${symptoms[0]}`, stage.x + pad, stage.y + stage.h * 0.135, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: p.text,
      maxWidth: stage.w - pad * 2,
    });
    this.text(ctx, `• ${symptoms[1]}`, stage.x + pad, stage.y + stage.h * 0.2, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: p.text,
      maxWidth: stage.w - pad * 2,
    });

    this.text(ctx, 'CAUSES', stage.x + pad, stage.y + stage.h * 0.285, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
    });
    this.text(
      ctx,
      'dimmed causes are ruled out · click a cause twice (or Enter on it) to diagnose',
      stage.x + pad + fonts.small * 5.6,
      stage.y + stage.h * 0.285,
      { font: `${fonts.tiny}px Arial, sans-serif`, color: p.dim, maxWidth: stage.w - pad * 2 - fonts.small * 5.6 },
    );

    ctx.save();
    if (this.shake > 0) ctx.translate(Math.sin(this.shake * 0.4) * 4, 0);
    this.state.skin.causes.forEach((cause, index) => {
      const rect = this.layout.causes[index];
      if (!rect) return;
      const active = isCandidate(this.state, index);
      const selected = this.state.causeSelected === index;
      const focused = selected && this.state.focus === 'causes';
      ctx.fillStyle = active ? p.panel : p.bgDeep;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = focused ? p.accent : selected ? p.dim : p.line;
      ctx.lineWidth = focused ? 4 : selected ? 3 : 1;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

      this.text(ctx, `CAUSE ${index + 1}`, rect.x + 14, rect.y + fonts.tiny + 8, {
        font: `800 ${fonts.tiny}px "Courier New", monospace`,
        color: active ? p.accent : p.dim,
      });
      const lines = this.wrapLines(ctx, cause.name, rect.w - 28, `800 ${clamp(rect.h * 0.16, 11, 36)}px Arial, sans-serif`);
      const nameFont = clamp(rect.h * 0.16, 11, 36);
      lines.slice(0, 3).forEach((line, i) => {
        this.text(ctx, line, rect.x + 14, rect.y + rect.h * 0.4 + i * (nameFont + 4), {
          font: `800 ${nameFont}px Arial, sans-serif`,
          color: active ? p.text : p.dim,
          maxWidth: rect.w - 28,
        });
      });
      this.text(ctx, active ? (focused ? 'Enter to diagnose' : 'still possible') : 'ruled out', rect.x + 14, rect.y + rect.h - 12, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: active ? (focused ? p.accent : p.dim) : p.dim,
        maxWidth: rect.w - 28,
      });
    });
    ctx.restore();

    this.text(ctx, 'TESTS', stage.x + pad, stage.y + stage.h * 0.625, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
    });
    this.text(
      ctx,
      'each test costs time and rules out causes that do not fit the reading',
      stage.x + pad + fonts.small * 4.2,
      stage.y + stage.h * 0.625,
      { font: `${fonts.tiny}px Arial, sans-serif`, color: p.dim, maxWidth: stage.w - pad * 2 - fonts.small * 4.2 },
    );

    this.state.skin.tests.forEach((test, index) => {
      const rect = this.layout.tests[index];
      if (!rect) return;
      const tested = this.state.tested[index] === true;
      const result = this.state.results[index];
      const selected = this.state.testSelected === index;
      const focused = selected && this.state.focus === 'tests';
      ctx.fillStyle = tested ? p.cardAlt : p.panel;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = focused ? p.accent : selected ? p.dim : p.line;
      ctx.lineWidth = focused ? 4 : selected ? 3 : 1;
      ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);

      const nameFont = clamp(rect.h * 0.18, 11, 34);
      const lines = this.wrapLines(ctx, test.name, rect.w - 28, `800 ${nameFont}px Arial, sans-serif`);
      lines.slice(0, 2).forEach((line, i) => {
        this.text(ctx, line, rect.x + 14, rect.y + nameFont + 10 + i * (nameFont + 3), {
          font: `800 ${nameFont}px Arial, sans-serif`,
          color: tested ? p.dim : p.text,
          maxWidth: rect.w - 28,
        });
      });

      if (tested) {
        const reading = result ? test.positive : test.negative;
        this.text(ctx, reading, rect.x + 14, rect.y + rect.h - 14, {
          font: `800 ${clamp(rect.h * 0.15, 11, 28)}px Arial, sans-serif`,
          color: result ? p.warn : p.good,
          maxWidth: rect.w - 28,
        });
      } else {
        this.text(ctx, 'Enter / click to run', rect.x + 14, rect.y + rect.h - 14, {
          font: `700 ${fonts.small}px Arial, sans-serif`,
          color: focused ? p.accent : p.dim,
          maxWidth: rect.w - 28,
        });
      }
    });

    const message = this.flash?.text ?? this.state.lastMessage;
    this.text(ctx, message, stage.x + stage.w / 2, stage.y + stage.h * 0.93, {
      font: `700 ${fonts.body}px Arial, sans-serif`,
      color: this.flash?.color ?? p.dim,
      align: 'center',
      maxWidth: stage.w - pad * 2,
    });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    ctx.fillRect(hint.x, hint.y, hint.w, hint.h);
    this.text(
      ctx,
      '↑↓ switch row · ←→ select · Enter runs a test / commits a cause · click tests and causes · P pause',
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
