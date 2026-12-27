/**
 * The streets round one spot, ready to walk and drive on: the road net, the walls you cannot walk through, and the lines
 * for the small map. `LiveMap` builds a new one as the player moves and swaps it in when it is ready. Data only.
 */
import { CHUNK, squareAt, squareKey, type MapGround, type MapSquare } from '../../../world/map/chunk';
import { netOf, type Edge, type Near, type Net } from '../../../world/map/net';
import { PROMENADE, standing } from './standing';

export interface Pt { x: number; z: number }
export interface Shape { points: Pt[]; kind: string; /** To the eaves, in metres. */ high: number; x0: number; x1: number; z0: number; z1: number }
export interface RoadLine { points: Pt[]; width: number; name: string }

const CELL = 24;
export const PAVED = 2.5;
export const drivable = (e: Edge): boolean => e.c !== 'path';
/** A road with a pavement beside it. */
export const walkable = (e: Edge): boolean => e.c === 'street' || e.c === 'main';

const pointsOf = (sq: MapSquare, p: readonly number[]): Pt[] => {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < p.length; i += 2) out.push({ x: sq.x * CHUNK + p[i]! / 10, z: sq.z * CHUNK + p[i + 1]! / 10 });
  return out;
};
const shapeOf = (points: Pt[], kind: string, high: number): Shape => ({ points, kind, high, x0: Math.min(...points.map((p) => p.x)), x1: Math.max(...points.map((p) => p.x)), z0: Math.min(...points.map((p) => p.z)), z1: Math.max(...points.map((p) => p.z)) });
export function insideOf(p: readonly Pt[], x: number, z: number): boolean {
  let on = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i]!; const b = p[j]!; if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) on = !on; }
  return on;
}
/** The spot on an outline nearest to here. */
export function edgeOf(p: readonly Pt[], x: number, z: number): { x: number; z: number; off: number } {
  let best = { x, z, off: Infinity };
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[j]!; const b = p[i]!; const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    const [px, pz] = [a.x + dx * t, a.z + dz * t]; const off = Math.hypot(px - x, pz - z);
    if (off < best.off) best = { x: px, z: pz, off };
  }
  return best;
}

export class Ground {
  readonly net: Net;
  readonly buildings: Shape[] = [];
  readonly greens: Shape[] = [];
  readonly roads: RoadLine[] = [];
  /** Wide walks with no traffic on them. The road net leaves footpaths out. */
  readonly walks: RoadLine[] = [];
  /** Who each corner is joined to, both ways: people on foot do not care about one-way streets. */
  readonly links: { to: number; edge: Edge }[][];
  private readonly walls = new Map<string, Shape[]>();

  constructor(readonly squares: readonly MapSquare[], year: number) {
    this.net = netOf(squares);
    this.links = this.net.nodes.map(() => []);
    this.net.nodes.forEach((n, i) => n.out.forEach((e) => { for (const [a, b] of [[i, e.to], [e.to, i]] as const) if (!this.links[a]!.some((l) => l.to === b)) this.links[a]!.push({ to: b, edge: e }); }));
    for (const sq of squares) {
      for (const r of sq.roads) { const line = { points: pointsOf(sq, r.p), width: r.w / 10, name: r.n ?? r.ref ?? '' }; if (r.c !== 'path') this.roads.push(line); else if (line.width >= PROMENADE) this.walks.push(line); }
      for (const b of sq.buildings) if (standing(b, year) && b.p.length >= 6) {
        const s = shapeOf(pointsOf(sq, b.p), b.k, b.h / 10); this.buildings.push(s);
        for (let i = Math.floor((s.x0 - 1) / CELL); i <= Math.floor((s.x1 + 1) / CELL); i++) for (let j = Math.floor((s.z0 - 1) / CELL); j <= Math.floor((s.z1 + 1) / CELL); j++) { const k = `${i}_${j}`; const l = this.walls.get(k); if (l) l.push(s); else this.walls.set(k, [s]); }
      }
      for (const g of sq.ground as MapGround[]) if (g.k === 'grass' && g.p.length >= 6) this.greens.push(shapeOf(pointsOf(sq, g.p), 'grass', 0));
    }
  }

  private near(x: number, z: number): readonly Shape[] { return this.walls.get(`${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`) ?? []; }
  /** Is a round thing of this size touching a building? Sizes are under a metre, so one cell always holds the answer. */
  inWall(x: number, z: number, r: number): boolean { return this.near(x, z).some((s) => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r && (insideOf(s.points, x, z) || edgeOf(s.points, x, z).off < r)); }
  /** Where it ends up instead, straight out of the wall it is in, and which way the wall faces. */
  out(x: number, z: number, r: number): { x: number; z: number; nx: number; nz: number } | undefined {
    for (const s of this.near(x, z)) {
      if (x < s.x0 - r || x > s.x1 + r || z < s.z0 - r || z > s.z1 + r) continue;
      const e = edgeOf(s.points, x, z); const inIt = insideOf(s.points, x, z);
      if (!inIt && e.off >= r) continue;
      const l = Math.max(0.001, e.off); const way = inIt ? -1 : 1; const [nx, nz] = [((x - e.x) / l) * way, ((z - e.z) / l) * way];
      return { x: e.x + nx * (r + 0.01), z: e.z + nz * (r + 0.01), nx, nz };
    }
    return undefined;
  }
  clear(a: Pt, b: Pt, r: number): boolean { const l = Math.hypot(b.x - a.x, b.z - a.z); const n = Math.ceil(l / 0.5); for (let i = 0; i <= n; i++) if (this.inWall(a.x + ((b.x - a.x) * i) / (n || 1), a.z + ((b.z - a.z) * i) / (n || 1), r)) return false; return true; }
  /** The wide walk this spot is on, if it is on one. */
  walk(x: number, z: number): RoadLine | undefined { return this.walks.find((w) => w.points.some((a, i) => { const b = w.points[i + 1]; if (!b) return false; const [dx, dz] = [b.x - a.x, b.z - a.z]; const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a.x + dx * t - x, a.z + dz * t - z) <= w.width / 2; })); }
  road(x: number, z: number, ok: (e: Edge) => boolean = drivable): Near | undefined { return this.net.nearest(x, z, ok); }
  /** Unit vector along a road, from `a` to `b`. */
  along(n: Near): Pt { const [a, b] = [this.net.nodes[n.a]!, this.net.nodes[n.b]!]; const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / l, z: (b.z - a.z) / l }; }
  has(x: number, z: number): boolean { const [i, j] = squareAt(x, z); return this.squares.some((s) => s.x === i && s.z === j); }
}
export const keyAt = (x: number, z: number): string => squareKey(...squareAt(x, z));
