import type { MinigameAction, MinigameHandle, MinigameInput, MinigamePointer, MinigameSessionCallbacks } from '../types';
import {
  MAX_LIVE_STEP_MS,
  availableLiveMoves,
  buildLiveResult,
  clamp,
  clamp01,
  createLiveState,
  crowdLabel,
  crowdTier,
  cueTiming,
  executeLiveMove,
  liveScore,
  liveTagLine,
  rivalName,
  summarizeLive,
  tickLive,
  toggleLiveSpeed,
  type LiveMove,
  type LiveState,
} from './logic';
import { resolveLiveSkin, type LiveSkin } from './skins';
import { splitHudColumns } from '../shared/hud';

interface Rect { x: number; y: number; w: number; h: number; }

export function liveHeaderColumns(width: number) {
  return splitHudColumns(width, { rightInset: 10, compactAt: 760, rightShare: 0.34 });
}

export interface LiveLayout {
  width: number; height: number; margin: number;
  header: Rect; stage: Rect; side: Rect; cue: Rect; footer: Rect;
  actions: Rect[]; speedButton: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

export function computeLiveLayout(width: number, height: number): LiveLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(280, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.018, 9, 28);
  const gap = clamp(w * 0.012, 7, 16);
  const headerH = clamp(h * 0.105, 48, 104);
  const footerH = clamp(h * 0.12, 54, 104);
  const cueH = clamp(h * 0.16, 58, 128);
  const header: Rect = { x: margin, y: margin, w: w - margin * 2, h: headerH };
  const footer: Rect = { x: margin, y: h - footerH - margin, w: w - margin * 2, h: footerH };
  const cue: Rect = { x: margin, y: footer.y - cueH - gap, w: w - margin * 2, h: cueH };
  const bodyTop = header.y + header.h + gap;
  const bodyH = Math.max(70, cue.y - bodyTop - gap);
  const stageW = w < 760 ? w * 0.58 : w * 0.64;
  const stage: Rect = { x: margin, y: bodyTop, w: stageW, h: bodyH };
  const side: Rect = { x: stage.x + stage.w + gap, y: bodyTop, w: w - margin - (stage.x + stage.w + gap), h: bodyH };
  const actionGap = gap * 0.7;
  const speedW = clamp(w * 0.08, 46, 88);
  const actionArea = footer.w - speedW - actionGap;
  const actionW = Math.max(32, (actionArea - actionGap * 3) / 4);
  const actions: Rect[] = [];
  for (let index = 0; index < 4; index++) {
    actions.push({ x: footer.x + actionGap + index * (actionW + actionGap), y: footer.y + 7, w: actionW, h: footer.h - 22 });
  }
  const speedButton: Rect = { x: footer.x + actionArea + actionGap, y: footer.y + 7, w: speedW, h: footer.h - 22 };
  return {
    width: w, height: h, margin, header, stage, side, cue, footer, actions, speedButton,
    fonts: {
      tiny: clamp(h * 0.013, 7, 11),
      small: clamp(h * 0.017, 8, 13),
      body: clamp(h * 0.021, 10, 16),
      heading: clamp(h * 0.027, 13, 23),
      title: clamp(h * 0.038, 17, 34),
    },
  };
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}
function pct(value: number): string {
  return `${Math.round(clamp(value, 0, 100))}%`;
}

export class LivePerformanceGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: LiveSkin;
  private readonly state: LiveState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: LiveLayout;
  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private flashLife = 0;
  private targetZone = 0;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveLiveSkin(input);
    this.state = createLiveState(input, this.skin, callbacks.rng);
    this.targetZone = this.state.targetZone;

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'live_performance';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: live performance`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeLiveLayout(measured.width, measured.height);
    this.applyCanvasSize();
    if (!this.ctx) this.showFailure();
  }

  start(): void {
    if (this.destroyed) return;
    this.lastFrame = 0;
    this.raf = requestAnimationFrame(this.tick);
  }
  pause(): void { this.paused = true; }
  resume(): void { this.paused = false; this.lastFrame = 0; }
  resize(width?: number, height?: number): void {
    if (this.destroyed) return;
    const measured =
      width !== undefined && height !== undefined && width > 0 && height > 0
        ? { width: Math.round(width), height: Math.round(height) }
        : this.measure();
    if (measured.width === this.size.width && measured.height === this.size.height) return;
    this.size = measured;
    this.layout = computeLiveLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }
  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string } {
    const summary = summarizeLive(this.state);
    return { score: summary.score, metrics: summary.metrics, status: crowdLabel(this.state.crowd) };
  }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || !pressed) return;
    if (action === 'pause') { this.paused = !this.paused; return; }
    if (this.paused) { if (action === 'confirm') this.paused = false; return; }
    if (this.state.finished) return;
    switch (action) {
      case 'confirm': this.perform('safe'); break;
      case 'alt': this.perform('showstopper'); break;
      case 'up': this.perform('gamble'); break;
      case 'down':
      case 'back': this.perform('recover'); break;
      case 'left': this.targetZone = (this.targetZone + 3) % 4; this.state.targetZone = this.targetZone; this.state.targetZoneSetAtMs = this.state.elapsedMs; break;
      case 'right': this.targetZone = (this.targetZone + 1) % 4; this.state.targetZone = this.targetZone; this.state.targetZoneSetAtMs = this.state.elapsedMs; break;
      case 'tab_prev':
      case 'tab_next': toggleLiveSpeed(this.state); break;
      default: break;
    }
  }
  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || pointer.kind !== 'down' || this.paused || this.state.finished) return;
    const { actions, speedButton, stage } = this.layout;
    if (inside(speedButton, pointer.x, pointer.y)) { toggleLiveSpeed(this.state); return; }
    const moves = availableLiveMoves();
    for (let index = 0; index < moves.length; index++) {
      if (inside(actions[index]!, pointer.x, pointer.y)) { this.perform(moves[index]!); return; }
    }
    if (inside(stage, pointer.x, pointer.y)) {
      this.targetZone = Math.max(0, Math.min(3, Math.floor(((pointer.x - stage.x) / stage.w) * 4)));
      this.state.targetZone = this.targetZone;
    }
  }
  private perform(move: LiveMove): void {
    executeLiveMove(this.state, move, this.callbacks.rng);
    this.targetZone = this.state.targetZone;
    this.flashLife = 900;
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
    if (this.destroyed) return;
    const raw = this.lastFrame === 0 ? 16.6667 : now - this.lastFrame;
    const dt = clamp(raw, 0, 250);
    this.lastFrame = now;
    if (!this.paused && !this.state.finished) {
      const scaled = dt * this.state.speed;
      let remaining = scaled;
      while (remaining > 0 && !this.state.finished) {
        const step = Math.min(MAX_LIVE_STEP_MS, remaining);
        tickLive(this.state, step, this.callbacks.rng);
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
    this.callbacks.onFinish(buildLiveResult(this.state, this.input, 0, false));
  }
  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Live Performance could not get a 2D context.';
    message.style.color = this.skin.palette.text;
    message.style.background = this.skin.palette.panel;
    message.style.padding = '24px';
    this.host.appendChild(message);
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const { width: w, height: h } = this.size;
    const p = this.skin.palette;
    ctx.save();
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, w, h);
    this.drawHeader(ctx);
    this.drawStage(ctx);
    this.drawSide(ctx);
    this.drawCue(ctx);
    this.drawFooter(ctx);
    if (this.state.finished) {
      ctx.fillStyle = 'rgba(5,4,7,0.74)';
      ctx.fillRect(0, 0, w, h);
      const win = this.state.reason !== 'walkout';
      this.text(ctx, win ? this.skin.winLabel : this.skin.lossLabel, w / 2, h * 0.42, {
        font: `900 ${this.layout.fonts.title}px Arial, sans-serif`,
        color: win ? p.good : p.bad,
        align: 'center',
      });
      this.text(ctx, `CROWD ${pct(this.state.crowd)} · SCORE ${pct(liveScore(this.state) * 100)}`, w / 2, h * 0.52, {
        font: `700 ${this.layout.fonts.body}px "Courier New", monospace`,
        color: p.dim,
        align: 'center',
      });
    } else if (this.paused) {
      ctx.fillStyle = 'rgba(5,4,7,0.62)';
      ctx.fillRect(0, 0, w, h);
      this.text(ctx, 'PAUSED', w / 2, h / 2, {
        font: `900 ${this.layout.fonts.title}px Arial, sans-serif`,
        color: p.text,
        align: 'center',
      });
    }
    ctx.restore();
  }
  private drawHeader(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { header, fonts } = this.layout;
    const remaining = Math.max(0, this.state.config.sessionSeconds - this.state.elapsedMs / 1000);
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 8);
    ctx.fill();
    const cols = liveHeaderColumns(header.w);
    this.text(ctx, this.skin.venue, header.x + 10, header.y + fonts.small + 4, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accent,
      maxWidth: cols.leftLimit,
    });
    this.text(ctx, `${this.skin.formatLabel} · ${this.skin.role.toUpperCase()}`, header.x + 10, header.y + fonts.heading + 7, {
      font: `800 ${fonts.heading}px Georgia, serif`,
      color: p.text,
      maxWidth: cols.leftLimit,
    });
    this.text(ctx, `CROWD ${crowdLabel(this.state.crowd)}`, header.x + header.w - 10, header.y + fonts.small + 4, {
      font: `700 ${fonts.small}px "Courier New", monospace`,
      color: p.dim,
      align: 'right',
      maxWidth: cols.rightLimit,
    });
    this.text(ctx, `T-${Math.ceil(remaining)}s`, header.x + header.w - 10, header.y + fonts.heading + 7, {
      font: `800 ${fonts.heading}px "Courier New", monospace`,
      color: p.text,
      align: 'right',
      maxWidth: cols.rightLimit,
    });
  }
  private drawStage(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { stage } = this.layout;
    ctx.fillStyle = p.stage;
    this.roundRect(ctx, stage.x, stage.y, stage.w, stage.h, 10);
    ctx.fill();
    const rows = 8;
    const cols = 20;
    const crowdTop = stage.y + stage.h * 0.08;
    const crowdBottom = stage.y + stage.h * 0.72;
    const crowdLeft = stage.x + stage.w * 0.04;
    const crowdRight = stage.x + stage.w * 0.96;
    const mood = this.state.crowd / 100;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = crowdLeft + (col / (cols - 1)) * (crowdRight - crowdLeft);
        const y = crowdTop + (row / (rows - 1)) * (crowdBottom - crowdTop);
        const sway = Math.sin(this.state.elapsedMs / 420 + row * 0.7 + col * 0.35) * (1 + mood * 3);
        const lift = Math.sin(this.state.elapsedMs / 900 + col * 0.5) * mood * 2.5;
        const radius = 1.8 + mood * 1.6;
        const zone = Math.floor((col / cols) * 4);
        const inZone = zone === this.targetZone;
        ctx.beginPath();
        ctx.arc(x, y + sway + lift, radius, 0, Math.PI * 2);
        ctx.fillStyle = mood < 0.25 ? p.bad : mood < 0.45 ? p.dim : mood < 0.7 ? p.accentSoft : p.good;
        ctx.globalAlpha = inZone ? 1 : 0.72 + mood * 0.18;
        ctx.fill();
        ctx.globalAlpha = 1;
        if (mood > 0.72 && (row + col) % 5 === 0) {
          ctx.strokeStyle = p.accentSoft;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y + sway + lift - radius - 1);
          ctx.lineTo(x, y + sway + lift - radius - 5);
          ctx.stroke();
        }
      }
    }
    const performerX = stage.x + stage.w * 0.5;
    const performerY = stage.y + stage.h * 0.86;
    ctx.fillStyle = p.panelAlt;
    ctx.beginPath();
    ctx.arc(performerX, performerY - stage.h * 0.12, Math.max(8, stage.w * 0.028), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(performerX - 3, performerY - stage.h * 0.08, 6, stage.h * 0.12);
    ctx.fillStyle = p.accent;
    ctx.fillRect(performerX - stage.w * 0.08, performerY - stage.h * 0.02, stage.w * 0.16, 4);
    if (this.state.activeCue) {
      const cue = this.state.activeCue;
      const fraction = clamp(cue.windowMs / Math.max(1, cue.windowTotalMs), 0, 1);
      const cardX = stage.x + stage.w * 0.08;
      const cardY = stage.y + stage.h * 0.76;
      const cardW = stage.w * 0.84;
      const cardH = stage.h * 0.16;
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      this.roundRect(ctx, cardX, cardY, cardW, cardH, 8);
      ctx.fill();
      this.text(ctx, cue.label, cardX + 12, cardY + this.layout.fonts.body + 4, {
        font: `800 ${this.layout.fonts.body}px Arial, sans-serif`,
        color: p.text,
        maxWidth: cardW - 24,
      });
      this.text(ctx, `Lane ${cue.lane + 1} · ${cue.safeLabel}`, cardX + 12, cardY + this.layout.fonts.body + this.layout.fonts.small + 10, {
        font: `600 ${this.layout.fonts.small}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: cardW - 24,
      });
      const barX = cardX + 12;
      const barY = cardY + cardH - 12;
      const barW = cardW - 24;
      ctx.fillStyle = p.line;
      this.roundRect(ctx, barX, barY - 4, barW, 6, 3);
      ctx.fill();
      ctx.fillStyle = fraction > 0.4 ? p.good : fraction > 0.15 ? p.warn : p.bad;
      this.roundRect(ctx, barX, barY - 4, barW * fraction, 6, 3);
      ctx.fill();
      this.text(ctx, `${Math.ceil(cue.windowMs)}ms`, barX + barW / 2, barY - 6, {
        font: `700 ${this.layout.fonts.small}px "Courier New", monospace`,
        color: p.text,
        align: 'center',
      });
    } else {
      const next = Math.max(0, Number((this.state.cueTimerMs / 1000).toFixed(1)));
      this.text(ctx, `Next beat in ${next}s`, stage.x + stage.w * 0.5, stage.y + stage.h * 0.84, {
        font: `700 ${this.layout.fonts.body}px "Courier New", monospace`,
        color: p.dim,
        align: 'center',
      });
    }
    this.text(ctx, `TARGET ZONE ${this.targetZone + 1}`, stage.x + 12, stage.y + stage.h - 10, {
      font: `700 ${this.layout.fonts.tiny}px "Courier New", monospace`,
      color: p.accent,
    });
  }
  private drawSide(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { side, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, side.x, side.y, side.w, side.h, 8);
    ctx.fill();
    this.text(ctx, this.skin.id === 'election_debate' ? 'THE ROOM' : 'ROOM', side.x + 10, side.y + fonts.heading + 4, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: p.text,
    });
    this.text(ctx, liveTagLine(this.state), side.x + 10, side.y + fonts.heading + fonts.tiny + 8, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.accent,
      maxWidth: side.w - 20,
    });
    let y = side.y + fonts.heading + fonts.body + fonts.tiny + 18;
    this.line(ctx, 'CROWD', crowdLabel(this.state.crowd), side.x + 10, y, side.w - 20, p);
    y += fonts.body + 12;
    this.line(ctx, 'NERVE', pct(this.state.composure), side.x + 10, y, side.w - 20, p);
    y += fonts.body + 12;
    this.line(ctx, 'VOICE', pct(this.state.stamina), side.x + 10, y, side.w - 20, p);
    y += fonts.body + 12;
    this.line(ctx, 'STREAK', `x${this.state.streak}`, side.x + 10, y, side.w - 20, p);
    y += fonts.body + 12;
    this.line(ctx, 'RIVAL', rivalName(this.state), side.x + 10, y, side.w - 20, p);
    const statY = side.y + side.h - fonts.small * 2.2;
    this.text(ctx, `SAFE ${this.state.stats.safe} · RISK ${this.state.stats.showstopperHits}/${this.state.stats.showstoppers} · MISS ${this.state.stats.missed}`, side.x + 10, statY, {
      font: `700 ${fonts.tiny}px "Courier New", monospace`,
      color: p.dim,
      maxWidth: side.w - 20,
    });
  }
  private drawCue(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { cue, fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, cue.x, cue.y, cue.w, cue.h, 8);
    ctx.fill();
    this.text(ctx, 'BEAT', cue.x + 10, cue.y + fonts.heading + 4, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: p.text,
    });
    if (this.state.activeCue) {
      const c = this.state.activeCue;
      this.text(ctx, c.label, cue.x + 10, cue.y + fonts.heading + fonts.body + 10, {
        font: `700 ${fonts.body}px Arial, sans-serif`,
        color: p.accentSoft,
        maxWidth: cue.w * 0.62,
      });
      const frac = clamp(c.windowMs / Math.max(1, c.windowTotalMs), 0, 1);
      const gx = cue.x + cue.w * 0.68;
      const gy = cue.y + 12;
      const gw = cue.w * 0.28;
      const gh = cue.h - 24;
      ctx.fillStyle = p.line;
      this.roundRect(ctx, gx, gy, gw, gh, 6);
      ctx.fill();
      ctx.fillStyle = frac > 0.4 ? p.good : frac > 0.15 ? p.warn : p.bad;
      this.roundRect(ctx, gx, gy + gh * (1 - frac), gw, gh * frac, 6);
      ctx.fill();
    } else {
      this.text(ctx, 'BREATHE', cue.x + 10, cue.y + fonts.heading + fonts.body + 10, {
        font: `700 ${fonts.body}px Arial, sans-serif`,
        color: p.dim,
        maxWidth: cue.w * 0.62,
      });
    }
  }
  private drawFooter(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { footer } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, footer.x, footer.y, footer.w, footer.h, 8);
    ctx.fill();
    const labels = ['SAFE', 'SHOWSTOPPER', 'GAMBLE', 'RECOVER'];
    for (let i = 0; i < this.layout.actions.length; i++) {
      const r = this.layout.actions[i]!;
      ctx.fillStyle = i === 0 ? p.good : i === 1 ? p.accent : i === 2 ? p.warn : p.panelAlt;
      this.roundRect(ctx, r.x, r.y, r.w, r.h, 7);
      ctx.fill();
      this.text(ctx, labels[i]!, r.x + r.w / 2, r.y + r.h / 2 + 4, {
        font: `800 ${this.layout.fonts.small}px Arial, sans-serif`,
        color: p.bgDeep,
        align: 'center',
        maxWidth: r.w - 8,
      });
    }
    const sb = this.layout.speedButton;
    ctx.fillStyle = this.state.speed === 2 ? p.accent : p.panelAlt;
    this.roundRect(ctx, sb.x, sb.y, sb.w, sb.h, 7);
    ctx.fill();
    this.text(ctx, `SPEED ${this.state.speed}x`, sb.x + sb.w / 2, sb.y + sb.h / 2 + 4, {
      font: `800 ${this.layout.fonts.tiny}px Arial, sans-serif`,
      color: p.bgDeep,
      align: 'center',
    });
  }
  private line(ctx: CanvasRenderingContext2D, label: string, value: string, x: number, y: number, width: number, p: LiveSkin['palette']): void {
    this.text(ctx, label, x, y, { font: `700 ${this.layout.fonts.small}px Arial, sans-serif`, color: p.dim });
    this.text(ctx, value, x + width, y, { font: `700 ${this.layout.fonts.small}px "Courier New", monospace`, color: p.text, align: 'right' });
  }
  private text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, options: { font: string; color: string; align?: CanvasTextAlign; maxWidth?: number }): void {
    ctx.font = options.font;
    ctx.fillStyle = options.color;
    ctx.textAlign = options.align ?? 'left';
    ctx.textBaseline = 'alphabetic';
    if (options.maxWidth) ctx.fillText(value, x, y, options.maxWidth);
    else ctx.fillText(value, x, y);
  }
  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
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
}
