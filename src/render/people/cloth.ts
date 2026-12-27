/** Cutting and sewing: small operations on a skin of triangles whose points remember where on the body they came from. */
import type { Body } from './body';

export const BONES = 24;
export interface Sheet {
  /** Position, position on the resting body, how much each bone moves it, and spare numbers for the material. */
  p: number[]; rest: number[]; w: number[]; extra: number[]; tint: number[];
  t: number[];
}
export const count = (s: Sheet): number => s.p.length / 3;

export function take(body: Body, shape: Float32Array, tris: ArrayLike<number>): Sheet {
  const seen = new Map<number, number>();
  const s: Sheet = { p: [], rest: [], w: [], extra: [], tint: [], t: [] };
  for (let i = 0; i < tris.length; i++) {
    const v = tris[i]!;
    let n = seen.get(v);
    if (n === undefined) {
      seen.set(v, (n = seen.size));
      for (let k = 0; k < 3; k++) { s.p.push(shape[v * 3 + k]!); s.rest.push(body.rest[v * 3 + k]!); }
      const w = new Array<number>(BONES).fill(0);
      for (let k = 0; k < 4; k++) w[body.bone[v * 4 + k]!]! += body.weight[v * 4 + k]! / 255;
      s.w.push(...w); s.extra.push(body.lip[v]! / 255); s.tint.push(1, 1, 1);
    }
    s.t.push(n);
  }
  return s;
}
const FIELDS = [['p', 3], ['rest', 3], ['w', BONES], ['extra', 1], ['tint', 3]] as const;
const between = (s: Sheet, a: number, b: number, k: number): number => {
  const n = count(s);
  for (const [f, size] of FIELDS) { const l = s[f]; for (let i = 0; i < size; i++) l.push(l[a * size + i]! * (1 - k) + l[b * size + i]! * k); }
  return n;
};
export function normals(s: Sheet): Float32Array {
  const n = new Float32Array(s.p.length); const { p, t } = s;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i]! * 3, t[i + 1]! * 3, t[i + 2]! * 3];
    const ux = p[b]! - p[a]!; const uy = p[b + 1]! - p[a + 1]!; const uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!; const vy = p[c + 1]! - p[a + 1]!; const vz = p[c + 2]! - p[a + 2]!;
    const x = uy * vz - uz * vy; const y = uz * vx - ux * vz; const z = ux * vy - uy * vx;
    for (const o of [a, b, c]) { n[o]! += x; n[o + 1]! += y; n[o + 2]! += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1; n[i]! /= l; n[i + 1]! /= l; n[i + 2]! /= l; }
  return n;
}
/** Every triangle becomes four. */
export function finer(s: Sheet): Sheet {
  const mid = new Map<number, number>(); const N = 1e6; const t: number[] = [];
  const half = (a: number, b: number): number => { const k = a < b ? a * N + b : b * N + a; let m = mid.get(k); if (m === undefined) mid.set(k, (m = between(s, a, b, 0.5))); return m; };
  for (let i = 0; i < s.t.length; i += 3) { const [a, b, c] = [s.t[i]!, s.t[i + 1]!, s.t[i + 2]!]; const [x, y, z] = [half(a, b), half(b, c), half(c, a)]; t.push(a, x, z, x, b, y, z, y, c, x, y, z); }
  s.t = t;
  return s;
}
/** Keeps the side where `keep` is above nought, and cuts a clean edge. */
export function cut(s: Sheet, keep: (i: number) => number): Sheet {
  const f: number[] = []; for (let i = 0; i < count(s); i++) f.push(keep(i));
  const made = new Map<number, number>(); const t: number[] = [];
  const edge = (a: number, b: number): number => { const [i, j] = a < b ? [a, b] : [b, a]; const k = i * 1e6 + j; let m = made.get(k); if (m === undefined) made.set(k, (m = between(s, i, j, f[i]! / (f[i]! - f[j]!)))); return m; };
  for (let i = 0; i < s.t.length; i += 3) {
    const tri = [s.t[i]!, s.t[i + 1]!, s.t[i + 2]!]; const inn = tri.filter((v) => f[v]! > 0).length;
    if (inn === 3) { t.push(...tri); continue; }
    if (!inn) continue;
    const poly: number[] = [];
    for (let k = 0; k < 3; k++) { const [a, b] = [tri[k]!, tri[(k + 1) % 3]!]; if (f[a]! > 0) poly.push(a); if (f[a]! > 0 !== f[b]! > 0) poly.push(edge(a, b)); }
    for (let k = 1; k + 1 < poly.length; k++) t.push(poly[0]!, poly[k]!, poly[k + 1]!);
  }
  return tidy({ ...s, t });
}
/** Throws away points nothing uses. */
function tidy(s: Sheet): Sheet {
  const to = new Map<number, number>(); const o: Sheet = { p: [], rest: [], w: [], extra: [], tint: [], t: [] };
  for (const v of s.t) { let n = to.get(v); if (n === undefined) { to.set(v, (n = to.size)); for (const [f, size] of FIELDS) for (let i = 0; i < size; i++) o[f].push(s[f][v * size + i]!); } o.t.push(n); }
  return o;
}
export function neighbours(s: Sheet): { near: number[][]; rim: Set<number> } {
  const near: Set<number>[] = Array.from({ length: count(s) }, () => new Set()); const used = new Map<number, number>();
  for (let i = 0; i < s.t.length; i += 3) for (let k = 0; k < 3; k++) { const [a, b] = [s.t[i + k]!, s.t[i + ((k + 1) % 3)]!]; near[a]!.add(b); near[b]!.add(a); const e = a < b ? a * 1e6 + b : b * 1e6 + a; used.set(e, (used.get(e) ?? 0) + 1); }
  const rim = new Set<number>(); for (const [e, n] of used) if (n === 1) { rim.add(Math.floor(e / 1e6)); rim.add(e % 1e6); }
  return { near: near.map((n) => [...n]), rim };
}
/** Irons it. Points on an edge only slide along the edge, so a hem stays a hem. */
export function smooth(s: Sheet, times: number, much = 0.5): Sheet {
  const { near, rim } = neighbours(s); const list = near.map((n, i) => (rim.has(i) ? n.filter((x) => rim.has(x)) : n));
  for (let r = 0; r < times; r++) {
    const q = s.p.slice();
    list.forEach((n, i) => { if (!n.length) return; for (let k = 0; k < 3; k++) { let m = 0; for (const j of n) m += s.p[j * 3 + k]!; q[i * 3 + k] = s.p[i * 3 + k]! * (1 - much) + (m / n.length) * much; } });
    s.p = q;
  }
  return s;
}
export function puff(s: Sheet, by: (i: number) => number): Sheet { const n = normals(s); for (let i = 0; i < count(s); i++) { const k = by(i); for (let a = 0; a < 3; a++) s.p[i * 3 + a]! += n[i * 3 + a]! * k; } return s; }
/** Folds every open edge back inside, so cloth has a thickness you can see. */
export function hem(s: Sheet, thick: number, deep: number): Sheet {
  const n = normals(s); const edges = new Map<number, [number, number]>();
  for (let i = 0; i < s.t.length; i += 3) for (let k = 0; k < 3; k++) { const [a, b] = [s.t[i + k]!, s.t[i + ((k + 1) % 3)]!]; const e = a < b ? a * 1e6 + b : b * 1e6 + a; if (edges.has(e)) edges.delete(e); else edges.set(e, [a, b]); }
  const { near } = neighbours(s); const ring = new Map<number, [number, number]>();
  const copy = (v: number): [number, number] => {
    let r = ring.get(v); if (r) return r;
    const into = [0, 0, 0]; let m = 0; for (const j of near[v]!) { m++; for (let a = 0; a < 3; a++) into[a]! += s.p[j * 3 + a]! - s.p[v * 3 + a]!; }
    const l = Math.hypot(...(into as [number, number, number])) || 1;
    const one = between(s, v, v, 0); const two = between(s, v, v, 0);
    for (let a = 0; a < 3; a++) { s.p[one * 3 + a]! -= n[v * 3 + a]! * thick; s.p[two * 3 + a]! += -n[v * 3 + a]! * thick * 1.3 + (m ? (into[a]! / l) * deep : 0); }
    for (let a = 0; a < 3; a++) s.tint[two * 3 + a]! *= 0.45;
    ring.set(v, (r = [one, two])); return r;
  };
  for (const [a, b] of edges.values()) { const [a1, a2] = copy(a); const [b1, b2] = copy(b); s.t.push(b, a, a1, b, a1, b1, b1, a1, a2, b1, a2, b2); }
  return s;
}
export function join(list: Sheet[]): Sheet {
  const o: Sheet = { p: [], rest: [], w: [], extra: [], tint: [], t: [] };
  for (const s of list) { const at = count(o); for (const [f] of FIELDS) for (const v of s[f]) o[f].push(v); for (const v of s.t) o.t.push(v + at); }
  return o;
}
