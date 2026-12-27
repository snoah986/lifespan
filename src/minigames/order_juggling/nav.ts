/** Finding a way round the furniture. A coarse grid, a flood from the target, and straight lines wherever they are clear. */
import type { Rect } from './venues';

export const FLOOR = { x0: 50, x1: 1550, y0: 384, y1: 872 } as const;
const CELL = 24;
const COLS = Math.ceil((FLOOR.x1 - FLOOR.x0) / CELL) + 1;
const ROWS = Math.ceil((FLOOR.y1 - FLOOR.y0) / CELL) + 1;
/** How much room a pair of feet needs. */
export const FOOT_X = 24;
export const FOOT_Y = 12;

export function blocked(solids: readonly Rect[], x: number, y: number, extra = 0): boolean {
  return solids.some((r) => x > r.x - FOOT_X - extra && x < r.x + r.w + FOOT_X + extra && y > r.y - FOOT_Y - extra && y < r.y + r.h + FOOT_Y + extra);
}

export class Nav {
  private readonly wall: boolean[] = [];
  private readonly fields = new Map<number, Int16Array>();
  constructor(private readonly solids: readonly Rect[]) {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) this.wall.push(blocked(solids, FLOOR.x0 + c * CELL, FLOOR.y0 + r * CELL, 3));
  }
  private cell(x: number, y: number): number {
    const c = Math.max(0, Math.min(COLS - 1, Math.round((x - FLOOR.x0) / CELL)));
    const r = Math.max(0, Math.min(ROWS - 1, Math.round((y - FLOOR.y0) / CELL)));
    return r * COLS + c;
  }
  private open(x: number, y: number): number {
    const start = this.cell(x, y);
    if (!this.wall[start]) return start;
    let best = start; let bestD = Infinity;
    for (let i = 0; i < this.wall.length; i++) {
      if (this.wall[i]) continue;
      const d = Math.hypot(FLOOR.x0 + (i % COLS) * CELL - x, FLOOR.y0 + Math.floor(i / COLS) * CELL - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }
  private field(target: number): Int16Array {
    const known = this.fields.get(target);
    if (known) return known;
    const dist = new Int16Array(COLS * ROWS).fill(-1);
    dist[target] = 0;
    const queue = [target];
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head]!; const c = i % COLS; const r = Math.floor(i / COLS);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = c + dc; const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
        const n = nr * COLS + nc;
        if (this.wall[n] || dist[n] !== -1) continue;
        dist[n] = dist[i]! + 1;
        queue.push(n);
      }
    }
    this.fields.set(target, dist);
    return dist;
  }
  clear(x0: number, y0: number, x1: number, y1: number): boolean {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 14);
    for (let i = 1; i <= steps; i++) if (blocked(this.solids, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps)) return false;
    return true;
  }
  /** The next place to head for on the way to a target. */
  toward(x: number, y: number, tx: number, ty: number): { x: number; y: number } {
    if (this.clear(x, y, tx, ty)) return { x: tx, y: ty };
    const dist = this.field(this.open(tx, ty));
    let at = this.open(x, y);
    let out = { x: FLOOR.x0 + (at % COLS) * CELL, y: FLOOR.y0 + Math.floor(at / COLS) * CELL };
    let nudge: { x: number; y: number } | null = null;
    // Walk down the flood and keep the furthest cell that can be reached in a straight line.
    for (let hop = 0; hop < 60 && dist[at]! > 0; hop++) {
      const c = at % COLS; const r = Math.floor(at / COLS);
      let next = at;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = c + dc; const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
        const n = nr * COLS + nc;
        if (dist[n]! >= 0 && dist[n]! < dist[next]!) next = n;
      }
      if (next === at) break;
      at = next;
      const px = FLOOR.x0 + (at % COLS) * CELL; const py = FLOOR.y0 + Math.floor(at / COLS) * CELL;
      if (!nudge && Math.hypot(px - x, py - y) > 16) nudge = { x: px, y: py };
      if (this.clear(x, y, px, py)) out = { x: px, y: py };
      else if (hop > 6) break;
    }
    // Wedged on a corner: take the next step anyway rather than stand there.
    return nudge && Math.hypot(out.x - x, out.y - y) < 14 ? nudge : out;
  }
}
