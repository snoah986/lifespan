/**
 * Kit effects — pooled, deterministic particles: dust, sparks, sweat, confetti, rain, speed lines,
 * pop-up words, trails, rings and smoke. Fixed pool size; emissions beyond the pool are counted and
 * dropped rather than growing memory. No Math.random: every particle comes from the seeded LCG.
 */

export type FxKind = 'dust' | 'spark' | 'sweat' | 'confetti' | 'rain' | 'speed' | 'popup' | 'trail' | 'ring' | 'smoke';

export interface FxBounds {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface FxEmitOptions {
  /** Number of particles (default depends on kind). */
  readonly count?: number;
  readonly x?: number;
  readonly y?: number;
  /** Direction in radians (0 = right, -Math.PI/2 = up). */
  readonly angle?: number;
  /** Half-width of the direction spread in radians. */
  readonly spread?: number;
  /** Speed in world units per second. */
  readonly speed?: number;
  readonly lifeMs?: number;
  readonly size?: number;
  readonly color?: string;
  readonly colors?: readonly string[];
  readonly text?: string;
  readonly gravity?: number;
  readonly drag?: number;
}

export interface FxOptions {
  readonly seed?: number;
  readonly max?: number;
  readonly reducedMotion?: boolean;
  readonly bounds?: FxBounds;
}

interface Particle {
  active: boolean;
  kind: FxKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lifeMs: number;
  maxLifeMs: number;
  size: number;
  rot: number;
  vr: number;
  gravity: number;
  drag: number;
  color: string;
  text: string;
}

const DEFAULT_COLORS: Record<FxKind, readonly string[]> = {
  dust: ['#b8a98a', '#a3967b', '#cbbda0'],
  spark: ['#ffd166', '#ffb347', '#fff0b3'],
  sweat: ['#bfe3f5', '#9fd0e8', '#e6f6ff'],
  confetti: ['#e04f9b', '#3fd0d4', '#f5c542', '#7a4fff', '#f2f2f2'],
  rain: ['#bcd7ea', '#9cc0d8', '#dcecf7'],
  speed: ['#ffffff', '#f4eedf'],
  popup: ['#ffffff'],
  trail: ['#ffd166'],
  ring: ['#ffffff'],
  smoke: ['#8a8a8a', '#6f6f6f', '#a2a2a2'],
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function cleanString(value: string): string {
  // Pop-up words never contain control characters; trim to one short line.
  return value.replace(/[\u0000-\u001f]/g, ' ').slice(0, 80);
}

export class Fx {
  readonly max: number;
  private readonly pool: Particle[];
  private state: number;
  private bounds: FxBounds;
  reducedMotion: boolean;

  private emittedCount = 0;
  private droppedCount = 0;
  private active = 0;
  private rainLevel = 0;
  private rainAccum = 0;

  constructor(options: FxOptions = {}) {
    const max = options.max !== undefined && Number.isFinite(options.max) ? Math.floor(options.max) : 512;
    this.max = clamp(max, 16, 4096);
    this.state = ((options.seed ?? 0x9e3779b9) >>> 0) || 1;
    this.reducedMotion = options.reducedMotion ?? false;
    this.bounds = options.bounds ?? { x: 0, y: 0, w: 1920, h: 1080 };
    this.pool = [];
    for (let i = 0; i < this.max; i++) {
      this.pool.push({
        active: false,
        kind: 'dust',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        lifeMs: 0,
        maxLifeMs: 1,
        size: 1,
        rot: 0,
        vr: 0,
        gravity: 0,
        drag: 0,
        color: '#ffffff',
        text: '',
      });
    }
  }

  /* --------------------------------------------------------------- random */

  private next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 4294967296;
  }

  private range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /* --------------------------------------------------------------- config */

  setBounds(bounds: FxBounds): void {
    if (bounds && Number.isFinite(bounds.w) && bounds.w > 0 && Number.isFinite(bounds.h) && bounds.h > 0) {
      this.bounds = bounds;
    }
  }

  setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
  }

  /** Steady rain over the current bounds; 0 turns it off. 1 is a heavy downpour. */
  setRain(level: number): void {
    this.rainLevel = clamp(Number.isFinite(level) ? level : 0, 0, 1);
    if (this.rainLevel <= 0) this.rainAccum = 0;
  }

  get rain(): number {
    return this.rainLevel;
  }

  get activeCount(): number {
    return this.active;
  }

  get stats(): { active: number; emitted: number; dropped: number; capacity: number } {
    return { active: this.active, emitted: this.emittedCount, dropped: this.droppedCount, capacity: this.max };
  }

  /** Read-only snapshot of the first active particles (tests and debugging). */
  snapshot(limit = 8): Array<{
    kind: FxKind;
    x: number;
    y: number;
    vx: number;
    vy: number;
    lifeMs: number;
    size: number;
    color: string;
    text: string;
  }> {
    const out: Array<{ kind: FxKind; x: number; y: number; vx: number; vy: number; lifeMs: number; size: number; color: string; text: string }> = [];
    for (let i = 0; i < this.pool.length && out.length < limit; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      out.push({ kind: p.kind, x: p.x, y: p.y, vx: p.vx, vy: p.vy, lifeMs: p.lifeMs, size: p.size, color: p.color, text: p.text });
    }
    return out;
  }

  /* --------------------------------------------------------------- emit */

  /** Spawn particles of one kind. Returns the number actually spawned. */
  emit(kind: FxKind, options: FxEmitOptions = {}): number {
    const defaults = this.defaultsFor(kind);
    let count = Math.max(0, Math.floor(options.count ?? defaults.count));
    if (this.reducedMotion && (kind === 'confetti' || kind === 'speed' || kind === 'spark' || kind === 'sweat')) {
      count = Math.ceil(count / 2);
    }
    if (count <= 0) return 0;

    const x = options.x ?? this.bounds.x + this.bounds.w / 2;
    const y = options.y ?? this.bounds.y + this.bounds.h / 2;
    const angle = options.angle ?? defaults.angle;
    const spread = options.spread ?? defaults.spread;
    const speed = options.speed ?? defaults.speed;
    const lifeMs = options.lifeMs ?? defaults.lifeMs;
    const size = options.size ?? defaults.size;
    const gravity = options.gravity ?? defaults.gravity;
    const drag = options.drag ?? defaults.drag;
    const colors = options.color ? [options.color] : options.colors && options.colors.length > 0 ? options.colors : DEFAULT_COLORS[kind];
    const text = kind === 'popup' ? cleanString(options.text ?? '') : '';

    let spawned = 0;
    for (let i = 0; i < count; i++) {
      const slot = this.takeSlot();
      if (!slot) {
        this.droppedCount += 1;
        continue;
      }
      const dir = angle + this.range(-spread, spread);
      const sp = speed * this.range(0.55, 1.15);
      slot.active = true;
      slot.kind = kind;
      slot.x = x + (kind === 'ring' || kind === 'popup' ? 0 : this.range(-4, 4));
      slot.y = y + (kind === 'ring' || kind === 'popup' ? 0 : this.range(-4, 4));
      slot.vx = Math.cos(dir) * sp;
      slot.vy = Math.sin(dir) * sp;
      slot.maxLifeMs = Math.max(20, lifeMs * this.range(0.75, 1.2));
      slot.lifeMs = slot.maxLifeMs;
      slot.size = size * this.range(0.75, 1.25);
      slot.rot = this.range(0, Math.PI * 2);
      slot.vr = kind === 'confetti' ? this.range(-9, 9) : kind === 'dust' || kind === 'smoke' ? this.range(-1.5, 1.5) : 0;
      slot.gravity = gravity;
      slot.drag = drag;
      slot.color = colors[Math.floor(this.next() * colors.length) % colors.length] ?? '#ffffff';
      slot.text = text;
      this.active += 1;
      this.emittedCount += 1;
      spawned += 1;
    }
    return spawned;
  }

  private defaultsFor(kind: FxKind): {
    count: number;
    angle: number;
    spread: number;
    speed: number;
    lifeMs: number;
    size: number;
    gravity: number;
    drag: number;
  } {
    switch (kind) {
      case 'dust':
        return { count: 5, angle: -Math.PI / 2, spread: 1.2, speed: 70, lifeMs: 380, size: 6, gravity: 40, drag: 2.4 };
      case 'spark':
        return { count: 8, angle: -Math.PI / 2, spread: 1.6, speed: 260, lifeMs: 280, size: 3, gravity: 420, drag: 0.6 };
      case 'sweat':
        return { count: 4, angle: -Math.PI / 2, spread: 1.0, speed: 150, lifeMs: 420, size: 3.5, gravity: 520, drag: 0.4 };
      case 'confetti':
        return { count: 24, angle: 0, spread: Math.PI, speed: 140, lifeMs: 1400, size: 7, gravity: 180, drag: 1.1 };
      case 'rain':
        return { count: 12, angle: Math.PI / 2, spread: 0.04, speed: 720, lifeMs: 900, size: 14, gravity: 0, drag: 0 };
      case 'speed':
        return { count: 6, angle: Math.PI, spread: 0.02, speed: 60, lifeMs: 220, size: 26, gravity: 0, drag: 0 };
      case 'popup':
        return { count: 1, angle: -Math.PI / 2, spread: 0, speed: 42, lifeMs: 780, size: 28, gravity: 0, drag: 1.6 };
      case 'trail':
        return { count: 1, angle: 0, spread: 0, speed: 0, lifeMs: 300, size: 5, gravity: 0, drag: 0 };
      case 'ring':
        return { count: 1, angle: 0, spread: 0, speed: 0, lifeMs: 420, size: 30, gravity: 0, drag: 0 };
      case 'smoke':
        return { count: 4, angle: -Math.PI / 2, spread: 0.7, speed: 45, lifeMs: 900, size: 14, gravity: -18, drag: 1.6 };
    }
  }

  private takeSlot(): Particle | null {
    for (let i = 0; i < this.pool.length; i++) {
      const slot = this.pool[i]!;
      if (!slot.active) return slot;
    }
    return null;
  }

  /* --------------------------------------------------------------- helpers */

  dust(x: number, y: number, options: FxEmitOptions = {}): number {
    return this.emit('dust', { ...options, x, y });
  }

  sparks(x: number, y: number, options: FxEmitOptions = {}): number {
    return this.emit('spark', { ...options, x, y });
  }

  sweat(x: number, y: number, options: FxEmitOptions = {}): number {
    return this.emit('sweat', { ...options, x, y });
  }

  confetti(x: number, y: number, options: FxEmitOptions = {}): number {
    return this.emit('confetti', { ...options, x, y });
  }

  speedLines(x: number, y: number, angle: number, options: FxEmitOptions = {}): number {
    return this.emit('speed', { ...options, x, y, angle });
  }

  popup(text: string, x: number, y: number, options: FxEmitOptions = {}): number {
    return this.emit('popup', { ...options, x, y, text });
  }

  trail(x: number, y: number, options: FxEmitOptions = {}): number {
    return this.emit('trail', { ...options, x, y });
  }

  ring(x: number, y: number, options: FxEmitOptions = {}): number {
    return this.emit('ring', { ...options, x, y });
  }

  smoke(x: number, y: number, options: FxEmitOptions = {}): number {
    return this.emit('smoke', { ...options, x, y });
  }

  /* --------------------------------------------------------------- update */

  /** Advance every particle; emits steady rain when it is switched on. */
  update(dtSec: number): void {
    const dt = clamp(Number.isFinite(dtSec) ? dtSec : 0, 0, 0.1);
    if (dt <= 0) return;

    if (this.rainLevel > 0) {
      this.rainAccum += this.rainLevel * 170 * dt;
      const drops = Math.floor(this.rainAccum);
      this.rainAccum -= drops;
      for (let i = 0; i < drops; i++) {
        const drop = this.takeSlot();
        if (!drop) {
          this.droppedCount += 1;
          continue;
        }
        drop.active = true;
        drop.kind = 'rain';
        drop.x = this.bounds.x + this.next() * this.bounds.w;
        drop.y = this.bounds.y - 30;
        drop.vx = -150 - this.next() * 80;
        drop.vy = 760 + this.next() * 420;
        drop.maxLifeMs = 2400;
        drop.lifeMs = drop.maxLifeMs;
        drop.size = 12 + this.next() * 12;
        drop.rot = 0;
        drop.vr = 0;
        drop.gravity = 0;
        drop.drag = 0;
        drop.color = DEFAULT_COLORS.rain[Math.floor(this.next() * 3) % 3] ?? '#bcd7ea';
        drop.text = '';
        this.active += 1;
        this.emittedCount += 1;
      }
    }

    const dtMs = dt * 1000;
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      p.lifeMs -= dtMs;
      if (p.lifeMs <= 0) {
        p.active = false;
        this.active -= 1;
        continue;
      }
      if (p.drag > 0) {
        const k = Math.max(0, 1 - p.drag * dt);
        p.vx *= k;
        p.vy *= k;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.kind === 'dust' || p.kind === 'smoke' || p.kind === 'ring') p.size += p.size * 0.9 * dt;
      if (p.kind === 'rain') {
        const b = this.bounds;
        if (p.y > b.y + b.h + 20 || p.x < b.x - 60) {
          p.active = false;
          this.active -= 1;
        }
      }
    }
  }

  /** Draw every active particle. `view` refreshes the rain bounds when given. */
  draw(ctx: CanvasRenderingContext2D, view?: FxBounds): void {
    if (view) this.setBounds(view);
    ctx.save();
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      const t = clamp(p.lifeMs / Math.max(1, p.maxLifeMs), 0, 1);
      switch (p.kind) {
        case 'dust':
        case 'smoke': {
          ctx.globalAlpha = (p.kind === 'smoke' ? 0.4 : 0.5) * t;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'spark': {
          ctx.globalAlpha = t;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, p.size * 0.6);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.018, p.y - p.vy * 0.018);
          ctx.stroke();
          break;
        }
        case 'sweat': {
          ctx.globalAlpha = Math.min(1, t * 1.4);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.size * 0.55, p.size, 0, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'confetti': {
          ctx.globalAlpha = Math.min(1, t * 2);
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(this.reducedMotion ? 0 : p.rot);
          ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
          ctx.restore();
          break;
        }
        case 'rain': {
          ctx.globalAlpha = 0.42;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.022 * (p.size / 14), p.y - p.vy * 0.022 * (p.size / 14));
          ctx.stroke();
          break;
        }
        case 'speed': {
          ctx.globalAlpha = 0.55 * t;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + Math.cos(p.rot + 0.4) * p.size, p.y + Math.sin(p.rot + 1) * p.size * 0.2 + Math.cos(p.rot) * 0);
          ctx.stroke();
          break;
        }
        case 'popup': {
          const rise = 1 - t;
          ctx.globalAlpha = Math.min(1, t * 2.2);
          ctx.font = `800 ${Math.round(p.size)}px "Arial Black", Arial, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const py = p.y - rise * 26;
          ctx.lineWidth = Math.max(3, p.size * 0.18);
          ctx.strokeStyle = 'rgba(10,10,12,0.75)';
          if (typeof ctx.strokeText === 'function') ctx.strokeText(p.text, p.x, py);
          ctx.fillStyle = p.color;
          ctx.fillText(p.text, p.x, py);
          break;
        }
        case 'trail': {
          ctx.globalAlpha = 0.5 * t;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * t), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'ring': {
          const grow = 1 + (1 - t) * 2.4;
          ctx.globalAlpha = 0.7 * t;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(2, p.size * 0.12);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * grow, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
      }
    }
    ctx.restore();
  }

  /** Deactivate every particle; keeps the rain setting. */
  clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i]!.active = false;
    }
    this.active = 0;
    this.rainAccum = 0;
  }
}

/** Stand-alone drawing helper for scenes without an Fx instance (used by the preview sheet). */
export function drawFxPreview(ctx: CanvasRenderingContext2D, fx: Fx, bounds: FxBounds): void {
  fx.draw(ctx, bounds);
}
