/**
 * Negotiation — canvas presentation.
 *
 * Draws the table: the counterpart, the four issues and their shares, the tactic chain and the
 * close button. Input arrives only through `handleAction` / `handlePointer`.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveNegotiationSkin, type NegotiationSkin } from './skins';
import {
  MAX_STEP_MS,
  TACTICS,
  TACTIC_HINTS,
  TACTIC_LABELS,
  acceptableQuality,
  buildNegotiationResult,
  clamp01,
  closeDeal,
  createNegotiationState,
  cycleTactic,
  packageQuality,
  playTactic,
  selectIssue,
  selectedTactic,
  summarizeNegotiation,
  tickNegotiation,
  type NegotiationState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NegotiationLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  timerBar: Rect;
  issues: Rect[];
  tactics: Rect[];
  close: Rect;
  hint: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeNegotiationLayout(width: number, height: number): NegotiationLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.025, 12, 32);
  const heading = clamp(h * 0.034, 16, 26);
  const title = clamp(h * 0.026, 12, 18);
  const body = clamp(h * 0.021, 11, 16);
  const small = clamp(h * 0.018, 9, 13);
  const tiny = clamp(h * 0.015, 8, 11);

  const headerH = clamp(h * 0.25, 110, 190);
  const hintH = clamp(h * 0.075, 36, 64);
  const header: Rect = { x: margin, y: margin * 0.7, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 7, w: header.w, h: 7 };

  const top = header.y + header.h + margin * 0.6;
  const bottom = h - hintH - margin * 0.4;
  const contentW = w - margin * 2;
  const gap = clamp(contentW * 0.015, 8, 20);
  const issuesW = contentW * 0.54;
  const tacticsX = margin + issuesW + gap;
  const sideW = contentW - issuesW - gap;

  const issueGap = clamp(h * 0.012, 4, 10);
  const issueH = (bottom - top - issueGap * 3) / 4;
  const issues: Rect[] = [];
  for (let i = 0; i < 4; i++) {
    issues.push({ x: margin, y: top + i * (issueH + issueGap), w: issuesW, h: issueH });
  }

  const tacticH = clamp((bottom - top) * 0.115, 26, 44);
  const tacticGap = clamp(h * 0.008, 3, 7);
  const tactics: Rect[] = [];
  for (let i = 0; i < 5; i++) {
    tactics.push({ x: tacticsX, y: top + i * (tacticH + tacticGap), w: sideW, h: tacticH });
  }

  const close: Rect = {
    x: tacticsX,
    y: top + 5 * (tacticH + tacticGap) + 6,
    w: sideW,
    h: clamp(tacticH * 0.95, 26, 42),
  };

  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    issues,
    tactics,
    close,
    hint: { x: margin, y: h - hintH - margin * 0.2, w: contentW, h: hintH },
    fonts: { tiny, small, body, heading, title },
  };
}

export class NegotiationGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: NegotiationSkin;
  private readonly state: NegotiationState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: NegotiationLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private flashLife = 2600;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveNegotiationSkin(input);
    this.state = createNegotiationState(input, this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'negotiation';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: negotiate with ${this.skin.counterpartRole}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeNegotiationLayout(measured.width, measured.height);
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
    this.layout = computeNegotiationLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  /** Live read-only view for the shared debug harness. */
  debugSnapshot(): { score: number; metrics: Record<string, number> } {
    const summary = summarizeNegotiation(this.state);
    return { score: summary.score, metrics: summary.metrics };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /** ←/→ focus an issue · ↑/↓ choose a tactic · Enter play it · X close · Tab close. */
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
      case 'left':
        selectIssue(this.state, -1);
        break;
      case 'right':
        selectIssue(this.state, 1);
        break;
      case 'up':
        cycleTactic(this.state, -1);
        break;
      case 'down':
        cycleTactic(this.state, 1);
        break;
      case 'confirm':
        this.play(selectedTactic(this.state));
        break;
      case 'alt':
      case 'tab_next':
        this.close();
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.state.finished) return;
    if (pointer.kind !== 'down') return;

    const issueIndex = this.layout.issues.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (issueIndex >= 0) {
      this.state.selectedIssue = issueIndex;
      return;
    }
    const tacticIndex = this.layout.tactics.findIndex((rect) => inside(rect, pointer.x, pointer.y));
    if (tacticIndex >= 0) {
      this.state.selectedTactic = tacticIndex;
      this.play(TACTICS[tacticIndex] ?? 'probe');
      return;
    }
    if (inside(this.layout.close, pointer.x, pointer.y)) this.close();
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
      tickNegotiation(this.state, dt);
      this.flashLife = Math.max(0, this.flashLife - dt);
      this.callbacks.onProgress?.(
        clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1),
      );
      if (this.state.finished) this.finish();
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private play(tactic: Parameters<typeof playTactic>[1]): void {
    const outcome = playTactic(this.state, tactic, this.callbacks.rng);
    this.flashLife = 2600;
    if (outcome === 'walkout' || outcome === 'exhausted' || outcome === 'finished') this.finish();
  }

  private close(): void {
    const outcome = closeDeal(this.state);
    this.flashLife = 2600;
    if (outcome === 'closed' || outcome === 'walkout' || outcome === 'finished') this.finish();
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    this.callbacks.onFinish(
      buildNegotiationResult(this.state, this.input, this.state.elapsedMs, false),
    );
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Negotiation: this display could not give the canvas a 2D context.';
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
    this.drawIssues(ctx);
    this.drawTactics(ctx);
    this.drawClose(ctx);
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
    const state = this.state;
    const skin = this.skin;

    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 10);
    ctx.fill();

    const remaining = Math.max(0, (state.config.sessionSeconds * 1000 - state.elapsedMs) / 1000);
    const clockColor = remaining < 8 ? p.bad : remaining < 18 ? p.warn : p.text;
    this.text(ctx, `${skin.venue}`, header.x + 14, header.y + fonts.small + 8, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.accentSoft,
      maxWidth: header.w * 0.6,
    });
    this.text(ctx, `${remaining.toFixed(0)}s`, header.x + header.w - 14, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: clockColor,
      align: 'right',
    });

    this.text(ctx, `${state.counterpartName} · ${skin.counterpartRole}`, header.x + 14, header.y + fonts.small + fonts.heading + 10, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      maxWidth: header.w * 0.72,
    });

    this.text(ctx, `ROUND ${Math.min(state.round, state.config.rounds)}/${state.config.rounds}`, header.x + header.w - 14, header.y + fonts.small + fonts.heading + 10, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.warn,
      align: 'right',
    });

    const barY = header.y + fonts.small + fonts.heading * 2 + 16;
    const barW = clamp((header.w - 60) / 3, 90, 300);
    const metric = (label: string, fraction: number, color: string, x: number) => {
      this.text(ctx, label, x, barY - 4, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: p.dim,
      });
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      this.roundRect(ctx, x, barY, barW, 7, 3);
      ctx.fill();
      ctx.fillStyle = color;
      this.roundRect(ctx, x, barY, barW * clamp01(fraction), 7, 3);
      ctx.fill();
    };
    metric(
      `PATIENCE ${Math.round(state.patience)}/${state.patienceMax}`,
      state.patience / Math.max(1, state.patienceMax),
      state.patience / Math.max(1, state.patienceMax) < 0.25 ? p.bad : p.good,
      header.x + 14,
    );
    metric(`LEVERAGE ${Math.round(state.leverage)}`, state.leverage / 100, p.accent, header.x + 14 + barW + 18);
    metric(`TRUST ${Math.round(state.trust)}`, state.trust / 100, p.accentSoft, header.x + 14 + (barW + 18) * 2);

    const quality = packageQuality(state);
    const acceptable = acceptableQuality(state);
    const askColor = quality <= acceptable ? p.good : p.bad;
    this.text(
      ctx,
      `YOUR PACKAGE ${Math.round(quality * 100)}%  ·  THEY WILL SIGN UP TO ${Math.round(acceptable * 100)}%`,
      header.x + 14,
      header.y + header.h - 20,
      {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: askColor,
        maxWidth: header.w * 0.78,
      },
    );

    const timeProgress = clamp(1 - remaining / state.config.sessionSeconds, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    this.roundRect(ctx, timerBar.x, timerBar.y, timerBar.w, timerBar.h, 3);
    ctx.fill();
    ctx.fillStyle = clockColor;
    this.roundRect(ctx, timerBar.x, timerBar.y, timerBar.w * timeProgress, timerBar.h, 3);
    ctx.fill();
  }

  private drawIssues(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const state = this.state;

    this.layout.issues.forEach((rect, index) => {
      const issue = state.issues[index];
      if (!issue) return;
      const selected = index === state.selectedIssue;
      const pad = clamp(rect.w * 0.025, 8, 16);

      ctx.fillStyle = selected ? p.panelAlt : p.panel;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8);
      ctx.fill();
      ctx.strokeStyle = selected ? p.accent : p.line;
      ctx.lineWidth = selected ? 2.5 : 1;
      this.roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 7);
      ctx.stroke();

      this.text(ctx, issue.label, rect.x + pad, rect.y + pad + fonts.body, {
        font: `800 ${fonts.body}px Arial, sans-serif`,
        color: p.text,
        maxWidth: rect.w * 0.5,
      });

      const weightText = issue.revealed ? `${issue.weight}/3` : '???';
      const weightColor = !issue.revealed ? p.dim : issue.weight === 3 ? p.bad : issue.weight === 2 ? p.warn : p.good;
      this.text(ctx, weightText, rect.x + rect.w - pad, rect.y + pad + fonts.body, {
        font: `800 ${fonts.small}px Arial, sans-serif`,
        color: weightColor,
        align: 'right',
      });

      // Player's share of this issue.
      const barY = rect.y + rect.h - pad - 10;
      const barW = rect.w - pad * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      this.roundRect(ctx, rect.x + pad, barY, barW, 10, 5);
      ctx.fill();
      ctx.fillStyle = p.accent;
      this.roundRect(ctx, rect.x + pad, barY, barW * issue.share, 10, 5);
      ctx.fill();
      this.text(ctx, `${Math.round(issue.share * 100)}%`, rect.x + pad + 4, barY + 9, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: issue.share > 0.5 ? p.ink : p.text,
      });
      this.text(ctx, selected ? 'FOCUS' : '', rect.x + rect.w - pad, barY + 9, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: p.accentSoft,
        align: 'right',
      });
    });
  }

  private drawTactics(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const state = this.state;

    this.layout.tactics.forEach((rect, index) => {
      const tactic = TACTICS[index];
      if (!tactic) return;
      const selected = index === state.selectedTactic;
      ctx.fillStyle = selected ? p.accent : p.panel;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 7);
      ctx.fill();
      this.text(ctx, TACTIC_LABELS[tactic], rect.x + 10, rect.y + rect.h / 2 + fonts.small * 0.35, {
        font: `800 ${fonts.small}px Arial, sans-serif`,
        color: selected ? p.ink : p.text,
        maxWidth: rect.w - 20,
      });
    });
  }

  private drawClose(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { close, fonts } = this.layout;
    const quality = packageQuality(this.state);
    const acceptable = acceptableQuality(this.state);
    const willSign = quality <= acceptable;

    ctx.fillStyle = willSign ? p.good : p.panelAlt;
    this.roundRect(ctx, close.x, close.y, close.w, close.h, 8);
    ctx.fill();
    this.text(ctx, `${this.skin.closeLabel} · ${Math.round(quality * 100)}%`, close.x + close.w / 2, close.y + close.h / 2 + fonts.small * 0.35, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: willSign ? p.ink : p.text,
      align: 'center',
      maxWidth: close.w - 16,
    });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    const showStatus = this.flashLife > 0 || this.state.lastOutcome === 'bad';
    const tactic = selectedTactic(this.state);
    const text = showStatus
      ? this.state.status
      : `${TACTIC_HINTS[tactic]}  ·  ←→ issue · ↑↓ tactic · Enter play · X ${this.skin.closeLabel.toLowerCase()}`;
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
