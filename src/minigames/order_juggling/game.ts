import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveOrderSkin, type OrderSkin } from './skins';
import {
  advanceRush,
  buildResult,
  createRushConfig,
  createRushState,
  dash,
  dropHand,
  queueMove,
  rushSummary,
  setMove,
  tryInteract,
  type RushState,
} from './logic';
import { defaultLook } from '../kit/people';
import { drawTopdownFloor, drawTopdownPerson } from '../kit/topdown';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class OrderJugglingGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: OrderSkin;
  private readonly state: RushState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private held = new Set<MinigameAction>();
  private pointerX = -1;
  private pointerY = -1;
  private size = { width: 0, height: 0 };
  private readonly playerLook: ReturnType<typeof defaultLook>;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveOrderSkin(input);
    const measured = this.measure();
    this.size = measured;
    const config = createRushConfig(input);
    this.state = createRushState(config, this.skin, measured.width, measured.height);
    this.playerLook = defaultLook(input.sessionId.length + 7, { year: input.year, age: 0.35 });

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'order_juggling';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ${this.skin.hint}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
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
    if (measured.width === this.size.width && measured.height === this.size.height) {
      this.applyCanvasSize();
      return;
    }
    this.size = measured;
    this.applyCanvasSize();
  }

  debugSnapshot(): { score: number; metrics: Record<string, number> } {
    const summary = rushSummary(this.state);
    const score = Math.min(1, Math.max(0, (summary.stats.served > 0 ? summary.stats.served / Math.max(1, summary.stats.spawned) : 0)));
    return {
      score,
      metrics: {
        served: summary.stats.served,
        lost: summary.stats.lost,
        bestStreak: summary.stats.bestStreak,
        spawned: summary.stats.spawned,
        elapsedMs: summary.elapsedMs,
      },
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  handleAction(action: MinigameAction, pressed: boolean): void {
    if (this.destroyed) return;
    if (pressed) this.held.add(action);
    else this.held.delete(action);

    if (action === 'pause' && pressed) {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused) return;

    if (action === 'confirm' && pressed) tryInteract(this.state);
    if (action === 'alt' && pressed) dash(this.state);
    if (action === 'back' && pressed) dropHand(this.state);

    let x = 0;
    let y = 0;
    if (this.held.has('left')) x -= 1;
    if (this.held.has('right')) x += 1;
    if (this.held.has('up')) y -= 1;
    if (this.held.has('down')) y += 1;
    setMove(this.state, x, y);
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    this.pointerX = pointer.x;
    this.pointerY = pointer.y;
    if (pointer.kind !== 'down' || this.paused || this.state.finished) return;

    const nearCustomer = this.state.customers.some((customer) => {
      if (customer.state !== 'waiting') return false;
      return Math.hypot(customer.x - pointer.x, customer.y - pointer.y) < 78;
    });
    const nearStation = this.state.stations.some((station) => {
      const cx = station.x + station.w / 2;
      const cy = station.y + station.h / 2;
      return Math.hypot(cx - pointer.x, cy - pointer.y) < 92;
    });

    if (nearCustomer || nearStation) {
      tryInteract(this.state);
    } else {
      queueMove(this.state, pointer.x, pointer.y);
    }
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
    const dt = clamp(now - this.lastFrame, 0, 100);
    this.lastFrame = now;

    if (!this.paused && !this.state.finished) {
      advanceRush(this.state, dt, this.callbacks.rng);
      this.callbacks.onProgress?.(clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1));
      if (this.state.finished && !this.reported) {
        this.reported = true;
        const result = buildResult(this.input, rushSummary(this.state), this.skin, {
          autoResolved: false,
          durationMs: this.state.elapsedMs,
        });
        this.callbacks.onFinish(result);
      }
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private showFailure(): void {
    if (!this.ctx) return;
    this.ctx.fillStyle = '#171c21';
    this.ctx.fillRect(0, 0, this.size.width, this.size.height);
  }

  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.size.width;
    const h = this.size.height;
    const palette = this.skin.palette;
    const shake = this.state.shakeMs > 0 ? Math.sin(this.state.elapsedMs / 23) * 2 : 0;

    ctx.save();
    ctx.translate(shake, 0);
    ctx.fillStyle = palette.bgDeep;
    ctx.fillRect(0, 0, w, h);

    drawTopdownFloor(ctx, 0, 0, w, h, {
      floor: palette.bg,
      floorAlt: palette.cardAlt,
      wall: palette.line,
      wallTop: palette.panel,
      wallEdge: palette.ink,
      counter: palette.card,
      shelf: palette.accentSoft,
      door: palette.accent,
      glass: palette.accentSoft,
      shadow: 'rgba(0,0,0,0.2)',
    }, 72);

    // service counter
    ctx.fillStyle = palette.card;
    ctx.fillRect(w * 0.12, h * 0.3, w * 0.76, h * 0.12);
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 3;
    ctx.strokeRect(w * 0.12, h * 0.3, w * 0.76, h * 0.12);

    // stations
    for (const station of this.state.stations) {
      ctx.fillStyle = palette.panel;
      ctx.fillRect(station.x, station.y, station.w, station.h);
      ctx.strokeStyle = palette.line;
      ctx.strokeRect(station.x, station.y, station.w, station.h);
      ctx.fillStyle = palette.text;
      ctx.font = `700 ${Math.max(11, h * 0.02)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(station.label, station.x + station.w / 2, station.y + station.h / 2 - 4);
      if (station.cooldownMs > 0) {
        const ratio = station.cooldownMs / this.state.config.stationCooldownMs;
        ctx.fillStyle = palette.warn;
        ctx.fillRect(station.x + 4, station.y + station.h - 8, (station.w - 8) * ratio, 4);
      }
    }

    // customers
    for (const customer of this.state.customers) {
      const look = defaultLook(customer.id * 97 + 11, { year: this.input.year, age: customer.regular ? 0.45 : 0.32 });
      drawTopdownPerson(ctx, {
        x: customer.x,
        y: customer.y,
        facing: customer.state === 'leaving' ? Math.atan2(customer.targetY - customer.y, customer.targetX - customer.x) : Math.PI / 2,
        phase: customer.state === 'entering' ? 0.35 : 0,
        look,
        radius: 15,
        alpha: customer.state === 'leaving' ? 0.72 : 1,
      });
      if (customer.state === 'waiting') {
        const ratio = clamp(customer.patienceMs / customer.maxPatienceMs, 0, 1);
        ctx.strokeStyle = ratio > 0.45 ? palette.good : palette.bad;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(customer.x, customer.y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();
      }
    }

    // player
    drawTopdownPerson(ctx, {
      x: this.state.player.x,
      y: this.state.player.y,
      facing: this.state.player.facing,
      phase: this.state.player.phase,
      look: this.playerLook,
      radius: 17,
    });

    // hand items
    for (let i = 0; i < this.state.player.hands.length; i++) {
      const hand = this.state.player.hands[i]!;
      const hx = this.state.player.x + (i === 0 ? -18 : 18);
      const hy = this.state.player.y - 30;
      ctx.fillStyle = hand.ready ? palette.good : palette.accent;
      ctx.beginPath();
      ctx.arc(hx, hy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.ink;
      ctx.font = `700 ${Math.max(9, h * 0.016)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hand.ready ? '✓' : String(hand.step + 1), hx, hy);
    }

    // HUD
    ctx.fillStyle = palette.text;
    ctx.font = `700 ${Math.max(12, h * 0.024)}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(this.skin.venue, 18, 14);
    ctx.font = `${Math.max(11, h * 0.019)}px sans-serif`;
    ctx.fillStyle = palette.dim;
    ctx.fillText(`served ${this.state.stats.served} · lost ${this.state.stats.lost} · streak ${this.state.stats.currentStreak}`, 18, 40);

    const progress = this.state.config.sessionSeconds > 0 ? this.state.elapsedMs / (this.state.config.sessionSeconds * 1000) : 0;
    ctx.fillStyle = palette.line;
    ctx.fillRect(18, h - 24, w - 36, 6);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(18, h - 24, (w - 36) * clamp(progress, 0, 1), 6);

    if (this.state.message && this.state.messageMs > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(18, h * 0.16, w - 36, h * 0.065);
      ctx.fillStyle = palette.text;
      ctx.font = `700 ${Math.max(12, h * 0.02)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.state.message, w / 2, h * 0.1925);
    }

    ctx.restore();
  }
}
