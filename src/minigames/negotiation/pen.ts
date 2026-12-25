/** The Table — the brush. A pen has a place, a size, a lean and a hand (it can draw mirrored), so a person can be tipped back in a chair whole. */
export type Ctx = CanvasRenderingContext2D;
export type Pt = readonly [number, number];
/** A straight step, or a curve by way of one control point, or by way of two. */
export type Step = readonly number[];
export const INK = '#241a16';

export class Pen {
  private readonly cos: number; private readonly sin: number;
  constructor(readonly c: Ctx, readonly x = 0, readonly y = 0, readonly s = 1, readonly rot = 0, readonly dir: 1 | -1 = 1) { this.cos = Math.cos(rot); this.sin = Math.sin(rot); }
  /** Where a point in this pen's own units is on the page. */
  pt(x: number, y: number): [number, number] { const X = x * this.dir; return [this.x + this.s * (X * this.cos - y * this.sin), this.y + this.s * (X * this.sin + y * this.cos)]; }
  /** The other way: a place on the page in this pen's units. */
  un(px: number, py: number): [number, number] { const dx = (px - this.x) / this.s; const dy = (py - this.y) / this.s; return [(dx * this.cos + dy * this.sin) * this.dir, -dx * this.sin + dy * this.cos]; }
  at(x: number, y: number, s = 1, rot = 0, dir: 1 | -1 = 1): Pen { const [a, b] = this.pt(x, y); return new Pen(this.c, a, b, this.s * s, this.rot + rot * this.dir, (this.dir * dir) as 1 | -1); }

  private paint(fill?: string | CanvasGradient, ink?: string, w = 0.05): this {
    const c = this.c;
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (ink) { c.strokeStyle = ink; c.lineWidth = Math.max(0.8, w * this.s); c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
    return this;
  }
  private trace(from: Pt, steps: readonly Step[]): void {
    const c = this.c; c.beginPath(); c.moveTo(...this.pt(from[0], from[1]));
    for (const q of steps) {
      if (q.length === 2) c.lineTo(...this.pt(q[0]!, q[1]!));
      else if (q.length === 4) c.quadraticCurveTo(...this.pt(q[0]!, q[1]!), ...this.pt(q[2]!, q[3]!));
      else c.bezierCurveTo(...this.pt(q[0]!, q[1]!), ...this.pt(q[2]!, q[3]!), ...this.pt(q[4]!, q[5]!));
    }
  }
  /** A closed shape. */
  shape(from: Pt, steps: readonly Step[], fill?: string | CanvasGradient, ink?: string, w?: number): this { this.trace(from, steps); this.c.closePath(); return this.paint(fill, ink, w); }
  /** An open line. */
  line(from: Pt, steps: readonly Step[], ink: string, w = 0.05): this { this.trace(from, steps); return this.paint(undefined, ink, w); }
  poly(pts: readonly Pt[], fill?: string | CanvasGradient, ink?: string, w?: number): this { return this.shape(pts[0]!, pts.slice(1), fill, ink, w); }
  oval(x: number, y: number, rx: number, ry = rx, fill?: string | CanvasGradient, ink?: string, w?: number, rot = 0): this {
    const [a, b] = this.pt(x, y); this.c.beginPath(); this.c.ellipse(a, b, Math.max(0.1, rx * this.s), Math.max(0.1, ry * this.s), this.rot + rot * this.dir, 0, Math.PI * 2); return this.paint(fill, ink, w);
  }
  box(x: number, y: number, w: number, h: number, r = 0, fill?: string | CanvasGradient, ink?: string, lw?: number): this {
    if (r <= 0) return this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], fill, ink, lw);
    const q = Math.min(r, w / 2, h / 2);
    return this.shape([x + q, y], [[x + w - q, y], [x + w, y, x + w, y + q], [x + w, y + h - q], [x + w, y + h, x + w - q, y + h], [x + q, y + h], [x, y + h, x, y + h - q], [x, y + q], [x, y, x + q, y]], fill, ink, lw);
  }
  /** Everything drawn inside stays inside the last shape traced by `shape`. */
  within(from: Pt, steps: readonly Step[], inside: () => void): this { this.c.save(); this.trace(from, steps); this.c.closePath(); this.c.clip(); inside(); this.c.restore(); return this; }
  faint(a: number, inside: () => void): this { this.c.save(); this.c.globalAlpha *= Math.max(0, Math.min(1, a)); inside(); this.c.restore(); return this; }
}

export function rect(c: Ctx, color: string | CanvasGradient, x: number, y: number, w: number, h: number): void { c.fillStyle = color; c.fillRect(x, y, w, h); }
export function fade(c: Ctx, x: number, y: number, x2: number, y2: number, ...stops: string[]): CanvasGradient { const g = c.createLinearGradient(x, y, x2, y2); stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s)); return g; }
export function glow(c: Ctx, x: number, y: number, r: number, hex: string, a: number): void {
  if (a <= 0) return; const n = parseInt(hex.slice(1), 16); const rgb = `${n >> 16},${(n >> 8) & 255},${n & 255}`; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${rgb},${a.toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}
export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const clamp01 = (v: number): number => clamp(Number.isFinite(v) ? v : 0, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (now: number, want: number, dt: number, ms: number): number => now + (want - now) * Math.min(1, dt / ms);
