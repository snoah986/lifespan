/** A few brush strokes shared by every painter here. A pen draws round an origin, in units of its size. */
export type Ctx = CanvasRenderingContext2D;
export type Pt = readonly [number, number];

export class Pen {
  constructor(readonly ctx: Ctx, readonly ox = 0, readonly oy = 0, readonly s = 1, /** 1 or -1: mirrored. */ readonly dir: 1 | -1 = 1) {}
  /** The same pen, moved and resized. */
  at(x: number, y: number, s = 1, dir: 1 | -1 = 1): Pen { return new Pen(this.ctx, this.X(x), this.Y(y), this.s * s, (this.dir * dir) as 1 | -1); }
  X(x: number): number { return this.ox + x * this.s * this.dir; }
  Y(y: number): number { return this.oy + y * this.s; }

  rect(x: number, y: number, w: number, h: number, fill: string, r = 0): this {
    const c = this.ctx; const left = this.dir === 1 ? this.X(x) : this.X(x + w); const top = this.Y(y); const W = w * this.s; const H = h * this.s;
    c.fillStyle = fill;
    if (r <= 0) { c.fillRect(left, top, W, H); return this; }
    this.trace(left, top, W, H, Math.min(r * this.s, Math.abs(W) / 2, Math.abs(H) / 2));
    c.fill();
    return this;
  }
  frame(x: number, y: number, w: number, h: number, stroke: string, width: number, r = 0): this {
    const left = this.dir === 1 ? this.X(x) : this.X(x + w);
    this.ctx.strokeStyle = stroke; this.ctx.lineWidth = width * this.s;
    this.trace(left, this.Y(y), w * this.s, h * this.s, Math.min(r * this.s, (w * this.s) / 2, (h * this.s) / 2));
    this.ctx.stroke();
    return this;
  }
  private trace(x: number, y: number, w: number, h: number, r: number): void {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }
  ell(x: number, y: number, rx: number, ry: number, fill: string, turn = 0): this {
    const c = this.ctx;
    c.fillStyle = fill; c.beginPath();
    c.ellipse(this.X(x), this.Y(y), Math.max(0, rx * this.s), Math.max(0, ry * this.s), turn * this.dir, 0, Math.PI * 2);
    c.fill();
    return this;
  }
  ring(x: number, y: number, rx: number, ry: number, stroke: string, width: number, from = 0, to = Math.PI * 2): this {
    const c = this.ctx;
    c.strokeStyle = stroke; c.lineWidth = width * this.s; c.lineCap = 'round'; c.beginPath();
    if (this.dir === 1) c.ellipse(this.X(x), this.Y(y), rx * this.s, ry * this.s, 0, from, to);
    else c.ellipse(this.X(x), this.Y(y), rx * this.s, ry * this.s, 0, Math.PI - to, Math.PI - from);
    c.stroke();
    return this;
  }
  line(pts: readonly Pt[], stroke: string, width: number): this {
    const c = this.ctx;
    c.strokeStyle = stroke; c.lineWidth = width * this.s; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    pts.forEach(([x, y], i) => { if (i) c.lineTo(this.X(x), this.Y(y)); else c.moveTo(this.X(x), this.Y(y)); });
    c.stroke();
    return this;
  }
  /** A bent line: from, elbow, to. */
  bend(a: Pt, b: Pt, d: Pt, stroke: string, width: number): this {
    const c = this.ctx;
    c.strokeStyle = stroke; c.lineWidth = width * this.s; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(this.X(a[0]), this.Y(a[1])); c.quadraticCurveTo(this.X(b[0]), this.Y(b[1]), this.X(d[0]), this.Y(d[1])); c.stroke();
    return this;
  }
  poly(pts: readonly Pt[], fill: string): this {
    const c = this.ctx;
    c.fillStyle = fill; c.beginPath();
    pts.forEach(([x, y], i) => { if (i) c.lineTo(this.X(x), this.Y(y)); else c.moveTo(this.X(x), this.Y(y)); });
    c.closePath(); c.fill();
    return this;
  }
  /** A smooth closed shape: corner points are control points, curves pass between them. */
  blob(pts: readonly Pt[], fill: string): this {
    const c = this.ctx; const n = pts.length;
    const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const start = mid(pts[n - 1]!, pts[0]!);
    c.fillStyle = fill; c.beginPath(); c.moveTo(this.X(start[0]), this.Y(start[1]));
    for (let i = 0; i < n; i++) { const p = pts[i]!; const m = mid(p, pts[(i + 1) % n]!); c.quadraticCurveTo(this.X(p[0]), this.Y(p[1]), this.X(m[0]), this.Y(m[1])); }
    c.closePath(); c.fill();
    return this;
  }
  fade(a: number, draw: () => void): this {
    const c = this.ctx; const was = Number.isFinite(c.globalAlpha) ? c.globalAlpha : 1;
    c.globalAlpha = was * Math.max(0, Math.min(1, a)); draw(); c.globalAlpha = was;
    return this;
  }
  /** Turned about a point. */
  turned(x: number, y: number, angle: number, draw: (p: Pen) => void): this {
    const c = this.ctx;
    c.save(); c.translate(this.X(x), this.Y(y)); c.rotate(angle * this.dir); draw(new Pen(c, 0, 0, this.s, this.dir)); c.restore();
    return this;
  }
}

/** A steady number from a seed, 0 to 1, for painting only. */
export function dab(seed: number, n = 0): number {
  let h = Math.imul((seed | 0) ^ 0x9e3779b9, 2654435761) ^ Math.imul(n + 101, 1597334677);
  h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export const pickBy = <T>(items: readonly T[], seed: number, n = 0): T => items[Math.floor(dab(seed, n) * items.length)]!;
