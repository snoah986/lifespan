/**
 * Kit loop — fixed-step simulation with smooth drawing, pause, resize and DPR scaling.
 *
 * The simulation always advances in equal steps (default 1/120 s) so the same seed and the same
 * inputs give the same result. `advance(ms)` drives the loop headlessly (tests); `start()` uses
 * `requestAnimationFrame` when it exists and does nothing in a headless environment.
 */

export const FIXED_STEP_SEC = 1 / 120;
export const FIXED_STEP_MS = 1000 / 120;

/** Clamp a number to [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

/** Clamp a number to [0, 1]; non-finite input becomes 0. */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

/** Linear interpolation clamped to 0..1. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Optional time source (for example the kit camera) that can slow time or freeze frames. */
export interface LoopTimeSource {
  /** Current simulation speed multiplier; 1 is normal. */
  readonly timeScale: number;
  /** Consume a slice of real time as freeze frames; returns the real time left over. */
  consumeFreeze(realMs: number): number;
}

export interface LoopOptions {
  /** Fixed step in seconds; default 1/120. */
  readonly stepSec?: number;
  /** Largest real-time slice processed in one frame() call, in seconds; default 0.1 (100 ms). */
  readonly maxFrameSec?: number;
  /** Called once per fixed simulation step with the fixed dt in seconds. */
  readonly onStep: (dtSec: number) => void;
  /** Called after stepping, with the interpolation alpha (0..1) and the simulated frame dt in seconds. */
  readonly onDraw: (alpha: number, frameDtSec: number) => void;
  /** Called when pause starts or stops. */
  readonly onPauseChange?: (paused: boolean) => void;
  /** Optional slow-motion / freeze source. */
  time?: LoopTimeSource;
}

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
  return 0;
}

function rafExists(): boolean {
  return typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function';
}

export class FixedLoop {
  readonly stepSec: number;
  readonly stepMs: number;
  private readonly maxFrameMs: number;
  private options: LoopOptions;
  private timeSource: LoopTimeSource | undefined;

  /** Simulated time in milliseconds (excludes time spent paused or in freeze frames). */
  elapsedMs = 0;
  /** Real-time remainder inside the current fixed step, in milliseconds. */
  accumulatorMs = 0;
  stepCount = 0;
  frameCount = 0;
  paused = false;
  running = false;

  private lastFrameMs = 0;
  private rafId = 0;
  private destroyed = false;

  constructor(options: LoopOptions) {
    const stepSec = options.stepSec !== undefined && Number.isFinite(options.stepSec) && options.stepSec > 0 ? options.stepSec : FIXED_STEP_SEC;
    this.stepSec = stepSec;
    this.stepMs = stepSec * 1000;
    const maxFrameSec = options.maxFrameSec !== undefined && Number.isFinite(options.maxFrameSec) && options.maxFrameSec > 0 ? options.maxFrameSec : 0.1;
    this.maxFrameMs = maxFrameSec * 1000;
    this.options = options;
    this.timeSource = options.time;
  }

  /** Replace the time source (e.g. attach a camera after construction). */
  setTimeSource(time: LoopTimeSource | undefined): void {
    this.timeSource = time;
  }

  /** Change callbacks (the shell keeps the same loop across resizes). */
  setOptions(options: Partial<LoopOptions>): void {
    this.options = { ...this.options, ...options };
    if ('time' in options) this.timeSource = options.time;
  }

  /**
   * Advance by a slice of real time in milliseconds. Runs as many fixed steps as fit, then draws
   * once with the fractional remainder. Returns the number of fixed steps run.
   */
  advance(realMs: number): number {
    if (this.destroyed || this.paused || !Number.isFinite(realMs) || realMs <= 0) return 0;

    let ms = realMs;
    if (this.timeSource) {
      ms = this.timeSource.consumeFreeze(realMs);
      if (ms <= 0) {
        this.frameCount += 1;
        this.options.onDraw(this.accumulatorMs / this.stepMs, 0);
        return 0;
      }
      const scale = this.timeSource.timeScale;
      ms *= Number.isFinite(scale) && scale >= 0 ? scale : 1;
      if (ms <= 0) {
        this.frameCount += 1;
        this.options.onDraw(this.accumulatorMs / this.stepMs, 0);
        return 0;
      }
    }

    this.accumulatorMs += ms;
    let steps = 0;
    // Safety cap: never spiral if a caller passes a huge slice.
    const cap = 4800;
    while (this.accumulatorMs >= this.stepMs - 1e-7 && steps < cap) {
      this.accumulatorMs -= this.stepMs;
      if (this.accumulatorMs < 0) this.accumulatorMs = 0;
      this.elapsedMs += this.stepMs;
      this.stepCount += 1;
      steps += 1;
      this.options.onStep(this.stepSec);
    }
    if (steps >= cap) this.accumulatorMs = 0;
    const alpha = Math.max(0, Math.min(1, this.accumulatorMs / this.stepMs));
    this.frameCount += 1;
    this.destroyed = false;
    this.options.onDraw(alpha, ms / 1000);
    return steps;
  }

  /** Real-time frame callback: clamps the slice, then advances. Does nothing while paused or stopped. */
  frame(timestampMs: number): void {
    if (this.destroyed || !this.running) return;
    const now = Number.isFinite(timestampMs) ? timestampMs : nowMs();
    const dt = Math.max(0, Math.min(this.maxFrameMs, now - this.lastFrameMs));
    this.lastFrameMs = now;
    if (this.paused) {
      // Still draw while paused so overlays (PAUSED, menus) appear; simulation does not move.
      this.frameCount += 1;
      this.options.onDraw(Math.max(0, Math.min(1, this.accumulatorMs / this.stepMs)), 0);
      return;
    }
    this.advance(dt);
  }

  /** Start the real-time animation loop. In a headless environment this is a safe no-op. */
  start(): void {
    if (this.destroyed || this.running) return;
    this.running = true;
    this.lastFrameMs = nowMs();
    if (!rafExists()) return;
    const tick = (timestamp: number): void => {
      if (!this.running || this.destroyed) return;
      this.frame(timestamp);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /** Stop the animation loop. Time can still be advanced manually afterwards. */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (rafExists() && this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  setPaused(paused: boolean): void {
    const next = Boolean(paused);
    if (this.paused === next) return;
    this.paused = next;
    this.lastFrameMs = nowMs();
    this.options.onPauseChange?.(next);
  }

  togglePaused(): boolean {
    this.setPaused(!this.paused);
    return this.paused;
  }

  /** Clear the accumulator and timers (not the elapsed count unless resetElapsed is true). */
  reset(resetElapsed = true): void {
    this.accumulatorMs = 0;
    if (resetElapsed) {
      this.elapsedMs = 0;
      this.stepCount = 0;
      this.frameCount = 0;
    }
    this.lastFrameMs = nowMs();
  }

  destroy(): void {
    this.stop();
    this.destroyed = true;
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }
}

/** Convenience constructor for tests: a loop that never touches requestAnimationFrame. */
export function createHeadlessLoop(options: LoopOptions): FixedLoop {
  return new FixedLoop(options);
}

/* ------------------------------------------------------------------ canvas sizing */

export interface CanvasSize {
  readonly cssWidth: number;
  readonly cssHeight: number;
  /** Backing-store scale factor actually applied. */
  readonly dpr: number;
  /** Backing-store size in pixels. */
  readonly pixelWidth: number;
  readonly pixelHeight: number;
}

/** Device-pixel ratio cap: sharp on high-density and 4K screens without wasting fill rate. */
export function pixelRatio(raw?: number): number {
  const dpr = raw !== undefined && Number.isFinite(raw) && raw > 0 ? raw : typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.max(1, Math.min(2, dpr));
}

/**
 * Size a canvas for a CSS box, respecting the device-pixel ratio. Returns the applied values so
 * the caller can set the 2D transform; never throws if the canvas is a test stub.
 */
export function fitCanvas(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number, dpr?: number): CanvasSize {
  const width = Math.max(1, Math.round(Number.isFinite(cssWidth) ? cssWidth : 1280));
  const height = Math.max(1, Math.round(Number.isFinite(cssHeight) ? cssHeight : 720));
  const ratio = pixelRatio(dpr);
  const pixelWidth = Math.max(1, Math.round(width * ratio));
  const pixelHeight = Math.max(1, Math.round(height * ratio));
  try {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    if (canvas.style) {
      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
    }
  } catch {
    // test stubs may not allow assignment
  }
  return { cssWidth: width, cssHeight: height, dpr: ratio, pixelWidth, pixelHeight };
}

/** Clear a canvas transform to the DPR scale, then clear the viewport. */
export function resetContext(ctx: CanvasRenderingContext2D, size: CanvasSize, clear = true): void {
  if (typeof ctx.setTransform === 'function') ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
  if (clear && typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, size.cssWidth, size.cssHeight);
}

/** Measure a host element in CSS pixels with sensible fallbacks for headless hosts. */
export function measureHost(host: HTMLElement | { clientWidth?: number; clientHeight?: number; getBoundingClientRect?: () => { width: number; height: number } }): Size {
  let width = 0;
  let height = 0;
  try {
    if (typeof host.getBoundingClientRect === 'function') {
      const rect = host.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
    }
    if (!width) width = Number(host.clientWidth) || 0;
    if (!height) height = Number(host.clientHeight) || 0;
  } catch {
    width = 0;
    height = 0;
  }
  return {
    width: Math.max(360, Math.round(width) || 1280),
    height: Math.max(260, Math.round(height) || 720),
  };
}
