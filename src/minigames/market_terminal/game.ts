/**
 * Market Terminal — canvas presentation.
 *
 * Draws a three-pane trading desk: watchlist, candle chart and order ticket. Every input arrives
 * through `handleAction` / `handlePointer`; the host owns the lifecycle and the clock.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { tagLine } from '../shared/hud';
import { riskLabel } from '../shared/risk';
import { resolveMarketSkin, type MarketAssetSpec, type MarketSkin } from './skins';
import {
  MAX_MARKET_STEP_MS,
  advanceMarket,
  availableTradeActions,
  buildMarketResult,
  clamp,
  clamp01,
  createMarketState,
  diligenceVerdict,
  executeTrade,
  netWorth,
  positionFor,
  quote,
  returnPct,
  selectAction,
  selectAsset,
  selectedAction,
  selectedAsset,
  shortFor,
  stakeSummary,
  summarizeMarket,
  tradeActionLabel,
  type MarketAssetState,
  type MarketState,
  type TradeAction,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Header columns: the title block and context tags never reach under the net-worth readout. */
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
  const margin = clamp(w * 0.018, 10, 30);
  const gap = clamp(w * 0.012, 7, 18);
  const headerH = clamp(h * 0.12, 62, 112);
  const footerH = clamp(h * 0.095, 46, 82);
  const title = clamp(h * 0.038, 17, 34);
  const heading = clamp(h * 0.026, 13, 23);
  const body = clamp(h * 0.019, 10, 16);
  const small = clamp(h * 0.0155, 8, 13);
  const tiny = clamp(h * 0.013, 7, 11);

  const header: Rect = { x: margin, y: margin, w: w - margin * 2, h: headerH };
  const top = header.y + header.h + gap;
  const footer: Rect = { x: margin, y: h - footerH - margin, w: w - margin * 2, h: footerH };
  const bodyH = Math.max(120, footer.y - top - gap);
  const railW = w < 720 ? w * 0.31 : Math.min(w * 0.245, 380);
  const tradeW = w < 720 ? w * 0.33 : Math.min(w * 0.285, 430);
  const rail: Rect = { x: margin, y: top, w: railW, h: bodyH };
  const trade: Rect = { x: w - margin - tradeW, y: top, w: tradeW, h: bodyH };
  const chart: Rect = {
    x: rail.x + rail.w + gap,
    y: top,
    w: Math.max(80, trade.x - gap - (rail.x + rail.w + gap)),
    h: bodyH,
  };

  const tabs: Rect[] = [];
  const tabTop = rail.y + clamp(rail.h * 0.085, 24, 42);
  const tabH = clamp((rail.h - (tabTop - rail.y) - gap) / 3 - gap, 42, 92);
  for (let index = 0; index < 3; index++) {
    tabs.push({ x: rail.x + gap * 0.6, y: tabTop + index * (tabH + gap), w: rail.w - gap * 1.2, h: tabH });
  }

  // Seven order rows cover every branch (buy/sell/short/cover/diligence/press-the-bet) and
  // share whatever height is left in the ticket, so no row is ever clipped at compact sizes.
  const actions: Rect[] = [];
  const actionTop = trade.y + trade.h * 0.37;
  const actionGap = gap * 0.3;
  const actionH = clamp((trade.y + trade.h - gap - actionTop - 6 * actionGap) / 7, 9, 30);
  for (let index = 0; index < 7; index++) {
    actions.push({
      x: trade.x + gap * 0.7,
      y: actionTop + index * (actionH + actionGap),
      w: trade.w - gap * 1.4,
      h: actionH,
    });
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

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function money(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${Math.abs(rounded).toLocaleString('en-GB')}`;
}

function priceText(asset: MarketAssetState): string {
  return asset.price < 1 ? asset.price.toFixed(4) : asset.price.toFixed(2);
}

function pctText(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function assetChange(asset: MarketAssetState): number {
  const open = asset.candles[0]?.open ?? asset.price;
  return open > 0 ? ((asset.price - open) / open) * 100 : 0;
}

export class MarketTerminalGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: MarketSkin;
  private readonly state: MarketState;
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
  private speed = 1;
  private flashLife = 2400;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveMarketSkin(input);
    this.state = createMarketState(input, this.skin, callbacks.rng);
    this.startedAt = performance.now();

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'market_terminal';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: market terminal`);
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
    this.layout = computeMarketLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }

  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string } {
    const summary = summarizeMarket(this.state);
    return {
      score: summary.score,
      metrics: { ...summary.metrics, speed: this.speed },
      status: this.state.status,
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /** ←→ asset · ↑↓ order · Enter trade · X diligence · Tab speed · P pause. */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || !pressed) return;
    if (action === 'pause' || action === 'back') {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) {
      if (action === 'confirm') this.paused = false;
      return;
    }
    if (this.state.finished) return;

    switch (action) {
      case 'left':
        selectAsset(this.state, -1);
        this.flashLife = 1600;
        break;
      case 'right':
        selectAsset(this.state, 1);
        this.flashLife = 1600;
        break;
      case 'up':
        selectAction(this.state, -1);
        break;
      case 'down':
        selectAction(this.state, 1);
        break;
      case 'confirm':
        this.executeSelected();
        break;
      case 'alt':
        if (this.skin.id === 'venture_equity') {
          executeTrade(this.state, 'diligence');
          this.flashLife = 2200;
        }
        break;
      case 'tab_next':
        this.cycleSpeed(1);
        break;
      case 'tab_prev':
        this.cycleSpeed(-1);
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || pointer.kind !== 'down') return;
    if (inside(this.layout.speed, pointer.x, pointer.y)) {
      this.cycleSpeed(1);
      return;
    }
    if (this.paused || this.state.finished) return;

    for (let index = 0; index < this.layout.tabs.length; index++) {
      if (!inside(this.layout.tabs[index]!, pointer.x, pointer.y)) continue;
      if (index < this.state.assets.length) {
        this.state.selectedIndex = index;
        this.state.selectedAction = 0;
        this.flashLife = 1600;
      }
      return;
    }

    const actions = availableTradeActions(this.state);
    for (let index = 0; index < actions.length; index++) {
      const rect = this.layout.actions[index];
      if (!rect || !inside(rect, pointer.x, pointer.y)) continue;
      this.state.selectedAction = index;
      this.executeSelected();
      return;
    }
  }

  private executeSelected(): void {
    if (this.state.finished) return;
    executeTrade(this.state, selectedAction(this.state), this.callbacks.rng);
    this.flashLife = 2200;
  }

  private cycleSpeed(delta: number): void {
    const options = [1, 2, 4] as const;
    const index = options.indexOf(this.speed as 1 | 2 | 4);
    this.speed = options[(index + delta + options.length) % options.length]!;
    this.state.status = `Simulation speed ${this.speed}×.`;
    this.flashLife = 1600;
  }

  /* -------------------------------------------------------------- simulation */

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
      let remaining = dt * this.speed;
      while (remaining > 0 && !this.state.finished) {
        const step = Math.min(MAX_MARKET_STEP_MS, remaining);
        advanceMarket(this.state, step, this.callbacks.rng);
        remaining -= step;
      }
      this.flashLife = Math.max(0, this.flashLife - dt);
      this.callbacks.onProgress?.(clamp01(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000)));
      if (this.state.finished) this.finish();
    }
    this.draw();
    if (!this.destroyed) this.raf = requestAnimationFrame(this.tick);
  };

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    this.callbacks.onFinish(
      buildMarketResult(this.state, this.input, performance.now() - this.startedAt, false),
    );
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Market Terminal: this display could not give the canvas a 2D context.';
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
    const { width: w, height: h } = this.size;
    const p = this.skin.palette;
    ctx.save();
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, w, h);
    this.drawHeader(ctx);
    this.drawRail(ctx);
    this.drawChart(ctx);
    this.drawTrade(ctx);
    this.drawFooter(ctx);

    if (this.state.finished) {
      ctx.fillStyle = 'rgba(5,8,10,0.68)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, 'CLOSING BELL', w / 2, h * 0.46, {
        font: `900 ${this.layout.fonts.title}px "Courier New", monospace`,
        color: p.accentSoft,
        align: 'center',
      });
      this.text(ctx, `Final book ${money(netWorth(this.state))} · ${pctText(returnPct(this.state))}`, w / 2, h * 0.54, {
        font: `700 ${this.layout.fonts.body}px Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(5,8,10,0.62)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, 'PAUSED', w / 2, h / 2, {
        font: `900 ${this.layout.fonts.title}px "Courier New", monospace`,
        color: p.text,
        align: 'center',
      });
    }
    ctx.restore();
  }

  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, fonts } = this.layout;
    const state = this.state;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 9);
    ctx.fill();
    ctx.strokeStyle = p.line;
    ctx.stroke();

    const cols = marketHeaderColumns(header.w);
    this.text(ctx, this.skin.venue, header.x + 13, header.y + fonts.small + 5, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
      maxWidth: cols.contextLimit,
    });
    this.text(ctx, 'MARKET TERMINAL', header.x + 13, header.y + fonts.title + 8, {
      font: `900 ${fonts.title}px "Courier New", monospace`,
      color: p.text,
      maxWidth: cols.contextLimit,
    });
    const contextLine = tagLine([
      state.seed.companyName,
      state.seed.ticker,
      state.seed.sector.toUpperCase(),
      state.seed.regime.toUpperCase(),
    ]);
    const contextY = cols.compact
      ? header.y + header.h - fonts.small - 2
      : header.y + fonts.title + 8 + fonts.tiny * 1.7;
    this.text(ctx, contextLine, header.x + 13, contextY, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.accentSoft,
      maxWidth: cols.contextLimit,
    });
    if (!cols.compact) {
      this.text(ctx, this.skin.subtitle, header.x + 13, header.y + header.h - fonts.small - 2, {
        font: `600 ${fonts.small}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: cols.contextLimit,
      });
    }

    const net = netWorth(state);
    const pnl = returnPct(state);
    const remaining = Math.max(0, state.config.sessionSeconds - state.elapsedMs / 1000);
    const x = header.x + cols.rightStart;
    const valueRight = header.x + header.w - 13;
    this.text(ctx, 'NET WORTH', x, header.y + fonts.small + 4, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
    });
    this.text(ctx, money(net), valueRight, header.y + fonts.small + 4, {
      font: `800 ${fonts.small}px "Courier New", monospace`,
      color: p.text,
      align: 'right',
      maxWidth: cols.valueLimit,
    });
    this.text(ctx, 'P&L', x, header.y + fonts.heading + 11, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
    });
    this.text(ctx, pctText(pnl), valueRight, header.y + fonts.heading + 11, {
      font: `800 ${fonts.heading}px "Courier New", monospace`,
      color: pnl >= 0 ? p.good : p.bad,
      align: 'right',
      maxWidth: cols.valueLimit,
    });
    if (!cols.compact) {
      this.text(ctx, `CASH ${money(state.cash)}`, x, header.y + header.h - fonts.small - 4, {
        font: `700 ${fonts.small}px "Courier New", monospace`,
        color: p.dim,
        maxWidth: cols.valueLimit * 0.62,
      });
    }
    this.text(ctx, `T-${Math.ceil(remaining)}s`, valueRight, header.y + header.h - fonts.small - 4, {
      font: `700 ${fonts.small}px "Courier New", monospace`,
      color: remaining < 10 ? p.warn : p.dim,
      align: 'right',
      maxWidth: cols.valueLimit * 0.35,
    });
  }

  private drawRail(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { rail, tabs, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, rail.x, rail.y, rail.w, rail.h, 9);
    ctx.fill();
    this.text(ctx, 'WATCHLIST', rail.x + 10, rail.y + fonts.heading + 4, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: p.text,
    });

    this.state.assets.forEach((asset, index) => {
      const rect = tabs[index];
      if (!rect) return;
      const selected = index === this.state.selectedIndex;
      const change = assetChange(asset);
      ctx.fillStyle = selected ? p.card : p.panelAlt;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 6);
      ctx.fill();
      if (selected) {
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      this.text(ctx, asset.spec.symbol, rect.x + 8, rect.y + fonts.body + 4, {
        font: `900 ${fonts.body}px "Courier New", monospace`,
        color: selected ? p.accentSoft : p.text,
      });
      this.text(ctx, pctText(change), rect.x + rect.w - 8, rect.y + fonts.body + 4, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: change >= 0 ? p.good : p.bad,
        align: 'right',
      });
      this.text(ctx, asset.spec.name, rect.x + 8, rect.y + fonts.body * 2 + 6, {
        font: `600 ${fonts.small}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: rect.w - 16,
      });
      this.text(ctx, priceText(asset), rect.x + 8, rect.y + rect.h - fonts.tiny - 5, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: p.text,
      });
      this.drawSparkline(ctx, asset, {
        x: rect.x + rect.w * 0.42,
        y: rect.y + rect.h - fonts.small * 2.4,
        w: rect.w * 0.53,
        h: fonts.small * 1.8,
      });
      const position = positionFor(this.state, asset.spec.id);
      const short = shortFor(this.state, asset.spec.id);
      const label = short
        ? `SHORT ${short.units.toFixed(2)}`
        : position
          ? asset.spec.assetClass === 'venture'
            ? `STAKE ${position.units.toFixed(0)}%`
            : `LONG ${position.units.toFixed(2)}`
          : 'FLAT';
      this.text(ctx, label, rect.x + 8, rect.y + rect.h - fonts.tiny - 5, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: short || position ? p.accent : p.dim,
        align: 'right',
        maxWidth: rect.w * 0.45,
      });
    });
  }

  private drawSparkline(ctx: CanvasRenderingContext2D, asset: MarketAssetState, rect: Rect): void {
    const candles = asset.candles.slice(-22);
    if (candles.length < 2) return;
    let low = Infinity;
    let high = -Infinity;
    for (const candle of candles) {
      low = Math.min(low, candle.low);
      high = Math.max(high, candle.high);
    }
    const range = Math.max(0.0001, high - low);
    const p = this.skin.palette;
    ctx.beginPath();
    candles.forEach((candle, index) => {
      const x = rect.x + (rect.w * index) / Math.max(1, candles.length - 1);
      const y = rect.y + rect.h - ((candle.close - low) / range) * rect.h;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = assetChange(asset) >= 0 ? p.good : p.bad;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  private drawChart(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { chart, fonts } = this.layout;
    const asset = selectedAsset(this.state);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, chart.x, chart.y, chart.w, chart.h, 9);
    ctx.fill();
    const headerH = clamp(chart.h * 0.16, 38, 72);
    this.text(ctx, `${asset.spec.symbol} · ${asset.spec.name}`, chart.x + 11, chart.y + fonts.heading + 4, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: p.text,
      maxWidth: chart.w * 0.55,
    });
    this.text(ctx, asset.spec.sector.toUpperCase(), chart.x + chart.w - 11, chart.y + fonts.small + 5, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      align: 'right',
    });
    const change = assetChange(asset);
    this.text(ctx, priceText(asset), chart.x + 11, chart.y + fonts.heading + fonts.title + 4, {
      font: `900 ${fonts.title}px "Courier New", monospace`,
      color: p.text,
    });
    this.text(ctx, pctText(change), chart.x + 12 + fonts.title * 4.2, chart.y + fonts.heading + fonts.title + 4, {
      font: `800 ${fonts.heading}px "Courier New", monospace`,
      color: change >= 0 ? p.good : p.bad,
    });
    const q = quote(asset);
    this.text(
      ctx,
      `BID ${q.bid.toFixed(asset.price < 1 ? 4 : 2)}  ASK ${q.ask.toFixed(asset.price < 1 ? 4 : 2)}  SPREAD ${asset.spec.spreadBps}bp`,
      chart.x + chart.w - 11,
      chart.y + headerH - fonts.small - 4,
      {
        font: `700 ${fonts.small}px "Courier New", monospace`,
        color: p.dim,
        align: 'right',
        maxWidth: chart.w * 0.55,
      },
    );

    const plot = {
      x: chart.x + 10,
      y: chart.y + headerH,
      w: chart.w - 20,
      h: chart.h - headerH - 24,
    };
    if (plot.w <= 0 || plot.h <= 0) return;
    const candles = asset.candles.slice(-52);
    let low = Infinity;
    let high = -Infinity;
    for (const candle of candles) {
      low = Math.min(low, candle.low);
      high = Math.max(high, candle.high);
    }
    const pos = positionFor(this.state, asset.spec.id);
    if (pos) {
      low = Math.min(low, pos.avgPrice);
      high = Math.max(high, pos.avgPrice);
    }
    if (!Number.isFinite(low) || !Number.isFinite(high)) return;
    const pad = Math.max((high - low) * 0.08, asset.price * 0.002);
    low -= pad;
    high += pad;
    const range = Math.max(0.0001, high - low);

    ctx.strokeStyle = p.grid;
    for (let line = 1; line < 4; line++) {
      const y = plot.y + (plot.h * line) / 4;
      ctx.beginPath();
      ctx.moveTo(plot.x, y);
      ctx.lineTo(plot.x + plot.w, y);
      ctx.stroke();
    }

    const slot = plot.w / Math.max(1, candles.length);
    const bodyW = Math.max(1.5, slot * 0.55);
    candles.forEach((candle, index) => {
      const x = plot.x + slot * index + slot / 2;
      const yHigh = plot.y + plot.h - ((candle.high - low) / range) * plot.h;
      const yLow = plot.y + plot.h - ((candle.low - low) / range) * plot.h;
      const yOpen = plot.y + plot.h - ((candle.open - low) / range) * plot.h;
      const yClose = plot.y + plot.h - ((candle.close - low) / range) * plot.h;
      const up = candle.close >= candle.open;
      ctx.strokeStyle = up ? p.good : p.bad;
      ctx.fillStyle = up ? p.good : p.bad;
      ctx.beginPath();
      ctx.moveTo(x, yHigh);
      ctx.lineTo(x, yLow);
      ctx.stroke();
      ctx.fillRect(x - bodyW / 2, Math.min(yOpen, yClose), bodyW, Math.max(1.2, Math.abs(yClose - yOpen)));
    });

    const maxVolume = Math.max(1, ...candles.map((candle) => candle.volume));
    const volumeH = clamp(plot.h * 0.08, 4, 16);
    ctx.fillStyle = p.grid;
    ctx.fillRect(plot.x, plot.y + plot.h - volumeH, plot.w, volumeH);
    candles.forEach((candle, index) => {
      const height = Math.max(1, (candle.volume / maxVolume) * volumeH);
      ctx.fillStyle = candle.close >= candle.open ? p.good : p.bad;
      ctx.fillRect(plot.x + slot * index, plot.y + plot.h - height, Math.max(1, slot * 0.65), height);
    });

    const lineY = plot.y + plot.h - ((asset.price - low) / range) * plot.h;
    ctx.strokeStyle = p.accentSoft;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(plot.x, lineY);
    ctx.lineTo(plot.x + plot.w, lineY);
    ctx.stroke();
    ctx.setLineDash([]);
    if (pos) {
      const avgY = plot.y + plot.h - ((pos.avgPrice - low) / range) * plot.h;
      ctx.strokeStyle = p.accent;
      ctx.beginPath();
      ctx.moveTo(plot.x, avgY);
      ctx.lineTo(plot.x + plot.w, avgY);
      ctx.stroke();
      this.text(ctx, 'AVG', plot.x + 3, avgY - 3, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: p.accent,
      });
    }

    this.text(ctx, `LOW ${low.toFixed(2)}`, chart.x + 11, chart.y + chart.h - 5, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
    });
    this.text(ctx, `HIGH ${high.toFixed(2)}`, chart.x + chart.w - 11, chart.y + chart.h - 5, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
    });
    const depth = asset.spec.memecoin ? asset.poolLiquidity : asset.spec.liquidity;
    this.text(ctx, `LIQ ${money(depth)}`, chart.x + chart.w / 2, chart.y + chart.h - 5, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.accent,
      align: 'center',
    });
  }

  private drawTrade(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { trade, actions, fonts } = this.layout;
    const asset = selectedAsset(this.state);
    const pos = positionFor(this.state, asset.spec.id);
    const short = shortFor(this.state, asset.spec.id);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, trade.x, trade.y, trade.w, trade.h, 9);
    ctx.fill();
    this.text(ctx, 'ORDER TICKET', trade.x + 10, trade.y + fonts.heading + 3, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: p.text,
    });
    this.text(ctx, asset.spec.symbol, trade.x + trade.w - 10, trade.y + fonts.heading + 3, {
      font: `800 ${fonts.heading}px "Courier New", monospace`,
      color: p.accent,
      align: 'right',
    });
    const q = quote(asset);
    this.text(ctx, `CASH ${money(this.state.cash)}`, trade.x + 10, trade.y + fonts.heading + fonts.body + 8, {
      font: `700 ${fonts.small}px "Courier New", monospace`,
      color: p.dim,
    });
    this.text(ctx, `FEE ${((asset.spec.feeBps * this.state.config.feeScale) / 100).toFixed(2)}%`, trade.x + trade.w - 10, trade.y + fonts.heading + fonts.body + 8, {
      font: `700 ${fonts.small}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
    });

    const positionY = trade.y + fonts.heading + fonts.body * 2 + 14;
    if (short) {
      const pnl = (short.entryPrice - q.ask) * short.units;
      this.text(ctx, `SHORT ${short.units.toFixed(2)} @ ${short.entryPrice.toFixed(2)}`, trade.x + 10, positionY, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: p.bad,
      });
      this.text(ctx, `P&L ${money(pnl)}`, trade.x + 10, positionY + fonts.small + 4, {
        font: `700 ${fonts.small}px "Courier New", monospace`,
        color: pnl >= 0 ? p.good : p.bad,
      });
    } else if (pos) {
      const pnl = (q.bid - pos.avgPrice) * pos.units;
      const label = asset.spec.assetClass === 'venture' ? `STAKE ${pos.units.toFixed(0)}%` : `LONG ${pos.units.toFixed(2)}`;
      this.text(ctx, `${label} @ ${pos.avgPrice.toFixed(2)}`, trade.x + 10, positionY, {
        font: `800 ${fonts.small}px "Courier New", monospace`,
        color: p.accentSoft,
        maxWidth: trade.w - 20,
      });
      this.text(ctx, `P&L ${money(pnl)}`, trade.x + 10, positionY + fonts.small + 4, {
        font: `700 ${fonts.small}px "Courier New", monospace`,
        color: pnl >= 0 ? p.good : p.bad,
      });
      if (asset.spec.assetClass === 'venture' && pos.units >= 51) {
        this.text(ctx, 'CONTROL', trade.x + trade.w - 10, positionY, {
          font: `800 ${fonts.tiny}px Arial, sans-serif`,
          color: p.good,
          align: 'right',
          maxWidth: trade.w * 0.35,
        });
      }
    } else {
      this.text(ctx, 'FLAT · NO POSITION', trade.x + 10, positionY, {
        font: `700 ${fonts.small}px Arial, sans-serif`,
        color: p.dim,
      });
    }

    const detailY = positionY + fonts.small * 2.5;
    if (asset.spec.venture) {
      const v = asset.spec.venture;
      this.text(ctx, `REV ${money(v.revenue)} · ${v.revenueMultiple.toFixed(2)}× · DEBT ${money(v.debt)} · LEV ${this.state.seed.leveragePct.toFixed(0)}%`, trade.x + 10, detailY, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: p.dim,
        maxWidth: trade.w - 20,
      });
      const revealed = this.state.diligence[asset.spec.id];
      const flags = this.state.seed.clues.length;
      this.text(ctx, revealed
        ? `TRUST ${Math.round(v.partnerTrust * 100)}% · ${v.clue}`
        : `TRUST ${Math.round(v.partnerTrust * 100)}% · ${flags > 0 ? `${flags} CLUES LOCKED` : 'NO CLUES'}`, trade.x + 10, detailY + fonts.tiny + 3, {
        font: `600 ${fonts.tiny}px Arial, sans-serif`,
        color: revealed ? p.accentSoft : p.dim,
        maxWidth: trade.w - 20,
      });
    } else if (asset.spec.memecoin) {
      const m = asset.spec.memecoin;
      this.text(ctx, `POOL ${money(asset.poolLiquidity)} · DEV ${Math.round(m.devHolding * 100)}% · WHALE ${Math.round(m.whaleHolding * 100)}%`, trade.x + 10, detailY, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: p.dim,
        maxWidth: trade.w - 20,
      });
      this.text(ctx, `BONDING ${asset.bondingProgress.toFixed(0)}% · HYPE ${Math.round(asset.hype * 100)}%${asset.graduated ? ' · GRADUATED' : ''}`, trade.x + 10, detailY + fonts.tiny + 3, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: asset.graduated ? p.good : asset.hype > 0.7 ? p.accentSoft : p.dim,
        maxWidth: trade.w - 20,
      });
    }

    const options = availableTradeActions(this.state);
    options.forEach((action, index) => {
      const rect = actions[index];
      if (!rect) return;
      const selected = index === clamp(this.state.selectedAction, 0, options.length - 1);
      ctx.fillStyle = selected ? p.accent : p.panelAlt;
      this.roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 4);
      ctx.fill();
      this.text(ctx, tradeActionLabel(action), rect.x + 8, rect.y + rect.h / 2 + fonts.tiny * 0.35, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: selected ? p.bgDeep : p.text,
        maxWidth: rect.w - 16,
      });
      if (action === 'diligence' && this.state.diligence[asset.spec.id]) {
        this.text(ctx, 'ON FILE', rect.x + rect.w - 8, rect.y + rect.h / 2 + fonts.tiny * 0.35, {
          font: `700 ${fonts.tiny}px Arial, sans-serif`,
          color: selected ? p.bgDeep : p.good,
          align: 'right',
        });
      }
    });

    if (asset.spec.assetClass === 'venture') {
      const verdict = diligenceVerdict(asset);
      const y = trade.y + trade.h - fonts.small * 2.4;
      this.text(ctx, this.state.diligence[asset.spec.id] ? `FAIR ${money(verdict.fair)} · ${verdict.label}` : 'DILIGENCE: X / BUTTON', trade.x + 10, y, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: this.state.diligence[asset.spec.id] ? (verdict.ratio >= 1 ? p.good : p.bad) : p.dim,
        maxWidth: trade.w - 20,
      });
      this.text(ctx, `CONTROL AT 51% · ${pos ? pos.units.toFixed(0) : 0}%`, trade.x + 10, y + fonts.small + 2, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color: p.dim,
      });
    } else {
      this.text(ctx, `SLIP DEPTH ${money(asset.spec.liquidity)}`, trade.x + 10, trade.y + trade.h - fonts.small - 3, {
        font: `700 ${fonts.tiny}px "Courier New", monospace`,
        color: p.dim,
      });
    }
  }

  private drawFooter(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { footer, speed, fonts } = this.layout;
    ctx.fillStyle = p.bgDeep;
    this.roundRect(ctx, footer.x, footer.y, footer.w, footer.h, 7);
    ctx.fill();
    const latest = this.state.news[0];
    const newsColor = latest ? (latest.impact >= 0 ? p.good : p.bad) : p.dim;
    const stake = stakeSummary(this.state);
    const tape = [
      this.state.seed.regime.toUpperCase(),
      ...this.state.assets.map((asset) => `${asset.spec.symbol} ${pctText(assetChange(asset))}`),
      stake.stakePct > 0 ? `STAKE ${stake.stakePct}%` : null,
    ]
      .filter((part): part is string => part !== null)
      .join('  ·  ');
    this.text(ctx, tape, footer.x + 11, footer.y + fonts.tiny + 3, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.accent,
      maxWidth: footer.w * 0.72,
    });
    this.text(ctx, latest ? latest.headline : 'Awaiting the opening tape…', footer.x + 11, footer.y + fonts.tiny + fonts.small + 5, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: newsColor,
      maxWidth: footer.w * 0.72,
    });
    this.text(ctx, `${riskLabel(this.state.risk)} · ${this.state.status}`, footer.x + 11, footer.y + footer.h - fonts.tiny - 4, {
      font: `600 ${fonts.tiny}px Arial, sans-serif`,
      color: this.flashLife > 0 ? p.accentSoft : p.dim,
      maxWidth: footer.w * 0.72,
    });
    ctx.fillStyle = p.panelAlt;
    this.roundRect(ctx, speed.x, speed.y, speed.w, speed.h, 5);
    ctx.fill();
    this.text(ctx, `${this.speed}×`, speed.x + 8, speed.y + speed.h / 2 + fonts.tiny * 0.35, {
      font: `900 ${fonts.body}px "Courier New", monospace`,
      color: p.accentSoft,
      maxWidth: speed.w * 0.32,
    });
    this.text(ctx, 'TAB', speed.x + speed.w - 8, speed.y + speed.h / 2 + fonts.tiny * 0.35, {
      font: `700 ${fonts.tiny}px Arial, sans-serif`,
      color: p.dim,
      align: 'right',
      maxWidth: speed.w * 0.4,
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
    const text = options.maxWidth ? this.truncate(ctx, value, options.maxWidth) : value;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  private truncate(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string {
    if (ctx.measureText(value).width <= maxWidth) return value;
    let text = value;
    while (text.length > 1 && ctx.measureText(`${text}…`).width > maxWidth) text = text.slice(0, -1);
    return `${text}…`;
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
  ): void {
    const r = Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
}

export type { MarketSkin, MarketAssetSpec, TradeAction };
