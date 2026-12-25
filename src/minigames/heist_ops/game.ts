/** Heist Ops — top-down stealth canvas. */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveHeistSkin, type HeistSkin } from './skins';
import { splitHudColumns } from '../shared/hud';
import {
  MAX_HEIST_STEP_MS,
  buildHeistResult,
  createHeistState,
  executeHeistAction,
  heistDesired,
  heistScore,
  heistWarnings,
  releaseHeistAction,
  setHeistKey,
  summarizeHeist,
  tickHeist,
  type HeistState,
} from './logic';
import {
  drawTopdownFloor,
  drawTopdownPerson,
  drawLightCone,
  topdownPalette,
} from '../kit/topdown';
import { pickPalette } from '../kit/palette';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

interface Rect { x: number; y: number; w: number; h: number; }

export function heistHeaderColumns(width: number) {
  return splitHudColumns(width);
}

export interface HeistLayout {
  width: number; height: number; margin: number;
  header: Rect; map: Rect; side: Rect; footer: Rect;
  actions: Rect[]; crewSlots: Rect[];
  pauseButton: Rect; speedButton: Rect;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

export function computeHeistLayout(width: number, height: number): HeistLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(280, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.018, 9, 28);
  const gap = clamp(w * 0.012, 7, 16);
  const headerH = clamp(h * 0.105, 48, 104);
  const footerH = clamp(h * 0.12, 54, 104);
  const header: Rect = { x: margin, y: margin, w: w - margin * 2, h: headerH };
  const footer: Rect = { x: margin, y: h - footerH - margin, w: w - margin * 2, h: footerH };
  const bodyTop = header.y + header.h + gap;
  const bodyH = Math.max(90, footer.y - bodyTop - gap);
  const mapW = w < 760 ? w * 0.62 : w * 0.68;
  const map: Rect = { x: margin, y: bodyTop, w: mapW, h: bodyH };
  const side: Rect = { x: map.x + map.w + gap, y: bodyTop, w: w - margin - (map.x + map.w + gap), h: bodyH };
  const actionGap = gap * 0.55;
  const actionW = (footer.w - actionGap * 6) / 5;
  const actions: Rect[] = [];
  for (let index = 0; index < 5; index++) {
    actions.push({ x: footer.x + actionGap + index * (actionW + actionGap), y: footer.y + 8, w: actionW, h: footer.h - 16 });
  }
  const crewSlots: Rect[] = [];
  for (let index = 0; index < 4; index++) {
    crewSlots.push({ x: side.x + 10, y: side.y + 10 + index * 24, w: side.w - 20, h: 20 });
  }
  return {
    width: w, height: h, margin, header, map, side, footer, actions, crewSlots,
    pauseButton: { x: header.x + header.w - 126, y: header.y + 8, w: 55, h: header.h - 16 },
    speedButton: { x: header.x + header.w - 65, y: header.y + 8, w: 55, h: header.h - 16 },
    fonts: {
      tiny: Math.max(7, h * 0.0135),
      small: Math.max(8, h * 0.017),
      body: Math.max(10, h * 0.021),
      heading: Math.max(13, h * 0.027),
      title: Math.max(17, h * 0.038),
    },
  };
}

export function nodeRect(layout: HeistLayout, node: { x: number; y: number }): { x: number; y: number; w: number; h: number } {
  const width = Math.max(12, layout.map.w * 0.06);
  const height = Math.max(12, layout.map.h * 0.06);
  return {
    x: layout.map.x + node.x * layout.map.w - width / 2,
    y: layout.map.y + node.y * layout.map.h - height / 2,
    w: width,
    h: height,
  };
}

function inside(rect: { x: number; y: number; w: number; h: number }, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export class HeistOpsGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: HeistSkin;
  private readonly state: HeistState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly startedAt: number;
  private layout: HeistLayout;
  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private actionPulse = 0;
  private pulseLife = 0;
  private size = { width: 0, height: 0 };
  private readonly topPalette = topdownPalette(pickPalette(1960, 'london'));

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveHeistSkin(input);
    this.state = createHeistState(input, this.skin);
    this.startedAt = performance.now();
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'heist_ops';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: ${this.skin.role}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    const measured = this.measure();
    this.size = measured;
    this.layout = computeHeistLayout(measured.width, measured.height);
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
    this.layout = computeHeistLayout(measured.width, measured.height);
    this.applyCanvasSize();
  }
  debugSnapshot(): { score: number; metrics: Record<string, number>; status: string; warnings: ReturnType<typeof heistWarnings>; desired: ReturnType<typeof heistDesired> } {
    const summary = summarizeHeist(this.state);
    return { score: summary.score, metrics: summary.metrics, status: this.state.status, warnings: heistWarnings(this.state), desired: heistDesired(this.state) };
  }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed) return;
    if (action === 'pause') {
      if (pressed) { this.paused = !this.paused; this.lastFrame = performance.now(); }
      return;
    }
    if (this.paused || this.state.finished) return;
    if (pressed) {
      this.actionPulse += 1;
      this.pulseLife = 550;
      if (action === 'up' || action === 'down' || action === 'left' || action === 'right' || action === 'alt' || action === 'back') {
        setHeistKey(this.state, action, true);
      }
      executeHeistAction(this.state, action, this.callbacks.rng);
    } else {
      releaseHeistAction(this.state, action);
      setHeistKey(this.state, action, false);
    }
  }
  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed) return;
    if (pointer.kind === 'down' && inside(this.layout.pauseButton, pointer.x, pointer.y)) {
      this.paused = !this.paused;
      this.lastFrame = performance.now();
      return;
    }
    if (this.paused || this.state.finished) return;
    if (pointer.kind === 'down' && inside(this.layout.map, pointer.x, pointer.y)) {
      const nx = (pointer.x - this.layout.map.x) / this.layout.map.w;
      const ny = (pointer.y - this.layout.map.y) / this.layout.map.h;
      this.state.player.targetX = Math.max(0.05, Math.min(0.95, nx));
      this.state.player.targetY = Math.max(0.08, Math.min(0.92, ny));
    }
  }
  private measure(): { width: number; height: number } {
    const width = this.host.clientWidth || this.host.getBoundingClientRect?.().width || 960;
    const height = this.host.clientHeight || this.host.getBoundingClientRect?.().height || 540;
    return { width: Math.max(360, Math.round(width)), height: Math.max(280, Math.round(height)) };
  }
  private applyCanvasSize(): void {
    const dpr = Math.min(3, Math.max(1, globalThis.devicePixelRatio || 1));
    this.canvas.width = Math.max(1, Math.round(this.size.width * dpr));
    this.canvas.height = Math.max(1, Math.round(this.size.height * dpr));
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  private readonly tick = (now: number): void => {
    const dt = Math.min(250, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;
    if (!this.paused) {
      if (!this.state.finished) {
        let remaining = dt;
        while (remaining > 0 && !this.state.finished) {
          const step = Math.min(MAX_HEIST_STEP_MS, remaining);
          tickHeist(this.state, step);
          remaining -= step;
        }
      } else {
        this.state.elapsedMs = Math.min(this.state.config.sessionSeconds * 1000, this.state.elapsedMs + dt);
      }
      this.pulseLife = Math.max(0, this.pulseLife - dt);
      this.callbacks.onProgress?.(Math.min(1, this.state.elapsedMs / (this.state.config.sessionSeconds * 1000)));
      if (this.state.finished && this.state.elapsedMs >= this.state.config.sessionSeconds * 1000) this.finish();
    }
    this.draw();
    if (!this.destroyed) this.raf = requestAnimationFrame(this.tick);
  };
  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    this.callbacks.onFinish(buildHeistResult(this.state, this.input, performance.now() - this.startedAt, false));
  }
  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Heist Ops: no 2D context.';
    this.host.appendChild(message);
  }
  private normToScreen(nx: number, ny: number): { x: number; y: number } {
    return { x: this.layout.map.x + nx * this.layout.map.w, y: this.layout.map.y + ny * this.layout.map.h };
  }
  private draw(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const { width: w, height: h } = this.size;
    const p = this.skin.palette;
    const tp = this.topPalette;
    ctx.save();
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = p.panel;
    ctx.fillRect(this.layout.header.x, this.layout.header.y, this.layout.header.w, this.layout.header.h);
    ctx.fillStyle = p.text;
    ctx.font = `800 ${this.layout.fonts.small}px Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(this.skin.venue, this.layout.header.x + 8, this.layout.header.y + this.layout.fonts.small + 4);
    ctx.font = `700 ${this.layout.fonts.tiny}px monospace`;
    ctx.fillText(`T-${Math.max(0, Math.ceil((this.state.config.sessionSeconds * 1000 - this.state.elapsedMs) / 1000))}s  NOISE ${Math.round(this.state.noise)}`, this.layout.header.x + 8, this.layout.header.y + this.layout.fonts.heading + 8);
    ctx.fillStyle = tp.floor;
    ctx.fillRect(this.layout.map.x, this.layout.map.y, this.layout.map.w, this.layout.map.h);
    drawTopdownFloor(ctx, this.layout.map.x, this.layout.map.y, this.layout.map.w, this.layout.map.h, tp, 48);
    ctx.strokeStyle = tp.wall;
    ctx.lineWidth = 4;
    ctx.strokeRect(this.layout.map.x, this.layout.map.y, this.layout.map.w, this.layout.map.h);
    for (const guard of this.state.guards) {
      const sp = this.normToScreen(guard.x, guard.y);
      drawLightCone(ctx, { x: sp.x, y: sp.y, facing: guard.facing, range: guard.coneRange * this.layout.map.w, halfAngle: guard.coneHalf, color: 'rgba(255,220,120,0.22)' } as any);
    }
    for (const loot of this.state.loot) {
      const sp = this.normToScreen(loot.x, loot.y);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = loot.taken ? '#555' : '#f2c14e';
      ctx.fillRect(-8, -8, 16, 16);
      ctx.restore();
    }
    const ex = this.normToScreen(this.state.exit.x, this.state.exit.y);
    ctx.fillStyle = '#6fbd7f';
    ctx.fillRect(ex.x - 12, ex.y - 16, 24, 32);
    ctx.fillStyle = '#111';
    ctx.font = `700 ${this.layout.fonts.tiny}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', ex.x, ex.y + 4);
    for (const guard of this.state.guards) {
      const sp = this.normToScreen(guard.x, guard.y);
      drawTopdownPerson(ctx, { x: sp.x, y: sp.y, facing: guard.facing, radius: 10, alert: guard.alert, lookSeed: guard.id.charCodeAt(0), year: this.input.year });
    }
    const pp = this.normToScreen(this.state.player.x, this.state.player.y);
    drawTopdownPerson(ctx, { x: pp.x, y: pp.y, facing: this.state.player.facing, radius: 11, lookSeed: 7, year: this.input.year });
    if (this.pulseLife > 0) {
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 13 + i * 4 + (this.actionPulse % 5), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = p.accent;
    const drift = (this.state.elapsedMs / 1000) % 1;
    for (let i = 0; i < 14; i++) {
      const x = this.layout.map.x + 12 + ((i * 31 + drift * 38) % Math.max(40, this.layout.map.w - 24));
      ctx.beginPath();
      ctx.arc(x, this.layout.map.y + 10 + (i % 3) * 5, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = p.panel;
    ctx.fillRect(this.layout.side.x, this.layout.side.y, this.layout.side.w, this.layout.side.h);
    ctx.fillStyle = p.text;
    ctx.font = `700 ${this.layout.fonts.small}px Arial, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(`Loot ${this.state.lootTaken}/${this.state.lootTarget}`, this.layout.side.x + 8, this.layout.side.y + 18);
    ctx.fillText(`Noise ${Math.round(this.state.noise)}`, this.layout.side.x + 8, this.layout.side.y + 36);
    ctx.fillText(this.state.status, this.layout.side.x + 8, this.layout.side.y + 58);
    const labels = ['MOVE', 'INTERACT', 'CREEP', 'HOLD', 'WHISTLE'];
    for (let i = 0; i < this.layout.actions.length; i++) {
      ctx.fillStyle = p.panel;
      ctx.fillRect(this.layout.actions[i]!.x, this.layout.actions[i]!.y, this.layout.actions[i]!.w, this.layout.actions[i]!.h);
      ctx.fillStyle = p.text;
      ctx.font = `700 ${this.layout.fonts.tiny}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(labels[i]!, this.layout.actions[i]!.x + this.layout.actions[i]!.w / 2, this.layout.actions[i]!.y + this.layout.actions[i]!.h / 2 + 3);
    }
    if (this.state.finished) {
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = this.state.reason === 'success' ? '#6fbd7f' : '#d0574c';
      ctx.font = `900 ${this.layout.fonts.title}px Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(this.state.reason === 'success' ? 'CLEAN' : this.state.reason === 'busted' ? 'CAUGHT' : 'TIME', w / 2, h * 0.45);
    }
    ctx.restore();
  }
}
