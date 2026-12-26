/** The brush every painter in the courtroom uses. A pen draws round an origin, in units of its own size. */
export type Ctx = CanvasRenderingContext2D;
export type Pt = readonly [number, number];
/** A straight step, a curve through one control point, or a curve through two. */
export type Step = readonly [number, number] | readonly [number, number, number, number] | readonly [number, number, number, number, number, number];

export const INK = '#231a15';

export class Pen {
  constructor(readonly ctx: Ctx, readonly ox = 0, readonly oy = 0, readonly s = 1, /** 1 or -1: mirrored. */ readonly dir: 1 | -1 = 1) {}
  at(x: number, y: number, s = 1, dir: 1 | -1 = 1): Pen { return new Pen(this.ctx, this.X(x), this.Y(y), this.s * s, (this.dir * dir) as 1 | -1); }
  X(x: number): number { return this.ox + x * this.s * this.dir; }
  Y(y: number): number { return this.oy + y * this.s; }

  private paint(fill?: string, line?: string, width = 0.04): this {
    const c = this.ctx;
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (line) { c.strokeStyle = line; c.lineWidth = width * this.s; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
    return this;
  }
  rect(x: number, y: number, w: number, h: number, fill?: string, r = 0, line?: string, width?: number): this {
    const c = this.ctx; const left = this.dir === 1 ? this.X(x) : this.X(x + w); const top = this.Y(y); const W = w * this.s; const H = h * this.s;
    if (r <= 0 && !line) { if (fill) { c.fillStyle = fill; c.fillRect(left, top, W, H); } return this; }
    const q = Math.max(0, Math.min(r * this.s, W / 2, H / 2));
    c.beginPath();
    c.moveTo(left + q, top); c.lineTo(left + W - q, top); c.quadraticCurveTo(left + W, top, left + W, top + q);
    c.lineTo(left + W, top + H - q); c.quadraticCurveTo(left + W, top + H, left + W - q, top + H);
    c.lineTo(left + q, top + H); c.quadraticCurveTo(left, top + H, left, top + H - q);
    c.lineTo(left, top + q); c.quadraticCurveTo(left, top, left + q, top);
    c.closePath();
    return this.paint(fill, line, width);
  }
  ell(x: number, y: number, rx: number, ry: number, fill?: string, line?: string, width?: number, turn = 0): this {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(this.X(x), this.Y(y), Math.max(0, rx * this.s), Math.max(0, ry * this.s), turn * this.dir, 0, Math.PI * 2);
    return this.paint(fill, line, width);
  }
  arc(x: number, y: number, rx: number, ry: number, from: number, to: number, line: string, width: number): this {
    const c = this.ctx;
    c.beginPath();
    if (this.dir === 1) c.ellipse(this.X(x), this.Y(y), rx * this.s, ry * this.s, 0, from, to);
    else c.ellipse(this.X(x), this.Y(y), rx * this.s, ry * this.s, 0, Math.PI - to, Math.PI - from);
    return this.paint(undefined, line, width);
  }
  line(pts: readonly Pt[], stroke: string, width: number): this {
    const c = this.ctx;
    c.beginPath();
    pts.forEach(([x, y], i) => { if (i) c.lineTo(this.X(x), this.Y(y)); else c.moveTo(this.X(x), this.Y(y)); });
    return this.paint(undefined, stroke, width);
  }
  poly(pts: readonly Pt[], fill?: string, line?: string, width?: number): this {
    const c = this.ctx;
    c.beginPath();
    pts.forEach(([x, y], i) => { if (i) c.lineTo(this.X(x), this.Y(y)); else c.moveTo(this.X(x), this.Y(y)); });
    c.closePath();
    return this.paint(fill, line, width);
  }
  /** A path of straight and curved steps. Closed when it is filled. */
  path(from: Pt, steps: readonly Step[], fill?: string, line?: string, width?: number): this {
    this.trace(from, steps, !!fill);
    return this.paint(fill, line, width);
  }
  private trace(from: Pt, steps: readonly Step[], close: boolean): void {
    const c = this.ctx;
    c.beginPath(); c.moveTo(this.X(from[0]), this.Y(from[1]));
    for (const q of steps) {
      if (q.length === 2) c.lineTo(this.X(q[0]), this.Y(q[1]));
      else if (q.length === 4) c.quadraticCurveTo(this.X(q[0]), this.Y(q[1]), this.X(q[2]), this.Y(q[3]));
      else c.bezierCurveTo(this.X(q[0]), this.Y(q[1]), this.X(q[2]), this.Y(q[3]), this.X(q[4]), this.Y(q[5]));
    }
    if (close) c.closePath();
  }
  /** Draw only inside a shape. */
  within(from: Pt, steps: readonly Step[], draw: () => void): this {
    const c = this.ctx;
    c.save(); this.trace(from, steps, true); c.clip(); draw(); c.restore();
    return this;
  }
  inside(x: number, y: number, w: number, h: number, draw: () => void): this {
    return this.within([x, y], [[x + w, y], [x + w, y + h], [x, y + h]], draw);
  }
  fade(a: number, draw: () => void): this {
    const c = this.ctx; const was = Number.isFinite(c.globalAlpha) ? c.globalAlpha : 1;
    c.globalAlpha = was * Math.max(0, Math.min(1, a)); draw(); c.globalAlpha = was;
    return this;
  }
  turned(x: number, y: number, angle: number, draw: (p: Pen) => void): this {
    const c = this.ctx;
    c.save(); c.translate(this.X(x), this.Y(y)); c.rotate(angle * this.dir); draw(new Pen(c, 0, 0, this.s, this.dir)); c.restore();
    return this;
  }
  /** Type is never mirrored. */
  text(words: string, x: number, y: number, size: number, fill: string, options: { align?: CanvasTextAlign; font?: string; weight?: number; max?: number } = {}): this {
    const c = this.ctx;
    c.font = `${options.weight ?? 700} ${Math.max(1, size * this.s).toFixed(1)}px ${options.font ?? 'Georgia, "Times New Roman", serif'}`;
    c.textAlign = options.align ?? 'center'; c.textBaseline = 'middle'; c.fillStyle = fill;
    c.fillText(words, this.X(x), this.Y(y), options.max ? options.max * this.s : undefined);
    return this;
  }
}

/** A steady number from a seed, 0 to 1, for painting and casting only. */
export function dab(seed: number, n = 0): number {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 2654435761) ^ Math.imul(n + 101, 1597334677);
  h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export const pickBy = <T>(items: readonly T[], seed: number, n = 0): T => items[Math.floor(dab(seed, n) * items.length)]!;
/** A steady whole number from words. */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) % 1000003;
}
export const ease = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
export const mix = (a: number, b: number, t: number): number => a + (b - a) * Math.max(0, Math.min(1, t));
