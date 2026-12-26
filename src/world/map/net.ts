/**
 * The roads of one sector as a net you can drive: where they meet, which way each may be driven, and the quickest way
 * from one spot to another. Traffic, the pavement crowd and the arrow on the map all use it. Pure and in fixed order.
 */
import { CHUNK, type MapSquare, type RoadClass } from './chunk';

export interface Edge { to: number; len: number; c: RoadClass; w: number; name: string; one: boolean }
export interface Node { x: number; z: number; out: Edge[] }
export interface Net { nodes: Node[]; /** The road nearest a spot: how far, its line and its number. */ nearest: (x: number, z: number, ok?: (e: Edge) => boolean) => Near | undefined }
export interface Near { a: number; b: number; edge: Edge; x: number; z: number; off: number }

const PACE: Record<RoadClass, number> = { trunk: 18, main: 12, street: 8, lane: 4, path: 1.4 };
const CELL = 40; const cell = (x: number, z: number): string => `${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`;

export function netOf(squares: readonly MapSquare[]): Net {
  interface Seg { ax: number; az: number; bx: number; bz: number; cuts: { t: number; x: number; z: number }[]; edge: Omit<Edge, 'to' | 'len'>; bridge: boolean; road: number }
  const segs: Seg[] = []; const grid = new Map<string, number[]>(); const ends: { x: number; z: number; road: number }[] = []; let road = 0;
  const cells = (s: { ax: number; az: number; bx: number; bz: number }, pad: number): string[] => { const out: string[] = []; for (let i = Math.floor((Math.min(s.ax, s.bx) - pad) / CELL); i <= Math.floor((Math.max(s.ax, s.bx) + pad) / CELL); i++) for (let j = Math.floor((Math.min(s.az, s.bz) - pad) / CELL); j <= Math.floor((Math.max(s.az, s.bz) + pad) / CELL); j++) out.push(`${i}_${j}`); return out; };
  for (const q of squares) for (const r of q.roads) {
    if (r.c === 'path') continue; road++;
    const p: [number, number][] = []; for (let i = 0; i + 1 < r.p.length; i += 2) p.push([q.x * CHUNK + r.p[i]! / 10, q.z * CHUNK + r.p[i + 1]! / 10]);
    const edge = { c: r.c, w: r.w / 10, name: r.ref && r.n ? `${r.n} (${r.ref})` : (r.n ?? r.ref ?? ''), one: r.one === 1 };
    for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i]!, p[i + 1]!]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05) continue; const s: Seg = { ax: a[0], az: a[1], bx: b[0], bz: b[1], cuts: [], edge, bridge: r.bridge === 1, road }; for (const k of cells(s, 0)) { const l = grid.get(k); if (l) l.push(segs.length); else grid.set(k, [segs.length]); } segs.push(s); }
    ends.push({ x: p[0]![0], z: p[0]![1], road }, { x: p.at(-1)![0], z: p.at(-1)![1], road });
  }
  const project = (s: Seg, x: number, z: number): { t: number; x: number; z: number; off: number } => { const [dx, dz] = [s.bx - s.ax, s.bz - s.az]; const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz))); const [px, pz] = [s.ax + dx * t, s.az + dz * t]; return { t, x: px, z: pz, off: Math.hypot(px - x, pz - z) }; };
  // A road that ends on another joins it there; two that cross at ground level are a crossroads.
  for (const e of ends) for (const k of new Set(cells({ ax: e.x, az: e.z, bx: e.x, bz: e.z }, 1.5))) for (const i of grid.get(k) ?? []) { const s = segs[i]!; if (s.road === e.road) continue; const at = project(s, e.x, e.z); if (at.off < 1.4) s.cuts.push({ t: at.t, x: e.x, z: e.z }); }
  for (const list of grid.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const [a, b] = [segs[list[i]!]!, segs[list[j]!]!]; if (a.road === b.road || a.bridge || b.bridge) continue;
    const [rx, rz, sx, sz] = [a.bx - a.ax, a.bz - a.az, b.bx - b.ax, b.bz - b.az]; const d = rx * sz - rz * sx; if (Math.abs(d) < 1e-6) continue;
    const t = ((b.ax - a.ax) * sz - (b.az - a.az) * sx) / d; const u = ((b.ax - a.ax) * rz - (b.az - a.az) * rx) / d; if (t < 0 || t > 1 || u < 0 || u > 1) continue;
    const [x, z] = [a.ax + rx * t, a.az + rz * t]; a.cuts.push({ t, x, z }); b.cuts.push({ t: u, x, z });
  }
  const nodes: Node[] = []; const found = new Map<string, number>();
  const node = (x: number, z: number): number => {
    const [i, j] = [Math.floor(x / 1.5), Math.floor(z / 1.5)];
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const n = found.get(`${a}_${b}`); if (n !== undefined && Math.hypot(nodes[n]!.x - x, nodes[n]!.z - z) < 1.5) return n; }
    nodes.push({ x, z, out: [] }); if (!found.has(`${i}_${j}`)) found.set(`${i}_${j}`, nodes.length - 1); return nodes.length - 1;
  };
  const near = new Map<string, { a: number; b: number; edge: Edge }[]>();
  for (const s of segs) {
    const line = [{ t: 0, x: s.ax, z: s.az }, ...s.cuts.sort((p, q) => p.t - q.t), { t: 1, x: s.bx, z: s.bz }].map((q) => node(q.x, q.z));
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i]!, line[i + 1]!]; if (a === b || nodes[a]!.out.some((e) => e.to === b)) continue; const len = Math.hypot(nodes[a]!.x - nodes[b]!.x, nodes[a]!.z - nodes[b]!.z);
      const e: Edge = { ...s.edge, to: b, len }; nodes[a]!.out.push(e); if (!s.edge.one) nodes[b]!.out.push({ ...e, to: a });
      for (const k of cells({ ax: nodes[a]!.x, az: nodes[a]!.z, bx: nodes[b]!.x, bz: nodes[b]!.z }, 0)) { const l = near.get(k); if (l) l.push({ a, b, edge: e }); else near.set(k, [{ a, b, edge: e }]); }
    }
  }
  return {
    nodes,
    nearest: (x, z, ok) => {
      for (const ring of [1, 3, 8]) {
        let best: Near | undefined;
        for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) for (const r of near.get(cell(x + i * CELL, z + j * CELL)) ?? []) {
          if (ok && !ok(r.edge)) continue; const [a, b] = [nodes[r.a]!, nodes[r.b]!]; const [dx, dz] = [b.x - a.x, b.z - a.z]; const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))); const [px, pz] = [a.x + dx * t, a.z + dz * t]; const off = Math.hypot(px - x, pz - z);
          if (!best || off < best.off) best = { ...r, x: px, z: pz, off };
        }
        if (best && best.off < ring * CELL) return best;
      }
      return undefined;
    },
  };
}

/** The quickest way by road, as a line from where you are to where you are going. Empty when there is none. */
export function route(net: Net, from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] {
  const [s, t] = [net.nearest(from.x, from.z), net.nearest(to.x, to.z)]; if (!s || !t) return [];
  const goal = new Set([t.a, t.b]); const cost = new Map<number, number>(); const came = new Map<number, number>(); const done = new Set<number>();
  const heap: [number, number][] = []; // [estimate, node], smallest first
  const push = (v: [number, number]): void => { heap.push(v); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p]![0] <= heap[i]![0]) break; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
  const pop = (): [number, number] => { const top = heap[0]!; const last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c]![0] < heap[m]![0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m; } } return top; };
  const guess = (n: number): number => Math.hypot(net.nodes[n]!.x - to.x, net.nodes[n]!.z - to.z) / PACE.trunk;
  for (const n of s.edge.one ? [s.b] : [s.a, s.b]) { const c = Math.hypot(net.nodes[n]!.x - from.x, net.nodes[n]!.z - from.z) / PACE[s.edge.c]; cost.set(n, c); push([c + guess(n), n]); }
  let last: number | undefined;
  while (heap.length) {
    const [, n] = pop(); if (done.has(n)) continue; done.add(n); if (goal.has(n)) { last = n; break; }
    for (const e of net.nodes[n]!.out) { const c = cost.get(n)! + e.len / PACE[e.c]; if (c < (cost.get(e.to) ?? Infinity)) { cost.set(e.to, c); came.set(e.to, n); push([c + guess(e.to), e.to]); } }
  }
  if (last === undefined) return [];
  const line = [{ x: t.x, z: t.z }]; for (let n: number | undefined = last; n !== undefined; n = came.get(n)) line.push({ x: net.nodes[n]!.x, z: net.nodes[n]!.z }); line.push({ x: s.x, z: s.z });
  return line.reverse();
}
