/**
 * Market Terminal — wave-riding presentation.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { InputState } from '../kit/input';
import { resolveMarketSkin, type MarketSkin } from './skins';
import {
  buildMarketWaveResult,
  createMarketWaveState,
  currentWave,
  wavePrice,
  marketWaveScore,
  netWorthWave,
  selectedPrice,
  stepMarketWave,
  warningsMarketWave,
  type MarketWaveState,
} from './wave';

interface Rect { x: number; y: number; w: number; h: number; }

export function marketHeaderColumns(width: number): {
  compact: boolean;
  rightStart: number;
  contextLimit: number;
  valueLimit: number;
} {
  const w = Math.max(200, Number.isFinite(width) ? width : 1280);
  const rightStart = w * 0.63;
  return {
    compact: w < 520,
    rightStart,
    contextLimit: Math.max(80, rightStart - 24),
    valueLimit: Math.max(60, w - rightStart - 24),
  };
}

export interface MarketLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  rail: Rect;
  chart: Rect;
  trade: Rect;
  footer: Rect;
  speed: Rect;
  tabs: Rect[];
  actions: Rect[];
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

export function computeMarketLayout(width: number, height: number): MarketLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(280, Number.isFinite(height) ? height : 720);
  const margin = Math.min(Math.max(w * 0.018, 10), 30);
  const gap = Math.min(Math.max(w * 0.012, 7), 18);
  const headerH = Math.min(Math.max(h * 0.12, 62), 112);
  const footerH = Math.min(Math.max(h * 0.095, 46), 82);
  const title = Math.min(Math.max(h * 0.038, 17), 34);
  const heading = Math.min(Math.max(h * 0.026, 13), 23);
  const body = Math.min(Math.max(h * 0.019, 10), 16);
  const small = Math.min(Math.max(h * 0.0155, 8), 13);
  const tiny = Math.min(Math.max(h * 0.013, 7), 11);

  const header: Rect = { x: margin, y: margin, w: w - margin * 2, h: headerH };
  const top = header.y + header.h + gap;
  const footer: Rect = { x: margin, y: h - footerH - margin, w: w - margin * 2, h: footerH };
  const bodyH = Math.max(120, footer.y - top - gap);
  const railW = w < 720 ? w * 0.31 : Math.min(w * 0.245, 380);
  const tradeW = w < 720 ? w * 0.33 : Math.min(w * 0.285, 430);
  const rail: Rect = { x: margin, y: top, w: railW, h: bodyH };
  const trade: Rect = { x: w - margin - tradeW, y: top, w: tradeW, h: bodyH };
  const chart: Rect = { x: rail.x + rail.w + gap, y: top, w: Math.max(80, trade.x - gap - (rail.x + rail.w + gap)), h: bodyH };

  const tabs: Rect[] = [];
  const tabTop = rail.y + Math.min(Math.max(rail.h * 0.085, 24), 42);
  const tabH = Math.min(Math.max((rail.h - (tabTop - rail.y) - gap) / 3 - gap, 42), 92);
  for (let index = 0; index < 3; index++) {
    tabs.push({ x: rail.x + gap * 0.6, y: tabTop + index * (tabH + gap), w: rail.w - gap * 1.2, h: tabH });
  }

  const actions: Rect[] = [];
  const actionTop = trade.y + trade.h * 0.37;
  const actionGap = gap * 0.3;
  const actionH = Math.min(Math.max((trade.y + trade.h - gap - actionTop - 6 * actionGap) / 7, 9), 30);
  for (let index = 0; index < 7; index++) {
    actions.push({ x: trade.x + gap * 0.7, y: actionTop + index * (actionH + actionGap), w: trade.w - gap * 1.4, h: actionH });
  }

  return {
    width: w,
    height: h,
    margin,
    header,
    rail,
    chart,
    trade,
    footer,
    speed: { x: footer.x + footer.w * 0.76, y: footer.y + 7, w: footer.w * 0.24 - 8, h: footer.h - 14 },
    tabs,
    actions,
    fonts: { tiny, small, body, heading, title },
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

function money(value: number): string {
  return `${Math.abs(Math.round(value)).toLocaleString('en-GB')}`;
}

export class MarketTerminalGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private skin!: MarketSkin;
  private readonly state: MarketWaveState;
  private readonly inputState = new InputState();
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly startedAt: number;
  private layout: MarketLayout;
  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private flashLife = 0;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveMarketSkin(input);
    this.state = createMarketWaveState(input, this.skin, callbacks.rng);
    this.startedAt = performance.now();
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'market_terminal';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ride the wave`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    const measured = this.measure();
    this.size = measured;
    this.layout = computeMarketLayout(measured.width, measured.height);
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
    this.layout = computeMarketLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause' || action === 'back') {
      if (pressed) this.paused = !this.paused;
      return;
    }
    if (pressed) this.flashLife = 220;
    if (pressed) this.inputState.press(action);
    else this.inputState.release(action);
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    this.inputState.setPointer(pointer);
    if (pointer.kind === 'down') this.flashLife = 220;
    const chart = this.screen();
    if (pointer.kind === 'down' && !this.state.inMarket && pointer.x >= chart.x && pointer.x <= chart.x + chart.w) {
      const line = Math.floor((pointer.y - chart.y) / Math.max(1, chart.h / this.state.lineCount));
      if (line >= 0 && line < this.state.lineCount) this.state.selectedLine = line;
    }
  }

  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string; warnings: ReturnType<typeof warningsMarketWave> } {
    const warnings = warningsMarketWave(this.state);
    return {
      score: marketWaveScore(this.state),
      metrics: {
        returnPct: Math.round((((netWorthWave(this.state) - this.state.startCash) / Math.max(1, this.state.startCash)) * 100) * 100) / 100,
        positionCount: this.state.entries,
        fees: Math.round(this.state.feesPaid * 100) / 100,
        netWorth: Math.round(netWorthWave(this.state) * 100) / 100,
        controlStake: this.state.doubled ? 1 : 0,
        rugPulls: this.state.crashesHit,
        warnings: warnings.length,
      },
      status: this.state.status,
      warnings,
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  private measure(): { width: number; height: number } {
    const width = this.host.clientWidth || this.host.getBoundingClientRect?.().width || 960;
    const height = this.host.clientHeight || this.host.getBoundingClientRect?.().height || 540;
    return { width: Math.max(360, Math.round(width)), height: Math.max(280, Math.round(height)) };
  }

  private applyCanvasSize(): void {
    const dpr = clamp(globalThis.devicePixelRatio || 1, 1, 3);
    this.canvas.width = Math.max(1, Math.round(this.size.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.size.height * dpr));
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private readonly tick = (now: number): void => {
    const dt = clamp(now - this.lastFrame, 0, 250);
    this.lastFrame = now;
    if (!this.paused && !this.state.finished) {
      this.inputState.update(dt);
      const result = stepMarketWave(this.state, this.inputState, dt);
      this.flashLife = Math.max(0, this.flashLife - dt);
      this.callbacks.onProgress?.(clamp(this.state.elapsedMs / (this.state.sessionSeconds * 1000), 0, 1));
      if (result.finished) this.finish();
    }
    this.draw();
    if (!this.destroyed) this.raf = requestAnimationFrame(this.tick);
  };

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    this.callbacks.onFinish(buildMarketWaveResult(this.state, this.input, this.state.elapsedMs, false));
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Market Terminal: no 2D context.';
    this.host.appendChild(message);
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.size.width;
    const h = this.size.height;
    const p = this.skin.palette;
    ctx.save();
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, w, h);
    this.drawHeader(ctx);
    this.drawLines(ctx);
    this.drawPressFeedback(ctx);
    this.drawFooter(ctx);
    if (this.state.finished) {
      ctx.fillStyle = 'rgba(5,8,10,0.68)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = p.accentSoft;
      ctx.font = `900 ${this.layout.fonts.title}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('CLOSING BELL', w / 2, h * 0.46);
      ctx.fillStyle = p.text;
      ctx.font = `700 ${this.layout.fonts.body}px Arial, sans-serif`;
      ctx.fillText(`Final book ${money(netWorthWave(this.state))} · ${Math.round(((netWorthWave(this.state) - this.state.startCash) / Math.max(1, this.state.startCash)) * 10000) / 100}%`, w / 2, h * 0.54);
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(5,8,10,0.62)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = p.text;
      ctx.font = `900 ${this.layout.fonts.title}px "Courier New", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', w / 2, h / 2);
    }
    ctx.restore();
  }

  /** The price chart fills the whole width between the header and the footer. */
  private screen(): Rect {
    const { rail, trade, chart } = this.layout;
    return { x: rail.x, y: chart.y, w: trade.x + trade.w - rail.x, h: chart.h };
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 8);
    ctx.fill();
    ctx.fillStyle = p.accent;
    ctx.font = `800 ${fonts.small}px Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(this.skin.venue, header.x + 10, header.y + fonts.small + 4);
    ctx.fillStyle = p.text;
    ctx.font = `800 ${fonts.heading}px Georgia, serif`;
    ctx.fillText(`${this.skin.role.toUpperCase()} · ${this.state.mode.toUpperCase()}`, header.x + 10, header.y + fonts.small + fonts.heading + 12);
    const net = netWorthWave(this.state);
    const pnl = ((net - this.state.startCash) / Math.max(1, this.state.startCash)) * 100;
    const right = header.x + header.w - 10;
    ctx.fillStyle = p.dim;
    ctx.font = `700 ${fonts.tiny}px Arial, sans-serif`;
    ctx.fillStyle = p.text;
    ctx.font = `800 ${fonts.small}px "Courier New", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(money(net), right, header.y + fonts.small + 4);
    ctx.fillStyle = pnl >= 0 ? p.good : p.bad;
    ctx.textAlign = 'right';
    ctx.font = `800 ${fonts.heading}px "Courier New", monospace`;
    ctx.fillText(`${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}%`, right, header.y + fonts.small + fonts.heading + 12);
    ctx.textAlign = 'left';
  }

  private drawLines(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const chart = this.screen();
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, chart.x, chart.y, chart.w, chart.h, 8);
    ctx.fill();
    const now = this.state.elapsedMs;
    const viewStart = Math.max(0, now - 6000);
    const viewEnd = now + 2500;
    ctx.save();
    ctx.beginPath();
    ctx.rect(chart.x, chart.y, chart.w, chart.h);
    ctx.clip();
    for (let line = 0; line < this.state.lineCount; line++) {
      const selected = line === this.state.selectedLine;
      ctx.strokeStyle = selected ? p.accent : p.line;
      ctx.lineWidth = selected ? 2.5 : 1.2;
      ctx.beginPath();
      const steps = 90;
      for (let i = 0; i <= steps; i++) {
        const t = viewStart + ((viewEnd - viewStart) * i) / steps;
        const price = wavePrice(currentWave(this.state, line, t), t);
        const x = chart.x + ((t - viewStart) / (viewEnd - viewStart)) * chart.w;
        const y = chart.y + chart.h - ((price - 70) / 80) * chart.h;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // player marker
      if (selected) {
        const price = selectedPrice(this.state);
        const x = chart.x + ((now - viewStart) / (viewEnd - viewStart)) * chart.w;
        const y = chart.y + chart.h - ((price - 70) / 80) * chart.h;
        ctx.fillStyle = this.state.inMarket ? p.good : p.warn;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.lineWidth = 1;
    const wave = currentWave(this.state, this.state.selectedLine, now);
    if (wave) {
      ctx.fillStyle = p.dim;
      ctx.font = `700 ${fonts.small}px Arial, sans-serif`;
      const shapeLabel = wave.shape === 'swell' ? 'RISE' : wave.shape === 'spike_drop' ? 'SPIKE' : wave.shape === 'fakeout' ? 'TRAP' : 'DROP';
      ctx.fillText(shapeLabel, chart.x + 10, chart.y + fonts.small + 6);
      if (wave.traderQuiet || wave.crowdLean > 0.35) {
        const signalX = chart.x + chart.w - 24;
        const signalY = chart.y + 24;
        ctx.fillStyle = wave.traderQuiet ? p.bad : p.good;
        ctx.beginPath();
        ctx.arc(signalX, signalY, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(signalX, signalY, 15 + 2 * Math.sin(now / 120), 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    if (this.state.currentNews) {
      ctx.fillStyle = p.accentSoft;
      ctx.font = `700 ${fonts.body}px Arial, sans-serif`;
      ctx.fillText(this.compactNews(this.state.currentNews), chart.x + 10, chart.y + chart.h - 10);
    }
    // line selector
    ctx.fillStyle = p.dim;
    ctx.font = `700 ${fonts.tiny}px Arial, sans-serif`;
    for (let line = 0; line < this.state.lineCount; line++) {
      ctx.fillText(`${line + 1}${line === this.state.selectedLine ? ' ‹' : ''}`, chart.x + chart.w - 22, chart.y + 12 + line * 13);
    }
  }

  private drawPressFeedback(ctx: CanvasRenderingContext2D): void {
    if (this.flashLife <= 0) return;
    const chart = this.screen();
    const wave = currentWave(this.state, this.state.selectedLine);
    const price = selectedPrice(this.state);
    const viewStart = Math.max(0, this.state.elapsedMs - 6000);
    const viewEnd = this.state.elapsedMs + 2500;
    const markerX = chart.x + ((this.state.elapsedMs - viewStart) / Math.max(1, viewEnd - viewStart)) * chart.w;
    const markerY = chart.y + chart.h - ((price - 70) / 80) * chart.h;
    const strength = this.flashLife / 220;
    const inner = 10;
    const outer = inner + (1 - strength) * 18;
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.strokeStyle = wave?.shape === 'cliff' ? this.skin.palette.bad : this.skin.palette.accentSoft;
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i += 1) {
      const angle = i * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(markerX + Math.cos(angle) * inner, markerY + Math.sin(angle) * inner);
      ctx.lineTo(markerX + Math.cos(angle) * outer, markerY + Math.sin(angle) * outer);
      ctx.stroke();
    }
    ctx.restore();
  }

  private compactNews(headline: string): string {
    const text = headline.toLowerCase();
    if (text.includes('inflation') || text.includes('rates held')) return 'RATES HOLD';
    if (text.includes('rate-cut') || text.includes('rate cut')) return 'CUT HOPES';
    if (text.includes('hot cpi')) return 'CPI HOT';
    if (text.includes('beats earnings')) return 'EARNINGS BEAT';
    if (text.includes('misses')) return 'MARGIN MISS';
    if (text.includes('upgrade')) return 'UPGRADE';
    if (text.includes('short seller')) return 'SHORT NOTE';
    return 'NEWS HIT';
  }

  private drawFooter(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { footer, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, footer.x, footer.y, footer.w, footer.h, 8);
    ctx.fill();
    const status = this.state.inMarket ? (this.state.doubled ? 'DOUBLE' : 'RIDE') : 'OUT';
    ctx.fillStyle = this.state.lastOutcome === 'good' ? p.good : this.state.lastOutcome === 'bad' ? p.bad : p.text;
    ctx.font = `700 ${fonts.body}px Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(status, footer.x + 12, footer.y + fonts.body + 6);
    ctx.fillStyle = p.dim;
    ctx.font = `600 ${fonts.small}px Arial, sans-serif`;
    ctx.fillText('HOLD BUY · RELEASE SELL · X DOUBLE · ↑/↓ ASSET', footer.x + 12, footer.y + footer.h - 8);
    ctx.textAlign = 'right';
    ctx.fillStyle = this.state.inMarket ? p.good : p.warn;
    ctx.font = `800 ${fonts.heading}px "Courier New", monospace`;
    ctx.fillText(this.state.inMarket ? 'IN' : 'OUT', footer.x + footer.w - 12, footer.y + fonts.heading + 8);
    ctx.textAlign = 'left';
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  private text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, options: { font: string; color: string; align?: CanvasTextAlign; maxWidth?: number }): void {
    ctx.font = options.font;
    ctx.fillStyle = options.color;
    ctx.textAlign = options.align ?? 'left';
    if (options.maxWidth) ctx.fillText(value, x, y, options.maxWidth);
    else ctx.fillText(value, x, y);
  }
}
