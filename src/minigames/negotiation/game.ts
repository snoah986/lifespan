/**
 * Negotiation — canvas presentation.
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
  buildNegotiationResult,
  clamp01,
  createNegotiationState,
  makeOffer,
  playCard,
  selectCard,
  setPush,
  standUp,
  summarizeNegotiation,
  tickNegotiation,
  negotiationWarnings,
  type NegotiationState,
} from './logic';

interface Rect { x: number; y: number; w: number; h: number; }

export interface NegotiationLayout {
  width: number; height: number; margin: number;
  header: Rect; timerBar: Rect; table: Rect; line: Rect; cards: Rect[]; offer: Rect; hint: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

function clamp(value: number, min: number, max: number): number { return Math.min(max, Math.max(min, value)); }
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

  const headerH = clamp(h * 0.2, 90, 150);
  const hintH = clamp(h * 0.08, 38, 68);
  const header: Rect = { x: margin, y: margin * 0.7, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 7, w: header.w, h: 7 };
  const top = header.y + header.h + margin * 0.6;
  const bottom = h - hintH - margin * 0.4;
  const contentW = w - margin * 2;
  const table: Rect = { x: margin, y: top, w: contentW, h: bottom - top };
  const lineH = clamp(table.h * 0.16, 34, 72);
  const line: Rect = { x: table.x + table.w * 0.08, y: table.y + table.h * 0.42, w: table.w * 0.84, h: lineH };
  const cardW = clamp(table.w * 0.16, 90, 180);
  const cardH = clamp(table.h * 0.12, 44, 76);
  const cardGap = clamp(table.w * 0.02, 8, 20);
  const cards: Rect[] = [];
  for (let i = 0; i < 2; i++) cards.push({ x: table.x + margin + i * (cardW + cardGap), y: table.y + table.h * 0.08, w: cardW, h: cardH });
  const offer: Rect = { x: table.x + table.w - cardW - margin, y: table.y + table.h * 0.08, w: cardW, h: cardH };

  return { width: w, height: h, margin, header, timerBar, table, line, cards, offer, hint: { x: margin, y: h - hintH - margin * 0.2, w: contentW, h: hintH }, fonts: { tiny, small, body, heading, title } };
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
  private actionPulse = 0;
  private pulseLife = 0;
  private leftHeld = false;
  private rightHeld = false;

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
  pause(): void { this.paused = true; }
  resume(): void { this.paused = false; this.lastFrame = performance.now(); }

  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    const measured = width !== undefined && height !== undefined && width > 0 && height > 0
      ? { width: Math.round(width), height: Math.round(height) }
      : this.measure();
    if (measured.width === this.size.width && measured.height === this.size.height) return;
    this.size = measured;
    this.layout = computeNegotiationLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  debugSnapshot(): { score: number; metrics: Record<string, number>; warnings: ReturnType<typeof negotiationWarnings>; desired: { left: boolean } } {
    const summary = summarizeNegotiation(this.state);
    return { score: summary.score, metrics: summary.metrics, warnings: negotiationWarnings(this.state), desired: { left: this.state.line > this.state.opponentWalkaway + 0.015 } };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (!pressed) {
      if (action === 'left') { this.leftHeld = false; this.updatePush(); }
      if (action === 'right') { this.rightHeld = false; this.updatePush(); }
      return;
    }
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
    const needsPush = this.state.line > this.state.opponentWalkaway + 0.015;
    const cardAvailable = this.state.cards.some((card) => !card.used);
    const useful = (action === 'left' && needsPush) || (action === 'confirm' && !needsPush) || (action === 'alt' && cardAvailable);
    if (['left', 'right', 'confirm', 'alt'].includes(action)) {
      if (!useful) this.state.stats.badActions += 1;
    }
    this.actionPulse += 1;
    this.pulseLife = 550;

    switch (action) {
      case 'left':
        this.leftHeld = true;
        this.updatePush();
        break;
      case 'right':
        this.rightHeld = true;
        this.updatePush();
        break;
      case 'up':
        selectCard(this.state, -1);
        break;
      case 'down':
        selectCard(this.state, 1);
        break;
      case 'confirm':
        this.play(makeOffer(this.state));
        break;
      case 'alt':
        if (this.state.cards[this.state.selectedCard]?.used) {
          const next = this.state.cards.findIndex((card) => !card.used);
          if (next >= 0) this.state.selectedCard = next;
        }
        this.play(playCard(this.state, this.callbacks.rng));
        break;
      case 'back':
        this.play(standUp(this.state, this.callbacks.rng));
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.state.finished) return;
    const { x, y } = pointer;
    if (pointer.kind === 'down' || pointer.kind === 'move') {
      const fraction = clamp((x - this.layout.line.x) / this.layout.line.w, 0, 1);
      this.state.line = clamp(fraction, 0.08, 0.95);
      setPush(this.state, 0);
      this.leftHeld = false;
      this.rightHeld = false;
    }
    if (pointer.kind !== 'down') return;
    const cardIndex = this.layout.cards.findIndex((rect) => inside(rect, x, y));
    if (cardIndex >= 0) {
      this.state.selectedCard = cardIndex;
      this.play(playCard(this.state, this.callbacks.rng));
      return;
    }
    if (inside(this.layout.offer, x, y)) this.play(makeOffer(this.state));
  }

  private updatePush(): void {
    if (this.leftHeld && this.rightHeld) setPush(this.state, 0);
    else if (this.rightHeld) setPush(this.state, 1);
    else if (this.leftHeld) setPush(this.state, -1);
    else setPush(this.state, 0);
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
    if (!this.paused) {
      if (!this.state.finished) tickNegotiation(this.state, dt);
      else this.state.elapsedMs = Math.min(this.state.config.sessionSeconds * 1000, this.state.elapsedMs + dt);
      this.flashLife = Math.max(0, this.flashLife - dt);
      this.pulseLife = Math.max(0, this.pulseLife - dt);
      this.callbacks.onProgress?.(clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1));
      if (this.state.finished && this.state.elapsedMs >= this.state.config.sessionSeconds * 1000) this.finish();
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private play(outcome: ReturnType<typeof makeOffer>): void {
    this.flashLife = 2600;
    if (outcome === 'closed' || outcome === 'walkout' || outcome === 'finished') {
      this.state.elapsedMs = Math.min(this.state.elapsedMs, this.state.config.sessionSeconds * 1000);
    }
  }

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    this.callbacks.onFinish(buildNegotiationResult(this.state, this.input, this.state.elapsedMs, false));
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
    this.drawTable(ctx);
    this.drawCards(ctx);
    this.drawHint(ctx);
    if (this.paused && !this.state.finished) {
      ctx.fillStyle = 'rgba(8,10,9,0.6)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, 'PAUSED', w / 2, h / 2, { font: `800 ${this.layout.fonts.heading}px Arial, sans-serif`, color: p.text, align: 'center' });
    }
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, timerBar, fonts } = this.layout;
    const state = this.state;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 10);
    ctx.fill();
    const remaining = Math.max(0, (state.config.sessionSeconds * 1000 - state.elapsedMs) / 1000);
    const clockColor = remaining < 8 ? p.bad : remaining < 18 ? p.warn : p.text;
    this.text(ctx, `${this.skin.venue.split(/\s+/).slice(0, 2).join(' ')}`, header.x + 14, header.y + fonts.small + 8, { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.accentSoft, maxWidth: header.w * 0.5 });
    this.text(ctx, `${remaining.toFixed(0)}s`, header.x + header.w - 14, header.y + fonts.heading, { font: `800 ${fonts.heading}px Arial, sans-serif`, color: clockColor, align: 'right' });
    this.text(ctx, state.counterpartName, header.x + 14, header.y + fonts.small + fonts.heading + 10, { font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`, color: p.text, maxWidth: header.w * 0.72 });
    this.text(ctx, `${state.act + 1}/3`, header.x + header.w - 14, header.y + fonts.small + fonts.heading + 10, { font: `800 ${fonts.small}px Arial, sans-serif`, color: p.warn, align: 'right' });
    const barY = header.y + fonts.small + fonts.heading * 2 + 16;
    const barW = clamp((header.w - 60) / 3, 90, 260);
    const metric = (label: string, fraction: number, color: string, x: number) => {
      this.text(ctx, label, x, barY - 4, { font: `700 ${fonts.tiny}px Arial, sans-serif`, color: p.dim });
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      this.roundRect(ctx, x, barY, barW, 7, 3);
      ctx.fill();
      ctx.fillStyle = color;
      this.roundRect(ctx, x, barY, barW * clamp01(fraction), 7, 3);
      ctx.fill();
    };
    metric(`P ${Math.round(state.patience)}`, state.patience / Math.max(1, state.patienceMax), state.patience / Math.max(1, state.patienceMax) < 0.25 ? p.bad : p.good, header.x + 14);
    metric(`T ${Math.round(state.trust)}`, state.trust / 100, p.accent, header.x + 14 + barW + 18);
    metric(`N ${Math.round(state.nerve)}`, state.nerve / 100, p.accentSoft, header.x + 14 + (barW + 18) * 2);
    const remainingSeconds = Math.max(0, (state.config.sessionSeconds * 1000 - state.elapsedMs) / 1000);
    const timeProgress = clamp(1 - remainingSeconds / state.config.sessionSeconds, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    this.roundRect(ctx, timerBar.x, timerBar.y, timerBar.w, timerBar.h, 3);
    ctx.fill();
    ctx.fillStyle = clockColor;
    this.roundRect(ctx, timerBar.x, timerBar.y, timerBar.w * timeProgress, timerBar.h, 3);
    ctx.fill();
  }

  private drawTable(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { table, line, fonts } = this.layout;
    const state = this.state;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, table.x, table.y, table.w, table.h, 12);
    ctx.fill();
    // A slow, low-key ticker keeps the room visibly alive without making the line move by itself.
    const drift = (state.elapsedMs / 1000) % 1;
    ctx.fillStyle = p.dim;
    for (let i = 0; i < 14; i++) {
      const x = table.x + 26 + ((i * 29 + drift * 35) % Math.max(40, table.w - 52));
      ctx.beginPath();
      ctx.arc(x, table.y + table.h * 0.88, 1.5 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
    const midY = line.y + line.h / 2;
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(table.x + 20, midY);
    ctx.lineTo(table.x + table.w - 20, midY);
    ctx.stroke();

    const mark = (fraction: number, color: string, label: string) => {
      const x = line.x + line.w * clamp01(fraction);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, line.y - 8);
      ctx.lineTo(x, line.y + line.h + 8);
      ctx.stroke();
      this.text(ctx, label, x, line.y - 12, { font: `700 ${fonts.tiny}px Arial, sans-serif`, color, align: 'center' });
    };
    mark(state.playerWalkaway, p.dim, '');
    mark(state.opponentWalkaway, p.warn, '');

    const x = line.x + line.w * clamp01(state.line);
    if (this.pulseLife > 0) {
      ctx.strokeStyle = p.accentSoft;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const radius = line.h * (0.55 + i * 0.07) + (this.actionPulse % 5);
        ctx.beginPath();
        ctx.arc(x, midY, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = state.line <= state.opponentWalkaway ? p.good : p.bad;
    ctx.beginPath();
    ctx.arc(x, midY, line.h * 0.42, 0, Math.PI * 2);
    ctx.fill();
    this.text(ctx, `${Math.round(state.line * 100)}%`, x, midY + fonts.small * 0.35, { font: `800 ${fonts.small}px Arial, sans-serif`, color: p.ink, align: 'center' });

    this.text(ctx, 'YOU', table.x + 18, table.y + fonts.heading + 8, { font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`, color: p.text });
    this.text(ctx, 'THEM', table.x + table.w - 18, table.y + fonts.heading + 8, { font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`, color: p.accentSoft, align: 'right' });
    const tell = state.line >= state.opponentWalkaway - 0.06 ? 'They are near their limit.' : state.silenceMs > 1200 ? 'Silence is working.' : '';
    if (tell) this.text(ctx, tell, table.x + 18, table.y + table.h * 0.72, { font: `700 ${fonts.small}px Arial, sans-serif`, color: p.warn, maxWidth: table.w * 0.45 });
    this.text(ctx, state.status.split(/\s+/).slice(0, 4).join(' '), table.x + 18, table.y + table.h - 16, { font: `600 ${fonts.small}px Arial, sans-serif`, color: state.lastOutcome === 'good' ? p.good : state.lastOutcome === 'bad' ? p.bad : p.accentSoft, maxWidth: table.w - 36 });
  }

  private drawCards(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { cards, offer, fonts } = this.layout;
    const state = this.state;
    state.cards.forEach((card, index) => {
      const rect = cards[index];
      if (!rect) return;
      const selected = index === state.selectedCard;
      ctx.fillStyle = card.used ? p.panelAlt : selected ? p.accent : p.panel;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8);
      ctx.fill();
      ctx.strokeStyle = selected ? p.accentSoft : p.line;
      ctx.lineWidth = selected ? 2.5 : 1;
      this.roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 7);
      ctx.stroke();
      this.text(ctx, card.label, rect.x + 8, rect.y + rect.h / 2 + fonts.small * 0.35, { font: `700 ${fonts.small}px Arial, sans-serif`, color: card.used ? p.dim : selected ? p.ink : p.text, maxWidth: rect.w - 16 });
      if (card.used) this.text(ctx, 'USED', rect.x + rect.w - 8, rect.y + 14, { font: `700 ${fonts.tiny}px Arial, sans-serif`, color: p.dim, align: 'right' });
    });
    const quality = clamp01(state.line);
    const willSign = quality <= state.opponentWalkaway + 0.005;
    ctx.fillStyle = willSign ? p.good : p.panelAlt;
    this.roundRect(ctx, offer.x, offer.y, offer.w, offer.h, 8);
    ctx.fill();
    this.text(ctx, `${this.skin.closeLabel} · ${Math.round(quality * 100)}%`, offer.x + offer.w / 2, offer.y + offer.h / 2 + fonts.small * 0.35, { font: `800 ${fonts.small}px Arial, sans-serif`, color: willSign ? p.ink : p.text, align: 'center', maxWidth: offer.w - 16 });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    const state = this.state;
    const text = `←→ move · Enter offer · X card`;
    this.text(ctx, text, hint.x, hint.y + fonts.body, { font: `600 ${fonts.small}px Arial, sans-serif`, color: state.lastOutcome === 'good' ? p.good : state.lastOutcome === 'bad' ? p.bad : p.accentSoft, maxWidth: hint.w });
  }

  private text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, options: { font: string; color: string; align?: CanvasTextAlign; maxWidth?: number }): void {
    ctx.save();
    ctx.font = options.font;
    ctx.fillStyle = options.color;
    ctx.textAlign = options.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    if (options.maxWidth !== undefined) ctx.fillText(value, x, y, options.maxWidth);
    else ctx.fillText(value, x, y);
    ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number): void {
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
