/**
 * Kit camera — follow with look-ahead, zoom, deterministic shake, slow motion and freeze frames.
 *
 * The camera is also a `LoopTimeSource`: give it to the kit loop and `slowMo()` / `freeze()` scale
 * or stop simulation time. Shake is turned off when the system asks for reduced motion. Nothing
 * here is random: shake comes from sine waves over elapsed time.
 */

export interface CameraOptions {
  x?: number;
  y?: number;
  zoom?: number;
  width?: number;
  height?: number;
  lookAheadSec?: number;
  smoothPerSec?: number;
  maxShake?: number;
  reducedMotion?: boolean;
}

export interface FollowOptions {
  /** Horizontal and vertical velocity of the target in world units per second. */
  vx?: number;
  vy?: number;
  /** Jump straight to the target instead of easing. */
  immediate?: boolean;
  /** Override the look-ahead time in seconds. */
  lookAheadSec?: number;
  /** Override reduced motion for this call. */
  reducedMotion?: boolean;
}

export function prefersReducedMotion(): boolean {
  try {
    if (typeof globalThis.matchMedia === 'function') {
      return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
    }
  } catch {
    // matchMedia may be missing or throw in a test stub
  }
  return false;
}

const MAX_FREEZE_MS = 600;
const MAX_SLOW_SEC = 3;

export class Camera {
  x: number;
  y: number;
  width: number;
  height: number;

  /** Current zoom and the zoom the camera eases towards. */
  zoom: number;
  targetZoom: number;
  minZoom: number;
  maxZoom: number;

  /** Look-ahead time in seconds: the view leads a moving target by velocity × this. */
  lookAheadSec: number;
  /** Follow smoothing rate; larger is snappier. */
  smoothPerSec: number;

  reducedMotion: boolean;

  private shakeAmp = 0;
  private shakeRemainingMs = 0;
  private shakeDurationMs = 0;
  private shakeClockMs = 0;
  private readonly maxShake: number;

  private slowScale = 1;
  private slowRemainingSec = 0;
  private slowDurationSec = 0;

  private freezeRemainingMs = 0;

  constructor(options: CameraOptions = {}) {
    this.width = options.width ?? 1280;
    this.height = options.height ?? 720;
    this.x = options.x ?? this.width / 2;
    this.y = options.y ?? this.height / 2;
    this.zoom = options.zoom ?? 1;
    this.targetZoom = this.zoom;
    this.minZoom = 0.25;
    this.maxZoom = 4;
    this.lookAheadSec = options.lookAheadSec ?? 0.18;
    this.smoothPerSec = options.smoothPerSec ?? 8;
    this.maxShake = options.maxShake ?? 40;
    this.reducedMotion = options.reducedMotion ?? false;
  }

  /** Match the CSS viewport size; keeps the camera centred when it has not been moved. */
  resize(width: number, height: number): void {
    const w = Number.isFinite(width) && width > 0 ? width : this.width;
    const h = Number.isFinite(height) && height > 0 ? height : this.height;
    if (this.width === w && this.height === h) return;
    const wasCentred = Math.abs(this.x - this.width / 2) < 0.01 && Math.abs(this.y - this.height / 2) < 0.01;
    this.width = w;
    this.height = h;
    if (wasCentred) {
      this.x = w / 2;
      this.y = h / 2;
    }
  }

  /** Place the camera immediately. */
  snap(x: number, y: number, zoom?: number): void {
    this.x = x;
    this.y = y;
    if (zoom !== undefined && Number.isFinite(zoom)) {
      this.zoom = this.clampZoom(zoom);
      this.targetZoom = this.zoom;
    }
  }

  setZoom(zoom: number, immediate = false): void {
    const z = this.clampZoom(zoom);
    this.targetZoom = z;
    if (immediate) this.zoom = z;
  }

  private clampZoom(zoom: number): number {
    return Math.max(this.minZoom, Math.min(this.maxZoom, Number.isFinite(zoom) ? zoom : 1));
  }

  /**
   * Ease towards a target, leading it by its velocity. Call once per simulation step with the
   * fixed dt. `immediate` snaps on the first frame or after a teleport.
   */
  follow(targetX: number, targetY: number, dtSec: number, options: FollowOptions = {}): void {
    const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    const lead = Math.max(0, options.lookAheadSec ?? this.lookAheadSec);
    const desiredX = targetX + (options.vx ?? 0) * lead;
    const desiredY = targetY + (options.vy ?? 0) * lead;
    const zoomRate = 1 - Math.exp(-6 * dt);
    this.zoom += (this.targetZoom - this.zoom) * zoomRate;

    if (options.immediate || dt === 0) {
      this.x = desiredX;
      this.y = desiredY;
      return;
    }
    const k = 1 - Math.exp(-Math.max(0.001, this.smoothPerSec) * dt);
    this.x += (desiredX - this.x) * k;
    this.y += (desiredY - this.y) * k;
  }

  /** Start a shake for the given amplitude in world units; weaker requests do not cut a strong shake. */
  shake(amplitude: number, durationMs = 180, reducedMotion = this.reducedMotion || prefersReducedMotion()): void {
    if (reducedMotion || !Number.isFinite(amplitude) || amplitude <= 0) return;
    const amp = Math.min(this.maxShake, amplitude);
    const dur = Math.max(1, Math.min(1200, Number.isFinite(durationMs) ? durationMs : 180));
    if (this.shakeRemainingMs <= 0 || amp >= this.shakeAmp) {
      this.shakeAmp = amp;
      this.shakeDurationMs = dur;
      this.shakeRemainingMs = dur;
      if (this.shakeRemainingMs <= 0) this.shakeClockMs = 0;
    }
  }

  /** Slow simulation time to `scale` (e.g. 0.35) for the next `durationSec` of simulation time. */
  slowMo(scale: number, durationSec: number): void {
    if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(durationSec) || durationSec <= 0) return;
    this.slowScale = Math.min(1, Math.max(0.05, scale));
    this.slowDurationSec = Math.min(MAX_SLOW_SEC, durationSec);
    this.slowRemainingSec = this.slowDurationSec;
  }

  /** Stop any slow motion immediately. */
  clearSlowMo(): void {
    this.slowRemainingSec = 0;
    this.slowScale = 1;
  }

  /** Freeze simulation time for `ms` real milliseconds (60–90 ms for a hit). Additive, capped. */
  freeze(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.freezeRemainingMs = Math.min(MAX_FREEZE_MS, this.freezeRemainingMs + ms);
  }

  /** `LoopTimeSource`: the current simulation speed. */
  get timeScale(): number {
    return this.slowRemainingSec > 0 ? this.slowScale : 1;
  }

  /** `LoopTimeSource`: eat un-simulated freeze time from a real-time slice. */
  consumeFreeze(realMs: number): number {
    if (this.freezeRemainingMs <= 0) return realMs;
    const used = Math.min(realMs, this.freezeRemainingMs);
    this.freezeRemainingMs -= used;
    if (this.freezeRemainingMs < 1e-6) this.freezeRemainingMs = 0;
    return realMs - used;
  }

  get frozenMs(): number {
    return this.freezeRemainingMs;
  }

  get slowedSec(): number {
    return this.slowRemainingSec;
  }

  /** Advance shake and slow-motion timers; call once per simulation step. */
  update(dtSec: number): void {
    const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    const dtMs = dt * 1000;
    if (this.shakeRemainingMs > 0) {
      this.shakeClockMs += dtMs;
      this.shakeRemainingMs = Math.max(0, this.shakeRemainingMs - dtMs);
      if (this.shakeRemainingMs <= 0) this.shakeAmp = 0;
    }
    if (this.slowRemainingSec > 0) {
      this.slowRemainingSec = Math.max(0, this.slowRemainingSec - dt);
      if (this.slowRemainingSec <= 0) this.slowScale = 1;
    }
  }

  /** Current shake offset in world units; zero when no shake or reduced motion is on. */
  shakeOffset(reducedMotion = this.reducedMotion || prefersReducedMotion()): { x: number; y: number } {
    if (reducedMotion || this.shakeRemainingMs <= 0 || this.shakeAmp <= 0) return { x: 0, y: 0 };
    const decay = Math.max(0.15, this.shakeDurationMs > 0 ? this.shakeRemainingMs / this.shakeDurationMs : 0);
    const amp = this.shakeAmp * decay;
    const t = this.shakeClockMs;
    return {
      x: Math.sin(t * 0.11) * amp,
      y: Math.cos(t * 0.147) * amp * 0.65,
    };
  }

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: (wx - this.x) * this.zoom + this.width / 2,
      y: (wy - this.y) * this.zoom + this.height / 2,
    };
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const z = this.zoom || 1;
    return {
      x: (sx - this.width / 2) / z + this.x,
      y: (sy - this.height / 2) / z + this.y,
    };
  }

  /** Apply the camera transform to a 2D context (view refresh in CSS pixels). */
  applyTransform(ctx: CanvasRenderingContext2D, reducedMotion = this.reducedMotion || prefersReducedMotion()): void {
    const offset = this.shakeOffset(reducedMotion);
    const z = this.zoom || 1;
    ctx.translate(this.width / 2 + offset.x * z, this.height / 2 + offset.y * z);
    ctx.scale(z, z);
    ctx.translate(-this.x, -this.y);
  }
}
