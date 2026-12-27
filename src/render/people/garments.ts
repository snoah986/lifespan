/** Clothes, cut from the body's own shell so that they fit whoever is in them, then hung so that they do not cling. */
import { jointAt, type Body } from './body';
import { BONES, count, cut, finer, hem, join, puff, smooth, take, type Sheet } from './cloth';
import type { Outfit, PersonSpec } from './spec';

export type Weave = 'jersey' | 'denim' | 'knit' | 'wool' | 'cotton' | 'leather' | 'rubber' | 'metal';
export interface Piece { sheet: Sheet; weave: Weave; colour: string; /** How deep its creases go. */ creases: number }
const ARMS = [7, 8, 9, 10, 11, 16, 17, 18, 19, 20];
const clamp = (n: number, a = 0, b = 1): number => Math.max(a, Math.min(b, n));
const mixd = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
type V3 = [number, number, number];

export function dress(body: Body, shape: Float32Array, spec: PersonSpec, detail: number): { pieces: Piece[]; /** Skin above this height, at the front, shows. */ neckline: number; cuff: number; bareLegs: boolean } {
  const wear: Outfit = spec.wear; const J = (b: string): V3 => jointAt(body, shape, b);
  const [sh, el, wr] = [J('upperarm_l'), J('lowerarm_l'), J('hand_l')];
  const [hip, knee, ankle, neck, waist, chest] = [J('thigh_l'), J('calf_l'), J('foot_l'), J('neck_01'), J('spine_01'), J('spine_03')];
  /** Everything was measured on a grown-up. */
  const size = (neck[1] - hip[1]) / 5.4; const girl = spec.sex === 'female' && spec.age > 13;
  const reach: V3 = [wr[0] - sh[0], wr[1] - sh[1], wr[2] - sh[2]]; const reach2 = reach[0] ** 2 + reach[1] ** 2 + reach[2] ** 2;
  const armOf = (s: Sheet, i: number): number => ARMS.reduce((a, b) => a + s.w[i * BONES + b]!, 0);
  const along = (s: Sheet, i: number): number => ((Math.abs(s.p[i * 3]!) - sh[0]) * reach[0] + (s.p[i * 3 + 1]! - sh[1]) * reach[1] + (s.p[i * 3 + 2]! - sh[2]) * reach[2]) / reach2;
  const Y = (s: Sheet, i: number): number => s.p[i * 3 + 1]!;
  const pieces: Piece[] = [];
  const put = (sheet: Sheet, weave: Weave, colour: string, creases: number): void => { if (sheet.t.length) pieces.push({ sheet, weave, colour, creases }); };
  const tint = (s: Sheet, k: number): Sheet => { for (let i = 0; i < s.tint.length; i++) s.tint[i] = k; return s; };
  const suit = (): Sheet => { const s = take(body, shape, body.part.suit); return detail > 0.6 ? finer(s) : s; };

  /** Pushes a tube of cloth out from the line of a limb until it is at least so wide. */
  const roomy = (s: Sheet, i: number, a: V3, b: V3, wide: number, soft: number, side: number): void => {
    const p: V3 = [s.p[i * 3]! * side, s.p[i * 3 + 1]!, s.p[i * 3 + 2]!]; const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l2; const c: V3 = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
    const v: V3 = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; const r = Math.hypot(...v) || 1; const want = r >= wide ? r : r + (wide - r) * soft;
    s.p[i * 3] = (c[0] + (v[0] / r) * want) * side; s.p[i * 3 + 1] = c[1] + (v[1] / r) * want; s.p[i * 3 + 2] = c[2] + (v[2] / r) * want;
  };
  /** Cloth hangs from the chest and the shoulder blades; it does not follow you in at the waist. */
  const hang = (s: Sheet, much: number, from: number): void => {
    const N = 40; const far = new Float32Array(N); const zc = (chest[2] + waist[2]) / 2 + 0.25 * size;
    const bin = (i: number): [number, number] => { const [x, z] = [s.p[i * 3]!, s.p[i * 3 + 2]! - zc]; return [((Math.atan2(x, z) / Math.PI + 1) / 2) * N, Math.hypot(x, z)]; };
    for (let i = 0; i < count(s); i++) if (armOf(s, i) < 0.15 && Math.abs(Y(s, i) - from) < 0.45 * size) { const [b, r] = bin(i); const k = Math.floor(b) % N; far[k] = Math.max(far[k]!, r); }
    for (let r = 0; r < 6; r++) for (let k = 0; k < N; k++) far[k] = Math.max(far[k]! ? far[k]! * 0.5 : 0, 0) + (far[k] ? 0.25 : 0.5) * (far[(k + 1) % N]! + far[(k + N - 1) % N]!);
    for (let i = 0; i < count(s); i++) {
      const y = Y(s, i); if (y > from) continue; const [b, r] = bin(i); const k = Math.floor(b - 0.5 + N) % N; const f = b - 0.5 - Math.floor(b - 0.5);
      const want = mixd(far[k]!, far[(k + 1) % N]!, f) * (1 - 0.015 * (from - y)); if (r >= want) continue;
      const g = 1 + ((want - r) / r) * much * ease(0, 1.3 * size, from - y) * (1 - clamp(armOf(s, i) * 2)); s.p[i * 3]! *= g; s.p[i * 3 + 2] = zc + (s.p[i * 3 + 2]! - zc) * g;
    }
  };
  /** The front of a garment as a height field, so pockets, buttons and lapels lie on it. */
  const frontOf = (s: Sheet): ((x: number, y: number) => number) => {
    const [W, H, step] = [56, 90, 0.1 * size]; const z = new Float32Array(W * H).fill(-9); const y0 = hip[1] - 3 * size;
    for (let i = 0; i < s.t.length; i += 3) { const q = [s.t[i]!, s.t[i + 1]!, s.t[i + 2]!]; if (armOf(s, q[0]!) > 0.6) continue; for (const [a, b] of [[0.33, 0.33], [1, 0], [0, 1], [0, 0], [0.5, 0.5], [0.5, 0], [0, 0.5]] as const) { const c = 1 - a - b; const f = (k: number): number => s.p[q[0]! * 3 + k]! * a + s.p[q[1]! * 3 + k]! * b + s.p[q[2]! * 3 + k]! * c; const u = Math.round(f(0) / step) + W / 2; const v = Math.round((f(1) - y0) / step); if (u >= 0 && u < W && v >= 0 && v < H) z[v * W + u] = Math.max(z[v * W + u]!, f(2)); } }
    for (let r = 0; r < 8; r++) { const old = z.slice(); for (let v = 1; v < H - 1; v++) for (let u = 1; u < W - 1; u++) if (old[v * W + u]! < -8) { const l = [old[v * W + u + 1]!, old[v * W + u - 1]!, old[(v + 1) * W + u]!, old[(v - 1) * W + u]!].filter((q) => q > -8); if (l.length) z[v * W + u] = l.reduce((a, b) => a + b) / l.length; } }
    for (let r = 0; r < 2; r++) { const old = z.slice(); for (let v = 1; v < H - 1; v++) for (let u = 1; u < W - 1; u++) { const l = [old[v * W + u]!, old[v * W + u + 1]!, old[v * W + u - 1]!, old[(v + 1) * W + u]!, old[(v - 1) * W + u]!]; if (Math.min(...l) > -8) z[v * W + u] = l.reduce((a, b) => a + b) / 5; } }
    const at = (u: number, v: number): number => z[clamp(v, 0, H - 1) * W + clamp(u, 0, W - 1)]!;
    return (x, y) => { const u = x / step + W / 2; const v = (y - y0) / step; const [a, b] = [Math.floor(u), Math.floor(v)]; const [f, g] = [u - a, v - b]; return mixd(mixd(at(a, b), at(a + 1, b), f), mixd(at(a, b + 1), at(a + 1, b + 1), f), g); };
  };
  /** Moves with whatever is nearest on the garment it is sewn to. */
  const sew = (s: Sheet, to: Sheet): Sheet => {
    const n = count(to); s.w = [];
    for (let i = 0; i < count(s); i++) { let best = 1e9; let at = 0; for (let j = 0; j < n; j += 2) { const d = (to.p[j * 3]! - s.p[i * 3]!) ** 2 + (to.p[j * 3 + 1]! - s.p[i * 3 + 1]!) ** 2 + (to.p[j * 3 + 2]! - s.p[i * 3 + 2]!) ** 2; if (d < best) { best = d; at = j; } } for (let b = 0; b < BONES; b++) s.w.push(to.w[at * BONES + b]!); }
    return s;
  };
  const grid = (nu: number, nv: number, at: (u: number, v: number) => V3): Sheet => {
    const s: Sheet = { p: [], rest: [], w: [], extra: [], tint: [], t: [] };
    for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) { const q = at(u / nu, v / nv); s.p.push(...q); s.rest.push(...q); s.extra.push(0); s.tint.push(1, 1, 1); s.w.push(...new Array<number>(BONES).fill(0)); }
    for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) { const a = v * (nu + 1) + u; s.t.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
    return s;
  };
  /** A flat piece lying on the front: its left and right edges at each height, going up. */
  const lie = (front: (x: number, y: number) => number, y0: number, y1: number, left: (v: number) => number, right: (v: number) => number, off: number, nu = 4, nv = 14): Sheet =>
    grid(nu, nv, (u, v) => { const y = mixd(y0, y1, v); const x = mixd(left(v), right(v), u); const rim = Math.min(u, 1 - u) < 0.01 || v < 0.001 ? 0.25 : 1; return [x, y, front(x, y) + off * rim]; });

  // ---- Shoes
  {
    const s0 = suit(); let s = cut(s0, (i) => ankle[1] - 0.06 * size - Y(s0, i));
    s = smooth(s, 5); puff(s, () => 0.07 * size); let low = 9; for (let i = 0; i < count(s); i++) low = Math.min(low, Y(s, i));
    // The toe is a toe cap, not toes; and everything stands on a sole.
    for (let i = 0; i < count(s); i++) { const y = Y(s, i); s.p[i * 3 + 1] = Math.max(y, low + 0.05 * size); }
    const line = low + 0.2 * size; const top = cut(s, (i) => Y(s, i) - line); const under = cut(s, (i) => line - Y(s, i)); puff(under, () => 0.035 * size); for (let i = 0; i < count(under); i++) under.p[i * 3 + 1] = Math.min(under.p[i * 3 + 1]!, line + 0.01) - 0.05 * size;
    put(hem(top, 0.05, 0.02), wear.sole === '#1b1715' ? 'leather' : 'cotton', wear.shoes, 0.1); put(under, 'rubber', wear.sole, 0);
  }
  // ---- Legs
  const longCoat = wear.top === 'coat'; const longLine = longCoat && wear.skirt >= 0;
  if (wear.bottom === 'skirt') {
    let s = take(body, shape, body.part.skirt); if (detail > 0.6) s = finer(s);
    const end = knee[1] + (longLine ? Math.max(0.55, wear.skirt) : wear.skirt < 0 ? -1.6 : wear.skirt) * size; const s1 = s; s = cut(s, (i) => Math.min(Y(s1, i) - end, waist[1] + (longCoat ? -1.3 : 0.12) * size - Y(s1, i))); smooth(s, 4); puff(s, () => 0.1 * size);
    for (let i = 0; i < count(s); i++) { const k = 1 + clamp((hip[1] - Y(s, i)) / (hip[1] - knee[1])) * (spec.era === 'fifties' ? 0.38 : spec.era === 'seventies' ? 0.25 : 0.06); s.p[i * 3]! *= k; s.p[i * 3 + 2] = hip[2] + (s.p[i * 3 + 2]! - hip[2]) * k; }
    put(hem(s, 0.03, 0.12), 'wool', wear.legs, 0.35);
  } else {
    const top = waist[1] + (wear.top === 'jumper' || wear.top === 'hoodie' ? -0.55 : 0.05) * size; const low = ankle[1] - (wear.leg > 0.95 ? 0.42 : 0.22) * size;
    const s0 = suit(); let s = cut(s0, (i) => Math.min(top + 0.3 - Y(s0, i), Y(s0, i) - low + 0.2, 0.4 - armOf(s0, i))); s = smooth(s, 5); puff(s, () => 0.05 * size);
    const widest = 0.92 * size; const bottom = wear.leg * 0.62 * size;
    for (let i = 0; i < count(s); i++) {
      const y = Y(s, i); if (y > hip[1] - 0.35 * size) continue; const side = Math.sign(s.p[i * 3]!) || 1; const t = clamp((hip[1] - y) / (hip[1] - ankle[1]));
      const own = mixd(widest * 0.9, 0.52 * size, clamp(t * 1.9)); const flare = spec.era === 'seventies' && t > 0.5 ? (t - 0.5) * 0.7 * size : 0;
      const target = t < 0.5 ? mixd(own, Math.max(own, bottom), t * 2) : Math.max(bottom, 0.46 * size) + flare; const [a, b] = y > knee[1] ? [hip, knee] : [knee, ankle];
      roomy(s, i, a, b, target, 0.9 * ease(0.03, 0.2, t), side);
    }
    smooth(s, 2, 0.4); const s2 = s; s = cut(s, (i) => Math.min(Y(s2, i) - low, top - Y(s2, i)));
    put(hem(s, 0.03, 0.14), wear.bottom === 'jeans' ? 'denim' : 'wool', wear.legs, 1);
  }

  // ---- On top
  const kind = wear.top; const open = kind === 'blazer' || kind === 'coat' || kind === 'jacket';
  const sleeve = kind === 'tee' ? 0.3 : kind === 'blouse' && spec.era === 'eighties' ? 0.4 : 1.0;
  const tucked = (kind === 'tee' || kind === 'blouse' || kind === 'shirt') && wear.bottom === 'skirt';
  const hemY = tucked ? waist[1] - 0.25 * size : kind === 'coat' ? hip[1] - 0.3 * size : kind === 'blazer' ? hip[1] - 0.75 * size : kind === 'jacket' || kind === 'hoodie' || kind === 'jumper' ? hip[1] - 0.12 * size : hip[1] - 0.4 * size;
  const thick = ({ tee: 0.06, shirt: 0.06, blouse: 0.06, jumper: 0.11, hoodie: 0.13, jacket: 0.14, blazer: 0.12, coat: 0.17 } as const)[kind] * size;
  const deep = open ? 0.4 : kind === 'tee' || kind === 'blouse' ? (girl ? 0.62 : 0.36) : kind === 'jumper' ? 0.24 : 0.14;
  const collarline = (s: Sheet, i: number, lower = 0): number => { const [x, z] = [s.p[i * 3]!, s.p[i * 3 + 2]!]; const f = clamp((z - neck[2] - 0.05 * size) / (0.6 * size)) ** 0.7; const back = kind === 'tee' || kind === 'blouse' ? 0.12 : 0.28; const wide = kind === 'tee' || kind === 'blouse' ? 0.95 : 0.8; const dip = Math.exp(-((Math.abs(x) / (wide * size)) ** 3)); return neck[1] + mixd(back, mixd(0.15, -deep - 0.12, dip), f) * size + (Math.abs(x) > 1.25 * size ? 9 : 0) - lower - Y(s, i); };
  const shell = (off: number, armLong: number, bottomY: number, drape: number, sleeveWide: [number, number]): Sheet => {
    const s0 = suit(); let s = cut(s0, (i) => Math.min(armOf(s0, i) > 0.5 ? 9 : Y(s0, i) - bottomY + 0.35 * size, armOf(s0, i) > 0.35 ? armLong + 0.06 - along(s0, i) : 9));
    s = smooth(s, girl ? 4 : 6); puff(s, (i) => off * (armOf(s, i) > 0.1 && along(s, i) < 0.12 ? 0.7 : 1));
    for (let i = 0; i < count(s); i++) { const a = armOf(s, i); if (a < 0.3) continue; const t = along(s, i); const side = Math.sign(s.p[i * 3]!) || 1; const mid = Math.hypot(el[0] - sh[0], el[1] - sh[1], el[2] - sh[2]) / Math.sqrt(reach2); roomy(s, i, t < mid ? sh : el, t < mid ? el : wr, mixd(sleeveWide[0], sleeveWide[1], clamp(t)) * size + off * 0.5, 0.9 * ease(0.12, 0.4, t) * clamp(a * 1.4 - 0.4), side); }
    hang(s, drape, chest[1] + (girl ? 0.55 : 0.75) * size); smooth(s, 2, 0.4);
    const s2 = s; return cut(s, (i) => Math.min(armOf(s2, i) > 0.5 ? 9 : Y(s2, i) - bottomY, armOf(s2, i) > 0.35 ? armLong - along(s2, i) : 9));
  };
  const loose = girl ? (tucked ? 0.3 : 0.7) : 0.85; let main: Sheet;
  if (open) {
    // What is underneath, as far as it shows.
    const s0 = shell(0.045 * size, 0.25, waist[1] - 0.2 * size, loose, [0.4, 0.4]); const shirt = kind === 'blazer' || kind === 'coat';
    const inner = cut(s0, (i) => Math.min(shirt ? neck[1] + 0.32 * size - Y(s0, i) : collarline(s0, i, -0.12 * size), 0.35 - along(s0, i) * armOf(s0, i)));
    put(hem(inner, 0.03, 0.05), 'cotton', wear.under, 0.2);
    const f = frontOf(inner);
    if (shirt) { pieces.push({ sheet: sew(ring(0.24, 0.0, 0.07, true), inner), weave: 'cotton', colour: wear.under, creases: 0 }); }
    if (wear.tie) {
      const y1 = neck[1] - 0.2 * size; put(sew(lie(f, waist[1] + 0.1, y1, (v) => -mixd(0.24, 0.13, v) * size, (v) => mixd(0.24, 0.13, v) * size, 0.07 * size, 6, 22), inner), 'wool', wear.tie, 0);
      put(sew(lie(f, y1 - 0.12 * size, y1 + 0.22 * size, (v) => -mixd(0.1, 0.17, v) * size, (v) => mixd(0.1, 0.17, v) * size, 0.13 * size, 6, 5), inner), 'wool', wear.tie, 0);
    }
  }
  main = shell(thick, sleeve, hemY, loose, kind === 'tee' ? [0.62, 0.62] : kind === 'coat' ? [0.62, 0.5] : kind === 'jacket' || kind === 'hoodie' ? [0.6, 0.44] : kind === 'blazer' ? [0.56, 0.42] : [0.52, 0.36]);
  if (longCoat) {
    let s = finer(take(body, shape, body.part.skirt)); const end = knee[1] + 0.35 * size; const s1 = s; s = cut(s, (i) => Math.min(Y(s1, i) - end, hemY + 0.5 * size - Y(s1, i))); smooth(s, 5); puff(s, () => thick + 0.1 * size);
    for (let i = 0; i < count(s); i++) { const k = 1 + clamp((hemY - Y(s, i)) / (3 * size)) * 0.1; s.p[i * 3]! *= k; }
    const s2 = s; const slit = cut(s, (i) => (s2.p[i * 3 + 2]! > hip[2] ? Math.abs(s2.p[i * 3]!) - 0.015 * size - 0.1 * clamp((hemY - Y(s2, i)) / 3) : 9)); put(hem(slit, 0.05, 0.12), 'wool', wear.colour, 0.5);
  }
  const s3 = main; main = cut(main, (i) => collarline(s3, i));
  const front = frontOf(main); const buttonY = kind === 'blazer' ? waist[1] + 0.55 * size : kind === 'coat' ? chest[1] + 0.15 * size : chest[1] + 0.75 * size;
  /** Half the width of the opening at a height. */
  const gap = (y: number): number => (kind === 'jacket' ? 0.2 : 0.23) * Math.max(0, y - buttonY);
  if (open) { const s4 = main; main = cut(main, (i) => (s4.p[i * 3 + 2]! > neck[2] + 0.1 && armOf(s4, i) < 0.5 ? Math.abs(s4.p[i * 3]!) - gap(Y(s4, i)) - 0.012 * size : 9)); }
  const weave: Weave = kind === 'jumper' ? 'knit' : kind === 'blazer' || kind === 'coat' ? 'wool' : kind === 'jacket' ? 'cotton' : kind === 'shirt' || kind === 'blouse' ? 'cotton' : 'jersey';
  const sewn = main; const colour = wear.colour;
  if (kind === 'jumper' || kind === 'hoodie' || kind === 'jacket') {
    // Ribbing: its own piece, pulled in, so that the cloth above it blouses over.
    const rib = (i: number): number => Math.max(armOf(sewn, i) > 0.4 ? along(sewn, i) - 0.925 : -9, armOf(sewn, i) < 0.5 ? hemY + 0.3 * size - Y(sewn, i) : -9);
    const bands = cut(sewn, rib); puff(bands, () => -0.045 * size); put(hem(tint(bands, 0.82), 0.04, 0.06), 'knit', colour, 0); put(cut(sewn, (i) => -rib(i)), weave, colour, 1);
  } else put(hem(sewn, 0.035 * size, 0.1 * size), weave, colour, kind === 'blazer' || kind === 'coat' ? 0.6 : 1);

  const strip = (y0: number, y1: number, x: number, wide: number, off: number): Sheet => sew(lie(front, y0, y1, () => x - wide, () => x + wide, off, 2, 20), sewn);
  const button = (y: number, x: number, r: number, c: string): void => { put(sew(grid(12, 3, (u, v) => { const a = u * Math.PI * 2; const q = r * (1 - v * 0.999); return [x + Math.cos(a) * q, y + Math.sin(a) * q, front(x, y) + (v < 0.2 ? 0.01 : 0.055) * size]; }), sewn), 'rubber', c, 0); };
  if (kind === 'jacket') { put(strip(hemY, buttonY, 0, 0.035 * size, 0.02 * size), 'metal', '#8d9094', 0); for (const x of [-1, 1]) put(sew(lie(front, hemY + 0.55 * size, hemY + 1.35 * size, (v) => x * mixd(1.05, 0.8, v) * size - 0.025 * size, (v) => x * mixd(1.05, 0.8, v) * size + 0.025 * size, 0.012 * size, 2, 8), sewn), 'cotton', '#1c1c1e', 0); }
  if (kind === 'shirt' || (kind === 'blouse' && spec.era !== 'eighties')) { put(tint(strip(hemY, neck[1] - 0.18 * size, 0, 0.14 * size, 0.018 * size), 0.96), 'cotton', colour, 0.2); for (let y = hemY + 0.5 * size; y < neck[1] - 0.2 * size; y += 0.85 * size) button(y, 0, 0.05 * size, '#e8e4da'); }
  if (kind === 'blazer' || kind === 'coat') {
    for (const side of [-1, 1]) {
      const y1 = neck[1] - 0.12 * size; const notch = 0.74;
      const outer = (v: number): number => side * (gap(mixd(buttonY, y1, v)) + 0.03 * size + (v < notch ? 0.62 * (v / notch) ** 0.75 : mixd(0.44, 0.3, (v - notch) / (1 - notch))) * size);
      put(sew(lie(front, buttonY, y1, (v) => (side > 0 ? side * gap(mixd(buttonY, y1, v)) : outer(v)), (v) => (side > 0 ? outer(v) : side * gap(mixd(buttonY, y1, v))), 0.055 * size, 6, 26), sewn), 'wool', kind === 'coat' ? colour : colour, 0);
      if (kind === 'blazer') put(tint(sew(lie(front, hemY + 1.0 * size, hemY + 1.24 * size, () => side * 1.0 * size - 0.42 * size, () => side * 1.0 * size + 0.42 * size, 0.05 * size, 6, 3), sewn), 0.92), 'wool', colour, 0);
    }
    const buttons = kind === 'blazer' ? [buttonY - 0.12 * size, buttonY - 1.05 * size] : [buttonY - 0.15 * size, buttonY - 1.25 * size, buttonY - 2.35 * size]; for (const y of buttons) button(y, 0.07 * size, 0.085 * size, '#241f1c');
  }

  // ---- What goes round the neck
  function ring(high: number, off: number, fall: number, points: boolean): Sheet {
    let [rx, zf, zb] = [0.1, -9, 9]; const b = body.part.bust;
    for (let i = 0; i < b.length; i++) { const v = b[i]! * 3; const y = shape[v + 1]!; const x = shape[v]!; if (Math.abs(y - (neck[1] + 0.38 * size)) > 0.14 * size || Math.abs(x) > 0.85 * size) continue; rx = Math.max(rx, Math.abs(x)); zf = Math.max(zf, shape[v + 2]!); zb = Math.min(zb, shape[v + 2]!); }
    const zc = (zf + zb) / 2; const rz = (zf - zb) / 2; const rows = points ? [[-0.34, 0.14], [high, 0], [high + 0.02, 0.05], [high * 0.72, 0.085], [high - 0.12 - fall, 0.13]] : [[-0.2, 0.1], [high * 0.5, 0.02], [high, 0], [high + 0.03, 0.05], [high * 0.4, 0.1], [-0.2, 0.26]];
    const n = 56; const cutAway = points ? 0.16 : 0;
    const s = grid(n, rows.length - 1, (u, v) => {
      const [dy, dr] = rows[Math.round(v * (rows.length - 1))]! as [number, number]; const a = Math.PI * (cutAway + u * (2 - cutAway * 2)); const f = Math.max(0, Math.cos(a)); const point = points && v > 0.6 ? 0.3 * Math.max(0, Math.cos(a) - 0.72) * (v > 0.9 ? 1.6 : 0.6) : 0;
      return [Math.sin(a) * (rx + (dr + off) * size), neck[1] + (0.14 + dy - point - (points ? 0.36 : 0.5) * f ** 1.4) * size, zc + Math.cos(a) * (rz + (dr + off + point * 0.4) * size)];
    });
    // Outside is out.
    for (let i = 0; i < s.t.length; i += 3) [s.t[i + 1], s.t[i + 2]] = [s.t[i + 2]!, s.t[i + 1]!];
    return s;
  }
  if (kind === 'jumper') put(tint(sew(ring(0.1, 0.0, 0, false), sewn), 0.85), 'knit', colour, 0);
  if (kind === 'shirt') put(sew(ring(0.16, 0.0, 0.07, true), sewn), 'cotton', colour, 0);
  if (kind === 'jacket') put(sew(ring(0.24, 0.07, 0.14, true), sewn), 'cotton', colour, 0);
  if (kind === 'blazer' || kind === 'coat') put(sew(ring(0.16, 0.1, 0.16, true), sewn), 'wool', colour, 0);
  if (kind === 'hoodie') {
    put(tint(sew(ring(0.06, 0.02, 0, false), sewn), 0.85), 'knit', colour, 0);
    const back = neck[2]; put(sew(grid(40, 12, (u, v) => { const a = Math.PI * (0.18 + u * 1.64); const b = v * Math.PI * 2; const fat = (0.16 + 0.3 * Math.max(0, -Math.cos(a))) * size; const r = (0.78 + 0.1 * -Math.cos(a)) * size; const q = r + Math.cos(b) * fat; return [Math.sin(a) * q, neck[1] + (0.02 + 0.12 * Math.sin(a * 0.5)) * size - 0.45 * Math.max(0, Math.cos(a)) * size + Math.sin(b) * fat * 0.62, back + 0.12 * size + Math.cos(a) * q * 0.92]; }), sewn), 'jersey', colour, 0.4);
    for (const x of [-1, 1]) put(sew(lie(front, neck[1] - 1.75 * size, neck[1] - 0.55 * size, () => x * 0.24 * size - 0.028 * size, () => x * 0.24 * size + 0.028 * size, 0.05 * size, 2, 8), sewn), 'cotton', '#dcd9d2', 0);
    put(tint(sew(lie(front, hemY + 0.35 * size, hemY + 1.45 * size, (v) => -mixd(1.2, 0.72, ease(0.35, 1, v)) * size, (v) => mixd(1.2, 0.72, ease(0.35, 1, v)) * size, 0.05 * size, 12, 8), sewn), 0.96), 'jersey', colour, 0.4);
  }
  return { pieces, neckline: open || kind === 'tee' || kind === 'blouse' ? neck[1] - 1.05 * size : neck[1] - 0.35 * size, cuff: sleeve, bareLegs: wear.bottom === 'skirt' };
}
/** One mesh for each weave and colour. */
export function bundle(pieces: Piece[]): Piece[] {
  const by = new Map<string, Piece[]>(); for (const p of pieces) { const k = `${p.weave}|${p.colour}|${p.creases}`; by.set(k, [...(by.get(k) ?? []), p]); }
  return [...by.values()].map((l) => ({ ...l[0]!, sheet: join(l.map((p) => p.sheet)) }));
}
