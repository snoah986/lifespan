/**
 * Route Optimiser — canvas presentation.
 *
 * Draws the street grid, one-ways, traffic, blocked roads and dispatch board. Input arrives only
 * through `handleAction` / `handlePointer`; the class owns the canvas and the animation loop.
 */
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveRouteSkin, type RouteSkin } from './skins';
import {
  MAX_STEP_MS,
  buildRouteResult,
  summarizeRoute,
  createRouteState,
  endShift,
  moveVehicle,
  nodeXY,
  tickRoute,
  type RouteEdge,
  type RouteState,
} from './logic';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RouteLayout {
  width: number;
  height: number;
  margin: number;
  header: Rect;
  timerBar: Rect;
  map: Rect;
  panel: Rect | null;
  hint: Rect;
  nodePoints: { x: number; y: number }[];
  radius: number;
  fonts: { tiny: number; small: number; body: number; heading: number; title: number };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

export function computeRouteLayout(
  width: number,
  height: number,
  cols: number,
  rows: number,
  withPanel: boolean,
): RouteLayout {
  const w = Math.max(360, Number.isFinite(width) ? width : 1280);
  const h = Math.max(260, Number.isFinite(height) ? height : 720);
  const margin = clamp(w * 0.022, 10, 30);
  const heading = clamp(h * 0.034, 16, 26);
  const title = clamp(h * 0.026, 12, 18);
  const body = clamp(h * 0.02, 11, 16);
  const small = clamp(h * 0.017, 9, 13);
  const tiny = clamp(h * 0.014, 8, 10);

  const headerH = clamp(h * 0.16, 78, 130);
  const hintH = clamp(h * 0.05, 26, 42);
  const header: Rect = { x: margin, y: margin * 0.7, w: w - margin * 2, h: headerH };
  const timerBar: Rect = { x: header.x, y: header.y + header.h - 7, w: header.w, h: 7 };

  const top = header.y + header.h + margin * 0.5;
  const bottom = h - hintH - margin * 0.5;
  const contentW = w - margin * 2;
  const panelW = withPanel ? clamp(contentW * 0.26, 180, 380) : 0;
  const gap = withPanel ? margin * 0.6 : 0;
  const mapW = contentW - panelW - gap;
  const map: Rect = { x: margin, y: top, w: mapW, h: Math.max(80, bottom - top) };
  const panel: Rect | null = withPanel
    ? { x: margin + mapW + gap, y: top, w: panelW, h: Math.max(80, bottom - top) }
    : null;

  const pad = clamp(mapW * 0.06, 16, 44);
  const usableW = Math.max(40, map.w - pad * 2);
  const usableH = Math.max(40, map.h - pad * 2);
  const step = Math.min(usableW / Math.max(1, cols - 1), usableH / Math.max(1, rows - 1));
  const originX = map.x + (map.w - step * (cols - 1)) / 2;
  const originY = map.y + (map.h - step * (rows - 1)) / 2;

  const nodePoints: { x: number; y: number }[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      nodePoints.push({ x: originX + col * step, y: originY + row * step });
    }
  }

  return {
    width: w,
    height: h,
    margin,
    header,
    timerBar,
    map,
    panel,
    hint: { x: margin, y: h - hintH - margin * 0.3, w: contentW, h: hintH },
    nodePoints,
    radius: clamp(step * 0.16, 5, 13),
    fonts: { tiny, small, body, heading, title },
  };
}

export class RouteOptimiserGame implements MinigameHandle {
  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly skin: RouteSkin;
  private readonly state: RouteState;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private layout: RouteLayout;

  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private reported = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private statusLife = 2400;

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.skin = resolveRouteSkin(input);
    this.state = createRouteState(input, this.skin, callbacks.rng);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'route_optimiser';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.setAttribute('aria-label', `${this.skin.venue}: plan a route and deliver every ${this.skin.jobNoun}`);
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    const measured = this.measure();
    this.size = measured;
    this.layout = computeRouteLayout(
      measured.width,
      measured.height,
      this.state.graph.cols,
      this.state.graph.rows,
      measured.width >= 720 && measured.width / measured.height >= 1.1,
    );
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
    this.layout = computeRouteLayout(
      measured.width,
      measured.height,
      this.state.graph.cols,
      this.state.graph.rows,
      measured.width >= 720 && measured.width / measured.height >= 1.1,
    );
    this.applyCanvasSize();
  }

  /** Live read-only view for the shared debug harness. */
  debugSnapshot(): { score: number; metrics: Record<string, number> } {
    const summary = summarizeRoute(this.state);
    return { score: summary.score, metrics: summary.metrics };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /** Arrow keys drive one street · Tab ends the shift. */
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
      case 'up':
        moveVehicle(this.state, 0, -1);
        break;
      case 'down':
        moveVehicle(this.state, 0, 1);
        break;
      case 'left':
        moveVehicle(this.state, -1, 0);
        break;
      case 'right':
        moveVehicle(this.state, 1, 0);
        break;
      case 'tab_next':
        endShift(this.state, 'ended');
        break;
      default:
        break;
    }
    this.statusLife = 2000;
    if (this.state.finished) this.finish();
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.state.finished) return;
    if (pointer.kind !== 'down') return;
    if (!inside(this.layout.map, pointer.x, pointer.y)) return;

    const node = this.layout.nodePoints.findIndex(
      (point) => Math.hypot(point.x - pointer.x, point.y - pointer.y) <= this.layout.radius + 12,
    );
    if (node < 0 || node === this.state.current) return;
    const from = nodeXY(this.state.graph, this.state.current);
    const to = nodeXY(this.state.graph, node);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return;
    moveVehicle(this.state, dx, dy);
    this.statusLife = 2000;
    if (this.state.finished) this.finish();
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
      tickRoute(this.state, dt);
      this.statusLife = Math.max(0, this.statusLife - dt);
      this.callbacks.onProgress?.(
        clamp(this.state.elapsedMs / (this.state.config.sessionSeconds * 1000), 0, 1),
      );
      if (this.state.finished) this.finish();
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private finish(): void {
    if (this.reported) return;
    this.reported = true;
    this.paused = true;
    this.callbacks.onFinish(
      buildRouteResult(this.state, this.input, this.state.elapsedMs, false),
    );
  }

  private showFailure(): void {
    const message = document.createElement('div');
    message.textContent = 'Route Optimiser: this display could not give the canvas a 2D context.';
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
    this.drawMap(ctx);
    if (this.layout.panel) this.drawPanel(ctx);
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
    const { state, skin } = this;

    ctx.fillStyle = p.panel;
    this.roundRect(ctx, header.x, header.y, header.w, header.h, 10);
    ctx.fill();

    const delivered = state.jobs.filter((job) => job.status === 'delivered').length;
    this.text(ctx, `${skin.venue}  ·  ${state.graph.cols}×${state.graph.rows} STREETS`, header.x + 14, header.y + fonts.small + 8, {
      font: `700 ${fonts.small}px Arial, sans-serif`,
      color: p.accentSoft,
    });

    const remaining = Math.max(
      0,
      (state.config.sessionSeconds * 1000 - state.elapsedMs) / 1000,
    );
    const clockColor = remaining < 8 ? p.bad : remaining < 18 ? p.warn : p.text;
    this.text(ctx, `${remaining.toFixed(1)}s`, header.x + header.w - 14, header.y + fonts.heading, {
      font: `800 ${fonts.heading}px Arial, sans-serif`,
      color: clockColor,
      align: 'right',
    });

    this.text(ctx, `${delivered}/${state.jobs.length} ${skin.jobNounPlural} delivered`, header.x + 14, header.y + fonts.small + fonts.heading + 10, {
      font: `800 ${fonts.heading}px "Arial Black", Arial, sans-serif`,
      color: p.text,
      maxWidth: header.w * 0.62,
    });

    const fuelFraction = state.fuelStart === 0 ? 0 : state.fuel / state.fuelStart;
    const fuelColor = fuelFraction < 0.2 ? p.bad : fuelFraction < 0.45 ? p.warn : p.good;
    this.text(ctx, `FUEL ${state.fuel}/${state.fuelStart}`, header.x + header.w - 14, header.y + fonts.heading + fonts.small + 6, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: fuelColor,
      align: 'right',
    });
    const fuelBarW = clamp(header.w * 0.26, 90, 240);
    const fuelBar = { x: header.x + header.w - 14 - fuelBarW, y: header.y + fonts.heading + fonts.small + 14, w: fuelBarW, h: 6 };
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    this.roundRect(ctx, fuelBar.x, fuelBar.y, fuelBar.w, fuelBar.h, 3);
    ctx.fill();
    ctx.fillStyle = fuelColor;
    this.roundRect(ctx, fuelBar.x, fuelBar.y, fuelBar.w * fuelFraction, fuelBar.h, 3);
    ctx.fill();

    const cargoNames = state.jobs
      .filter((job) => job.status === 'carried')
      .map((job) => job.dropoffName)
      .join(' · ');
    this.text(
      ctx,
      cargoNames ? `ABOARD: ${cargoNames}` : `Load ${state.cargo.length}/${state.config.capacity} · collect at the pins`,
      header.x + 14,
      header.y + header.h - 22,
      {
        font: `600 ${fonts.small}px Arial, sans-serif`,
        color: state.cargo.length > 0 ? p.accentSoft : p.dim,
        maxWidth: header.w * 0.72,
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

  private drawMap(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { map } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, map.x, map.y, map.w, map.h, 10);
    ctx.fill();

    const points = this.layout.nodePoints;
    for (const edge of this.state.graph.edges) {
      this.drawEdge(ctx, edge);
    }

    for (let node = 0; node < points.length; node++) {
      const point = points[node]!;
      const isDepot = node === this.state.depot;
      ctx.fillStyle = isDepot ? p.accent : p.node;
      ctx.beginPath();
      ctx.arc(point.x, point.y, this.layout.radius * (isDepot ? 1.4 : 1), 0, Math.PI * 2);
      ctx.fill();
      if (isDepot) {
        this.text(ctx, this.skin.depotLabel, point.x, point.y - this.layout.radius * 2.2, {
          font: `800 ${this.layout.fonts.tiny}px Arial, sans-serif`,
          color: p.accentSoft,
          align: 'center',
        });
      }
    }

    this.drawJobs(ctx);
    this.drawVehicle(ctx);
  }

  private drawEdge(ctx: CanvasRenderingContext2D, edge: RouteEdge): void {
    const p = this.skin.palette;
    const a = this.layout.nodePoints[edge.a]!;
    const b = this.layout.nodePoints[edge.b]!;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;

    ctx.save();
    if (edge.blocked) {
      ctx.strokeStyle = p.bad;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const size = this.layout.radius * 1.1;
      ctx.beginPath();
      ctx.moveTo(midX - size, midY - size);
      ctx.lineTo(midX + size, midY + size);
      ctx.moveTo(midX + size, midY - size);
      ctx.lineTo(midX - size, midY + size);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.strokeStyle = edge.traffic ? p.warn : p.road;
    ctx.lineWidth = edge.traffic ? 6 : 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    if (edge.oneWay !== 0) {
      const from = edge.oneWay === 1 ? a : b;
      const to = edge.oneWay === 1 ? b : a;
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      const head = this.layout.radius * 0.9;
      ctx.fillStyle = p.accentSoft;
      ctx.beginPath();
      ctx.moveTo(midX + Math.cos(angle) * head, midY + Math.sin(angle) * head);
      ctx.lineTo(midX + Math.cos(angle + 2.5) * head, midY + Math.sin(angle + 2.5) * head);
      ctx.lineTo(midX + Math.cos(angle - 2.5) * head, midY + Math.sin(angle - 2.5) * head);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawJobs(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { fonts } = this.layout;
    const { state, skin } = this;
    const points = this.layout.nodePoints;

    state.jobs.forEach((job, index) => {
      if (job.status === 'delivered') return;
      const isCarried = job.status === 'carried';
      const node = isCarried ? job.dropoff : job.pickup;
      const point = points[node]!;
      const x = point.x;
      const y = point.y;
      const size = this.layout.radius * 1.35;
      const color = isCarried ? p.good : job.priority === 'urgent' ? p.bad : p.accent;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 5;
      ctx.fillStyle = color;
      if (isCarried) {
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(x, y + size);
        ctx.lineTo(x - size, y - size * 0.3);
        ctx.lineTo(x - size * 0.35, y - size);
        ctx.lineTo(x + size * 0.35, y - size);
        ctx.lineTo(x + size, y - size * 0.3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      this.text(ctx, String(index + 1), x, y + fonts.tiny * 0.35, {
        font: `800 ${fonts.tiny}px Arial, sans-serif`,
        color: '#ffffff',
        align: 'center',
      });
      this.text(ctx, isCarried ? skin.dropLabel : skin.pickupLabel, x, y - size - 3, {
        font: `700 ${fonts.tiny}px Arial, sans-serif`,
        color,
        align: 'center',
      });
      if (job.priority === 'urgent') {
        this.text(ctx, skin.urgentLabel, x, y + size + fonts.tiny + 2, {
          font: `800 ${fonts.tiny}px Arial, sans-serif`,
          color: p.warn,
          align: 'center',
        });
      }
    });
  }

  private drawVehicle(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const points = this.layout.nodePoints;
    const here = points[this.state.current]!;
    const there = this.state.previous !== null ? points[this.state.previous]! : null;
    const angle = there ? Math.atan2(here.y - there.y, here.x - there.x) : -Math.PI / 2;
    const L = this.layout.radius * 1.55;
    const W = this.layout.radius * 0.95;

    ctx.save();
    ctx.translate(here.x, here.y);
    ctx.rotate(angle);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = p.accent;
    this.roundRect(ctx, -L * 0.55, -W * 0.5, L * 1.1, W, Math.max(2, W * 0.28));
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = p.accentSoft;
    this.roundRect(ctx, L * 0.05, -W * 0.34, L * 0.38, W * 0.68, Math.max(1, W * 0.18));
    ctx.fill();
    ctx.fillStyle = p.ink;
    for (const side of [-1, 1]) {
      ctx.fillRect(-L * 0.32, side * (W * 0.5 - W * 0.16), L * 0.18, W * 0.16);
      ctx.fillRect(L * 0.18, side * (W * 0.5 - W * 0.16), L * 0.18, W * 0.16);
    }
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-L * 0.55, -W * 0.5, L * 1.1, W);
    ctx.restore();
  }

  private drawPanel(ctx: CanvasRenderingContext2D): void {
    const panel = this.layout.panel;
    if (!panel) return;
    const p = this.skin.palette;
    const { fonts } = this.layout;
    ctx.fillStyle = p.panel;
    this.roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 10);
    ctx.fill();

    const pad = clamp(panel.w * 0.06, 8, 16);
    this.text(ctx, 'DISPATCH BOARD', panel.x + pad, panel.y + pad + fonts.small, {
      font: `800 ${fonts.small}px Arial, sans-serif`,
      color: p.accentSoft,
    });

    const rowsTop = panel.y + pad + fonts.small + 10;
    const rowH = Math.max(34, (panel.y + panel.h - rowsTop - pad) / Math.max(1, this.state.jobs.length));
    this.state.jobs.forEach((job, index) => {
      const top = rowsTop + index * rowH;
      const carried = job.status === 'carried';
      const delivered = job.status === 'delivered';
      const color = delivered ? p.good : carried ? p.accentSoft : job.priority === 'urgent' ? p.bad : p.accent;

      ctx.fillStyle = delivered ? 'rgba(80,150,90,0.16)' : 'rgba(255,255,255,0.05)';
      this.roundRect(ctx, panel.x + pad, top, panel.w - pad * 2, rowH - 6, 6);
      ctx.fill();

      this.text(ctx, String(index + 1), panel.x + pad + 10, top + fonts.body + 4, {
        font: `800 ${fonts.body}px Arial, sans-serif`,
        color,
      });
      this.text(
        ctx,
        delivered ? 'DELIVERED' : carried ? 'ABOARD' : job.priority === 'urgent' ? this.skin.urgentLabel : 'WAITING',
        panel.x + pad + 10 + fonts.body * 1.2,
        top + fonts.tiny + 10,
        {
          font: `800 ${fonts.tiny}px Arial, sans-serif`,
          color,
          maxWidth: panel.w - pad * 2 - 20,
        },
      );
      this.text(ctx, carried || delivered ? job.dropoffName : job.pickupName, panel.x + pad + 10, top + fonts.tiny + fonts.small + 14, {
        font: `600 ${fonts.small}px Arial, sans-serif`,
        color: delivered ? p.dim : p.text,
        maxWidth: panel.w - pad * 2 - 20,
      });
    });
  }

  private drawHint(ctx: CanvasRenderingContext2D): void {
    const p = this.skin.palette;
    const { hint, fonts } = this.layout;
    const showStatus = this.statusLife > 0 || this.state.lastOutcome === 'bad';
    const text = showStatus
      ? this.state.status
      : `↑↓←→ drive one street  ·  click a neighbouring junction  ·  Tab ${this.skin.endLabel.toLowerCase()}`;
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
