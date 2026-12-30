/** One square of the real map as two meshes: everything, for when you are near it, and plain walls for when you are not. */
import { BufferAttribute, BufferGeometry, Color, ShapeUtils, Vector2 } from 'three';
import type { Line, MapBuilding, MapSquare } from '../../../world/map/chunk';
import type { Look } from '../look';
import { blend, steady } from '../shapes';
import { characterOf, wallOf, type Character } from './character';
import type { PropKind } from '../props';
import { PLOT, PROMENADE, standing } from './standing';
import { boardColour, boardMesh, namesIn, plateMesh, plateName, type Board, type Plate } from './shopSigns';
import { LANDMARKS } from '../../../world/map/landmarks';
import { CHUNK, toMetres } from '../../../world/map/chunk';
import { COVERS, SURFACE, type Surface } from './surface';

type P = readonly [number, number];
const pairs = (p: Line): P[] => { const out: P[] = []; for (let i = 0; i + 1 < p.length; i += 2) out.push([p[i]! / 10, p[i + 1]! / 10]); return out; };
const C = new Color(); const KNOWN = new Map<string, readonly [number, number, number]>();
const colourOf = (c: string): readonly [number, number, number] => { let v = KNOWN.get(c); if (!v) { if (KNOWN.size > 4000) KNOWN.clear(); C.set(c); KNOWN.set(c, (v = [C.r, C.g, C.b])); } return v; };

/** Triangles and their colours, straight into two lists: a square has tens of thousands, so no shape objects in between. */
class Heap {
  private at = new Float32Array(90_000); private paint = new Float32Array(90_000); private skin = new Float32Array(90_000); private turn = new Float32Array(90_000);
  private n = 0;
  private room(): void { if (this.n + 9 <= this.at.length) return; const grow = (a: Float32Array): Float32Array<ArrayBuffer> => { const b = new Float32Array(a.length * 2); b.set(a); return b; }; this.at = grow(this.at); this.paint = grow(this.paint); this.skin = grow(this.skin); this.turn = grow(this.turn); }
  private kind: number = SURFACE.plain; private per = 1;
  /** What the next pieces are made of. */
  of(s: Surface): this { this.kind = SURFACE[s]; this.per = 1 / COVERS[s]; return this; }
  tri(a: readonly number[], b: readonly number[], c: readonly number[], colour: string, low = 1): void {
    this.room(); const n = this.n; this.n += 9; const rgb = colourOf(colour);
    // Laid flat along the surface: across it, and up the slope.
    const [ux, uy, uz, vx, vy, vz] = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!, c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!]; let nx = uy * vz - uz * vy; let ny = uz * vx - ux * vz; let nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const side = Math.hypot(nx, nz); const flat = side < 0.05; const tx = flat ? 1 : nz / side; const tz = flat ? 0 : -nx / side;
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c; const o = n + k * 3; const w = p[1]! < 0.3 ? low : 1;
      this.at[o] = p[0]!; this.at[o + 1] = p[1]!; this.at[o + 2] = p[2]!; this.turn[o] = nx; this.turn[o + 1] = ny; this.turn[o + 2] = nz;
      this.skin[o] = (p[0]! * tx + p[2]! * tz) * this.per; this.skin[o + 1] = (flat ? p[2]! : p[0]! * (-ny * tz) * -1 + p[1]! * (nz * tx - nx * tz) + p[2]! * (ny * tx) * -1) * this.per; this.skin[o + 2] = this.kind;
      this.paint[o] = rgb[0] * w; this.paint[o + 1] = rgb[1] * w; this.paint[o + 2] = rgb[2] * w;
    }
  }
  /** Bottom left, bottom right, top right, top left, as seen from the side it faces. */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], colour: string, low = 1): void { this.tri(a, b, c, colour, low); this.tri(a, c, d, colour, low); }
  /** A flat outline, seen from above. */
  flat(p: readonly P[], y: number, colour: string): void {
    const v = p.map(([x, z]) => new Vector2(x, z));
    for (const [a, b, c] of ShapeUtils.triangulateShape(v, []) as [number, number, number][]) { const [i, j, k] = [p[a]!, p[b]!, p[c]!]; const up = (j[0] - i[0]) * (k[1] - i[1]) - (k[0] - i[0]) * (j[1] - i[1]) > 0; const [m, n] = up ? [k, j] : [j, k]; this.tri([i[0], y, i[1]], [m[0], y, m[1]], [n[0], y, n[1]], colour); }
  }
  mesh(): BufferGeometry { const g = new BufferGeometry(); for (const [k, a] of [['position', this.at], ['color', this.paint], ['skin', this.skin], ['normal', this.turn]] as const) g.setAttribute(k, new BufferAttribute(a.slice(0, this.n), 3)); g.computeBoundingSphere(); return g; }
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
  for (const t of [h.of('concrete'), plain.of('concrete')]) {
    p.forEach((s, i) => { const e = p[(i + 1) % p.length]!; for (const [y0, y1, c] of [[0, 5, '#5b6a72'], [5, top * 0.5, '#dfe3e2'], [top * 0.5, top * 0.56, '#7f939c'], [top * 0.56, top, '#eceeec']] as const) t.quad([e[0], y0, e[1]], [s[0], y0, s[1]], [s[0], y1, s[1]], [e[0], y1, e[1]], c); });
    t.flat(p, top, '#d3d8d7');
    const m = p.reduce<[number, number]>((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]); t.flat(p.map((q) => [m[0] + (q[0] - m[0]) * 0.5, m[1] + (q[1] - m[1]) * 0.42] as const), top + 0.15, '#6da24f');
  }
}

/** Drawn whole with the landmarks, so it can be seen from a mile off. */
const KNOWN_BOWLS = LANDMARKS.filter((l) => l.outline).map((l) => toMetres(l.city, l.at[0], l.at[1]));
const isLandmark = (sq: MapSquare, p: readonly P[]): boolean => { const [x, z] = [sq.x * CHUNK + p[0]![0], sq.z * CHUNK + p[0]![1]]; return KNOWN_BOWLS.some((m) => Math.hypot(m.x - x, m.z - z) < 220); };

const inside = (p: readonly P[], x: number, z: number): boolean => { let on = false; p.forEach((a, i) => { const b = p[(i + 1) % p.length]!; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) on = !on; }); return on; };
const offLine = (p: readonly P[], x: number, z: number): number => { let best = Infinity; for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i]!, p[i + 1]!]; const [dx, dz] = [b[0] - a[0], b[1] - a[1]]; const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); best = Math.min(best, Math.hypot(a[0] + dx * k - x, a[1] + dz * k - z)); } return best; };
const T = (1 + Math.sqrt(5)) / 2; const KNOBS = ([[-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0], [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T], [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1]] as const).map((v) => v.map((x) => x / Math.hypot(1, T)));
const SIDES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] as const;
/** The tree up close: a bent trunk and five uneven clumps, darker underneath. */
function bigTree(h: Heap, x: number, z: number, size: number, leaf: string, trunk: string, roll: () => number, lift = 0): void {
  h.of('plain'); for (let i = 0; i < 6; i++) { const [a, b] = [(i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2]; h.quad([x + Math.cos(b) * 0.2 * size, 0, z + Math.sin(b) * 0.2 * size], [x + Math.cos(a) * 0.2 * size, 0, z + Math.sin(a) * 0.2 * size], [x + Math.cos(a) * 0.1 * size, 3.4 * size + lift, z + Math.sin(a) * 0.1 * size], [x + Math.cos(b) * 0.1 * size, 3.4 * size + lift, z + Math.sin(b) * 0.1 * size], trunk); }
  h.of('grass'); const spin = roll() * 6.3;
  for (let k = 0; k < 6; k++) {
    const a = spin + (k / 5) * Math.PI * 2; const out = k === 5 ? 0 : 1.15 * size * (0.8 + roll() * 0.4); const r = (k === 5 ? 1.55 : 1.05 + roll() * 0.4) * size; const [cx, cy, cz] = [x + Math.cos(a) * out, (k === 5 ? 4.9 : 3.1 + roll() * 1.1) * size + lift, z + Math.sin(a) * out];
    const pts = KNOBS.map((v) => { const w = r * (0.8 + roll() * 0.4); return [cx + v[0]! * w, cy + v[1]! * w * 0.82, cz + v[2]! * w]; });
    for (const [i, j, m] of SIDES) { const mid = (pts[i]![1]! + pts[j]![1]! + pts[m]![1]!) / 3 - cy; h.tri(pts[i]!, pts[j]!, pts[m]!, blend(leaf, mid > 0 ? '#93a05a' : '#141a10', Math.min(0.45, Math.abs(mid / r) * (mid > 0 ? 0.3 : 0.55)))); }
  }
}
/** A trunk and two rough crowns: about fifty triangles, so a park can have plenty. */
function tree(h: Heap, x: number, z: number, size: number, leaf: string, trunk: string): void {
  const n = 5; const ringAt = (y: number, r: number, turn = 0): number[][] => Array.from({ length: n }, (_, i) => { const a = ((i + turn) / n) * Math.PI * 2; return [x + Math.cos(a) * r, y * size, z + Math.sin(a) * r]; });
  const band = (a: number[][], b: number[][], c: string): void => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; h.quad(a[j]!, a[i]!, b[i]!, b[j]!, c); } };
  h.of('plain'); band(ringAt(0, 0.2), ringAt(2.4, 0.13), trunk);
  h.of('grass'); const [a, b, c] = [ringAt(1.9, 0.9 * size), ringAt(3.4, 1.9 * size, 0.5), ringAt(5, 1.3 * size)]; band(a, b, leaf); band(b, c, leaf); for (let i = 0; i < n; i++) { const j = (i + 1) % n; h.tri(c[j]!, c[i]!, [x, 5.9 * size, z], leaf); h.tri(a[i]!, a[j]!, [x, 1.7 * size, z], leaf); }
}

/** What went up from the nineties on: pale panels, zinc, and brick that is only a skin. */
const MODERN = ['#b7b2a6', '#8b8f92', '#9c6f55', '#cfcabd', '#6b7175', '#a58f76'];
function building(h: Heap, plain: Heap, b: MapBuilding, p: readonly P[], look: Look, seed: number, road: (x: number, z: number) => number, town: Character, /** Does somebody trade from the ground floor of a wall here, facing this way? */ trades: (x: number, z: number, nx: number, nz: number) => boolean, boards: Board[], names: number): void {
  if (b.k === 'stadium') { stadium(h, plain, p, b.h / 10); return; }
  const top = b.h / 10; const pick = (l: readonly string[], n: number): string => l[(seed >>> n) % l.length]!;
  const modern = b.k === 'big' && (top > 17 || (b.from ?? 0) >= 1995); const [skin, tint] = wallOf(town, seed); const wall = modern ? pick(MODERN, 3) : look.snow ? blend(tint, '#e9eef0', 0.08) : tint; const fabric: Surface = modern ? 'concrete' : skin; const cover: Surface = b.k === 'big' ? 'concrete' : 'tiles'; const trim = pick(town.trims, 7); const roof = pick(town.roofs, 9); const shop = pick(look.signs, 11);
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
    put(h.of(fabric), 0, 1, 0, top, 0, wall, 0.72); put(plain.of(fabric), 0, 1, 0, top, 0, wall, 0.72); h.of('plain');
    if (l < 2.2 || top < 3.5) return;
    if (l > 3.4 && top >= 4.4 && trades((s[0] + e[0]) / 2, (s[1] + e[1]) / 2, dz / l, -dx / l)) {
      shopfronts(h, s, [dx / l, dz / l], l, look, seed, boards, names, town.blinds);
      const floor = 3.45; const up = Math.max(top > 5.2 ? 1 : 0, Math.floor((top + 0.3 - floor) / 2.9)); const tall = Math.min(1.7, top - floor - 0.75); const n = Math.max(1, Math.round(l / 3.1));
      for (let y = 0; y < up; y++) for (let k = 0; k < n; k++) { const c = (k + 0.5) / n; const half = 0.55 / l; const y0 = floor + y * 2.9; const on = look.lamps && ((seed >>> (k % 9)) + y * 7 + i) % 5 < 2; put(h, c - half - 0.1 / l, c + half + 0.1 / l, y0 + 0.4, y0 + 0.4 + tall, 0.03, trim); put(h.of(on ? 'lit' : 'glass'), c - half, c + half, y0 + 0.5, y0 + 0.3 + tall, 0.06, on ? look.lit : '#2b3a42'); h.of('plain'); put(h, c - half, c + half, y0 + 0.4 + tall * 0.52, y0 + 0.47 + tall * 0.52, 0.08, trim); }
      if (top < 14) put(h, 0, 1, top - 0.3, top, 0.14, trim); return;
    }
    if (i === front) { row(h, s, [dx / l, dz / l], l, nearest, top, look, seed, wall, trim, fabric, (seed >>> 14) % 10 < town.terrace, town.bays, town.facade === 'stucco' ? '#e2ddd1' : (seed % 3 ? '#cfc8b8' : wall), town.bay ?? 'wall', town.hedges); return; }
    if (modern && l > 5) {
      if (top > 12) for (let y = 0; y < Math.floor(top / 3.05); y++) put(plain, 0.02, 0.98, y * 3.05 + 0.5, y * 3.05 + 2.6, 0.06, '#56646c');
      const m = Math.max(1, Math.round(l / 3.3)); const lit = (y: number, k: number): boolean => look.lamps && (Math.imul(seed ^ (y * 31 + k * 7 + i), 2654435761) >>> 28) < 6;
      for (let y = 0; y < Math.floor(top / 3.05); y++) { const y0 = y * 3.05; put(h, 0, 1, y0 + 2.86, y0 + 3.05, 0.1, y ? '#5d6164' : '#3b3f42'); for (let k = 0; k < m; k++) { const wide = (k + seed) % 3 ? 0.62 : 0.86; const [a, z] = [(k + (1 - wide) / 2) / m, (k + (1 + wide) / 2) / m]; const on = lit(y, k); put(h.of(on ? 'lit' : 'glass'), a, z, y0 + 0.35, y0 + 2.7, 0.05, on ? look.lit : '#33424b'); h.of('plain'); put(h, a - 0.03 / l, a + 0.05 / l, y0 + 0.3, y0 + 2.75, 0.09, '#2c3033'); put(h, (a + z) / 2, (a + z) / 2 + 0.07 / l, y0 + 0.35, y0 + 2.7, 0.08, '#2c3033'); if (wide > 0.8 && y) for (const o of [0.95]) { put(h, a, z, y0 + 0.02, y0 + 0.14, o, '#54585b'); put(h.of('glass'), a, z, y0 + 0.14, y0 + 1.1, o, '#5f7078'); h.of('plain'); } } }
      return;
    }
    const step = b.k === 'big' ? 4.2 : 2.9; const n = Math.max(1, Math.floor(l / step)); const w = Math.min(0.42, 0.7 / (l / n)) * (b.k === 'big' ? 1.6 : 1);
    if (b.k === 'shop' && l > 4 && top < 4.4) { put(h.of(look.lamps ? 'lit' : 'glass'), 0.02, 0.98, 0.4, 2.5, 0.05, look.lamps ? look.lit : '#33444c'); h.of('plain'); for (let q = 1; q < Math.round(l / 1.6); q++) put(h, q / Math.round(l / 1.6) - 0.05 / l, q / Math.round(l / 1.6) + 0.05 / l, 0.3, 2.55, 0.09, shop); put(h, 0, 1, 2.55, 3.15, 0.12, shop); }
    for (let y = 0; y < floors; y++) for (let k = 0; k < n; k++) {
      const c = (k + 0.5) / n; const half = Math.min(0.45 / n, w / 2 / n * 1.4); const lit = look.lamps && ((seed >>> (k % 9)) + y * 7 + i) % 5 < 2;
      put(h, c - half - 0.1 / l, c + half + 0.1 / l, y * 2.9 + 0.8, y * 2.9 + 2.35, 0.03, trim); put(h.of(lit ? 'lit' : 'glass'), c - half, c + half, y * 2.9 + 0.9, y * 2.9 + 2.25, 0.06, lit ? look.lit : '#2b3a42'); h.of('plain'); put(h, c - half, c + half, y * 2.9 + 1.72, y * 2.9 + 1.79, 0.08, trim); if (b.k !== 'big') put(h, c - 0.03 / l, c + 0.03 / l, y * 2.9 + 0.9, y * 2.9 + 1.72, 0.08, trim);
      const stone = blend(trim, '#8d8577', 0.35);
      put(h, c - half - 0.16 / l, c + half + 0.16 / l, y * 2.9 + 0.72, y * 2.9 + 0.8, 0.11, stone);
      put(h, c - half - 0.07 / l, c + half + 0.07 / l, y * 2.9 + 2.35, y * 2.9 + 2.44, 0.05, stone);
    }
  });
  h.of(cover).flat(p, top, roof); plain.of(cover).flat(p, top, roof);
  if (!pitched) return;
  // A ridge along the longer side.
  const rise = Math.min(3.4, f.b * 0.75); const o = 0.3; const at = (s: number, t: number, y: number): number[] => [f.m[0] + f.u[0] * s - f.u[1] * t, y, f.m[1] + f.u[1] * s + f.u[0] * t];
  const [A, B] = [f.a + 0.1, f.b + o]; const [r0, r1] = [at(-A, 0, top + rise), at(A, 0, top + rise)];
  h.of('brick'); if (b.k === 'home') { const [cx, , cz] = at(f.a - 0.7, 0, 0) as [number, number, number]; const y = top + rise; for (const [ax, az, bx, bz] of [[-0.4, -0.4, 0.4, -0.4], [0.4, -0.4, 0.4, 0.4], [0.4, 0.4, -0.4, 0.4], [-0.4, 0.4, -0.4, -0.4]] as const) h.quad([cx + bx, y - 1, cz + bz], [cx + ax, y - 1, cz + az], [cx + ax, y + 1, cz + az], [cx + bx, y + 1, cz + bz], '#8a5a48'); h.flat([[cx - 0.4, cz - 0.4], [cx + 0.4, cz - 0.4], [cx + 0.4, cz + 0.4], [cx - 0.4, cz + 0.4]], y + 1, '#5c4238'); }
  for (const t of [h.of('tiles'), plain.of('tiles')]) {
    t.quad(at(-A, B, top - 0.1), at(A, B, top - 0.1), r1, r0, roof); t.quad(at(A, -B, top - 0.1), at(-A, -B, top - 0.1), r0, r1, roof);
    t.of(fabric); t.tri(at(-A, -B, top - 0.1), at(-A, B, top - 0.1), r0, wall); t.tri(at(A, B, top - 0.1), at(A, -B, top - 0.1), r1, wall);
  }
}

/**
 * The front of a house, or of a whole row of them: each has its own door, a bay window up both floors, a low wall and a
 * gate. Between the wars London built these by the hundred thousand, and they are most of what its suburbs look like.
 */
function row(h: Heap, s: P, u: P, l: number, away: number, top: number, look: Look, seed: number, wall: string, trim: string, fabric: Surface, flat: boolean, baysShare: number, upper: string, bayFinish: 'wall' | 'stucco' = 'wall', hedges?: number): void {
  const n = Math.max(1, Math.round(l / PLOT)); const w = l / n; const floors = Math.max(1, Math.min(4, Math.floor((top + 0.3) / 2.9))); const bays = !flat && w > 4.4 && ((seed >>> 4) % 100) / 100 < baysShare;
  const yard = Math.min(9, away - 7); const at = (d: number, out: number, y: number): number[] => [s[0] + u[0] * d + u[1] * out, y, s[1] + u[1] * d - u[0] * out];
  const face = (a: number, ao: number, b: number, bo: number, y0: number, y1: number, c: string): void => h.quad(at(b, bo, y0), at(a, ao, y0), at(a, ao, y1), at(b, bo, y1), c);
  for (let k = 0; k < n; k++) {
    const mix = Math.imul(seed ^ (k + 1) * 7919, 2654435761) >>> 0; const flip = k % 2 === 1; const x = (d: number): number => k * w + (flip ? w - d : d); const span = (a: number, b: number): [number, number] => { const [p, q] = [x(a), x(b)]; return p < q ? [p, q] : [q, p]; };
    const lit = (y: number): boolean => look.lamps && ((mix >>> (4 + y * 3)) & 3) < 2;
    const stone = blend(trim, '#8d8577', 0.38);
    const pane = (a: number, ao: number, b: number, bo: number, y: number, on: boolean, tall = 1.45): void => {
      const m = 0.09;
      face(a, ao + 0.04, b, bo + 0.04, y, y + tall, trim);
      // A stone sill under it and a lintel over it, both a little proud of the wall.
      face(a - 0.07, ao + 0.16, b + 0.07, bo + 0.16, y - 0.1, y, stone);
      h.quad(at(b + 0.07, bo + 0.16, y), at(a - 0.07, ao + 0.16, y), at(a - 0.07, ao + 0.04, y), at(b + 0.07, bo + 0.04, y), stone);
      face(a - 0.06, ao + 0.05, b + 0.06, bo + 0.05, y + tall, y + tall + 0.13, stone);
      const [p, q] = [a + (b - a) * (m / Math.max(0.3, b - a)), b - (b - a) * (m / Math.max(0.3, b - a))];
      const [po, qo] = [ao + (bo - ao) * 0.12, bo - (bo - ao) * 0.12];
      face(p, po + 0.07, q, qo + 0.07, y + 0.09, y + tall - 0.09, trim);
      h.of(on ? 'lit' : 'glass');
      face(p, po + 0.08, q, qo + 0.08, y + 0.09, y + tall * 0.66, on ? look.lit : '#2b3a42');
      face(p, po + 0.08, q, qo + 0.08, y + tall * 0.7, y + tall - 0.09, on ? look.lit : '#2b3a42');
      h.of('plain');
      // Glazing bars: a sash split up the middle on both halves, not one flat sheet of glass.
      const [mid, mo] = [(p + q) / 2, (po + qo) / 2];
      face(mid - 0.025, mo + 0.09, mid + 0.025, mo + 0.09, y + 0.09, y + tall * 0.66, trim);
      face(mid - 0.02, mo + 0.09, mid + 0.02, mo + 0.09, y + tall * 0.7, y + tall - 0.09, trim);
    };
    // A town terrace: stucco to the first floor, a balcony of thin iron over it, and a cornice instead of eaves.
    if (flat) {
      h.of('render'); face(k * w, 0.03, (k + 1) * w, 0.03, 0, 2.86, '#ddd8cb'); face(k * w, 0.12, (k + 1) * w, 0.12, 2.86, 3.02, '#cfc9bb'); if (floors > 2) face(k * w, 0.16, (k + 1) * w, 0.16, top - 0.5, top - 0.22, '#d8d2c4');
      h.of('plain'); if (floors > 2) { const [a, b] = span(0.45, w - 0.4); h.quad(at(b, 0.55, 3.04), at(a, 0.55, 3.04), at(a, 0, 3.04), at(b, 0, 3.04), '#8f8a80'); for (const y of [3.1, 3.8]) face(a, 0.56, b, 0.56, y, y + 0.05, '#1d1f21'); for (let q = a; q < b; q += 0.24) face(q, 0.56, q + 0.035, 0.56, 3.05, 3.84, '#1d1f21'); }
    }
    // A plinth at the foot of the wall and a band at first-floor level break up the big flat face.
    if (!flat) { h.of(fabric); face(k * w, 0.045, (k + 1) * w, 0.045, 0, 0.6, blend(wall, '#6a6258', 0.34)); h.of('plain'); face(k * w, 0.045, (k + 1) * w, 0.045, 2.84, 2.94, blend(trim, '#8d8577', 0.3)); }
    // The door, under a small porch roof.
    const [d0, d1] = span(0.55, 1.6); const door = look.doors[(mix >>> 7) % look.doors.length]!; face(d0 - 0.14, 0.05, d1 + 0.14, 0.05, 0, 2.45, trim); face(d0, 0.09, d1, 0.09, 0, 2.05, door); h.of('glass'); face(d0 + 0.2, 0.11, d1 - 0.2, 0.11, 1.35, 1.85, '#3a4a50'); face(d0, 0.09, d1, 0.09, 2.12, 2.36, '#3a4a50'); h.of('plain');
    if (!flat) { h.quad(at(d1 + 0.3, 0.75, 2.5), at(d0 - 0.3, 0.75, 2.5), at(d0 - 0.3, 0.02, 2.85), at(d1 + 0.3, 0.02, 2.85), '#5b463c'); face(d0 - 0.3, 0.8, d1 + 0.3, 0.8, 2.38, 2.5, trim); } if (flat) { h.quad(at(d1 + 0.25, 0.7, 2.62), at(d0 - 0.25, 0.7, 2.62), at(d0 - 0.25, 0.03, 2.62), at(d1 + 0.25, 0.03, 2.62), '#e2ddd0'); for (const q of [d0 - 0.22, d1 + 0.08]) face(q, 0.62, q + 0.14, 0.62, 0, 2.5, '#e2ddd0'); } face(d0 - 0.3, 0.75, d1 + 0.3, 0.75, 2.4, 2.5, trim);
    const [b0, b1] = span(w * 0.42, w - 0.45); const out = bays ? 0.75 : 0;
    for (let y = 0; y < floors; y++) {
      const y0 = y * 2.9; const deep = y < 2 ? out : 0;
      if (deep) { const e = 0.6; const stucco = bayFinish === 'stucco'; h.of(stucco || y ? 'render' : fabric); const c = stucco ? '#e6e1d5' : y ? upper : wall; for (const [a, ao, b, bo] of [[b0, 0, b0 + e, deep], [b0 + e, deep, b1 - e, deep], [b1 - e, deep, b1, 0]] as const) { face(a, ao, b, bo, y0, y0 + 2.9, c); h.of('plain'); pane(a, ao, b, bo, y0 + 0.85, lit(y), 1.55); h.of(stucco || y ? 'render' : fabric); } h.of('plain'); if (y === Math.min(1, floors - 1)) { h.of('tiles'); const r = (y + 1) * 2.9; h.quad(at(b1 - e, deep + 0.12, r), at(b0 + e, deep + 0.12, r), at(b0 + e, 0, r + 0.45), at(b1 - e, 0, r + 0.45), '#5f463b'); h.tri(at(b0 + e, deep + 0.12, r), at(b0 - 0.1, 0, r), at(b0 + e, 0, r + 0.45), '#5f463b'); h.tri(at(b1 + 0.1, 0, r), at(b1 - e, deep + 0.12, r), at(b1 - e, 0, r + 0.45), '#5f463b'); h.of('plain'); } } else if (flat) { const mid = (b0 + b1) / 2; const tall = y === 1 ? 2 : y === 0 ? 1.7 : 1.3; for (const q of b1 - b0 > 2.6 ? [mid - 0.85, mid + 0.85] : [mid]) pane(q - 0.52, 0.02, q + 0.52, 0.02, y0 + (y === 1 ? 0.35 : 0.8), lit(y), tall); } else pane(b0 + 0.2, 0, b1 - 0.2, 0, y0 + 0.85, lit(y));
      if (y) { const [a, b] = span(0.6, 1.55); pane(a, 0, b, 0, y0 + 0.95, lit(y + 2), 1.2); }
    }
    // A downpipe between neighbours, and the wall, the hedge or the parked-on concrete in front.
    face(k * w + 0.03, 0.12, k * w + 0.14, 0.12, 0, top, '#26282a');
    if (flat && yard > 0.9) { const o = Math.min(yard, 1.6); const [g0, g1] = span(0.5, 1.65); for (const [a, b] of [[k * w, g0], [g1, (k + 1) * w]] as const) if (b - a > 0.3) { face(a, o, b, o, 0.95, 1, '#1d1f21'); face(a, o, b, o, 0, 0.14, '#b8b2a4'); for (let q = a; q < b; q += 0.2) face(q, o, q + 0.03, o, 0.1, 1.12, '#1d1f21'); } }
    else if (yard > 1.6 && (hedges === undefined ? mix % 5 : mix % 37)) { const hedge = hedges === undefined ? mix % 5 === 1 : (mix % 100) / 100 < hedges; const high = hedge ? 1.25 : 0.75; const [g0, g1] = span(0.5, 1.55); h.of(hedge ? 'grass' : 'brick'); const c = hedge ? '#3f5229' : blend(wall, '#5c4a40', 0.25); for (const [a, b] of [[k * w, g0], [g1, (k + 1) * w]] as const) if (b - a > 0.2) { face(a, yard, b, yard, 0, high, c); face(b, yard - 0.24, a, yard - 0.24, 0, high, c); h.quad(at(b, yard, high), at(a, yard, high), at(a, yard - 0.24, high), at(b, yard - 0.24, high), blend(c, '#cfc8b8', 0.25)); } h.of('slabs'); h.quad(at(g1, yard, 0.07), at(g0, yard, 0.07), at(g0, 0, 0.07), at(g1, 0, 0.07), '#8d877c'); h.of('plain'); }
  }
}


/**
 * A run of shops along a wall: each has its own window, door, colours and name. The glass is set in a frame over a low
 * wall, and some have a blind out over the pavement.
 */
function shopfronts(h: Heap, s: P, u: P, l: number, look: Look, seed: number, boards: Board[], names: number, blindShare: number): void {
  const n = Math.max(1, Math.round(l / 6.2)); const w = l / n; const at = (d: number, out: number, y: number): number[] => [s[0] + u[0] * d + u[1] * out, y, s[1] + u[1] * d - u[0] * out];
  const face = (a: number, b: number, out: number, y0: number, y1: number, c: string): void => h.quad(at(b, out, y0), at(a, out, y0), at(a, out, y1), at(b, out, y1), c);
  for (let k = 0; k < n; k++) {
    const mix = Math.imul(seed ^ (k + 3) * 7919, 2654435761) >>> 0; const name = (mix >>> 6) % names; const c = boardColour(name); const [a, b] = [k * w, (k + 1) * w]; const shut = mix % 11 === 0;
    const frame = c === '#e6dfcd' ? '#3a3d40' : blend(c, '#101214', 0.25); const flip = mix & 1; const door: P = flip ? [a + 0.45, a + 1.45] : [b - 1.45, b - 0.45]; const glass: P = flip ? [a + 1.6, b - 0.4] : [a + 0.4, b - 1.6];
    h.of('plain'); face(a, b, 0.05, 0, 3.3, frame); for (const q of [a, b - 0.24]) face(q, q + 0.24, 0.12, 0, 3.4, blend(frame, '#d6cfbf', 0.35));
    if (shut) { for (let y = 0.1; y < 2.5; y += 0.2) face(a + 0.35, b - 0.35, 0.1, y, y + 0.17, '#9a9d9c'); }
    else {
      const wide = glass[1] - glass[0]; const panes = Math.max(1, Math.round(wide / 1.7)); const on = look.lamps && mix % 5 !== 0;
      for (let q = 0; q < panes; q++) { const [x0, x1] = [glass[0] + (wide * q) / panes + 0.05, glass[0] + (wide * (q + 1)) / panes - 0.05]; h.of(on ? 'lit' : 'glass'); face(x0, x1, 0.09, 0.5, 2.45, on ? look.lit : '#2f4048'); h.of('plain'); if ((mix >>> (q + 9)) & 1) face(x0 + 0.12, x1 - 0.12, 0.1, 0.5, 0.95 + ((mix >>> (q + 12)) & 3) * 0.12, ['#a8623c', '#c9b98d', '#6b7f5a', '#8d4f5c'][(mix >>> (q * 2 + 14)) & 3]!); }
      h.of(on ? 'lit' : 'glass'); face(door[0], door[1], 0.07, 0.12, 2.15, on ? blend(look.lit, '#8a6a3a', 0.35) : '#25333a'); h.of('plain'); face(door[0] + 0.42, door[0] + 0.46, 0.1, 0.9, 1.3, '#c9c4b6');
    }
    // The board, and the name on it.
    face(a + 0.06, b - 0.06, 0.2, 2.62, 3.28, c); h.quad(at(b - 0.06, 0.2, 3.28), at(a + 0.06, 0.2, 3.28), at(a + 0.06, 0, 3.4), at(b - 0.06, 0, 3.4), '#6a675f');
    const long = Math.min(w - 0.3, 4.9); const p = at((a + b) / 2 - long / 2 + long, 0.22, 2.65); boards.push({ x: p[0]!, y: p[1]!, z: p[2]!, ux: -u[0], uz: -u[1], wide: long, high: 0.6, name });
    if (!shut && ((mix >>> 21) % 100) / 100 < blindShare) for (let q = a + 0.3, z = 0; q < b - 0.4; q += 0.5, z++) { const e = Math.min(b - 0.3, q + 0.5); const col = z % 2 ? '#e9e3d3' : c === '#e6dfcd' ? '#7a2a26' : c; h.quad(at(e, 1.45, 2.3), at(q, 1.45, 2.3), at(q, 0.2, 2.68), at(e, 0.2, 2.68), col); face(q, e, 1.45, 2.12, 2.3, col); }
  }
}

export interface Stood { x: number; z: number; turn: number }
/** `lamps` and `cars` are only places to put one; the streamer draws them all with one shape each. */
export interface SquareParts { boards?: BufferGeometry; plates?: { geom: BufferGeometry; names: string[] }; near: BufferGeometry; far: BufferGeometry; lamps: Stood[]; cars: Stood[]; props: Partial<Record<PropKind, Stood[]>> }
export function squareMeshes(sq: MapSquare, look: Look, year: number, keep: 1 | -1 = -1): SquareParts { const work = squareWork(sq, look, year, keep); for (;;) { const s = work.next(); if (s.done) return s.value; } }
/** The same, a little at a time: each `next()` is under a millisecond or so, so it can be spread over frames. */
export function* squareWork(sq: MapSquare, look: Look, year: number, keep: 1 | -1 = -1): Generator<undefined, SquareParts> {
  const near = new Heap(); const far = new Heap(); const S = 250; const boards: Board[] = []; const names = namesIn(year).length;
  const town = characterOf(sq.x, sq.z); const pave = town.paving ?? look.pavement; const kerb = town.kerb ?? town.paving ?? look.kerb;
  const both = (go: (h: Heap) => void): void => { go(near); go(far); };
  both((h) => h.of('slabs').flat([[0, 0], [S, 0], [S, S], [0, S]], 0, '#b7b09f'));
  const colour = { garden: blend(look.grass, '#b7b09f', 0.35), grass: look.grass, water: '#6f9fb5', rail: '#8a8378', paved: '#8f8f8d' } as const;
  for (const k of ['garden', 'paved', 'rail', 'grass', 'water'] as const) for (const g of sq.ground) if (g.k === k) both((h) => h.of(k === 'paved' || k === 'rail' ? 'tarmac' : k === 'water' ? 'glass' : 'grass').flat(pairs(g.p), { garden: 0.02, paved: 0.03, rail: 0.04, grass: 0.05, water: 0.06 }[k], colour[k]));
  const boxOf = (p: readonly P[]): { x0: number; x1: number; z0: number; z1: number } => ({ x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), z0: Math.min(...p.map((q) => q[1])), z1: Math.max(...p.map((q) => q[1])) });
  const roads = sq.roads.map((r) => { const p = pairs(r.p); return { r, p, w: r.w / 10, box: boxOf(p) }; });
  const by = (b: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number, r: number): boolean => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r;
  for (const { r, p, w } of roads) if (r.c === 'path') { ribbon(near.of('slabs'), p, w, 0.08, pave); if (w >= PROMENADE) ribbon(far.of('slabs'), p, w, 0.08, pave); }
  for (const { r, p, w } of roads) if (r.c === 'main' || r.c === 'street') { ribbon(near.of('slabs'), p, w + 5, 0.09, pave); for (const e of [p[0]!, p.at(-1)!]) round(near, e, w / 2 + 2.5, 0.09, pave); }
  for (const { r, p, w } of roads) if (r.c !== 'path') both((h) => { ribbon(h.of('tarmac'), p, w, 0.13, look.road); for (const e of [p[0]!, p.at(-1)!]) round(h, e, w / 2, 0.13, look.road); });
  yield; near.of('plain');
  // Kerb stones, and on the main roads two yellow lines: nowhere to stop.
  const along = (p: readonly P[], off: number): P[] => p.map((q, i) => { const [a, b] = [p[Math.max(0, i - 1)]!, p[Math.min(p.length - 1, i + 1)]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - ((b[1] - a[1]) / l) * off, q[1] + ((b[0] - a[0]) / l) * off]; });
  const meets = (me: number, x: number, z: number): boolean => roads.some((r, i) => i !== me && r.r.c !== 'path' && by(r.box, x, z, r.w / 2 + 0.6) && offLine(r.p, x, z) < r.w / 2 + 0.6);
  for (const [me, { r, p, w }] of roads.entries()) { yield; if (r.c !== 'main' && r.c !== 'street') continue; for (const s of [-1, 1]) for (const [off, wide, y, c] of r.c === 'main' && year >= 1960 ? ([[w / 2 + 0.07, 0.16, 0.15, kerb], [w / 2 - 0.35, 0.09, 0.145, '#e2b93b'], [w / 2 - 0.55, 0.09, 0.145, '#e2b93b']] as const) : ([[w / 2 + 0.07, 0.16, 0.15, kerb]] as const)) { const e = along(p, s * off); for (let i = 0; i + 1 < e.length; i++) { const [a, b] = [e[i]!, e[i + 1]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(1, Math.round(l / 5)); for (let k = 0; k < n; k++) { const at = (q: number): P => [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]; const m = at((k + 0.5) / n); if (!meets(me, m[0], m[1])) ribbon(near, [at(k / n), at((k + 1) / n)], wide, y, c); } } } }
  // White lines: down the middle where traffic comes both ways, between lanes where it does not.
  for (const { r, p, w } of roads) if (r.c === 'trunk' || r.c === 'main' || (r.c === 'street' && w >= 6)) {
    if (r.one && w < 6) continue;
    let gone = 0; const total = p.reduce((a, q, i) => (i ? a + Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) : 0), 0);
    for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i]!, p[i + 1]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = Math.ceil(gone / 6) * 6 - gone; d + 2 < l; d += 6) { if (gone + d < 8 || gone + d > total - 9) continue; const at = (k: number): P => [a[0] + ((b[0] - a[0]) * k) / l, a[1] + ((b[1] - a[1]) * k) / l]; ribbon(near, [at(d), at(d + 2.2)], 0.14, 0.15, look.line); } gone += l; }
  }
  const road = (x: number, z: number): number => { let d = Infinity; for (const r of roads) if (r.r.c !== 'path' && r.r.c !== 'lane') d = Math.min(d, offLine(r.p, x, z)); return d; };
  // Trees in the parks, and here and there in gardens; never in a road or a house.
  const roll = steady(Math.imul(sq.x, 73856093) ^ Math.imul(sq.z, 19349663)); const homes = sq.buildings.map((b) => { const p = pairs(b.p); return { k: b.k, p, ring: [...p, p[0]!], box: boxOf(p) }; });
  const room = (x: number, z: number, r: number): boolean => !homes.some((h) => by(h.box, x, z, r) && (inside(h.p, x, z) || offLine(h.ring, x, z) < r));
  // A grass verge between the kerb and the pavement, on districts whose home streets have one. Trees stand in it.
  const verge = town.verge ?? 0;
  if (verge > 0) for (const [me, { r, p, w }] of roads.entries()) {
    if (r.c !== 'street' || w < 4) continue; yield;
    for (const s of [-1, 1]) {
      const e = along(p, s * (w / 2 + verge / 2));
      for (let i = 0; i + 1 < e.length; i++) {
        const [a, b] = [e[i]!, e[i + 1]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(1, Math.round(l / 5));
        for (let k = 0; k < n; k++) {
          const at = (q: number): P => [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]; const m = at((k + 0.5) / n);
          if (!meets(me, m[0], m[1]) && room(m[0], m[1], verge / 2 - 0.05)) ribbon(near.of('grass'), [at(k / n), at((k + 1) / n)], verge, 0.094, look.grass);
        }
      }
    }
  }
  if (verge > 0) near.of('plain');
  for (const g of sq.ground) if (g.k === 'grass' || g.k === 'garden') {
    yield;
    const p = pairs(g.p); const xs = p.map((q) => q[0]); const zs = p.map((q) => q[1]); const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    for (let n = Math.min(84, Math.round((((x1 - x0) * (z1 - z0)) / (g.k === 'grass' ? 420 : 700)) * town.green)); n > 0; n--) {
      const [x, z, size, leaf] = [x0 + roll() * (x1 - x0), z0 + roll() * (z1 - z0), (0.8 + roll() * 0.7) * (town.trees ?? 1), look.leaves[Math.floor(roll() * look.leaves.length)]!];
      if (!inside(p, x, z) || !room(x, z, 1.6) || roads.some((r) => by(r.box, x, z, r.w / 2 + 2) && offLine(r.p, x, z) < r.w / 2 + 2)) continue;
      tree(far, x, z, size, leaf, look.trunk); bigTree(near, x, z, size, leaf, look.trunk, roll);
    }
  }
  // Wear on the road: dull wheel tracks in each lane, the odd repair patch, gullies at the kerbs and manhole covers.
  for (const [me, { r, p, w }] of roads.entries()) {
    if ((r.c !== 'main' && r.c !== 'trunk' && r.c !== 'street') || w < 5) continue; yield;
    const track = blend(look.road, '#121314', 0.14); const tar = blend(look.road, '#26272a', 0.24); const pale = blend(look.road, '#8a867d', 0.1);
    const lanes = r.one ? [-0.75, 0.75] : [-w / 4 - 0.72, -w / 4 + 0.72, w / 4 - 0.72, w / 4 + 0.72];
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i]!, p[i + 1]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.1) continue;
      const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const at = (d: number, off: number): P => [a[0] + dx * d - dz * off, a[1] + dz * d + dx * off];
      const clear = (x: number, z: number): boolean => !meets(me, x, z) && room(x, z, 0.3);
      const n = Math.max(1, Math.round(l / 5));
      for (let k = 0; k < n; k++) {
        const [d0, d1] = [(l * k) / n, (l * (k + 1)) / n]; const m = at((d0 + d1) / 2, 0); if (meets(me, m[0], m[1])) continue;
        near.of('tarmac'); for (const off of lanes) ribbon(near, [at(d0, off), at(d1, off)], 0.84, 0.135, track);
      }
      for (let d = 12 + roll() * 30; d < l - 7; d += 34 + roll() * 40) {
        const len = 2.2 + roll() * 3.4; const wide = Math.min(w - 2.2, 1.5 + roll() * 1.8); const off = (roll() - 0.5) * (w - wide - 1.8);
        const [x, z] = at(d + len / 2, off); if (!clear(x, z)) continue;
        near.of('tarmac'); ribbon(near, [at(d, off), at(d + len, off)], wide, 0.134, roll() < 0.7 ? tar : pale);
      }
      for (let d = 9 + roll() * 22; d < l - 4; d += 22 + roll() * 26) {
        const off = (roll() < 0.5 ? -1 : 1) * Math.min(w / 2 - 1, 0.9 + roll() * Math.max(0.2, w / 2 - 1.9)); const [x, z] = at(d, off);
        if (!clear(x, z)) continue;
        near.of('plain'); round(near, [x, z], 0.34, 0.147, '#393732'); round(near, [x, z], 0.26, 0.1485, '#242322');
      }
      for (const s of [-1, 1]) for (let d = 5 + roll() * 18; d < l - 3; d += 20 + roll() * 16) {
        const [x, z] = at(d, s * (w / 2 - 0.155)); if (!clear(x, z)) continue;
        near.of('plain'); ribbon(near, [at(d - 0.31, s * (w / 2 - 0.155)), at(d + 0.31, s * (w / 2 - 0.155))], 0.24, 0.149, '#232528');
      }
    }
  }
  // Zebra crossings on the main roads: at each side turning, a few steps back from the mouth, with white bars across the road.
  const onArc = (line: P[], s: number): { x: number; z: number; ux: number; uz: number } | undefined => {
    let gone = 0;
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i]!, line[i + 1]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue;
      if (s <= gone + l || i + 2 === line.length) { const k = Math.max(0, Math.min(1, (s - gone) / l)); return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l }; }
      gone += l;
    }
    return undefined;
  };
  for (const [me, { r, p, w }] of roads.entries()) {
    if ((r.c !== 'main' && r.c !== 'trunk') || w < 5 || w > 15) continue; yield;
    const joints: { s: number; mouth: number }[] = []; let gone = 0;
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i]!, p[i + 1]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue;
      for (const o of roads) { if (o === roads[me] || o.r.c === 'path' || o.r.c === 'lane') continue; for (const q of o.p) { const k = Math.max(0, Math.min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (l * l))); if (Math.hypot(a[0] + (b[0] - a[0]) * k - q[0], a[1] + (b[1] - a[1]) * k - q[1]) < w / 2 + o.w / 2) joints.push({ s: gone + k * l, mouth: o.w / 2 }); } }
      gone += l;
    }
    const total = gone; const laid = new Set<number>();
    for (const j of joints) for (const side of [-1, 1]) {
      const s = j.s + side * (j.mouth + 3.5);
      if (s < 4 || s > total - 4) continue;
      const tag = Math.round(s / 5); if (laid.has(tag)) continue;
      const [back, ahead] = [onArc(p, s - 1.5), onArc(p, s + 1.5)];
      if (!back || !ahead || back.ux * ahead.ux + back.uz * ahead.uz < 0.94) continue;
      if (joints.some((o) => Math.abs(o.s - s) < o.mouth + 3)) continue;
      const [px, pz] = [-back.uz, back.ux]; const span = w - 1.2; const half = span / 2;
      const corners: P[] = ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).map(([f, c]) => [back.x + back.ux * f * 1.6 + px * c * half, back.z + back.uz * f * 1.6 + pz * c * half] as const);
      if (corners.some(([x, z]) => roads.some((o, i) => i !== me && o.r.c !== 'path' && by(o.box, x, z, 1.5) && offLine(o.p, x, z) < o.w / 2 + 1.2))) continue;
      if (corners.some(([x, z]) => !room(x, z, 0.5))) continue;
      laid.add(tag);
      const bars = Math.max(4, Math.floor(span)); const pitch = span / bars;
      for (let b = 0; b < bars; b++) {
        const o = -half + pitch * (b + 0.5); const c: P = [back.x + px * o, back.z + pz * o];
        ribbon(near, [[c[0] - back.ux * 1.4, c[1] - back.uz * 1.4], [c[0] + back.ux * 1.4, c[1] + back.uz * 1.4]], pitch * 0.52, 0.154, look.line);
      }
    }
  }
  // Shops go where shops are: on anything the map calls one, and all along a high road.
  const high = roads.filter((r) => (r.r.c === 'main' || r.r.c === 'street') && /\b(High (Road|Street)|Broadway|Parade|Market)\b/.test(r.r.n ?? ''));
  const faces = (list: typeof roads, reach: number) => (x: number, z: number, nx: number, nz: number): boolean => list.some((r) => { const edge = r.w / 2; return by(r.box, x, z, edge + reach) && offLine(r.p, x, z) < edge + reach && offLine(r.p, x + nx * 2, z + nz * 2) < offLine(r.p, x, z) - 1.2; });
  const onHigh = faces(high, 11); const onAny = faces(roads, 22);
  // Nobody wrote down how tall most of them are, so the map guesses "a shed" for a small one. On a high road it is a shop with a flat over it.
  const fronts = (p: readonly P[]): boolean => p.some((s, k) => { const e = p[(k + 1) % p.length]!; const l = Math.hypot(e[0] - s[0], e[1] - s[1]); return l > 3.4 && onHigh((s[0] + e[0]) / 2, (s[1] + e[1]) / 2, (e[1] - s[1]) / l, -(e[0] - s[0]) / l); });
  for (const [i, was] of sq.buildings.entries()) { if (i % 3 === 0) yield; const p = pairs(was.p); const b = was.h < 44 && fronts(p) ? { ...was, h: 62 + (i % 4) * 3 } : was; if (standing(b, year) && !(b.k === 'stadium' && isLandmark(sq, p))) building(near, far, b, p, look, Math.imul(i + 1, 2654435761) ^ Math.imul(sq.x * 92821 + sq.z, 40503) >>> 0, road, town, b.k === 'stadium' ? () => false : b.k === 'shop' ? onAny : onHigh, boards, names); }
  // Street name plates: enamel boards on the walls beside a road, at the band between the ground and first floors.
  const plateCandidates: { x: number; z: number; y: number; ux: number; uz: number; wide: number; high: number; name: string; pick: number }[] = [];
  for (const [bi, was] of sq.buildings.entries()) {
    if (bi % 4 === 0) yield;
    if (was.k === 'stadium' || !standing(was, year)) continue;
    const top = was.h / 10; if (top < 4.2 || (was.k === 'big' && (top > 17 || (was.from ?? 0) >= 1995))) continue;
    const p = pairs(was.p);
    for (let i = 0; i < p.length; i++) {
      const s = p[i]!, e = p[(i + 1) % p.length]!; const [dx, dz] = [e[0] - s[0], e[1] - s[1]]; const l = Math.hypot(dx, dz); if (l < 4) continue;
      const [nx, nz] = [dz / l, -dx / l]; const wide = Math.min(l - 0.7, 1.7); if (wide < 0.9) continue;
      for (const along of l > 16 ? [0.25, 0.75] : [0.5]) {
        const [mx, mz] = [s[0] + dx * along, s[1] + dz * along]; let found: string | undefined;
        for (const r of roads) {
          if (r.r.c === 'path' || r.r.c === 'lane' || !r.r.n) continue;
          const out = offLine(r.p, mx + nx * 1.2, mz + nz * 1.2), back = offLine(r.p, mx - nx * 1.2, mz - nz * 1.2); if (out > back - 0.6) continue;
          const off = offLine(r.p, mx + nx * 0.25, mz + nz * 0.25); if (off < r.w / 2 + 0.45 || off > r.w / 2 + 5) continue;
          // The wall runs along the road, not across it.
          let near = Infinity; let square = 1;
          for (let k = 0; k + 1 < r.p.length; k++) { const [a, b] = [r.p[k]!, r.p[k + 1]!]; const [rx, rz] = [b[0] - a[0], b[1] - a[1]]; const rl = Math.hypot(rx, rz); if (rl < 0.05) continue; const u = Math.max(0, Math.min(1, ((mx - a[0]) * rx + (mz - a[1]) * rz) / (rl * rl))); const d = Math.hypot(a[0] + rx * u - mx, a[1] + rz * u - mz); if (d < near) { near = d; square = Math.abs(rx * nx + rz * nz) / rl; } }
          if (square > 0.45) continue;
          const name = plateName(r.r.n); if (name && name.length <= 28) { found = name; break; }
        }
        if (found) plateCandidates.push({ x: mx + nx * 0.07, z: mz + nz * 0.07, y: 3.55, ux: -dx / l, uz: -dz / l, wide, high: 0.3, name: found, pick: roll() });
      }
    }
  }
  const plateList: Plate[] = []; const plateNames: string[] = []; const plateAt: { x: number; z: number }[] = [];
  for (const c of plateCandidates.sort((a, b) => a.pick - b.pick)) {
    if (plateList.length >= 8 || plateAt.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 32)) continue;
    plateAt.push({ x: c.x, z: c.z });
    let name = plateNames.indexOf(c.name); if (name < 0) { name = plateNames.length; plateNames.push(c.name); }
    plateList.push({ x: c.x, y: c.y, z: c.z, ux: c.ux, uz: c.uz, wide: c.wide, high: c.high, name });
  }
  yield;
  // Lamps every thirty metres, on alternate sides; parked cars where people live, facing the way they would have pulled in.
  const lamps: Stood[] = []; const cars: Stood[] = []; const props: Partial<Record<PropKind, Stood[]>> = {};
  const shops = sq.buildings.filter((b) => b.k === 'shop').map((b) => pairs(b.p)[0]!); const busy = (x: number, z: number): boolean => shops.some((s) => Math.hypot(s[0] - x, s[1] - z) < 45);
  for (const [me, { r, p, w }] of roads.entries()) {
    yield; if (r.c === 'path' || r.c === 'lane') continue; let gone = 0;
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i]!, p[i + 1]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.1) continue; const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const angle = Math.atan2(dz, dx);
      const put = (d: number, off: number, list: Stood[], turn: number): void => { const [x, z] = [a[0] + dx * d - dz * off, a[1] + dz * d + dx * off]; if (x > 0 && z > 0 && x < S && z < S && !meets(me, x, z) && room(x, z, 0.01)) list.push({ x, z, turn }); };
      for (let d = Math.ceil(gone / 30) * 30 - gone; d < l; d += 30) { const s = Math.round((gone + d) / 30) % 2 ? 1 : -1; put(d, s * (w / 2 + 0.6), lamps, Math.atan2(-dz * s, dx * s) + (s > 0 ? Math.PI : Math.PI)); }
      if (r.c === 'street' && !r.one) for (let d = Math.ceil(gone / 6.4) * 6.4 - gone; d < l; d += 6.4) for (const s of [-1, 1] as const) if (roll() < (year < 1960 ? 0.05 : year < 1985 ? 0.16 : 0.34)) put(d, s * (w / 2 - 0.2), cars, s === keep ? angle : angle + Math.PI);
      // Street trees where the pavement has room for one, and the furniture: more of it where there are shops.
      if (r.c !== 'trunk') for (let d = Math.ceil((gone - 11) / 23) * 23 + 11 - gone; d < l; d += 23) for (const s of [-1, 1]) {
        const off = s * (w / 2 + (town.verge && town.verge > 0 ? town.verge / 2 : 1.25)); const [x, z] = [a[0] + dx * d - dz * off, a[1] + dz * d + dx * off]; const k = roll();
        if (d < 0 || x < 0 || z < 0 || x > S || z > S || meets(me, x, z) || roads.some((q, i) => i !== me && q.r.c !== 'path' && by(q.box, x, z, q.w / 2 + 5) && offLine(q.p, x, z) < q.w / 2 + 5)) continue;
        const shop = busy(x, z); const turn = Math.atan2(-dz * s, dx * s) + Math.PI;
        if (k < Math.min(0.62, (shop ? 0.3 : 0.42) * town.green) && room(x, z, 2.6)) { const leaf = look.leaves[Math.floor(roll() * look.leaves.length)]!; const size = (0.85 + roll() * 0.45) * (town.trees ?? 1); tree(far, x, z, size, leaf, look.trunk); bigTree(near, x, z, size, leaf, look.trunk, roll, 1.7); continue; }
        const kp = k < 0.42 ? k : Math.min(1, 0.42 + (k - 0.42) * town.props);
        const kind: PropKind | undefined = kp < 0.42 ? undefined : shop || r.c === 'main' ? (kp < 0.56 ? 'bin' : kp < 0.66 ? 'bench' : kp < 0.72 ? 'postbox' : kp < 0.77 ? 'phone' : kp < 0.86 && r.c === 'main' ? 'busstop' : kp < 0.9 && year > 1995 ? 'bikerack' : undefined) : kp < 0.46 ? 'postbox' : kp < 0.5 ? 'bin' : undefined;
        // A shelter belongs at the kerb, not across a house front or a garden wall.
        if (kind) {
          const [px, pz] = kind === 'busstop' ? [a[0] + dx * d - dz * s * (w / 2 + 0.72), a[1] + dz * d + dx * s * (w / 2 + 0.72)] : [x, z];
          let ok = !meets(me, px, pz) && room(px, pz, kind === 'busstop' ? 1.15 : 0.9);
          if (ok && kind === 'busstop') {
            const [bx, bz] = [px - dz * s * 1.35, pz + dx * s * 1.35];
            ok = room(bx, bz, 0.4) && !homes.some((h) => h.k === 'home' && by(h.box, bx, bz, 1.3) && (inside(h.p, bx, bz) || offLine(h.ring, bx, bz) < 1.3));
          }
          if (ok) (props[kind] ??= []).push({ x: px, z: pz, turn });
        }
      }
      gone += l;
    }
  }
  yield;
  // The wide walk up to a stadium: two rows of trees in grates, lamps with banners, seats, and bands across the paving.
  for (const [me, { r, p, w }] of roads.entries()) if (r.c === 'path' && w >= PROMENADE) {
    const total = p.reduce((a, q, i) => (i ? a + Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) : 0), 0); if (total < 25) continue; let gone = 0; const own = roads.filter((_, i) => i !== me && _.r.c !== 'path');
    for (let i = 0; i + 1 < p.length; i++) {
      yield; const [a, b] = [p[i]!, p[i + 1]!]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.1) continue; const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const on = (d: number, off: number): P => [a[0] + dx * d - dz * off, a[1] + dz * d + dx * off];
      const free = (q: P, size: number): boolean => q[0] > 0 && q[1] > 0 && q[0] < S && q[1] < S && room(q[0], q[1], size) && !own.some((o) => by(o.box, q[0], q[1], o.w / 2 + 3) && offLine(o.p, q[0], q[1]) < o.w / 2 + 3);
      for (const s of [-1, 1]) { ribbon(near.of('slabs'), [on(0, s * w * 0.29), on(l, s * w * 0.29)], 0.5, 0.1, '#6e6a63'); ribbon(near, [on(0, s * (w / 2 - 0.25)), on(l, s * (w / 2 - 0.25))], 0.5, 0.1, '#6e6a63'); }
      for (let d = Math.ceil(gone / 4) * 4 - gone; d < l; d += 4) { const k = Math.round((gone + d) / 4); const [q, e] = [on(d, -w * 0.29), on(d, w * 0.29)]; if (free(on(d, 0), 0.2)) ribbon(near.of('slabs'), [q, e], k % 4 ? 0.35 : 1.5, 0.095, k % 4 ? '#a39b8d' : '#b9afa0');
        for (const s of [-1, 1]) {
          const at = on(d, s * w * 0.38); const face = Math.atan2(dz, dx) + (s > 0 ? Math.PI : 0) + Math.PI / 2;
          if (k % 3 === 0 && free(at, 1.8)) { const size = 0.95 + roll() * 0.25; const leaf = look.leaves[Math.floor(roll() * look.leaves.length)]!; near.of('plain').flat([[at[0] - 0.8, at[1] - 0.8], [at[0] + 0.8, at[1] - 0.8], [at[0] + 0.8, at[1] + 0.8], [at[0] - 0.8, at[1] + 0.8]], 0.12, '#4b463f'); tree(far, at[0], at[1], size, leaf, look.trunk); bigTree(near, at[0], at[1], size, leaf, look.trunk, roll, 1.2); }
          else if (k % 3 === 1 && k % 2 && free(at, 1)) (props.bench ??= []).push({ x: at[0], z: at[1], turn: face });
          else if (k % 6 === 2 && free(at, 0.6)) { near.of('plain'); const post = (h0: number, h1: number, r: number, c: string): void => { for (const [x0, z0, x1, z1] of [[-r, -r, r, -r], [r, -r, r, r], [r, r, -r, r], [-r, r, -r, -r]] as const) near.quad([at[0] + x1, h0, at[1] + z1], [at[0] + x0, h0, at[1] + z0], [at[0] + x0, h1, at[1] + z0], [at[0] + x1, h1, at[1] + z1], c); }; post(0, 8.4, 0.09, '#3d4347'); post(8.4, 8.8, 0.3, look.lamps ? look.lit : '#d9d6cc');
            if (year >= 1995) { const c = ['#b3202a', '#1f3a6b', '#f0ede4', '#c8902a'][(k / 2) & 3]!; const [bx, bz] = [-dz * -s, dx * -s]; const edge = (o: number, y: number): number[] => [at[0] + bx * o, y, at[1] + bz * o]; for (const [m, n] of [[0.15, 1.35], [1.35, 0.15]] as const) for (const [y0, y1, stripe] of [[4, 5.4, c], [5.4, 5.9, c === '#f0ede4' ? '#b3202a' : '#f0ede4'], [5.9, 7.6, c]] as const) near.quad(edge(m, y0), edge(n, y0), edge(n, y1), edge(m, y1), stripe); } }
        } }
      gone += l;
    }
  }
  yield;
  // Open paving between big buildings: trees in grates, planters and seats, where a square would have them.
  if (year >= 1990 && sq.buildings.filter((b) => b.k === 'big' || b.k === 'stadium').length > sq.buildings.length / 2) for (let gx = 7; gx < S; gx += 13) { yield; for (let gz = 7; gz < S; gz += 13) {
    const [x, z, k] = [gx + (roll() - 0.5) * 5, gz + (roll() - 0.5) * 5, roll()]; if (k > 0.75 || !room(x, z, 4.5) || sq.ground.some((g) => inside(pairs(g.p), x, z)) || roads.some((r) => by(r.box, x, z, r.w / 2 + 2.4) && offLine(r.p, x, z) < r.w / 2 + 2.4)) continue;
    const square = (n: number, y: number, c: string): void => near.flat([[x - n, z - n], [x + n, z - n], [x + n, z + n], [x - n, z + n]], y, c);
    if (k < 0.34) { const size = 0.8 + roll() * 0.35; const leaf = look.leaves[Math.floor(roll() * look.leaves.length)]!; near.of('plain'); square(0.8, 0.04, '#4b463f'); tree(far, x, z, size, leaf, look.trunk); bigTree(near, x, z, size, leaf, look.trunk, roll, 0.9); }
    else if (k < 0.55) { near.of('concrete'); const n = 1.3; for (const [a, b, c, d] of [[-n, -n, n, -n], [n, -n, n, n], [n, n, -n, n], [-n, n, -n, -n]] as const) near.quad([x + c, 0, z + d], [x + a, 0, z + b], [x + a, 0.55, z + b], [x + c, 0.55, z + d], '#b9b4a9'); near.of('grass'); square(n, 0.55, '#4f6a34'); near.of('plain'); for (let q = 0; q < 9; q++) { const [a, r] = [q * 2.4, 0.35 + (q % 3) * 0.33]; const [fx, fz] = [x + Math.cos(a) * r, z + Math.sin(a) * r]; const c = ['#c9563f', '#e0b84a', '#8d5aa0', '#dfe0d2'][(q + Math.round(x)) & 3]!; near.quad([fx + 0.2, 0.55, fz], [fx - 0.2, 0.55, fz], [fx - 0.16, 1, fz], [fx + 0.16, 1, fz], c); near.quad([fx - 0.2, 0.55, fz], [fx + 0.2, 0.55, fz], [fx + 0.16, 1, fz], [fx - 0.16, 1, fz], c); } }
    else (props.bench ??= []).push({ x, z, turn: Math.round(roll() * 4) * (Math.PI / 2) });
  } }
  yield;
  // Car parks: rows of bays with a lane between, some of them taken.
  for (const g of sq.ground) if (g.k === 'paved') {
    const p = pairs(g.p); const f = fit(p); if (f.a * f.b < 150 || f.b < 7) continue; yield; const at = (s: number, t: number): P => [f.m[0] + f.u[0] * s - f.u[1] * t, f.m[1] + f.u[1] * s + f.u[0] * t]; let full = 0;
    const ok = (q: P): boolean => q[0] > 1 && q[1] > 1 && q[0] < S - 1 && q[1] < S - 1 && inside(p, q[0], q[1]) && room(q[0], q[1], 1.5) && !roads.some((r) => by(r.box, q[0], q[1], r.w / 2 + 1.5) && offLine(r.p, q[0], q[1]) < r.w / 2 + 1.5);
    for (let t = -f.b + 3; t < f.b - 2.5; t += 16) for (const [t0, way] of [[t, 1], [t + 5.1, -1]] as const) for (let s = -f.a + 2; s < f.a - 2; s += 2.6) {
      if (full > 1400) break; const mid = at(s + 1.3, t0); if (!ok(mid) || !ok(at(s, t0 - 2.4)) || !ok(at(s + 2.6, t0 + 2.4))) continue; full++;
      ribbon(near.of('plain'), [at(s, t0 - 2.4), at(s, t0 + 2.4)], 0.1, 0.045, '#cfcabb'); if (cars.length < 150 && roll() < (year < 1960 ? 0.08 : 0.42)) cars.push({ x: mid[0], z: mid[1], turn: Math.atan2(f.u[0], -f.u[1]) + (way > 0 ? 0 : Math.PI) });
    }
  }
  return { near: near.mesh(), far: far.mesh(), lamps, cars, props, ...(boards.length ? { boards: boardMesh(boards, names) } : {}), ...(plateList.length ? { plates: { geom: plateMesh(plateList, plateNames.length), names: plateNames } } : {}) };
}

/** From far off: walls, roofs and streets only, so a district a kilometre away costs less than one near house. */
export function distantMesh(sq: MapSquare, look: Look, year: number): BufferGeometry {
  const h = new Heap(); const S = 250; h.of('plain').flat([[0, 0], [S, 0], [S, S], [0, S]], -0.4, '#a9a394');
  for (const g of sq.ground) if (g.k !== 'garden' && g.k !== 'paved') h.flat(pairs(g.p), g.k === 'water' ? -0.2 : -0.3, g.k === 'water' ? '#6f9fb5' : g.k === 'rail' ? '#8a8378' : look.grass);
  for (const r of sq.roads) if (r.c === 'main' || r.c === 'trunk' || r.c === 'street') ribbon(h, pairs(r.p), r.w / 10, -0.1, look.road);
  const town = characterOf(sq.x, sq.z);
  for (const [i, b] of sq.buildings.entries()) {
    const p = pairs(b.p); if (b.h < 45 || !standing(b, year) || (b.k === 'stadium' && isLandmark(sq, p))) continue;
    const seed = (Math.imul(i + 1, 2654435761) ^ (Math.imul(sq.x * 92821 + sq.z, 40503) >>> 0)) >>> 0; const top = b.h / 10; const modern = b.k === 'big' && (top > 17 || (b.from ?? 0) >= 1995); const wall = modern ? MODERN[(seed >>> 3) % MODERN.length]! : wallOf(town, seed)[1];
    const f = b.k === 'big' ? undefined : fit(p); const roof = town.roofs[(seed >>> 9) % town.roofs.length]!; const up = f && f.b < 9 ? Math.min(3, f.b * 0.7) : 0;
    p.forEach((s, k) => { const e = p[(k + 1) % p.length]!; if (Math.hypot(e[0] - s[0], e[1] - s[1]) < 1.5) return; h.quad([e[0], 0, e[1]], [s[0], 0, s[1]], [s[0], top, s[1]], [e[0], top, e[1]], blend(wall, '#4f5a60', modern ? 0.35 : 0.12)); if (up && f) h.tri([s[0], top, s[1]], [f.m[0], top + up, f.m[1]], [e[0], top, e[1]], roof); });
    if (!up) h.flat(p, top, roof);
  }
  return h.mesh();
}
