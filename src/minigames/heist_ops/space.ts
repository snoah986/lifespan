/** Getting about and seeing: collision, a way round the furniture, and what a line of sight can reach. Pure. */
import type { Box, Pt } from './plan';

const CELL = 20;
/** How much room a pair of shoulders needs. */
export const BODY = 13;

/** Push a round body out of every box it overlaps. */
export function settle(x: number, y: number, r: number, boxes: readonly Box[]): Pt {
  for (let pass = 0; pass < 2; pass++) for (const b of boxes) {
    const nx = Math.max(b.x, Math.min(x, b.x + b.w)); const ny = Math.max(b.y, Math.min(y, b.y + b.h));
    const dx = x - nx; const dy = y - ny; const d2 = dx * dx + dy * dy;
    if (d2 >= r * r) continue;
    if (d2 > 1e-6) { const d = Math.sqrt(d2); x = nx + (dx / d) * r; y = ny + (dy / d) * r; continue; }
    const l = x - b.x; const rr = b.x + b.w - x; const t = y - b.y; const bb = b.y + b.h - y; const m = Math.min(l, rr, t, bb);
    if (m === l) x = b.x - r; else if (m === rr) x = b.x + b.w + r; else if (m === t) y = b.y - r; else y = b.y + b.h + r;
  }
  return { x, y };
}

export class Nav {
  readonly cols: number; readonly rows: number;
  private readonly shut: Uint8Array;
  private readonly fields = new Map<number, Int16Array>();
  constructor(w: number, h: number, private readonly boxes: readonly Box[]) {
    this.cols = Math.ceil(w / CELL) + 1; this.rows = Math.ceil(h / CELL) + 1;
    this.shut = new Uint8Array(this.cols * this.rows);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.hit(c * CELL, r * CELL, BODY + 3)) this.shut[r * this.cols + c] = 1;
  }
  private hit(x: number, y: number, r: number): boolean {
    for (const b of this.boxes) { const dx = x - Math.max(b.x, Math.min(x, b.x + b.w)); const dy = y - Math.max(b.y, Math.min(y, b.y + b.h)); if (dx * dx + dy * dy < r * r) return true; }
    return false;
  }
  private cell(x: number, y: number): number {
    return Math.max(0, Math.min(this.rows - 1, Math.round(y / CELL))) * this.cols + Math.max(0, Math.min(this.cols - 1, Math.round(x / CELL)));
  }
  /** The nearest cell there is room to stand in. */
  private open(x: number, y: number): number {
    const at = this.cell(x, y);
    if (!this.shut[at]) return at;
    let best = at; let bestD = Infinity;
    const c0 = at % this.cols; const r0 = Math.floor(at / this.cols);
    for (let reach = 1; reach < 10 && bestD === Infinity; reach++) for (let r = Math.max(0, r0 - reach); r <= Math.min(this.rows - 1, r0 + reach); r++) for (let c = Math.max(0, c0 - reach); c <= Math.min(this.cols - 1, c0 + reach); c++) {
      const i = r * this.cols + c; if (this.shut[i]) continue;
      const d = Math.hypot(c * CELL - x, r * CELL - y); if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }
  /** Somewhere to stand next to a thing. */
  beside(x: number, y: number): Pt { const i = this.open(x, y); return { x: (i % this.cols) * CELL, y: Math.floor(i / this.cols) * CELL }; }
  private field(target: number): Int16Array {
    const known = this.fields.get(target);
    if (known) return known;
    if (this.fields.size > 160) this.fields.clear();
    const dist = new Int16Array(this.cols * this.rows).fill(-1); dist[target] = 0;
    const queue = [target];
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!; const c = i % this.cols; const next = dist[i]! + 1;
      if (c > 0) this.visit(i - 1, next, dist, queue);
      if (c < this.cols - 1) this.visit(i + 1, next, dist, queue);
      this.visit(i - this.cols, next, dist, queue); this.visit(i + this.cols, next, dist, queue);
    }
    this.fields.set(target, dist);
    return dist;
  }
  private visit(n: number, v: number, dist: Int16Array, queue: number[]): void { if (n >= 0 && n < dist.length && !this.shut[n] && dist[n] === -1) { dist[n] = v; queue.push(n); } }
  /** Steps on foot from one place to another, in pixels. */
  walk(x: number, y: number, tx: number, ty: number): number { const d = this.field(this.open(tx, ty))[this.open(x, y)]!; return d < 0 ? 99999 : d * CELL; }
  clear(x0: number, y0: number, x1: number, y1: number): boolean {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10);
    for (let i = 1; i <= n; i++) if (this.hit(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, BODY - 1)) return false;
    return true;
  }
  /** The next place to head for on the way to a target: the furthest step along the way that is a straight walk. */
  toward(x: number, y: number, tx: number, ty: number): Pt {
    if (this.clear(x, y, tx, ty)) return { x: tx, y: ty };
    const dist = this.field(this.open(tx, ty)); let at = this.open(x, y);
    let out: Pt = { x: (at % this.cols) * CELL, y: Math.floor(at / this.cols) * CELL }; let first: Pt | null = null;
    for (let hop = 0; hop < 40 && dist[at]! > 0; hop++) {
      let next = at; const c = at % this.cols;
      for (const n of [c > 0 ? at - 1 : -1, c < this.cols - 1 ? at + 1 : -1, at - this.cols, at + this.cols]) if (n >= 0 && n < dist.length && dist[n]! >= 0 && dist[n]! < dist[next]!) next = n;
      if (next === at) break;
      at = next;
      const p = { x: (at % this.cols) * CELL, y: Math.floor(at / this.cols) * CELL };
      if (!first && Math.hypot(p.x - x, p.y - y) > 12) first = p;
      if (this.clear(x, y, p.x, p.y)) out = p; else if (hop > 5) break;
    }
    return first && Math.hypot(out.x - x, out.y - y) < 12 ? first : out;
  }
}

/** How far a ray gets before it meets a box. `south` says it struck the side of a wall that faces us. */
export function ray(x: number, y: number, dx: number, dy: number, reach: number, boxes: readonly Box[]): { t: number; south: boolean } {
  let best = reach; let south = false;
  for (const b of boxes) {
    let t0 = 0; let t1 = best; let viaY = false;
    if (Math.abs(dx) < 1e-9) { if (x < b.x || x > b.x + b.w) continue; } else {
      const a = (b.x - x) / dx; const c = (b.x + b.w - x) / dx; const lo = a < c ? a : c; const hi = a < c ? c : a;
      if (lo > t0) t0 = lo; if (hi < t1) t1 = hi; if (t0 > t1) continue;
    }
    if (Math.abs(dy) < 1e-9) { if (y < b.y || y > b.y + b.h) continue; } else {
      const a = (b.y - y) / dy; const c = (b.y + b.h - y) / dy; const lo = a < c ? a : c; const hi = a < c ? c : a;
      if (lo > t0) { t0 = lo; viaY = true; } if (hi < t1) t1 = hi; if (t0 > t1) continue;
    }
    if (t0 > 0 && t0 < best) { best = t0; south = viaY && dy < 0; }
  }
  return { t: best, south };
}
export function seen(a: Pt, b: Pt, boxes: readonly Box[]): boolean {
  const dx = b.x - a.x; const dy = b.y - a.y;
  return ray(a.x, a.y, dx, dy, 1, boxes).t >= 1;
}
/** What light from a point falls on. Where it meets a wall that faces us it climbs the wall, `rise` high. */
export function lightShape(x: number, y: number, from: number, to: number, reach: number, boxes: readonly Box[], rise: number, rays: number): number[] {
  const out: number[] = []; const full = to - from >= Math.PI * 2 - 0.01;
  if (!full) out.push(x, y);
  for (let i = 0; i <= rays; i++) {
    const a = from + ((to - from) * i) / rays; const dx = Math.cos(a); const dy = Math.sin(a); const hit = ray(x, y, dx, dy, reach, boxes);
    out.push(x + dx * hit.t, y + dy * hit.t - (hit.south ? rise : 0));
  }
  return out;
}
export const turnTo = (from: number, to: number): number => { let d = to - from; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
