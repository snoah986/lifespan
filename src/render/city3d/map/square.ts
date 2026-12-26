/** One square of the real map as two meshes: everything, for when you are near it, and plain walls for when you are not. */
import { BufferAttribute, BufferGeometry, Color, ShapeUtils, Vector2 } from 'three';
import type { Line, MapBuilding, MapSquare } from '../../../world/map/chunk';
import type { Look } from '../look';
import { blend, steady } from '../shapes';

type P = readonly [number, number];
const pairs = (p: Line): P[] => { const out: P[] = []; for (let i = 0; i + 1 < p.length; i += 2) out.push([p[i]! / 10, p[i + 1]! / 10]); return out; };
const C = new Color();

/** Triangles and their colours, straight into two lists: a square has tens of thousands, so no shape objects in between. */
class Heap {
  readonly at: number[] = []; readonly paint: number[] = [];
  tri(a: readonly number[], b: readonly number[], c: readonly number[], colour: string, low = 1): void {
    this.at.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, c[0]!, c[1]!, c[2]!); C.set(colour);
    for (const p of [a, b, c]) { const k = p[1]! < 0.3 ? low : 1; this.paint.push(C.r * k, C.g * k, C.b * k); }
  }
  /** Bottom left, bottom right, top right, top left, as seen from the side it faces. */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], colour: string, low = 1): void { this.tri(a, b, c, colour, low); this.tri(a, c, d, colour, low); }
  /** A flat outline, seen from above. */
  flat(p: readonly P[], y: number, colour: string): void {
    const v = p.map(([x, z]) => new Vector2(x, z));
    for (const [a, b, c] of ShapeUtils.triangulateShape(v, []) as [number, number, number][]) { const [i, j, k] = [p[a]!, p[b]!, p[c]!]; const up = (j[0] - i[0]) * (k[1] - i[1]) - (k[0] - i[0]) * (j[1] - i[1]) > 0; const [m, n] = up ? [k, j] : [j, k]; this.tri([i[0], y, i[1]], [m[0], y, m[1]], [n[0], y, n[1]], colour); }
  }
  mesh(): BufferGeometry { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.paint), 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g; }
}

/** A line with a width: corners are mitred, so a bend has no gap and no overlap. */
function ribbon(h: Heap, p: readonly P[], width: number, y: number, colour: string): void {
  const sides = p.map((q, i): [P, P] => {
    const [a, b] = [p[Math.max(0, i - 1)]!, p[Math.min(p.length - 1, i + 1)]!];
    const [u, v] = [[q[0] - a[0], q[1] - a[1]], [b[0] - q[0], b[1] - q[1]]].map(([x, z]) => { const l = Math.hypot(x!, z!); return l ? [x! / l, z! / l] : [0, 0]; }) as [number[], number[]];
    let [nx, nz] = [-(u[1]! + v[1]!), u[0]! + v[0]!]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const one = i && i < p.length - 1 ? u : i ? u : v; const k = Math.min(2, 1 / Math.max(0.3, Math.abs(-one[1]! * nx + one[0]! * nz))) * (width / 2);
    return [[q[0] + nx * k, q[1] + nz * k], [q[0] - nx * k, q[1] - nz * k]];
  });
  for (let i = 0; i + 1 < sides.length; i++) { const [[a, b], [c, d]] = [sides[i]!, sides[i + 1]!]; h.quad([a[0], y, a[1]], [c[0], y, c[1]], [d[0], y, d[1]], [b[0], y, b[1]], colour); }
}
/** A round end, where roads of different directions meet. */
function round(h: Heap, [x, z]: P, r: number, y: number, colour: string): void { const n = 10; for (let i = 0; i < n; i++) { const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2]; h.tri([x, y, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], [x + Math.cos(a) * r, y, z + Math.sin(a) * r], colour); } }

/** The best-fitting box round an outline, lined up with its longest wall: [middle, along, half length, across, half width, how much of the box it fills]. */
function fit(p: readonly P[]): { m: P; u: P; a: number; b: number; fills: number } {
  let u: P = [1, 0]; let long = 0; let size = 0;
  p.forEach((q, i) => { const r = p[(i + 1) % p.length]!; const l = Math.hypot(r[0] - q[0], r[1] - q[1]); if (l > long) { long = l; u = [(r[0] - q[0]) / l, (r[1] - q[1]) / l]; } size += q[0] * r[1] - r[0] * q[1]; });
  const s = p.map((q) => q[0] * u[0] + q[1] * u[1]); const t = p.map((q) => -q[0] * u[1] + q[1] * u[0]);
  const [s0, s1, t0, t1] = [Math.min(...s), Math.max(...s), Math.min(...t), Math.max(...t)]; const [sm, tm] = [(s0 + s1) / 2, (t0 + t1) / 2];
  let [a, b] = [(s1 - s0) / 2, (t1 - t0) / 2]; const m: P = [sm * u[0] - tm * u[1], sm * u[1] + tm * u[0]]; const fills = Math.abs(size) / 2 / (4 * a * b || 1);
  if (b > a) { [a, b] = [b, a]; u = [-u[1], u[0]]; }
  return { m, u, a, b, fills };
}

/** Pale panels over a dark ground floor, and an open middle. */
function stadium(h: Heap, plain: Heap, p: readonly P[], top: number): void {
  for (const t of [h, plain]) {
    p.forEach((s, i) => { const e = p[(i + 1) % p.length]!; for (const [y0, y1, c] of [[0, 5, '#5b6a72'], [5, top * 0.5, '#dfe3e2'], [top * 0.5, top * 0.56, '#7f939c'], [top * 0.56, top, '#eceeec']] as const) t.quad([e[0], y0, e[1]], [s[0], y0, s[1]], [s[0], y1, s[1]], [e[0], y1, e[1]], c); });
    t.flat(p, top, '#d3d8d7');
    const m = p.reduce<[number, number]>((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]); t.flat(p.map((q) => [m[0] + (q[0] - m[0]) * 0.5, m[1] + (q[1] - m[1]) * 0.42] as const), top + 0.15, '#6da24f');
  }
}

const inside = (p: readonly P[], x: number, z: number): boolean => { let on = false; p.forEach((a, i) => { const b = p[(i + 1) % p.length]!; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) on = !on; }); return on; };
const offLine = (p: readonly P[], x: number, z: number): number => { let best = Infinity; for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i]!, p[i + 1]!]; const [dx, dz] = [b[0] - a[0], b[1] - a[1]]; const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); best = Math.min(best, Math.hypot(a[0] + dx * k - x, a[1] + dz * k - z)); } return best; };
/** A trunk and two rough crowns: about fifty triangles, so a park can have plenty. */
function tree(h: Heap, x: number, z: number, size: number, leaf: string, trunk: string): void {
  const n = 5; const ringAt = (y: number, r: number, turn = 0): number[][] => Array.from({ length: n }, (_, i) => { const a = ((i + turn) / n) * Math.PI * 2; return [x + Math.cos(a) * r, y * size, z + Math.sin(a) * r]; });
  const band = (a: number[][], b: number[][], c: string): void => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; h.quad(a[j]!, a[i]!, b[i]!, b[j]!, c); } };
  band(ringAt(0, 0.2), ringAt(2.4, 0.13), trunk);
  const [a, b, c] = [ringAt(1.9, 0.9 * size), ringAt(3.4, 1.9 * size, 0.5), ringAt(5, 1.3 * size)]; band(a, b, leaf); band(b, c, leaf); for (let i = 0; i < n; i++) { const j = (i + 1) % n; h.tri(c[j]!, c[i]!, [x, 5.9 * size, z], leaf); h.tri(a[i]!, a[j]!, [x, 1.7 * size, z], leaf); }
}

function building(h: Heap, plain: Heap, b: MapBuilding, p: readonly P[], look: Look, seed: number, road: (x: number, z: number) => number): void {
  if (b.k === 'stadium') { stadium(h, plain, p, b.h / 10); return; }
  const top = b.h / 10; const pick = (l: readonly string[], n: number): string => l[(seed >>> n) % l.length]!;
  const wall = pick(look.walls, 3); const trim = pick(look.trims, 7); const roof = pick(look.roofs, 9); const shop = pick(look.signs, 11);
  const floors = Math.max(1, Math.floor((top + 0.3) / 2.9)); const f = fit(p); const pitched = b.k !== 'big' && top > 3.5 && top < 13 && f.fills > 0.72 && f.b < 9;
  // The front door is in the wall nearest a road.
  let front = -1; let nearest = Infinity;
  if (b.k === 'home' && top > 3.5) p.forEach((s, i) => { const e = p[(i + 1) % p.length]!; if (Math.hypot(e[0] - s[0], e[1] - s[1]) < 3) return; const d = road((s[0] + e[0]) / 2, (s[1] + e[1]) / 2); if (d < nearest) { nearest = d; front = i; } });
  p.forEach((s, i) => {
    const e = p[(i + 1) % p.length]!; const [dx, dz] = [e[0] - s[0], e[1] - s[1]]; const l = Math.hypot(dx, dz); if (l < 0.05) return;
    const put = (t: Heap, from: number, to: number, y0: number, y1: number, out: number, colour: string, low = 1): void => {
      const [nx, nz] = [(dz / l) * out, (-dx / l) * out]; const at = (k: number, y: number): number[] => [s[0] + dx * k + nx, y, s[1] + dz * k + nz];
      t.quad(at(to, y0), at(from, y0), at(from, y1), at(to, y1), colour, low);
    };
    put(h, 0, 1, 0, top, 0, wall, 0.78); put(plain, 0, 1, 0, top, 0, wall, 0.78);
    if (l < 2.2 || top < 3.5) return;
    const step = b.k === 'big' ? 4.2 : 2.9; const n = Math.max(1, Math.floor(l / step)); const w = Math.min(0.42, 0.7 / (l / n)) * (b.k === 'big' ? 1.6 : 1);
    if (b.k === 'shop' && l > 4) { put(h, 0.02, 0.98, 0.4, 2.5, 0.05, look.lamps ? look.lit : '#7f9aa3'); put(h, 0, 1, 2.55, 3.15, 0.12, shop); }
    if (i === front) { put(h, 0.5 / l, 1.75 / l, 0, 2.35, 0.05, trim); put(h, 0.65 / l, 1.6 / l, 0, 2.1, 0.09, pick(look.doors, 13)); }
    for (let y = b.k === 'shop' && l > 4 ? 1 : 0; y < floors; y++) for (let k = 0; k < n; k++) {
      const c = (k + 0.5) / n; if (i === front && y === 0 && c * l < 2.6) continue; const half = Math.min(0.45 / n, w / 2 / n * 1.4); const lit = look.lamps && ((seed >>> (k % 9)) + y * 7 + i) % 5 < 2;
      put(h, c - half - 0.1 / l, c + half + 0.1 / l, y * 2.9 + 0.8, y * 2.9 + 2.35, 0.03, trim); put(h, c - half, c + half, y * 2.9 + 0.9, y * 2.9 + 2.25, 0.06, lit ? look.lit : look.glass);
    }
  });
  h.flat(p, top, roof); plain.flat(p, top, roof);
  if (!pitched) return;
  // A ridge along the longer side.
  const rise = Math.min(3.4, f.b * 0.75); const o = 0.3; const at = (s: number, t: number, y: number): number[] => [f.m[0] + f.u[0] * s - f.u[1] * t, y, f.m[1] + f.u[1] * s + f.u[0] * t];
  const [A, B] = [f.a + 0.1, f.b + o]; const [r0, r1] = [at(-A, 0, top + rise), at(A, 0, top + rise)];
  if (b.k === 'home') { const [cx, , cz] = at(f.a - 0.7, 0, 0) as [number, number, number]; const y = top + rise; for (const [ax, az, bx, bz] of [[-0.4, -0.4, 0.4, -0.4], [0.4, -0.4, 0.4, 0.4], [0.4, 0.4, -0.4, 0.4], [-0.4, 0.4, -0.4, -0.4]] as const) h.quad([cx + bx, y - 1, cz + bz], [cx + ax, y - 1, cz + az], [cx + ax, y + 1, cz + az], [cx + bx, y + 1, cz + bz], '#8a5a48'); h.flat([[cx - 0.4, cz - 0.4], [cx + 0.4, cz - 0.4], [cx + 0.4, cz + 0.4], [cx - 0.4, cz + 0.4]], y + 1, '#5c4238'); }
  for (const t of [h, plain]) {
    t.quad(at(-A, B, top - 0.1), at(A, B, top - 0.1), r1, r0, roof); t.quad(at(A, -B, top - 0.1), at(-A, -B, top - 0.1), r0, r1, roof);
    t.tri(at(-A, -B, top - 0.1), at(-A, B, top - 0.1), r0, wall); t.tri(at(A, B, top - 0.1), at(A, -B, top - 0.1), r1, wall);
  }
}

/** Buildings nobody had put up yet leave their ground open. */
export const standing = (b: MapBuilding, year: number): boolean => !b.from || b.from <= year;

export function squareMeshes(sq: MapSquare, look: Look, year: number): { near: BufferGeometry; far: BufferGeometry } {
  const near = new Heap(); const far = new Heap(); const S = 250;
  const both = (go: (h: Heap) => void): void => { go(near); go(far); };
  both((h) => h.flat([[0, 0], [S, 0], [S, S], [0, S]], 0, '#b7b09f'));
  const colour = { garden: blend(look.grass, '#b7b09f', 0.35), grass: look.grass, water: '#6f9fb5', rail: '#8a8378', paved: '#8f8f8d' } as const;
  for (const k of ['garden', 'paved', 'rail', 'grass', 'water'] as const) for (const g of sq.ground) if (g.k === k) both((h) => h.flat(pairs(g.p), { garden: 0.02, paved: 0.03, rail: 0.04, grass: 0.05, water: 0.06 }[k], colour[k]));
  const roads = sq.roads.map((r) => ({ r, p: pairs(r.p), w: r.w / 10 }));
  for (const { r, p, w } of roads) if (r.c === 'path') ribbon(near, p, w, 0.08, look.pavement);
  for (const { r, p, w } of roads) if (r.c === 'main' || r.c === 'street') { ribbon(near, p, w + 5, 0.09, look.pavement); for (const e of [p[0]!, p.at(-1)!]) round(near, e, w / 2 + 2.5, 0.09, look.pavement); }
  for (const { r, p, w } of roads) if (r.c !== 'path') both((h) => { ribbon(h, p, w, 0.13, look.road); for (const e of [p[0]!, p.at(-1)!]) round(h, e, w / 2, 0.13, look.road); });
  // White lines: down the middle where traffic comes both ways, between lanes where it does not.
  for (const { r, p, w } of roads) if (r.c === 'trunk' || r.c === 'main' || (r.c === 'street' && w >= 6)) {
    if (r.one && w < 6) continue;
    let gone = 0; const total = p.reduce((a, q, i) => (i ? a + Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) : 0), 0);
    for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i]!, p[i + 1]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = Math.ceil(gone / 6) * 6 - gone; d + 2 < l; d += 6) { if (gone + d < 8 || gone + d > total - 9) continue; const at = (k: number): P => [a[0] + ((b[0] - a[0]) * k) / l, a[1] + ((b[1] - a[1]) * k) / l]; ribbon(near, [at(d), at(d + 2.2)], 0.14, 0.15, look.line); } gone += l; }
  }
  const road = (x: number, z: number): number => { let d = Infinity; for (const r of roads) if (r.r.c !== 'path' && r.r.c !== 'lane') d = Math.min(d, offLine(r.p, x, z)); return d; };
  // Trees in the parks, and here and there in gardens; never in a road or a house.
  const roll = steady(Math.imul(sq.x, 73856093) ^ Math.imul(sq.z, 19349663)); const homes = sq.buildings.map((b) => pairs(b.p));
  for (const g of sq.ground) if (g.k === 'grass' || g.k === 'garden') {
    const p = pairs(g.p); const xs = p.map((q) => q[0]); const zs = p.map((q) => q[1]); const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    for (let n = Math.min(70, Math.round(((x1 - x0) * (z1 - z0)) / (g.k === 'grass' ? 420 : 700))); n > 0; n--) {
      const [x, z, size, leaf] = [x0 + roll() * (x1 - x0), z0 + roll() * (z1 - z0), 0.8 + roll() * 0.7, look.leaves[Math.floor(roll() * look.leaves.length)]!];
      if (!inside(p, x, z) || homes.some((h) => inside(h, x, z) || offLine([...h, h[0]!], x, z) < 1.6) || roads.some((r) => offLine(r.p, x, z) < r.w / 2 + 2)) continue;
      both((h) => tree(h, x, z, size, leaf, look.trunk));
    }
  }
  sq.buildings.forEach((b, i) => { if (standing(b, year)) building(near, far, b, pairs(b.p), look, Math.imul(i + 1, 2654435761) ^ Math.imul(sq.x * 92821 + sq.z, 40503) >>> 0, road); });
  return { near: near.mesh(), far: far.mesh() };
}
