/**
 * Factory Conveyor — PixiJS presentation and input surface.
 *
 * The class owns the Application, the ticker, the ResizeObserver and every display object, so
 * `destroy()` can free all of it. Input arrives only through `handleAction` / `handlePointer`.
 */
import { Application, Container, Graphics, Text, Ticker } from 'pixi.js';
import type { BotWarning } from '../kit/bot';
import type {
  MinigameAction,
  MinigameHandle,
  MinigameInput,
  MinigamePointer,
  MinigameSessionCallbacks,
} from '../types';
import { resolveFactorySkin, type EraTheme } from './skins';
import { codeKey, formatScore } from './format';
import { computeLayout, type ConveyorLayout, type Rect } from './layout';
import { CanvasConveyorRenderer, pickRendererBackend, type RendererBackend } from './canvasFallback';
import {
  MAX_STEP_MS,
  BOT_WARNING_LEAD_MS,
  VISUAL_CUE_LEAD_MS,
  advanceConveyor,
  applyConveyorAction,
  buildResult,
  computeScore,
  metricsFrom,
  createConveyorConfig,
  createConveyorState,
  summarize,
  timeToGateMs,
  windowProgress,
  type ConveyorAction,
  type ConveyorState,
  type ItemKind,
  type Judgement,
} from './logic';

const BELT_SLAT_LIMIT = 90;

interface Flyer {
  readonly view: Container;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  t: number;
}

interface Popup {
  readonly view: Text;
  life: number;
}

interface Burst {
  readonly view: Graphics;
  life: number;
}

interface HudTexts {
  scoreLabel: Text;
  scoreValue: Text;
  comboValue: Text;
  bestValue: Text;
  timerValue: Text;
  hint: Text;
  status: Text;
  acceptLabel: Text;
  rejectLabel: Text;
  passLabel: Text;
  energyLabel: Text;
  focusLabel: Text;
}

interface GaugeRects {
  energy: Rect;
  focus: Rect;
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

const JUDGEMENT_COPY: Record<Judgement['kind'], string> = {
  perfect: 'PERFECT',
  good: 'GOOD',
  wrong: 'WRONG BIN',
  deferred: 'PASSED',
  missed: 'MISSED',
  escaped: 'SCRAP ESCAPED',
  misfire: 'NOTHING IN THE GATE',
};

export class FactoryConveyorGame implements MinigameHandle {
  canvas: HTMLCanvasElement;

  private readonly host: HTMLElement;
  private readonly input: MinigameInput;
  private readonly callbacks: MinigameSessionCallbacks;
  private readonly theme: EraTheme;
  private readonly state: ConveyorState;

  private app: Application | null = null;
  private layout: ConveyorLayout;

  private readonly staticLayer = new Graphics();
  private readonly beltLayer = new Graphics();
  private readonly itemLayer = new Container();
  private readonly gateLayer = new Graphics();
  private readonly warningLayer = new Graphics();
  private readonly buttonLayer = new Graphics();
  private readonly fxLayer = new Container();
  private readonly hudLayer = new Container();
  private readonly overlayLayer = new Container();

  private readonly itemViews = new Map<number, Container>();
  private flyers: Flyer[] = [];
  private popups: Popup[] = [];
  private bursts: Burst[] = [];
  private warnings: BotWarning[] = [];
  private warnedItems = new Set<number>();
  private texts: HudTexts | null = null;
  private gauges: Graphics | null = null;
  private gaugeRects: GaugeRects = {
    energy: { x: 0, y: 0, w: 0, h: 0 },
    focus: { x: 0, y: 0, w: 0, h: 0 },
  };

  private paused = false;
  private finished = false;
  private destroyed = false;
  private size = { width: 0, height: 0 };
  private beltOffset = 0;
  private overlayKey = '';
  private pressed: Record<ConveyorAction, number> = { accept: 0, reject: 0, pass: 0 };
  private finalScore = 0;
  private observer: ResizeObserver | null = null;
  private fallback: CanvasConveyorRenderer | null = null;
  private fallbackCtx: CanvasRenderingContext2D | null = null;
  private raf = 0;
  private lastFrame = 0;
  private backend: RendererBackend = 'none';

  constructor(host: HTMLElement, input: MinigameInput, callbacks: MinigameSessionCallbacks) {
    this.host = host;
    this.input = input;
    this.callbacks = callbacks;
    this.theme = resolveFactorySkin(input);
    this.state = createConveyorState(createConveyorConfig(input));

    const measured = this.measure();
    this.layout = computeLayout(measured.width, measured.height);

    this.canvas = document.createElement('canvas');
    this.canvas.dataset.minigame = 'factory_conveyor';
    this.canvas.style.display = 'block';
    this.canvas.style.touchAction = 'none';
    // Paint the factory wall immediately so there is no black screen while WebGL starts.
    this.canvas.style.background = `#${(this.theme.wall >>> 0).toString(16).padStart(6, '0')}`;
    host.appendChild(this.canvas);
  }

  /* --------------------------------------------------------------- lifecycle */

  async start(): Promise<void> {
    const measured = this.measure();
    const app = new Application();
    try {
      await app.init({
        canvas: this.canvas,
        width: measured.width,
        height: measured.height,
        antialias: true,
        autoDensity: true,
        background: this.theme.bg,
        resolution: Math.min(2, globalThis.devicePixelRatio || 1),
      });
    } catch (error) {
      console.error('[factory_conveyor] renderer failed to start, using Canvas 2D', error);
      this.startCanvasFallback();
      return;
    }

    if (this.destroyed) {
      app.destroy({ removeView: true }, { children: true });
      return;
    }

    this.app = app;
    app.stage.addChild(
      this.staticLayer,
      this.beltLayer,
      this.itemLayer,
      this.gateLayer,
      this.warningLayer,
      this.buttonLayer,
      this.fxLayer,
      this.hudLayer,
      this.overlayLayer,
    );

    this.size = measured;
    this.app.renderer.resize(measured.width, measured.height);
    this.rebuild();

    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(this.host);
    }

    app.ticker.add(this.tick);
    this.backend = pickRendererBackend(true, false);
  }

  /** Which surface is actually drawing: PixiJS/WebGL, the Canvas 2D fallback, or nothing. */
  rendererBackend(): RendererBackend {
    return this.backend;
  }

  /**
   * WebGL/PixiJS is unavailable: rebuild the surface with a plain 2D context and keep the same
   * simulation, layout, pointer targets and keyboard controls. The old canvas is replaced
   * because a failed WebGL init can leave it bound to a dead context.
   */
  private startCanvasFallback(): void {
    if (this.destroyed) return;
    const canvas = document.createElement('canvas');
    canvas.dataset.minigame = 'factory_conveyor';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.style.background = `#${(this.theme.wall >>> 0).toString(16).padStart(6, '0')}`;
    const ctx = canvas.getContext('2d');
    this.backend = pickRendererBackend(false, ctx !== null);
    if (!ctx) {
      this.showFailure();
      return;
    }
    if (this.canvas.parentNode) this.canvas.parentNode.replaceChild(canvas, this.canvas);
    else this.host.appendChild(canvas);
    this.canvas = canvas;
    this.fallbackCtx = ctx;
    this.fallback = new CanvasConveyorRenderer(this.theme);
    this.size = this.measure();
    this.layout = computeLayout(this.size.width, this.size.height);

    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(this.host);
    }

    this.lastFrame = performance.now();
    const loop = (now: number): void => {
      if (this.destroyed || !this.fallback) return;
      const dt = Math.max(0, Math.min(MAX_STEP_MS, now - this.lastFrame));
      this.lastFrame = now;
      if (!this.paused && !this.finished) {
        this.advanceFrame(dt);
        this.callbacks.onProgress?.(
          Math.min(1, this.state.elapsedMs / (this.state.config.sessionSeconds * 1000)),
        );
        if (this.state.finished) this.finish();
      }
      this.drawFallback(this.paused || this.finished ? 0 : dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private drawFallback(dt: number): void {
    const ctx = this.fallbackCtx;
    const renderer = this.fallback;
    if (!ctx || !renderer) return;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(this.size.width * dpr));
    const height = Math.max(1, Math.round(this.size.height * dpr));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.canvas.style.width = `${this.size.width}px`;
    this.canvas.style.height = `${this.size.height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.size.width, this.size.height);
    renderer.draw(ctx, this.layout, this.state, {
      paused: this.paused,
      finished: this.finished,
      finalScore: this.finalScore,
      dtMs: dt,
    });
  }

  pause(): void {
    if (this.destroyed || this.finished) return;
    this.paused = true;
    this.refreshOverlay();
  }

  resume(): void {
    if (this.destroyed) return;
    if (!this.paused) return;
    this.paused = false;
    this.refreshOverlay();
  }

  isPaused(): boolean {
    return this.paused;
  }

  resize(_width?: number, _height?: number): void {
    // The host's size is re-measured directly, so the arguments are only a nudge to do it now.
    if (this.destroyed) return;
    if (this.fallback) {
      const measured = this.measure();
      if (measured.width === this.size.width && measured.height === this.size.height) return;
      this.size = measured;
      this.layout = computeLayout(measured.width, measured.height);
      return;
    }
    if (!this.app) return;
    const measured = this.measure();
    if (measured.width === this.size.width && measured.height === this.size.height) return;
    this.size = measured;
    this.app.renderer.resize(measured.width, measured.height);
    this.layout = computeLayout(measured.width, measured.height);
    this.rebuild();
  }

  /** Live read-only view for the shared debug harness. */
  debugSnapshot(): { score: number; metrics: Record<string, number>; warnings: readonly BotWarning[] } {
    const summary = summarize(this.state);
    return { score: computeScore(summary), metrics: metricsFrom(summary), warnings: this.warnings };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.observer?.disconnect();
    this.observer = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.fallbackCtx = null;
    this.fallback = null;

    const app = this.app;
    this.app = null;
    if (app) {
      app.ticker.remove(this.tick);
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
    }

    this.itemViews.clear();
    this.flyers = [];
    this.popups = [];
    this.bursts = [];
    this.warnings = [];
    this.warnedItems.clear();
    this.texts = null;
    this.gauges = null;

    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }

  /* ------------------------------------------------------------------- input */

  /**
   * Controls (host mapping): ← / A-key / pad B = reject, → / D-key / pad A = accept,
   * X / Shift / pad X = pass, P / Start = pause. Only key-down presses act.
   */
  handleAction(action: MinigameAction, pressed = true): void {
    if (this.destroyed || !pressed) return;
    if (action === 'pause') {
      if (this.paused) this.resume();
      else this.pause();
      return;
    }
    if (this.paused) {
      if (action === 'confirm' || action === 'back') this.resume();
      return;
    }
    if (this.finished) return;

    switch (action) {
      case 'confirm':
      case 'right':
        this.sort('accept');
        break;
      case 'back':
      case 'left':
        this.sort('reject');
        break;
      case 'alt':
      case 'up':
      case 'down':
        this.sort('pass');
        break;
      default:
        break;
    }
  }

  handlePointer(pointer: MinigamePointer): void {
    if (this.destroyed || this.paused || this.finished) return;
    if (pointer.kind !== 'down') return;

    const { x, y } = pointer;
    if (inside(this.layout.acceptButton, x, y)) {
      this.sort('accept');
      return;
    }
    if (inside(this.layout.rejectButton, x, y)) {
      this.sort('reject');
      return;
    }
    if (inside(this.layout.passChute, x, y)) {
      this.sort('pass');
      return;
    }
    // Grabbing a crate on the belt accepts it.
    if (inside(this.layout.belt, x, y)) this.sort('accept');
  }

  /* -------------------------------------------------------------- simulation */

  private measure(): { width: number; height: number } {
    const rect = this.host.getBoundingClientRect();
    const width = Math.round(rect.width) || this.host.clientWidth || 1280;
    const height = Math.round(rect.height) || this.host.clientHeight || 720;
    return { width: Math.max(320, width), height: Math.max(240, height) };
  }

  private readonly tick = (ticker: Ticker): void => {
    if (this.destroyed) return;
    const dt = Math.max(0, Math.min(MAX_STEP_MS, ticker.deltaMS || 0));
    if (!this.paused && !this.finished) {
      this.advanceFrame(dt);
      this.callbacks.onProgress?.(
        Math.min(1, this.state.elapsedMs / (this.state.config.sessionSeconds * 1000)),
      );
      if (this.state.finished) this.finish();
    }
    this.render(dt);
  };

  private advanceFrame(dt: number): void {
    advanceConveyor(this.state, dt, this.callbacks.rng);
    for (const item of this.state.items) {
      if (item.judged || this.warnedItems.has(item.id)) continue;
      const untilGate = timeToGateMs(this.state, item);
      if (untilGate > BOT_WARNING_LEAD_MS || untilGate < 0) continue;
      this.warnedItems.add(item.id);
      this.warnings.push({
        id: `unit-${item.id}`,
        atMs: this.state.elapsedMs,
        action: item.kind === 'good' ? 'confirm' : 'left',
        alternatives: [item.kind === 'good' ? 'left' : 'confirm'],
      });
    }
    if (this.warnings.length > 80) this.warnings.splice(0, this.warnings.length - 80);
  }

  private sort(action: ConveyorAction): void {
    const judgement = applyConveyorAction(this.state, action);
    if (!judgement) return;
    this.onJudgement(judgement, action);
  }

  private onJudgement(judgement: Judgement, action: ConveyorAction): void {
    const { belt } = this.layout;
    const x = belt.x + belt.w * judgement.progress;
    const y = belt.y + belt.h * 0.44;
    const target =
      action === 'accept'
        ? this.layout.acceptButton
        : action === 'reject'
          ? this.layout.rejectButton
          : this.layout.passChute;

    this.fallback?.judge(judgement, this.layout);
    this.spawnFlyer(judgement.itemKind, x, y, {
      x: target.x + target.w / 2,
      y: target.y + target.h / 2,
    });
    this.spawnBurst(x, y, judgement.correct ? this.theme.good : this.theme.bad);
    // One judgement message only: the popup by the crate, never a second copy in the centre.
    this.spawnPopup(judgement);
    this.pressed[action] = 1;
  }


  private finish(): void {
    if (this.finished || this.destroyed) return;
    this.finished = true;

    const summary = summarize(this.state);
    const result = buildResult(this.input, summary, { autoResolved: false });
    this.finalScore = result.score;

    try {
      this.callbacks.onFinish(result);
    } catch (error) {
      console.error('[factory_conveyor] onFinish threw', error);
    }
    this.refreshOverlay();
  }

  /* ----------------------------------------------------------------- drawing */

  private rebuild(): void {
    this.drawStatic();
    this.buildHud();
    this.rebuildItemViews();
    this.overlayKey = '';
    this.refreshOverlay();
  }

  private rebuildItemViews(): void {
    for (const view of this.itemViews.values()) view.destroy({ children: true });
    this.itemViews.clear();
  }

  private drawStatic(): void {
    const g = this.staticLayer;
    const th = this.theme;
    const { width: w, height: h, belt, hud, sign, scale } = this.layout;
    g.clear();

    // Wall, wainscot and floor.
    g.rect(0, 0, w, h).fill({ color: th.wall });
    g.rect(0, h * 0.19, w, h * 0.53).fill({ color: th.panel, alpha: 0.35 });
    g.rect(0, h * 0.72, w, h * 0.28).fill({ color: th.floor });
    g.rect(0, h * 0.72, w, 5 * scale).fill({ color: th.ink });

    // Overhead strip lights.
    if (th.props.stripLights) {
      for (let i = 0; i < 4; i += 1) {
        const x = w * 0.08 + i * (w * 0.23);
        g.rect(x, h * 0.1, w * 0.16, 6 * scale).fill({ color: th.glow, alpha: 0.9 });
        g.rect(x - 4 * scale, h * 0.1 + 6 * scale, w * 0.16 + 8 * scale, 26 * scale).fill({
          color: th.glow,
          alpha: 0.12,
        });
      }
    }

    // Machine housing.
    const houseX = belt.x - 16 * scale;
    const houseY = belt.y - belt.h * 0.5;
    const houseW = belt.w + 32 * scale;
    const houseH = belt.h * 1.74;
    g.roundRect(houseX, houseY, houseW, houseH, 20 * scale)
      .fill({ color: th.machine })
      .stroke({ width: 6 * scale, color: th.ink });
    g.roundRect(houseX, houseY, houseW, belt.h * 0.34, 14 * scale)
      .fill({ color: th.machineDark })
      .stroke({ width: 5 * scale, color: th.ink });
    g.rect(houseX, houseY + belt.h * 0.1, houseW, 4 * scale).fill({ color: th.machineLight, alpha: 0.7 });

    // Machine legs.
    for (const x of [belt.x + belt.w * 0.08, belt.x + belt.w * 0.84]) {
      g.rect(x, houseY + houseH - 6 * scale, 26 * scale, h * 0.76 - (houseY + houseH) + 6 * scale)
        .fill({ color: th.machineDark })
        .stroke({ width: 4 * scale, color: th.ink });
    }

    // Rivets and dials.
    if (th.props.rivets) {
      for (let x = houseX + 26 * scale; x < houseX + houseW - 10 * scale; x += 62 * scale) {
        g.circle(x, houseY + 16 * scale, 4 * scale).fill({ color: th.steel }).stroke({
          width: 2 * scale,
          color: th.ink,
        });
      }
      const dialX = belt.x + belt.w * 0.09;
      const dialY = houseY - 16 * scale;
      g.circle(dialX, dialY, 34 * scale).fill({ color: th.panel }).stroke({ width: 5 * scale, color: th.ink });
      g.circle(dialX, dialY, 3 * scale).fill({ color: th.accent });
      g.moveTo(dialX, dialY).lineTo(dialX + 18 * scale, dialY - 14 * scale).stroke({
        width: 3 * scale,
        color: th.ink,
      });
    }

    // Drive pulley.
    if (th.props.pulley) {
      const px = belt.x + belt.w * 0.055;
      const py = houseY + houseH * 0.5;
      g.circle(px, py, 40 * scale).fill({ color: th.machineLight }).stroke({ width: 5 * scale, color: th.ink });
      g.circle(px, py, 8 * scale).fill({ color: th.ink });
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI * 2 * i) / 6;
        g.moveTo(px, py)
          .lineTo(px + Math.cos(angle) * 32 * scale, py + Math.sin(angle) * 32 * scale)
          .stroke({ width: 3 * scale, color: th.ink });
      }
    }

    // Hazards.
    if (th.props.caution) {
      const stripeY = houseY + houseH - 22 * scale;
      for (let x = houseX + 8 * scale; x < houseX + houseW - 8 * scale; x += 40 * scale) {
        g.poly([
          x,
          stripeY + 12 * scale,
          x + 12 * scale,
          stripeY,
          x + 24 * scale,
          stripeY,
          x + 12 * scale,
          stripeY + 12 * scale,
        ]).fill({ color: th.warn, alpha: 0.85 });
      }
    }

    // Belt well.
    g.roundRect(belt.x, belt.y, belt.w, belt.h, 12 * scale)
      .fill({ color: th.machineDark })
      .stroke({ width: 5 * scale, color: th.ink });

    // Sign board and HUD plate.
    g.roundRect(sign.x, sign.y, sign.w, sign.h, 8 * scale)
      .fill({ color: th.signBg })
      .stroke({ width: 5 * scale, color: th.ink });
    g.rect(sign.x, sign.y + sign.h - 6 * scale, sign.w, 6 * scale).fill({ color: th.accent, alpha: 0.6 });

    g.roundRect(hud.x, hud.y, hud.w, hud.h, 14 * scale)
      .fill({ color: th.panel, alpha: 0.96 })
      .stroke({ width: 4 * scale, color: th.ink });
    g.rect(hud.x + hud.w * 0.135, hud.y + hud.h * 0.12, 3 * scale, hud.h * 0.76).fill({
      color: th.ink,
      alpha: 0.25,
    });
    g.rect(hud.x + hud.w * 0.68, hud.y + hud.h * 0.12, 3 * scale, hud.h * 0.76).fill({
      color: th.ink,
      alpha: 0.25,
    });
  }

  private drawBelt(): void {
    const g = this.beltLayer;
    const th = this.theme;
    const { belt, scale } = this.layout;
    const { config } = this.state;
    g.clear();

    g.roundRect(belt.x, belt.y + belt.h * 0.04, belt.w, belt.h * 0.9, 10 * scale)
      .fill({ color: th.belt })
      .stroke({ width: 4 * scale, color: th.ink });

    const slatGap = Math.max(18, belt.h * 0.42);
    const slatWidth = slatGap * 0.42;
    const offset = this.beltOffset % slatGap;
    let drawn = 0;
    for (let x = belt.x + offset - slatGap; x < belt.x + belt.w; x += slatGap) {
      if (drawn >= BELT_SLAT_LIMIT) break;
      const left = Math.max(belt.x + 4 * scale, x);
      const right = Math.min(belt.x + belt.w - 4 * scale, x + slatWidth);
      if (right - left < 2) continue;
      g.rect(left, belt.y + belt.h * 0.1, right - left, belt.h * 0.78).fill({
        color: th.beltSlat,
        alpha: 0.55,
      });
      drawn += 1;
    }

    // Inspection window markers follow the live rhythm window.
    const { half, gate } = windowProgress(this.state);
    const gateX = gate;
    for (const edge of [gateX - half, gateX + half]) {
      g.rect(belt.x + belt.w * edge - 1.5 * scale, belt.y + belt.h * 0.02, 3 * scale, belt.h * 0.96).fill({
        color: th.accentSoft,
        alpha: 0.5,
      });
    }

    // Gate frame.
    const gx = belt.x + belt.w * gateX;
    const postW = 12 * scale;
    for (const side of [-1, 1]) {
      g.rect(
        gx + side * belt.h * 0.5 - (side > 0 ? 0 : postW),
        belt.y - belt.h * 0.55,
        postW,
        belt.h * 1.5,
      )
        .fill({ color: th.steel })
        .stroke({ width: 4 * scale, color: th.ink });
    }
    g.rect(gx - belt.h * 0.5 - postW, belt.y - belt.h * 0.65, belt.h + postW * 2, 14 * scale)
      .fill({ color: th.machineLight })
      .stroke({ width: 4 * scale, color: th.ink });

    // Gate lamp / scanner beam.
    const inWindow = this.state.items.some((item) => Math.abs(item.progress - gateX) <= half);
    const beat = 0.5 + 0.5 * Math.sin(this.state.elapsedMs / Math.max(90, config.spawnIntervalMs / 3));
    const glow = inWindow ? 1 : 0.22 + 0.2 * beat;

    const beam = this.gateLayer;
    beam.clear();
    if (th.props.scanner) {
      beam
        .rect(gx - 3 * scale, belt.y - belt.h * 0.55, 6 * scale, belt.h * 1.45)
        .fill({ color: th.glow, alpha: 0.2 + 0.45 * glow });
      beam
        .rect(gx - 11 * scale, belt.y - belt.h * 0.55, 22 * scale, belt.h * 1.45)
        .fill({ color: th.accent, alpha: 0.1 + 0.2 * glow });
    } else if (th.props.stripLights) {
      for (let i = 0; i < 5; i += 1) {
        beam
          .rect(gx - 16 * scale + i * 8 * scale, belt.y - belt.h * 0.5, 2.5 * scale, belt.h * 1.35)
          .fill({ color: th.glow, alpha: 0.15 + 0.35 * glow });
      }
    } else {
      beam
        .poly([
          gx - belt.h * 0.52,
          belt.y - belt.h * 0.42,
          gx + belt.h * 0.52,
          belt.y - belt.h * 0.42,
          gx + belt.h * 0.24,
          belt.y + belt.h * 0.8,
          gx - belt.h * 0.24,
          belt.y + belt.h * 0.8,
        ])
        .fill({ color: th.glow, alpha: 0.1 + 0.22 * glow });
      beam
        .circle(gx, belt.y - belt.h * 0.46, belt.h * 0.1)
        .fill({ color: th.accentSoft, alpha: 0.45 + 0.5 * glow })
        .stroke({ width: 3 * scale, color: th.ink });
    }
  }

  /** A pulsing amber ring gives the player time to read the item before it reaches inspection. */
  private drawWarningCues(): void {
    const g = this.warningLayer;
    const { belt, scale, itemSize } = this.layout;
    g.clear();
    const pulse = 0.72 + 0.28 * Math.sin(this.state.elapsedMs / 85);
    for (const item of this.state.items) {
      const untilGate = timeToGateMs(this.state, item);
      if (item.judged || untilGate < 0 || untilGate > VISUAL_CUE_LEAD_MS) continue;
      const x = belt.x + belt.w * item.progress;
      const y = belt.y + belt.h * 0.5;
      g.circle(x, y, itemSize * (0.74 + pulse * 0.08)).stroke({
        width: 3 * scale,
        color: this.theme.warn,
        alpha: 0.68 + pulse * 0.28,
      });
    }
  }

  private drawButtons(): void {
    const g = this.buttonLayer;
    const th = this.theme;
    const { scale, acceptButton, rejectButton, passChute } = this.layout;
    g.clear();

    const drawBin = (rect: Rect, color: number, press: number): void => {
      const offset = press * 5 * scale;
      g.roundRect(rect.x, rect.y + offset, rect.w, rect.h, 14 * scale)
        .fill({ color, alpha: 0.94 })
        .stroke({ width: 5 * scale, color: th.ink });
      g.roundRect(rect.x, rect.y + offset, rect.w, rect.h * 0.26, 12 * scale).fill({
        color: th.ink,
        alpha: 0.22,
      });
      for (let x = rect.x + rect.w * 0.08; x < rect.x + rect.w * 0.94; x += 26 * scale) {
        g.rect(x, rect.y + offset + rect.h * 0.62, 10 * scale, rect.h * 0.2).fill({
          color: th.ink,
          alpha: 0.16,
        });
      }
    };

    drawBin(rejectButton, th.bad, this.pressed.reject);
    drawBin(acceptButton, th.good, this.pressed.accept);

    const c = passChute;
    const pressOffset = this.pressed.pass * 3 * scale;
    g.roundRect(c.x, c.y + pressOffset, c.w, c.h, 10 * scale)
      .fill({ color: th.panelDeep, alpha: 0.95 })
      .stroke({ width: 4 * scale, color: th.ink });
    for (let i = 0; i < 3; i += 1) {
      g.rect(
        c.x + c.w * 0.18 + i * c.w * 0.22,
        c.y + pressOffset + c.h * 0.6,
        c.w * 0.14,
        3 * scale,
      ).fill({ color: th.textDim, alpha: 0.7 });
    }
  }

  private makeText(
    value: string,
    size: number,
    color: number,
    options: { font?: string; weight?: 'normal' | 'bold'; letterSpacing?: number; anchor?: number } = {},
  ): Text {
    const text = new Text({
      text: value,
      style: {
        fontFamily: options.font ?? this.theme.bodyFont,
        fontSize: Math.max(8, Math.round(size)),
        fontWeight: options.weight ?? 'bold',
        fill: color,
        letterSpacing: options.letterSpacing ?? 0,
      },
    });
    text.anchor.set(options.anchor ?? 0, 0.5);
    return text;
  }

  private buildHud(): void {
    if (!this.app) return;
    const layer = this.hudLayer;
    layer.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.texts = null;
    this.gauges = null;

    const th = this.theme;
    const { hud, sign, scale, belt, acceptButton, rejectButton, passChute, fonts } = this.layout;
    const add = <T extends Text>(text: T): T => {
      layer.addChild(text);
      return text;
    };

    const signTitle = add(
      this.makeText(th.lineName, fonts.small, th.signText, {
        font: th.headingFont,
        letterSpacing: 1.5,
      }),
    );
    signTitle.position.set(sign.x + 14 * scale, sign.y + sign.h * 0.36);

    const signSub = add(
      // Full opacity, bold and a size up: the thin faded line was hard to read on the 1950s enamel.
      this.makeText(th.hint, fonts.tiny * 1.12, th.signText, {
        font: th.monoFont,
        weight: 'bold',
      }),
    );
    signSub.position.set(sign.x + 14 * scale, sign.y + sign.h * 0.74);
    const signRoom = sign.w - 28 * scale;
    if (signSub.width > signRoom) signSub.scale.set(signRoom / signSub.width);

    const scoreLabel = add(
      this.makeText('SCORE %', fonts.tiny, th.text, { letterSpacing: 2, anchor: 0 }),
    );
    scoreLabel.position.set(hud.x + hud.w * 0.02, hud.y + hud.h * 0.2);

    const scoreValue = add(
      this.makeText('0%', fonts.heading, th.text, { font: th.monoFont }),
    );
    scoreValue.position.set(hud.x + hud.w * 0.02, hud.y + hud.h * 0.68);

    const comboValue = add(
      this.makeText('COMBO ×0', fonts.small, th.text, { font: th.monoFont }),
    );
    comboValue.position.set(hud.x + hud.w * 0.155, hud.y + hud.h * 0.32);

    const bestValue = add(
      this.makeText('BEST ×0', fonts.tiny, th.text, { font: th.monoFont }),
    );
    bestValue.position.set(hud.x + hud.w * 0.155, hud.y + hud.h * 0.66);

    const timerValue = add(
      this.makeText(this.remainingLabel(), fonts.heading, th.text, {
        font: th.monoFont,
        anchor: 0.5,
      }),
    );
    timerValue.position.set(hud.x + hud.w * 0.5, hud.y + hud.h * 0.32);

    const energyLabel = add(
      this.makeText('ENERGY', fonts.tiny, th.text, { letterSpacing: 1.5 }),
    );
    const focusLabel = add(
      this.makeText('FOCUS', fonts.tiny, th.text, { letterSpacing: 1.5 }),
    );

    // Key for the three-letter crate codes, on its own dark plate under the line sign.
    const keyText = this.makeText(codeKey(th), fonts.tiny * 1.05, th.signText, {
      font: th.monoFont,
      weight: 'bold',
      anchor: 0.5,
    });
    const keyPad = 9 * scale;
    const keyW = Math.min(this.layout.width * 0.92, Math.max(keyText.text.length * fonts.tiny * 0.58, keyText.width) + keyPad * 2);
    const keyH = Math.max(24, fonts.tiny * 2.2);
    keyText.position.set(Math.max(sign.x + sign.w / 2, sign.x + keyW / 2), sign.y + sign.h + keyH * 0.75);
    if (keyText.width > keyW - keyPad * 2) keyText.scale.set((keyW - keyPad * 2) / keyText.width);
    const keyPlate = new Graphics();
    keyPlate
      .roundRect(keyText.x - keyW / 2, keyText.y - keyH / 2, keyW, keyH, 6 * scale)
      .fill({ color: th.signBg, alpha: 1 })
      .stroke({ width: 2 * scale, color: th.ink });
    layer.addChild(keyPlate, keyText);

    this.gaugeRects = {
      energy: {
        x: hud.x + hud.w * 0.72,
        y: hud.y + hud.h * 0.4,
        w: hud.w * 0.24,
        h: Math.max(6, hud.h * 0.12),
      },
      focus: {
        x: hud.x + hud.w * 0.72,
        y: hud.y + hud.h * 0.76,
        w: hud.w * 0.24,
        h: Math.max(6, hud.h * 0.12),
      },
    };
    energyLabel.position.set(this.gaugeRects.energy.x, this.gaugeRects.energy.y - 12 * scale);
    focusLabel.position.set(this.gaugeRects.focus.x, this.gaugeRects.focus.y - 12 * scale);

    const acceptLabel = add(
      this.makeText('ACCEPT  →', fonts.body, th.ink, {
        font: th.headingFont,
        anchor: 0.5,
        letterSpacing: 1,
      }),
    );
    acceptLabel.position.set(acceptButton.x + acceptButton.w / 2, acceptButton.y + acceptButton.h * 0.66);

    const rejectLabel = add(
      this.makeText('←  REJECT', fonts.body, th.ink, {
        font: th.headingFont,
        anchor: 0.5,
        letterSpacing: 1,
      }),
    );
    rejectLabel.position.set(rejectButton.x + rejectButton.w / 2, rejectButton.y + rejectButton.h * 0.66);

    const passLabel = add(
      this.makeText('PASS', fonts.small, th.text, { anchor: 0.5 }),
    );
    passLabel.position.set(passChute.x + passChute.w / 2, passChute.y + passChute.h * 0.36);

    // The control legend sits on its own dark plate so it stays legible on cream enamel too.
    const hint = this.makeText(
      '← REJECT · → ACCEPT · X PASS',
      fonts.tiny * 1.15,
      th.signText,
      { font: th.monoFont, weight: 'bold', anchor: 0.5 },
    );
    hint.position.set(belt.x + belt.w / 2, this.layout.height * 0.755);

    const legendPad = 10 * scale;
    // Monospace: estimate from the string, then prefer the measured width when it is available.
    const estimatedWidth = hint.text.length * fonts.tiny * 0.62 + legendPad * 2;
    const legendWidth = Math.min(
      this.layout.width * 0.92,
      Math.max(estimatedWidth, hint.width + legendPad * 2),
    );
    const legendHeight = Math.max(22, fonts.tiny * 2.3);
    const legendPlate = new Graphics();
    legendPlate
      .roundRect(
        hint.x - legendWidth / 2,
        hint.y - legendHeight / 2,
        legendWidth,
        legendHeight,
        6 * scale,
      )
      .fill({ color: th.signBg, alpha: 1 })
      .stroke({ width: 2 * scale, color: th.ink });
    layer.addChild(legendPlate, hint);

    const status = add(
      this.makeText('', fonts.heading, th.text, {
        font: th.headingFont,
        anchor: 0.5,
        letterSpacing: 2,
      }),
    );
    status.position.set(belt.x + belt.w * 0.5, belt.y - belt.h * 1.05);
    status.alpha = 0;

    this.gauges = new Graphics();
    layer.addChild(this.gauges);

    this.texts = {
      scoreLabel,
      scoreValue,
      comboValue,
      bestValue,
      timerValue,
      hint,
      status,
      acceptLabel,
      rejectLabel,
      passLabel,
      energyLabel,
      focusLabel,
    };
  }

  private remainingLabel(): string {
    const { config } = this.state;
    const remainingMs = Math.max(0, config.sessionSeconds * 1000 - this.state.elapsedMs);
    const totalSeconds = Math.ceil(remainingMs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  private crateView(itemId: number, kind: ItemKind | null, size: number): Container {
    const th = this.theme;
    const container = new Container();
    const g = new Graphics();
    const base = th.crateColors[itemId % th.crateColors.length] ?? th.machineLight;
    const stroke = Math.max(2, size * 0.055);

    // The defect tag lives in the top-right corner, so on a faulty unit the code plate shifts left
    // and ends a clear gap before the tag (plate right edge 0.14, tag left edge 0.24 of the crate).
    const labelWidth = kind === 'faulty' ? size * 0.56 : size * 0.68;
    const labelCentre = kind === 'faulty' ? -size * 0.14 : 0;

    g.roundRect(-size / 2, -size / 2, size, size, size * 0.14)
      .fill({ color: kind === 'faulty' ? th.bad : base })
      .stroke({ width: stroke, color: th.ink });
    g.rect(-size * 0.46, -size * 0.02, size * 0.92, size * 0.03).fill({
      color: th.ink,
      alpha: 0.35,
    });
    g.roundRect(labelCentre - labelWidth / 2, -size * 0.36, labelWidth, size * 0.28, size * 0.06)
      .fill({ color: th.panel })
      .stroke({ width: Math.max(1, stroke * 0.5), color: th.ink });

    if (kind === 'faulty') {
      g.moveTo(-size * 0.26, size * 0.02)
        .lineTo(-size * 0.08, size * 0.2)
        .lineTo(size * 0.04, size * 0.08)
        .lineTo(size * 0.22, size * 0.22)
        .stroke({ width: Math.max(2, size * 0.05), color: 0xffffff });
      g.poly([size * 0.22, -size * 0.56, size * 0.56, -size * 0.22, size * 0.22, -size * 0.06])
        .fill({ color: th.warn })
        .stroke({ width: Math.max(1, stroke * 0.6), color: th.ink });
      const faultBand = new Text({
        text: 'FAULTY',
        style: {
          fontFamily: th.headingFont,
          fontSize: Math.max(9, Math.round(size * 0.17)),
          fontWeight: 'bold',
          fill: 0xffffff,
        },
      });
      faultBand.anchor.set(0.5);
      faultBand.position.set(0, size * 0.36);
      if (faultBand.width > size * 0.86) faultBand.scale.set((size * 0.86) / faultBand.width);
      container.addChild(faultBand);
    } else {
      g.circle(size * 0.24, size * 0.26, size * 0.08)
        .fill({ color: th.good, alpha: 0.95 })
        .stroke({ width: Math.max(1, stroke * 0.4), color: th.ink });
    }

    container.addChild(g);

    if (kind !== null) {
      const code = (th.productNames[itemId % th.productNames.length] ?? 'UNIT').slice(0, 3);
      const label = new Text({
        text: code,
        style: {
          fontFamily: th.monoFont,
          fontSize: Math.max(7, Math.round(size * 0.19)),
          fontWeight: 'bold',
          fill: th.ink,
        },
      });
      label.anchor.set(0.5);
      // Never let the code spill past its plate (wide fallback monospace fonts on Windows).
      const room = labelWidth - size * 0.1;
      if (label.width > room) label.scale.set(room / label.width);
      label.position.set(labelCentre, -size * 0.22);
      container.addChild(label);
    }

    if (kind === 'faulty') {
      const bang = new Text({
        text: '!',
        style: {
          fontFamily: th.headingFont,
          fontSize: Math.max(7, Math.round(size * 0.2)),
          fontWeight: 'bold',
          fill: 0xffffff,
        },
      });
      bang.anchor.set(0.5);
      bang.position.set(size * 0.36, -size * 0.3);
      container.addChild(bang);
    }

    return container;
  }

  private render(dt: number): void {
    if (!this.app || this.destroyed) return;
    const { belt, scale } = this.layout;
    const { config } = this.state;

    const beltSpeed = belt.w / (config.traverseMs / 1000);
    const slatGap = Math.max(18, belt.h * 0.42);
    this.beltOffset = (this.beltOffset + (beltSpeed * dt) / 1000) % slatGap;

    this.drawBelt();
    this.drawButtons();

    // Items.
    const live = new Set<number>();
    for (const item of this.state.items) {
      live.add(item.id);
      let view = this.itemViews.get(item.id);
      if (!view) {
        view = this.crateView(item.id, item.kind, this.layout.itemSize);
        this.itemLayer.addChild(view);
        this.itemViews.set(item.id, view);
      }
      view.x = belt.x + belt.w * item.progress;
      view.y = belt.y + belt.h * 0.5;
      view.rotation = Math.sin((this.state.elapsedMs + item.id * 137) / 260) * 0.012;
    }
    this.drawWarningCues();
    for (const [id, view] of this.itemViews) {
      if (live.has(id)) continue;
      view.destroy({ children: true });
      this.itemViews.delete(id);
    }

    // Button press decay.
    for (const key of ['accept', 'reject', 'pass'] as const) {
      this.pressed[key] = Math.max(0, this.pressed[key] - dt / 180);
    }

    // Flyers.
    for (let i = this.flyers.length - 1; i >= 0; i -= 1) {
      const flyer = this.flyers[i];
      if (!flyer) continue;
      flyer.t += dt / 300;
      const t = Math.min(1, flyer.t);
      const ease = t * t;
      flyer.view.x = flyer.fromX + (flyer.toX - flyer.fromX) * ease;
      flyer.view.y = flyer.fromY + (flyer.toY - flyer.fromY) * ease - Math.sin(t * Math.PI) * 40 * scale;
      flyer.view.alpha = 1 - t * 0.85;
      flyer.view.scale.set(1 - 0.35 * t);
      flyer.view.rotation += dt / 900;
      if (t >= 1) {
        flyer.view.destroy({ children: true });
        this.flyers.splice(i, 1);
      }
    }

    for (let i = this.bursts.length - 1; i >= 0; i -= 1) {
      const burst = this.bursts[i];
      if (!burst) continue;
      burst.life -= dt / 420;
      burst.view.alpha = Math.max(0, burst.life);
      const size = 1 + (1 - burst.life) * 0.6;
      burst.view.scale.set(size);
      if (burst.life <= 0) {
        burst.view.destroy();
        this.bursts.splice(i, 1);
      }
    }

    // Popups.
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const popup = this.popups[i];
      if (!popup) continue;
      popup.life -= dt / 700;
      popup.view.alpha = Math.max(0, popup.life);
      popup.view.y -= dt * 0.035;
      if (popup.life <= 0) {
        popup.view.destroy();
        this.popups.splice(i, 1);
      }
    }

    this.updateHud();
  }

  private updateHud(): void {
    const texts = this.texts;
    if (!texts) return;

    texts.scoreValue.text = formatScore(computeScore(summarize(this.state)));
    texts.timerValue.text = this.remainingLabel();
    texts.comboValue.text = `COMBO ×${this.state.combo}`;
    texts.bestValue.text = `BEST ×${this.state.bestCombo}`;

    const gauges = this.gauges;
    if (!gauges) return;
    gauges.clear();

    const { config } = this.state;
    const remaining = Math.max(
      0,
      (config.sessionSeconds * 1000 - this.state.elapsedMs) / (config.sessionSeconds * 1000),
    );
    const bar = this.layout.timerBar;
    gauges
      .roundRect(bar.x, bar.y, bar.w, bar.h, bar.h / 2)
      .fill({ color: this.theme.bgDeep })
      .stroke({ width: 2 * this.layout.scale, color: this.theme.ink });
    const urgent = remaining < 0.2 ? this.theme.bad : this.theme.accent;
    if (remaining > 0) {
      gauges
        .roundRect(bar.x + 2, bar.y + 2, Math.max(2, (bar.w - 4) * remaining), bar.h - 4, (bar.h - 4) / 2)
        .fill({ color: urgent });
    }

    this.drawGauge(gauges, this.gaugeRects.energy, this.state.energy, this.theme.accentSoft);
    this.drawGauge(gauges, this.gaugeRects.focus, this.state.composure, this.theme.glass);
  }

  private drawGauge(g: Graphics, rect: Rect, value: number, color: number): void {
    g.roundRect(rect.x, rect.y, rect.w, rect.h, rect.h / 2)
      .fill({ color: this.theme.bgDeep })
      .stroke({ width: 2 * this.layout.scale, color: this.theme.ink });
    const filled = Math.max(0, Math.min(1, value));
    if (filled > 0.01) {
      g.roundRect(rect.x + 1.5, rect.y + 1.5, (rect.w - 3) * filled, rect.h - 3, (rect.h - 3) / 2).fill({
        color,
      });
    }
  }

  private spawnFlyer(kind: ItemKind | null, x: number, y: number, target: { x: number; y: number }): void {
    const view = this.crateView(0, kind, this.layout.itemSize * 0.55);
    view.position.set(x, y);
    this.fxLayer.addChild(view);
    this.flyers.push({ view, fromX: x, fromY: y, toX: target.x, toY: target.y, t: 0 });
  }

  private spawnBurst(x: number, y: number, color: number): void {
    const view = new Graphics();
    const radius = Math.max(9, this.layout.itemSize * 0.42);
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * Math.PI * 2;
      const inner = radius * 0.38;
      const outer = radius * (0.82 + (i % 2) * 0.22);
      view.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner)
        .lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer)
        .stroke({ width: Math.max(2, this.layout.scale * 3), color });
    }
    view.position.set(x, y);
    this.fxLayer.addChild(view);
    this.bursts.push({ view, life: 1 });
    if (this.bursts.length > 10) {
      const old = this.bursts.shift();
      old?.view.destroy();
    }
  }

  private spawnPopup(judgement: Judgement): void {
    const good = judgement.kind === 'perfect' || judgement.kind === 'good';
    const color = good ? this.theme.good : judgement.kind === 'deferred' ? this.theme.textDim : this.theme.bad;
    const text = this.makeText(JUDGEMENT_COPY[judgement.kind], this.layout.fonts.small, color, {
      font: this.theme.headingFont,
      anchor: 0.5,
      letterSpacing: 1,
    });
    // Never let a long word start off the edge of the screen.
    const half = Math.max(text.width, text.text.length * this.layout.fonts.small * 0.7) / 2;
    text.position.set(
      Math.min(this.layout.width - half - 8, Math.max(half + 8, this.layout.belt.x + this.layout.belt.w * judgement.progress)),
      this.layout.belt.y - this.layout.belt.h * 0.35,
    );
    this.fxLayer.addChild(text);
    this.popups.push({ view: text, life: 1 });
  }

  /* ---------------------------------------------------------------- overlays */

  private refreshOverlay(): void {
    if (!this.app) return;
    const key = this.finished ? `result:${this.finalScore}` : this.paused ? 'paused' : 'none';
    if (key === this.overlayKey) return;
    this.overlayKey = key;

    const layer = this.overlayLayer;
    layer.removeChildren().forEach((child) => child.destroy({ children: true }));
    if (key === 'none') return;

    const th = this.theme;
    const { width: w, height: h, scale, fonts } = this.layout;
    const dim = new Graphics();
    dim.rect(0, 0, w, h).fill({ color: th.bgDeep, alpha: 0.66 });
    layer.addChild(dim);

    const panelW = Math.min(w * 0.62, 980 * Math.max(1, scale));
    const panelH = Math.min(h * 0.56, 440 * Math.max(1, scale));
    const px = w / 2 - panelW / 2;
    const py = h / 2 - panelH / 2;

    const panel = new Graphics();
    panel
      .roundRect(px, py, panelW, panelH, 18 * scale)
      .fill({ color: th.panel })
      .stroke({ width: 8 * scale, color: th.ink });
    panel.rect(px, py + panelH - 14 * scale, panelW, 14 * scale).fill({ color: th.accent, alpha: 0.7 });
    layer.addChild(panel);

    const heading = this.makeText(this.finished ? 'SHIFT OVER' : 'PAUSED', fonts.heading, th.text, {
      font: th.headingFont,
      anchor: 0.5,
      letterSpacing: 3,
    });
    heading.position.set(w / 2, py + panelH * 0.18);
    layer.addChild(heading);

    if (this.finished) {
      const score = this.makeText(formatScore(this.finalScore), fonts.huge, th.accentSoft, {
        font: th.monoFont,
        anchor: 0.5,
      });
      score.position.set(w / 2, py + panelH * 0.42);
      layer.addChild(score);

      const result = this.state.stats;
      const rows = [
        `Units sorted: ${result.perfect + result.good + result.wrong + result.deferred}     Mistakes: ${result.wrong + result.escaped}`,
        `Misfires: ${result.misfires}     Best run: ×${this.state.bestCombo}`,
      ];
      rows.forEach((row, i) => {
        const detail = this.makeText(row, fonts.small, th.text, {
          font: th.monoFont,
          anchor: 0.5,
          weight: 'bold',
        });
        detail.position.set(w / 2, py + panelH * (0.6 + i * 0.12));
        layer.addChild(detail);
      });

      const sub = this.makeText('Handing back to the floor…', fonts.small, th.text, {
        font: th.bodyFont,
        anchor: 0.5,
        weight: 'normal',
      });
      sub.position.set(w / 2, py + panelH * 0.86);
      layer.addChild(sub);
    } else {
      const sub = this.makeText('BACK / ESC / START resumes the line', fonts.body, th.text, {
        font: th.monoFont,
        anchor: 0.5,
        weight: 'normal',
      });
      sub.position.set(w / 2, py + panelH * 0.55);
      layer.addChild(sub);
    }
  }

  private showFailure(): void {
    if (this.destroyed) return;
    const message = document.createElement('div');
    message.textContent =
      'Factory Conveyor: neither WebGL (PixiJS) nor Canvas 2D could start on this display.';
    message.style.color = '#e6eef5';
    message.style.background = '#2b3138';
    message.style.padding = '24px';
    message.style.fontFamily = 'Arial, sans-serif';
    this.host.appendChild(message);
  }
}
