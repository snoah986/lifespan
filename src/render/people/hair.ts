/** Hair, as a few thousand thin ribbons grown out of the scalp and combed. Deterministic, and no DOM. */
import type { Body } from './body';
import type { PersonSpec } from './spec';

export interface Ribbons { p: number[]; n: number[]; uv: number[]; dir: number[]; shade: number[]; t: number[] }
type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (n: number, a = 0, b = 1): number => Math.max(a, Math.min(b, n));
const ease = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rolls = (seed: number): (() => number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** The middle of the head on the resting body. */
export const HEAD: V3 = [0, 7.5, 0.3];
const ROUND = [0, 0.45, 0.8, 1.05, 1.3, 1.55, 1.8, 2.3, Math.PI];
const LINE = { usual: [1.08, 1.09, 1.17, 1.5, 1.8, 1.66, 1.96, 2.2, 2.26], late: [1.0, 0.86, 1.0, 1.42, 1.78, 1.66, 1.96, 2.2, 2.26], crown: [0.5, 0.5, 0.9, 1.34, 1.78, 1.66, 1.96, 2.2, 2.26] };
/** How far inside the hairline a point of the resting body is, in radians: below nought is skin. */
export function hairline(r: ArrayLike<number>, o: number, spec: Pick<PersonSpec, 'hair' | 'age' | 'sex'>): number {
  const [x, y, z] = [r[o]! - HEAD[0], r[o + 1]! - HEAD[1], r[o + 2]! - HEAD[2]];
  const round = Math.abs(Math.atan2(x, z)); const down = Math.acos(clamp(y / (Math.hypot(x, y, z) || 1), -1, 1));
  const line = spec.hair === 'balding' || spec.hair === 'bald' ? LINE.crown : spec.sex === 'male' && spec.age > 34 ? LINE.late : LINE.usual;
  let i = 1; while (i < ROUND.length - 1 && round > ROUND[i]!) i++;
  const at = line[i - 1]! + (line[i]! - line[i - 1]!) * ((round - ROUND[i - 1]!) / (ROUND[i]! - ROUND[i - 1]!));
  let in_ = at - down;
  if (spec.hair === 'balding' || spec.hair === 'bald') { const top = 0.88 + 0.22 * Math.sin(Math.min(round, 1.6)); in_ = Math.min(in_, down - top); }
  // The ear is not hairy, whatever it looks like in the mirror.
  if (Math.abs(x) > 0.77 && y < 0.05 && z < 0.55 && y > -0.95) in_ = -0.2;
  return in_;
}
export function beardAt(r: ArrayLike<number>, o: number): number {
  const [x, y, z] = [Math.abs(r[o]!), r[o + 1]!, r[o + 2]!];
  if (z < 0.35 || y > 7.25 || x > 0.95) return 0;
  const jaw = ease(6.05, 6.2, y) * ease(0.35, 0.6, z);
  const top = 6.62 + ease(0.34, 0.78, x) * 0.55;
  const cheek = 1 - ease(top - 0.05, top + 0.1, y);
  const lip = (1 - ease(0.26, 0.34, x)) * ease(6.66, 6.71, y) * (1 - ease(6.8, 6.84, y));
  const mouth = (1 - ease(0.24, 0.3, x)) * ease(6.47, 6.5, y) * (1 - ease(6.69, 6.72, y));
  return clamp(Math.max(jaw * cheek, lip) - mouth);
}
export const tashAt = (r: ArrayLike<number>, o: number): number => { const [x, y, z] = [Math.abs(r[o]!), r[o + 1]!, r[o + 2]!]; return z < 1 ? 0 : (1 - ease(0.24, 0.32, x)) * ease(6.66, 6.7, y) * (1 - ease(6.77, 6.81, y)); };

/** How far the skin is from the middle of the head in any direction, so hair lies on it and not in it. */
function skull(body: Body, shape: Float32Array, mid: V3, over: number): (d: V3) => number {
  const [W, H] = [72, 48]; const far = new Float32Array(W * H);
  const put = (p: V3, pad: number): void => { const d = sub(p, mid); const r = Math.hypot(...d); const u = Math.floor(((Math.atan2(d[0], d[2]) / Math.PI + 1) / 2) * W) % W; const v = Math.min(H - 1, Math.floor((Math.acos(clamp(d[1] / r, -1, 1)) / Math.PI) * H)); const o = v * W + u; if (r + pad > far[o]!) far[o] = r + pad; };
  const t = body.part.bust;
  for (let i = 0; i < t.length; i += 3) {
    const c = [t[i]!, t[i + 1]!, t[i + 2]!].map((v) => [shape[v * 3]!, shape[v * 3 + 1]!, shape[v * 3 + 2]!] as V3) as [V3, V3, V3];
    const y = body.rest[t[i]! * 3 + 1]!; const x = Math.abs(body.rest[t[i]! * 3]!); const pad = over; if (y < 6.25) continue;
    if (x > 0.8 && y > 6.75 && y < 7.65) continue;
    for (const [a, b] of [[0.33, 0.33], [0.8, 0.1], [0.1, 0.8], [0.1, 0.1], [0.45, 0.1], [0.1, 0.45], [0.45, 0.45]] as const) put(add(add(mul(c[0], a), c[1], b), c[2], 1 - a - b), pad);
  }
  for (let r = 0; r < 12; r++) for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const o = v * W + u; if (far[o]) continue; const l = [far[v * W + ((u + 1) % W)]!, far[v * W + ((u + W - 1) % W)]!, far[Math.max(0, v - 1) * W + u]!, far[Math.min(H - 1, v + 1) * W + u]!].filter(Boolean); if (l.length) far[o] = l.reduce((a, b) => a + b) / l.length; }
  const at = (u: number, v: number): number => far[clamp(v, 0, H - 1) * W + ((u + W) % W)]!;
  return (d) => { const u = ((Math.atan2(d[0], d[2]) / Math.PI + 1) / 2) * W - 0.5; const v = (Math.acos(clamp(d[1], -1, 1)) / Math.PI) * H - 0.5; const [a, b] = [Math.floor(u), Math.floor(v)]; const [x, y] = [u - a, v - b]; return (at(a, b) * (1 - x) + at(a + 1, b) * x) * (1 - y) + (at(a, b + 1) * (1 - x) + at(a + 1, b + 1) * x) * y; };
}

/** The same for the neck and shoulders, all round and at each height, for hair long enough to meet them. */
function torso(body: Body, shape: Float32Array, mid: V3): (p: V3) => number {
  const [W, H] = [40, 40]; const far = new Float32Array(W * H); const put = (x: number, y: number, z: number): void => { const v = Math.floor((mid[1] - 0.9 - y) / 0.12); if (v < 0 || v >= H) return; const a = Math.atan2(x, z); const o = v * W + (Math.floor(((a / Math.PI + 1) / 2) * W) % W); far[o] = Math.max(far[o]!, Math.min(Math.hypot(x, z) + (y < mid[1] - 1.45 ? 0.24 : 0.03), Math.abs(Math.sin(a)) > 0.6 ? 1.15 : 2.2)); };
  for (const t of [body.part.bust, body.part.suit]) for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i]! * 3, t[i + 1]! * 3, t[i + 2]! * 3]; if (Math.abs(shape[a]!) > 1.9 || body.rest[a + 1]! > 6.9) continue; for (const [u, v] of [[0.33, 0.33], [0.8, 0.1], [0.1, 0.8], [0.1, 0.1]] as const) { const w = 1 - u - v; put(shape[a]! * u + shape[b]! * v + shape[c]! * w, shape[a + 1]! * u + shape[b + 1]! * v + shape[c + 1]! * w, shape[a + 2]! * u + shape[b + 2]! * v + shape[c + 2]! * w - mid[2] + 0.25); } }
  return (p) => { const v = clamp(Math.floor((mid[1] - 0.9 - p[1]) / 0.12), 0, H - 1); return p[1] > mid[1] - 0.9 ? 0 : far[v * W + (Math.floor(((Math.atan2(p[0], p[2] - mid[2] + 0.25) / Math.PI + 1) / 2) * W) % W)]!; };
}

interface Cut { many: number; long: (r: V3, k: number) => number; comb: (r: V3, p: V3) => V3; lift: number; stiff: number; fall: number; curl: number; tight: number; wide: number; steps: number; up: number }
const DOWN: V3 = [0, -1, 0];
/** Away from the crown and lying flat. */
const fromCrown = (p: V3): V3 => unit(sub(p, [0.12, 1.35, -0.55]));
const CUTS: Record<string, Cut> = {
  buzz: { many: 6500, long: () => 0.07, comb: fromCrown, lift: 0.012, stiff: 0.9, fall: 0, curl: 0, tight: 0, wide: 0.075, steps: 1, up: 0.5 },
  crop: { many: 5200, long: (r) => 0.13 + 0.24 * ease(7.8, 8.3, r[1]), comb: (_, p) => unit(add(fromCrown(p), [0, 0, 0.7])), lift: 0.05, stiff: 0.55, fall: 0.1, curl: 0, tight: 0, wide: 0.085, steps: 2, up: 0.45 },
  short: { many: 5200, long: (r, k) => 0.18 + (0.5 + k * 0.15) * ease(7.65, 8.2, r[1]), comb: (_, p) => unit(add(fromCrown(p), [0.45, 0.1, 0.55])), lift: 0.1, stiff: 0.5, fall: 0.12, curl: 0.12, tight: 5, wide: 0.1, steps: 3, up: 0.6 },
  side: { many: 5200, long: (r, k) => 0.2 + (0.75 + k * 0.15) * ease(7.6, 8.1, r[1]), comb: (r) => (r[1] < 7.75 ? unit([0, -1, -0.45]) : unit([r[0] > 0.36 ? 0.9 : -1, r[0] > 0.36 ? -0.7 : 0, -0.35])), lift: 0.1, stiff: 0.6, fall: 0.2, curl: 0, tight: 0, wide: 0.1, steps: 5, up: 0.3 },
  mop: { many: 5000, long: (_, k) => 0.95 + k * 0.4, comb: (_, p) => unit(add(fromCrown(p), [0, -0.25, 0.4])), lift: 0.16, stiff: 0.35, fall: 0.35, curl: 0.12, tight: 3, wide: 0.12, steps: 6, up: 0.4 },
  long: { many: 5200, long: (_, k) => 3.3 + k * 0.7, comb: (r, p) => (r[1] > 7.7 && p[1] > 0.35 ? unit([r[0] > 0.08 ? 1 : -1, -0.35, r[2] > 0.75 ? -1.1 : -0.45]) : p[1] < -0.9 ? unit([Math.sign(p[0]) * -0.1, -1, r[2] > 0.75 ? 0.45 : -0.3]) : unit([Math.sign(p[0]) * 0.05, -1, r[2] > 0.75 ? 0.02 : -0.2])), lift: 0.13, stiff: 0.45, fall: 0.6, curl: 0.05, tight: 1.6, wide: 0.14, steps: 13, up: 0.25 },
  bob: { many: 5200, long: (r, k) => 0.9 + (r[1] - 6.6) * 0.75 + k * 0.12, comb: (r, p) => (r[1] > 7.7 && p[1] > 0.35 ? unit([r[0] > 0.1 ? 1 : -1, -0.4, r[2] > 0.75 ? -0.95 : -0.25]) : unit([p[0] * -0.12, -1, 0.05])), lift: 0.15, stiff: 0.45, fall: 0.55, curl: 0.03, tight: 1.5, wide: 0.13, steps: 9, up: 0.3 },
  pixie: { many: 5200, long: (r, k) => 0.34 + (0.55 + k * 0.2) * ease(7.7, 8.2, r[1]), comb: (_, p) => unit(add(fromCrown(p), [-0.6, -0.2, 0.5])), lift: 0.09, stiff: 0.45, fall: 0.25, curl: 0.06, tight: 3, wide: 0.1, steps: 4, up: 0.4 },
  tied: { many: 5200, long: (r) => 0.35 + Math.hypot(r[0], r[1] - 7.65, r[2] + 0.6) * 0.8, comb: (_, p) => unit(sub([0, 0.12, -1.02], p)), lift: 0.035, stiff: 0.75, fall: 0, curl: 0, tight: 0, wide: 0.12, steps: 7, up: 0.15 },
  volume: { many: 5200, long: (_, k) => 1.9 + k * 0.7, comb: (r, p) => (p[1] > 0.5 ? unit([r[0] > 0.2 ? 0.8 : -0.8, 0.25, -0.5]) : unit([p[0] * 0.5, -1, -0.1])), lift: 0.42, stiff: 0.32, fall: 0.35, curl: 0.4, tight: 3.2, wide: 0.13, steps: 11, up: 0.9 },
  curls: { many: 4200, long: (r, k) => (r[2] > 1.05 ? 0.85 : 1.55) + k * 0.6, comb: (r, p) => unit(add(add(fromCrown(p), DOWN, 0.5), [Math.sign(r[0] - 0.25) * (r[2] > 0.7 ? 1.3 : 0.4), 0, r[2] > 0.7 ? -0.5 : 0])), lift: 0.34, stiff: 0.3, fall: 0.35, curl: 1.15, tight: 8, wide: 0.075, steps: 18, up: 0.6 },
  afro: { many: 7000, long: (_, k) => 0.7 + k * 0.28, comb: (_, p) => unit(p), lift: 0, stiff: 0.75, fall: 0, curl: 1.1, tight: 15, wide: 0.07, steps: 9, up: 1 },
  tight: { many: 7500, long: (_, k) => 0.16 + k * 0.08, comb: (_, p) => unit(add(unit(p), fromCrown(p), 0.6)), lift: 0.02, stiff: 0.6, fall: 0, curl: 1, tight: 24, wide: 0.05, steps: 4, up: 0.8 },
  wisps: { many: 1500, long: (_, k) => 0.2 + k * 0.15, comb: (_, p) => unit(add(fromCrown(p), [0, 0, 0.6])), lift: 0.02, stiff: 0.6, fall: 0.1, curl: 0.1, tight: 5, wide: 0.06, steps: 2, up: 0.2 },
};
/** Coily hair cut short is not straight hair cut short. */
export const coily = (spec: PersonSpec): boolean => (Object.entries(spec.mix).filter(([n]) => n.startsWith('african')).reduce((a, [, k]) => a + k, 0) > 0.55);
export function cutOf(spec: PersonSpec): string {
  const h = spec.hair;
  if (coily(spec) && ['short', 'crop', 'buzz', 'pixie', 'side', 'balding', 'bald', 'mop'].includes(h)) return h === 'bald' ? 'buzz' : 'tight';
  return h === 'balding' ? 'crop' : h === 'bald' ? 'buzz' : h === 'bun' || h === 'ponytail' ? 'tied' : h;
}

const empty = (): Ribbons => ({ p: [], n: [], uv: [], dir: [], shade: [], t: [] });
/** One ribbon along a path, widest near the root. */
function lay(o: Ribbons, path: V3[], out: (p: V3) => V3, wide: number, col: number, shade: number, twist = 0): void {
  const at = o.p.length / 3; const n = path.length;
  path.forEach((p, i) => {
    const d = unit(sub(path[Math.min(n - 1, i + 1)]!, path[Math.max(0, i - 1)]!)); const up = out(p); let side = unit(cross(d, up)); if (twist) side = unit(add(side, up, twist));
    const w = wide * (i === n - 1 ? 0.55 : 1) * 0.5; const v = i / (n - 1);
    for (const s of [-1, 1]) { o.p.push(...add(p, side, s * w)); const nn = unit(add(up, side, s * 0.35)); o.n.push(...nn); o.uv.push((col + (s + 1) / 2) / 4, v); o.dir.push(...d); o.shade.push(shade, v); }
    if (i) { const a = at + i * 2; o.t.push(a - 2, a - 1, a, a - 1, a + 1, a); }
  });
}

/** Points spread evenly over some triangles, each kept with the chance `want` gives it. */
function scatter(body: Body, shape: Float32Array, many: number, roll: () => number, want: (rest: V3) => number, over: (rest: V3) => boolean): { p: V3; n: V3; rest: V3 }[] {
  const t = body.part.bust; const areas: number[] = []; const which: number[] = []; let sum = 0;
  const get = (a: Float32Array, v: number): V3 => [a[v * 3]!, a[v * 3 + 1]!, a[v * 3 + 2]!];
  for (let i = 0; i < t.length; i += 3) {
    const mid = mul(add(add(get(body.rest, t[i]!), get(body.rest, t[i + 1]!)), get(body.rest, t[i + 2]!)), 1 / 3);
    if (!over(mid)) continue;
    const [a, b, c] = [get(shape, t[i]!), get(shape, t[i + 1]!), get(shape, t[i + 2]!)];
    sum += Math.hypot(...cross(sub(b, a), sub(c, a))); areas.push(sum); which.push(i);
  }
  const out: { p: V3; n: V3; rest: V3 }[] = [];
  if (!areas.length) return out;
  for (let k = 0; k < many; k++) {
    // Evenly spaced along the running total, so no bald patches and no clumps.
    const x = ((k + roll()) / many) * sum; let lo = 0; let hi = areas.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (areas[m]! < x) lo = m + 1; else hi = m; }
    const i = which[lo]!; let [u, v] = [roll(), roll()]; if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const mixd = (s: Float32Array): V3 => { const [a, b, c] = [get(s, t[i]!), get(s, t[i + 1]!), get(s, t[i + 2]!)]; return add(add(a, sub(b, a), u), sub(c, a), v); };
    const rest = mixd(body.rest); if (roll() > want(rest)) continue;
    const [a, b, c] = [get(shape, t[i]!), get(shape, t[i + 1]!), get(shape, t[i + 2]!)];
    out.push({ p: mixd(shape), n: unit(cross(sub(b, a), sub(c, a))), rest });
  }
  return out;
}

/** Where the middle of the head has got to on this person. */
export function headMiddle(body: Body, shape: Float32Array): V3 {
  const m: V3 = [0, 0, 0]; let n = 0;
  for (let i = 0; i < body.points; i++) if (body.rest[i * 3 + 1]! > 7.0 && body.bone[i * 4] === 5) { for (let a = 0; a < 3; a++) m[a]! += shape[i * 3 + a]! - body.rest[i * 3 + a]!; n++; }
  return [0, HEAD[1] + m[1] / n, HEAD[2] + m[2] / n];
}

export function growHair(body: Body, shape: Float32Array, spec: PersonSpec, detail: number): Ribbons {
  const o = empty(); const name = cutOf(spec); const c = CUTS[name] ?? CUTS.short!; const roll = rolls(spec.seed ^ 0x4a17);
  const mid = headMiddle(body, shape); const reach = skull(body, shape, mid, 0); const coat = torso(body, shape, mid);
  const size = clamp((reach([0, 1, 0]) / 1.0), 0.6, 1.2);
  const out = (p: V3): V3 => unit(sub(p, mid));
  const thin = spec.hair === 'balding' ? 0.8 : 1; const flip = spec.seed & 1 ? -1 : 1;
  const roots = scatter(body, shape, Math.round(c.many * 1.5 * detail), roll, (r) => clamp(hairline(r, 0, spec) / 0.09 + 0.05) * thin, (r) => r[1] > 6.4 && hairline(r, 0, spec) > -0.12);
  const wide = (c.wide / Math.sqrt(detail)) * size;
  for (const root of roots) {
    const k = roll(); const edge = clamp(hairline(root.rest, 0, spec) / 0.3); const long = c.long(root.rest, k) * size * (name === 'afro' ? 0.45 + 0.55 * edge : 0.6 + 0.4 * edge) * (spec.hair === 'balding' ? 0.7 : 1); const step = long / c.steps;
    const mine = roll() * 6.283; const wob = (roll() - 0.5) * 0.5;
    const r: V3 = flip < 0 ? [-root.rest[0], root.rest[1], root.rest[2]] : root.rest;
    const comb = (p: V3): V3 => { const q = mul(sub(p, mid), 1 / size); const d = c.comb(r, flip < 0 ? [-q[0], q[1], q[2]] : q); return flip < 0 ? [-d[0], d[1], d[2]] : d; };
    const lie = (p: V3, d: V3): V3 => { const n = out(p); return unit(add(d, n, -dot(d, n))); };
    let p = add(root.p, root.n, -0.02); let d = unit(add(name === 'afro' ? comb(p) : lie(p, comb(p)), root.n, c.up * (0.35 + 0.65 * ease(7.3, 7.9, root.rest[1])))); const path: V3[] = [p];
    const axis = unit(cross(out(p), [0.3, 0.8, 0.5])); const clump = Math.sin(root.rest[0] * 7 + root.rest[1] * 5) * 0.25 + Math.sin(root.rest[2] * 9 + root.rest[1] * 3) * 0.2;
    for (let i = 1; i <= c.steps; i++) {
      const want = comb(p); const n = out(p); const low = p[1] < mid[1] - 0.2;
      d = unit(add(add(add(d, name === 'afro' ? want : lie(p, want), c.stiff), DOWN, c.fall * (low ? 1.4 : 0.6)), axis, (wob + clump) * 0.22));
      p = add(p, d, step);
      if (c.curl) { const a = mine + (i * step * c.tight) / size; const s1 = unit(cross(d, n)); p = add(add(p, s1, Math.cos(a) * c.curl * 0.075), n, Math.sin(a) * c.curl * 0.05); }
      const v = sub(p, mid); const l = Math.hypot(...v); const dir = unit(v); const least = reach(dir) + c.lift * ease(0, 0.55, i / c.steps) * (0.35 + 0.65 * k) * size + 0.012;
      if (l < least && p[1] > mid[1] - 1.25 * size) p = add(mid, dir, least);
      const body3 = coat(p); if (body3) { const [x, z] = [p[0], p[2] - mid[2] + 0.25]; const h = Math.hypot(x, z) || 1; const need = body3 + 0.1 * k; if (h < need) { const g = 1 + Math.min(0.35, need - h) / h; p = [x * g, p[1], z * g + mid[2] - 0.25]; } }
      path.push(p);
    }
    lay(o, path, out, wide * (0.75 + roll() * 0.5), Math.floor(roll() * 4), 0.78 + roll() * 0.4 - (name === 'afro' || c.curl > 0.5 ? 0.18 * (1 - k) : 0), (roll() - 0.5) * (c.curl > 0.5 ? 1.6 : 0.5));
  }
  if (spec.hair === 'bun' || spec.hair === 'ponytail') {
    const tie = add(mid, [0, 0.12 * size, -1.2 * size]);
    if (spec.hair === 'bun') { for (let i = 0; i < 520 * detail + 60; i++) { const a = roll() * 6.283; const r = 0.36 * size * (0.85 + roll() * 0.15); const tilt = roll() * 2 - 1; const path: V3[] = []; for (let s = 0; s <= 7; s++) { const u = a + (s / 7) * 2.2; const lift = tilt * 0.95; const q = Math.sqrt(1 - lift * lift * 0.8); path.push(add(tie, [Math.cos(u) * r * q, Math.sin(u) * r * q, lift * 0.3 * size - 0.12 * size])); } lay(o, path, (p) => unit(sub(p, tie)), wide, i % 4, 0.75 + roll() * 0.45); } }
    else for (let i = 0; i < 500 * detail + 60; i++) { const [x, y] = [(roll() - 0.5) * 0.26, (roll() - 0.5) * 0.26]; const path: V3[] = []; const len = (1.9 + roll() * 0.7) * size; for (let s = 0; s <= 9; s++) { const u = s / 9; const spread = 0.6 + Math.sin(u * 2.6) * 0.75; path.push(add(tie, [x * spread, y * spread * 0.5 - len * u * u * 0.55 - len * u * 0.42, -0.42 * size * Math.sin(Math.min(1.7, u * 2.4)) + y * spread * 0.6])); } lay(o, path, (p) => unit([p[0] - tie[0], 0.1, p[2] - tie[2] - 0.25 * -1]), wide, i % 4, 0.78 + roll() * 0.4); }
  }
  return o;
}

/** Eyebrows, lashes and beards: single hairs, near enough. */
export function growFace(body: Body, shape: Float32Array, spec: PersonSpec, detail: number): { brows: Ribbons; beard?: Ribbons } {
  const roll = rolls(spec.seed ^ 0x77);
  const single = (o: Ribbons, p: V3, n: V3, d: V3, long: number, wide: number, bend: V3, shade: number): void => { const a = add(p, n, -0.004); const b = add(add(a, d, long * 0.55), n, long * 0.12); lay(o, [a, b, add(add(b, unit(add(d, bend, 0.35)), long * 0.45), n, -long * 0.04)], () => n, wide, Math.floor(roll() * 4), shade); };
  const brows = empty();
  // An arch from beside the nose to past the corner of the eye.
  const arch = (x: number): number => 7.485 + 0.06 * Math.sin(clamp((x - 0.1) / 0.36) * 1.57) - 0.42 * Math.max(0, x - 0.42) ** 1.25;
  const thick = (x: number): number => 0.036 * spec.brow * (0.75 + 0.25 * ease(0.1, 0.2, x)) * (1 - 0.6 * ease(0.34, 0.58, x));
  const inBrow = (r: V3): number => { const x = Math.abs(r[0]); if (r[2] < 0.7 || x < 0.1 || x > 0.565) return 0; const off = Math.abs(r[1] - arch(x)) / thick(x); return off > 1 ? 0 : (1 - off * off * 0.5) * ease(0.09, 0.15, x) * (1 - 0.85 * ease(0.47, 0.56, x)); };
  for (const q of scatter(body, shape, Math.round(6500 * Math.max(0.35, detail)), roll, inBrow, (r) => r[2] > 0.6 && r[1] > 7.35 && r[1] < 7.75 && Math.abs(r[0]) < 0.7)) {
    const x = Math.abs(q.rest[0]); const s = Math.sign(q.rest[0]); const u = clamp((x - 0.1) / 0.5); const above = q.rest[1] > arch(x) ? 1 : -1;
    single(brows, q.p, q.n, unit([s * (0.35 + u * 1.1), 0.55 * (1 - u * 1.6) - above * u * 0.35, -0.25 * u]), 0.06 + roll() * 0.035, 0.0085 / Math.sqrt(Math.max(0.35, detail)), [s, -0.3, 0], 0.8 + roll() * 0.4);
  }
  if (!spec.beard || spec.beard === 'stubble') return { brows };
  const beard = empty(); const mask = spec.beard === 'moustache' ? tashAt : beardAt;
  for (const q of scatter(body, shape, Math.round((spec.beard === 'full' ? 9000 : 16000) * Math.max(0.3, detail)), roll, (r) => mask(r, 0) ** 1.5, (r) => r[1] > 5.95 && r[1] < 7.3 && r[2] > 0.3)) {
    const s = Math.sign(q.rest[0]) || 1; const lipHair = tashAt(q.rest, 0) > 0.3; const d = lipHair ? unit([s * (0.35 + Math.abs(q.rest[0]) * 3), -0.8, 0.2]) : unit([s * -0.1, -1, 0.25]);
    single(beard, q.p, q.n, d, lipHair ? 0.05 + roll() * 0.025 : 0.12 + roll() * 0.13, (lipHair ? 0.02 : 0.03) / Math.sqrt(Math.max(0.3, detail)), [0, -0.6, -0.3], 0.72 + roll() * 0.5);
  }
  return { brows, beard };
}
