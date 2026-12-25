/**
 * The Table — people. Drawn whole or from the chest up, seated, standing or walking, turned to whoever they are talking to.
 * A person is a couple of dozen facts (jaw, nose, build, years, hair of the decade), a face is a dozen muscles, and a
 * body is a lean and two hands with somewhere to be. All sizes are in heads: 1 is half the height of a head.
 */
import { mixColor, shadeColor } from '../kit/palette';
import { INK, Pen, clamp, clamp01, type Ctx } from './pen';

export type Hair = 'side' | 'slick' | 'crop' | 'tufts' | 'bald' | 'mop' | 'quiff' | 'afro' | 'curls' | 'waves' | 'bun' | 'bob' | 'beehive' | 'long' | 'perm' | 'pony' | 'plaits' | 'wild';
export type Dress = 'suit' | 'waistcoat' | 'cardigan' | 'frock' | 'blouse' | 'jumper' | 'fur' | 'leather' | 'brass' | 'shirt' | 'prison' | 'polo' | 'hoodie' | 'jacket' | 'robe' | 'gown' | 'pinafore' | 'blazer' | 'coat';
export type Nose = 'button' | 'long' | 'hook' | 'bulb' | 'flat';

export interface Person {
  readonly woman: boolean; readonly child?: boolean; readonly age: number;
  readonly skin: string; readonly hair: string; readonly style: Hair;
  readonly wide: number; readonly jaw: number; readonly nose: Nose; readonly brow: number; readonly build: number; readonly ears: number;
  readonly tash?: 'pencil' | 'brush' | 'walrus' | 'chops'; readonly beard?: 'full' | 'goatee' | 'stubble'; readonly specs?: 'round' | 'heavy' | 'half' | 'cat' | 'wire';
  readonly dress: Dress; readonly cloth: string; readonly shirt: string; readonly tie: string; readonly lips?: string; readonly legs?: string;
  readonly bow?: boolean; readonly pearls?: boolean; readonly hat?: 'trilby' | 'cap' | 'beanie' | 'homburg'; readonly chain?: boolean;
}

/** The muscles. Everything at rest is a person listening. */
export interface Face { inner: number; outer: number; doubt: number; open: number; gx: number; gy: number; smile: number; mouth: number; turn: number; nod: number; tilt: number; flush: number; sweat: number; puff: number }
export const restFace = (): Face => ({ inner: 0, outer: 0, doubt: 0, open: 0.85, gx: 0, gy: 0, smile: 0.05, mouth: 0, turn: 0, nod: 0, tilt: 0, flush: 0, sweat: 0, puff: 0 });
export const MOODS = {
  listening: {}, warm: { smile: 0.7, inner: 0.15, open: 0.78 }, beaming: { smile: 1.05, inner: 0.2, outer: 0.25, open: 0.62, mouth: 0.3 }, smug: { smile: 0.6, doubt: 0.7, open: 0.5, nod: -0.25, tilt: -0.05 },
  hard: { inner: -0.8, outer: 0.2, smile: -0.5, open: 0.66 }, furious: { inner: -1.1, outer: 0.55, smile: -0.9, open: 0.85, mouth: 0.65, flush: 1 }, pained: { inner: 0.7, outer: -0.4, smile: -0.6, open: 0.6 },
  worried: { inner: 0.8, outer: -0.2, smile: -0.35, open: 1, sweat: 0.6 }, pleading: { inner: 1.1, outer: -0.4, smile: -0.2, open: 1.1, sweat: 0.9 }, shocked: { inner: 0.6, outer: 0.7, open: 1.25, mouth: 0.6, smile: -0.2 },
  bored: { open: 0.38, smile: -0.15, outer: -0.15, tilt: 0.1 }, ceiling: { gy: -1, nod: -0.55, open: 0.7, smile: -0.12, doubt: 0.25 }, tempted: { gy: 0.9, open: 0.9, inner: 0.35, smile: 0.25, nod: 0.3 }, cold: { inner: -0.3, open: 0.55, smile: -0.2 },
  sorry: { inner: 0.8, gy: 0.7, smile: -0.35, open: 0.5, nod: 0.35, flush: 0.4 }, wince: { inner: 0.4, outer: -0.5, open: 0.1, smile: -0.75, flush: 0.35 }, straining: { inner: -0.6, outer: -0.1, open: 0.4, smile: -0.5, flush: 0.6, sweat: 0.5, mouth: 0.18 }, rapt: { inner: 0.4, outer: 0.45, open: 1.12, mouth: 0.22, smile: 0.25 }, moved: { inner: 1, outer: -0.15, open: 0.75, smile: 0.25 }, laughing: { smile: 1.2, open: 0.2, mouth: 0.85, nod: -0.3, flush: 0.35 }, asleep: { open: 0, tilt: 0.22, nod: 0.4, mouth: 0.12 }, cheeky: { smile: 0.9, doubt: 0.6, open: 0.72, tilt: 0.08 },
} satisfies Record<string, Partial<Face>>;
export type Mood = keyof typeof MOODS;

/** Somebody alive: eases between moods, blinks, breathes, talks. */
export class Living {
  readonly f = restFace(); mood: Mood = 'listening'; extra: Partial<Face> = {}; talking = false; /** Seconds, private to this person. */ t: number; private blink: number;
  constructor(readonly seed: number, private readonly still = 1) { this.t = seed * 1.37; this.blink = 700 + (seed * 811) % 2300; }
  set(mood: Mood, extra: Partial<Face> = {}, talking = false): void { this.mood = mood; this.extra = extra; this.talking = talking; }
  step(dt: number): void {
    this.t += dt / 1000; const t = this.t; const want: Face = { ...restFace(), ...MOODS[this.mood], ...this.extra }; const k = this.still;
    want.gx += (Math.sin(t * 0.8) * 0.1 + Math.sin(t * 2.1 + 1) * 0.06) * k; want.tilt += Math.sin(t * 0.65) * 0.025 * k; want.nod += Math.sin(t * 1.5) * 0.05 * k;
    if (this.talking) { want.mouth = Math.max(want.mouth, 0.15 + 0.55 * Math.abs(Math.sin(t * 10.5) * Math.sin(t * 4.1 + 1))); want.nod += Math.sin(t * 5.2) * 0.12; want.outer += Math.sin(t * 3) * 0.2; }
    this.blink -= dt; if (this.blink < 120) want.open = 0; if (this.blink < 0) this.blink = 1400 + (this.seed * 977 + t * 3907) % 2800;
    const f = this.f as unknown as Record<string, number>; for (const [key, v] of Object.entries(want)) f[key]! += (v - f[key]!) * Math.min(1, (dt / 1000) * (key === 'open' || key === 'mouth' ? 26 : 10));
  }
  get breath(): number { return Math.sin(this.t * 1.7); }
}

const grey = (p: Person): string => (p.age > 0.55 ? mixColor(p.hair, '#dcd8d0', clamp((p.age - 0.5) * 2.1, 0, 0.92)) : p.hair);

// ---------------------------------------------------------------------------------------------------------------------
// Head

/** The head, centred on the pen. `f.turn` runs from −1 (to the left of the page) to 1. */
export function drawHead(pen: Pen, p: Person, f: Face, away = false, back = true): void {
  const turn = clamp(f.turn, -1, 1) * pen.dir; const q = pen.at(0, 0.7, 1, f.tilt * pen.dir, turn < 0 ? -1 : 1).at(0, -0.7 + f.nod * 0.12);
  const t = Math.abs(turn); const W = p.wide; const hair = grey(p); const dark = shadeColor(hair, 0.7); const s = f.flush > 0.03 ? mixColor(p.skin, '#cf4030', f.flush * 0.34) : p.skin; const shade = shadeColor(s, 0.82); const line = shadeColor(p.skin, 0.55);
  const F = 0.32 * t; const drop = f.nod * 0.1; const jw = 0.32 + p.jaw * 0.36; const chin = (p.child ? 0.86 : 0.98) + f.mouth * 0.06;
  const skull = [[-W - 0.12 * t, -1.06, -0.05 * t, -1.06], [W + 0.02, -1.06, W - 0.03 * t, -0.2], [W + 0.02 * t, 0.5 + 0.1 * p.jaw, jw + F * 0.9, chin - 0.05], [F * 1.05, chin + 0.12, -jw + F * 1.35, chin - 0.08], [-W + 0.12 * t, 0.55, -W - 0.09 * t, -0.12]] as const;
  if (back) behind(q, p, t, hair, dark);
  if (away) { q.shape([-W, -0.1], [[-W, -1.06, 0, -1.06], [W, -1.06, W, -0.1], [W, 0.95, 0, 0.98], [-W, 0.95, -W, -0.1]], p.style === 'bald' || p.style === 'tufts' ? s : hair, INK, 0.07); for (const k of [-1, 1]) q.oval(k * (W + 0.02), 0.08, 0.13 * p.ears, 0.22 * p.ears, s, INK, 0.05); if (p.style === 'tufts') for (const k of [-1, 1]) q.oval(k * W * 0.72, 0.15, 0.28, 0.4, hair, INK, 0.04); if (p.style !== 'bald' && p.style !== 'tufts') for (let i = -2; i <= 2; i++) q.line([i * 0.2, -0.95], [[i * 0.34, -0.2, i * 0.26, 0.72]], dark, 0.035); front(q, p, 0, hair, dark, true); return; }
  const ear = (x: number, wide: number): void => { q.oval(x, 0.06 + drop, 0.16 * p.ears * wide, 0.24 * p.ears, s, INK, 0.055).oval(x + 0.01, 0.07 + drop, 0.07 * p.ears * wide, 0.13 * p.ears, shade); };
  if (t < 0.45) ear(W + 0.02 - t * 0.2, 1 - t * 1.4); if (t < 0.12) ear(-W - 0.02, 1);
  q.shape([-W - 0.09 * t, -0.12], skull, s, INK, 0.075);
  q.within([-W - 0.09 * t, -0.12], skull, () => {
    q.shape([-W - 0.3, -0.2], [[-W * 0.55 + F * 0.6, 0.1, -jw * 0.75 + F * 1.2, chin + 0.2], [-W - 0.3, chin + 0.3]], shade);
    if (p.build > 1.12 || p.age > 0.7) q.line([-jw * 0.55 + F * 1.2, chin - 0.03], [[F * 1.1, chin - 0.16, jw * 0.6 + F, chin - 0.04]], shade, 0.05);
    for (const k of [-1, 1]) q.oval(F * 1.25 + k * 0.46 * (k > 0 ? 1 - t * 0.35 : 1), 0.3 + drop, 0.17, 0.11, mixColor(s, '#dd5a45', 0.2 + f.flush * 0.35));
    if (p.beard === 'stubble') q.oval(F, 0.72, jw + 0.18, 0.42, mixColor(s, p.hair, 0.24));
    if (p.beard === 'full') q.shape([-W - 0.2, 0.05], [[-W * 0.55 + F, 0.42, F * 1.35 - 0.32, 0.4], [F * 1.35, 0.3, F * 1.35 + 0.3, 0.4], [W * 0.7 + F, 0.4, W + 0.2, 0.02], [W + 0.3, 1.4], [-W - 0.3, 1.4]], hair, dark, 0.04);
  });
  if (p.beard === 'goatee') q.shape([F * 1.3 - 0.2, 0.76], [[F * 1.3, 0.68, F * 1.3 + 0.19, 0.76], [F * 1.3 + 0.16, 1.2, F * 1.2, 1.26], [F * 1.3 - 0.18, 1.18, F * 1.3 - 0.2, 0.76]], hair, INK, 0.045);
  if (p.beard === 'full') q.shape([-jw + F * 1.2, chin - 0.12], [[F - 0.1, chin + 0.5, jw + F * 0.9, chin - 0.1]], hair, INK, 0.06);
  if (p.tash === 'chops') q.shape([-W + 0.1 * t, -0.12], [[-W * 0.62 + F * 0.8, 0.1, -W * 0.5 + F, 0.62], [-W * 0.75 + F * 0.6, 0.72, -W + 0.08 * t, 0.3]], hair, INK, 0.045);
  if (t >= 0.12) ear(-W + 0.3 * t, 1);
  if (p.age > 0.42) { const a = p.age > 0.66 ? 3 : 2; if (!p.hat) for (let i = 0; i < a; i++) q.line([F - 0.3, -0.5 - i * 0.11 + drop - f.inner * 0.02], [[F, -0.55 - i * 0.11 + drop - f.inner * 0.05, F + 0.32, -0.5 - i * 0.11 + drop - f.inner * 0.02]], mixColor(s, line, 0.45), 0.03); }
  if (p.age > 0.5) for (const k of [-1, 1]) q.line([F * 1.4 + k * 0.17, 0.34 + drop], [[F * 1.35 + k * 0.33, 0.46 + drop, F * 1.3 + k * 0.32, 0.64 + drop]], mixColor(s, line, 0.6), 0.038);

  // Eyes, which do most of the work.
  const lid = clamp(f.open, 0, 1.3); const eye = (k: number): [number, number] => [F * 1.3 + k * 0.35 * (k > 0 ? 1 - t * 0.2 : 1 - t * 0.06), k > 0 ? 1 - t * 0.28 : 1];
  for (const k of [-1, 1]) {
    const [ex, far] = eye(k); const ey = -0.05 + drop; const rx = 0.165 * far; const h = 0.18 * Math.min(1.3, 0.3 + lid * 0.78);
    if (lid < 0.12) q.line([ex - rx, ey], [[ex, ey + 0.09, ex + rx, ey]], INK, 0.06);
    else {
      const gx = clamp(f.gx * pen.dir * (turn < 0 ? -1 : 1) + t * 0.35, -1, 1) * 0.075; const gy = clamp(f.gy, -1, 1) * 0.08;
      q.oval(ex, ey, rx, h, '#fffdf6', INK, 0.045).oval(ex + gx, ey + gy, 0.08 * (0.8 + far * 0.2), Math.min(0.094, h * 0.82), INK).oval(ex + gx + 0.025, ey + gy - 0.03, 0.025, 0.025, '#fff');
      if (lid < 0.8) q.shape([ex - rx - 0.03, ey - 0.02], [[ex, ey - 0.34, ex + rx + 0.03, ey - 0.02], [ex, ey + 0.02 - 0.22 * lid, ex - rx - 0.03, ey - 0.02]], s).line([ex - rx, ey - 0.03], [[ex, ey - 0.19 * lid - 0.02, ex + rx, ey - 0.03]], INK, 0.055);
      if (p.woman && !p.child) q.line([ex + k * rx * 0.9, ey - 0.08], [[ex + k * (rx + 0.09), ey - 0.16]], INK, 0.05);
    }
    if (p.age > 0.5) q.line([ex - 0.12, ey + 0.21], [[ex, ey + 0.26, ex + 0.12, ey + 0.21]], mixColor(s, line, 0.4), 0.03);
    const up = (k > 0 ? f.doubt * 0.15 : -f.doubt * 0.04); const ink = p.style === 'bald' ? shadeColor(p.hair, 0.9) : shadeColor(p.age > 0.7 ? hair : p.hair, 0.78); const th = (p.woman ? 0.07 : 0.115) * p.brow;
    q.line([F * 1.35 + k * 0.13 * (k > 0 ? 1 - t * 0.25 : 1), -0.34 + drop - f.inner * 0.11 - up], [[ex + k * 0.03, -0.43 + drop - Math.max(f.inner, f.outer) * 0.05 - up * 1.2, ex + k * 0.21 * far, -0.32 + drop - f.outer * 0.1 - up]], ink, th);
  }
  if (p.specs) {
    const heavy = p.specs === 'heavy' || p.specs === 'cat'; const g = heavy ? '#211915' : p.specs === 'wire' ? '#77746c' : '#8a6a2e'; const lw = heavy ? 0.075 : 0.04; const low = p.specs === 'half' ? 0.14 : 0;
    for (const k of [-1, 1]) {
      const [ex, far] = eye(k); const ey = -0.03 + drop + low; const r = 0.24 * far;
      if (p.specs === 'round' || p.specs === 'wire') q.oval(ex, ey, r, 0.23, 'rgba(225,240,245,0.2)', g, lw);
      else if (p.specs === 'half') q.shape([ex - r, ey - 0.04], [[ex + r, ey - 0.04], [ex + r * 0.9, ey + 0.17, ex, ey + 0.17], [ex - r * 0.9, ey + 0.17, ex - r, ey - 0.04]], 'rgba(225,240,245,0.25)', g, lw);
      else q.shape([ex - r, ey - 0.18 - (p.specs === 'cat' && k < 0 ? 0.08 : 0)], [[ex + r, ey - 0.18 - (p.specs === 'cat' && k > 0 ? 0.08 : 0)], [ex + r * 0.95, ey + 0.2, ex, ey + 0.2], [ex - r * 0.95, ey + 0.2, ex - r, ey - 0.18]], 'rgba(225,240,245,0.2)', g, lw);
    }
    const [a, fa] = eye(-1); const [b, fb] = eye(1); q.line([a + 0.24 * fa, -0.05 + drop + low], [[(a + b) / 2, -0.12 + drop + low, b - 0.24 * fb, -0.05 + drop + low]], g, lw).line([a - 0.24 * fa, -0.05 + drop + low], [[-W + 0.3 * t, -0.03 + drop]], g, lw);
  }
  // Nose: sticks out the way they are facing.
  const nx = F * 1.55; const tip = 0.2 * t; const ny = 0.24 + drop; const n = p.child ? 0.65 : 1; const nl = shadeColor(p.skin, 0.58); const nf = mixColor(s, '#e2705a', 0.16);
  switch (p.nose) {
    case 'button': q.shape([nx - 0.07, ny - 0.08], [[nx + tip + 0.12 * n, ny - 0.12, nx + tip + 0.09 * n, ny + 0.03], [nx, ny + 0.1, nx - 0.09, ny + 0.02]], nf).line([nx + 0.02, ny - 0.1], [[nx + tip + 0.15 * n, ny - 0.07, nx + tip + 0.07 * n, ny + 0.03], [nx, ny + 0.08, nx - 0.08, ny + 0.02]], nl, 0.05); break;
    case 'long': q.shape([nx - 0.02, -0.16 + drop], [[nx + tip * 1.5 + 0.17, ny - 0.02, nx + tip * 1.4 + 0.1, ny + 0.09], [nx, ny + 0.16, nx - 0.11, ny + 0.05]], nf).line([nx + 0.01, -0.14 + drop], [[nx + tip * 1.6 + 0.19, ny, nx + tip * 1.4 + 0.08, ny + 0.1], [nx, ny + 0.15, nx - 0.11, ny + 0.04]], nl, 0.052); break;
    case 'hook': q.shape([nx - 0.03, -0.18 + drop], [[nx + tip + 0.3, -0.02 + drop, nx + tip + 0.15, ny + 0.13], [nx + 0.03, ny + 0.08, nx - 0.1, ny + 0.06]], nf).line([nx, -0.18 + drop], [[nx + tip + 0.32, -0.02 + drop, nx + tip + 0.14, ny + 0.13], [nx + 0.03, ny + 0.07, nx - 0.1, ny + 0.06]], nl, 0.052); break;
    case 'bulb': q.oval(nx + tip * 0.9, ny, 0.18, 0.145, mixColor(s, '#d9604c', 0.34), nl, 0.05).oval(nx + tip * 0.9 + 0.03, ny - 0.05, 0.05, 0.035, mixColor(s, '#ffffff', 0.45)); break;
    default: q.line([nx - 0.13, ny - 0.03], [[nx - 0.15, ny + 0.09, nx + tip * 0.5, ny + 0.09], [nx + tip + 0.15, ny + 0.09, nx + tip * 0.7 + 0.12, ny - 0.05]], nl, 0.052);
  }
  // Mouth.
  const mx = F * 1.42; const my = 0.57 + drop + (p.child ? -0.08 : 0); const mw = (0.25 + Math.max(0, f.smile) * 0.07 - f.puff * 0.1) * (1 - t * 0.15) * n ** 0.4; const c = f.smile * 0.085; const lip = p.lips ?? '#6b2d25';
  if (f.mouth > 0.07) {
    const h = 0.04 + f.mouth * 0.25; const y0 = my - c;
    q.shape([mx - mw, y0], [[mx, my + c * 0.6 - 0.04, mx + mw, y0], [mx + mw * 0.85, my + h + c, mx, my + h + c], [mx - mw * 0.85, my + h + c, mx - mw, y0]], '#55201b', INK, 0.05);
    if (f.smile > 0.25 || f.smile < -0.55) q.shape([mx - mw * 0.75, y0 + 0.015], [[mx, my + c * 0.6 - 0.02, mx + mw * 0.75, y0 + 0.015], [mx + mw * 0.6, y0 + 0.09], [mx - mw * 0.6, y0 + 0.09]], '#fffaf0');
    if (p.lips) q.line([mx - mw, y0], [[mx, my + c * 0.6 - 0.05, mx + mw, y0]], lip, 0.07);
  } else q.line([mx - mw, my - c], [[mx, my + c * 1.25, mx + mw, my - c - f.doubt * 0.03]], lip, p.lips ? 0.085 : 0.06);
  if (p.tash && p.tash !== 'chops') {
    const w = p.tash === 'walrus' ? 0.4 : p.tash === 'brush' ? 0.26 : 0.27; const h = p.tash === 'pencil' ? 0.045 : p.tash === 'brush' ? 0.13 : 0.2; const y = 0.42 + drop;
    q.shape([mx, y - h * 0.4], [[mx + w * 0.7, y - h * 0.8, mx + w, y + (p.tash === 'walrus' ? 0.2 : 0.06)], [mx + w * 0.4, y + h * 0.9, mx, y + h * 0.5], [mx - w * 0.4, y + h * 0.9, mx - w, y + (p.tash === 'walrus' ? 0.2 : 0.06)], [mx - w * 0.7, y - h * 0.8, mx, y - h * 0.4]], hair, INK, 0.035);
  }
  front(q, p, t, hair, dark, false); hat(q, p, t);
  for (let i = 0; i < Math.round(f.sweat * 3.4); i++) { const [x, y] = ([[-0.5, -0.38], [0.62, -0.3], [-0.62, 0.02], [0.45, -0.55]] as const)[i]!; const run = ((f.gx + 1) * 0.04) + i * 0.02; q.shape([x + F * 0.5, y + run - 0.1], [[x + F * 0.5 + 0.09, y + run + 0.05, x + F * 0.5, y + run + 0.07], [x + F * 0.5 - 0.09, y + run + 0.05, x + F * 0.5, y + run - 0.1]], '#b5e2f2', '#5a9ab8', 0.022); }
}

/** Hair that hangs down the back goes on before the shoulders do. */
function drawFall(pen: Pen, p: Person, f: Face): void { const turn = clamp(f.turn, -1, 1) * pen.dir; const hair = grey(p); behind(pen.at(0, 0.7, 1, f.tilt * pen.dir, turn < 0 ? -1 : 1).at(0, -0.7 + f.nod * 0.12), p, Math.abs(turn), hair, shadeColor(hair, 0.7)); }

function behind(q: Pen, p: Person, t: number, hair: string, dark: string): void {
  const W = p.wide; const B = -0.12 * t;
  switch (p.style) {
    case 'long': q.shape([-W * 0.9 + B, -0.7], [[-W - 0.5 + B, 0.2, -W - 0.28 + B, 1.75], [-W * 0.3 + B, 2.05, 0, 1.5], [W + 0.2 - t * 0.3, 1.7, W + 0.16 - t * 0.35, 0.9], [W + 0.25 - t * 0.2, -0.4, W * 0.6, -0.8]], dark, INK, 0.065); break;
    case 'bob': q.shape([-W + B, -0.5], [[-W - 0.4 + B, 0.55, -W - 0.12 + B, 0.92], [0, 1.02, W + 0.04 - t * 0.25, 0.8], [W + 0.3 - t * 0.2, 0.2, W, -0.5]], dark, INK, 0.065); break;
    case 'waves': for (const k of t > 0.5 ? [-1] : [-1, 1]) for (const [x, y, r] of [[1, 0.02, 0.28], [1.1, 0.4, 0.3], [0.94, 0.78, 0.26]] as const) q.oval(k * x * W + B, y, r, r, dark, INK, 0.055); break;
    case 'bun': q.oval(-0.3 * t - W * 0.62 * t, -0.95 + 0.25 * t, 0.42, 0.38, hair, INK, 0.065); break;
    case 'beehive': q.shape([-W - 0.05 + B, 0.4], [[-W - 0.35 + B, -1.2, -0.35 + B, -1.8], [0.1 + B, -1.95, 0.4 + B, -1.7], [W + 0.28, -1.1, W, 0.1]], dark, INK, 0.065); break;
    case 'afro': q.oval(B * 1.4, -0.42, W + 0.55, 1.1, dark, INK, 0.07); break;
    case 'perm': for (let i = 0; i < 11; i++) { const a = Math.PI * (0.88 + i * 0.116); q.oval(Math.cos(a) * (W + 0.18) + B, Math.sin(a) * 0.98 + 0.16, 0.33, 0.33, dark, INK, 0.05); } break;
    case 'curls': for (let i = 0; i < 9; i++) { const a = Math.PI * (0.96 + i * 0.13); q.oval(Math.cos(a) * (W + 0.02) + B * 0.5, Math.sin(a) * 0.88 - 0.08, 0.28, 0.28, dark, INK, 0.05); } break;
    case 'pony': q.shape([-W * 0.7 + B, -0.7], [[-W - 0.8 + B, -0.75, -W - 0.5 + B, 0.75], [-W - 0.15 + B, 0.3, -W * 0.8, -0.1]], dark, INK, 0.06); break;
    case 'plaits': for (const k of [-1, 1]) { for (let i = 0; i < 4; i++) q.oval(k * (W + 0.12) + B, 0.35 + i * 0.24, 0.15, 0.16, dark, INK, 0.045); q.oval(k * (W + 0.12) + B, 1.32, 0.13, 0.09, '#c8402f', INK, 0.04); } break;
    case 'wild': for (let i = 0; i < 9; i++) { const a = Math.PI * (0.94 + i * 0.137); q.shape([Math.cos(a - 0.16) * W + B, Math.sin(a - 0.16) * 0.9], [[Math.cos(a + 0.05) * (W + 0.5) + B, Math.sin(a + 0.05) * 1.42], [Math.cos(a + 0.2) * W + B, Math.sin(a + 0.2) * 0.9]], dark, INK, 0.05); } break;
    case 'mop': q.shape([-W - 0.08 + B, 0.45], [[-W - 0.35 + B, -0.9, B, -1.28], [W + 0.3, -0.9, W + 0.04, 0.2]], dark, INK, 0.065); break;
    default: break;
  }
}

function front(q: Pen, p: Person, t: number, hair: string, dark: string, away: boolean): void {
  if (away) { if (p.style === 'bun') q.oval(0, -0.75, 0.42, 0.36, hair, INK, 0.06).line([-0.25, -0.78], [[0, -0.6, 0.25, -0.78]], dark, 0.04); return; }
  const W = p.wide; const F = 0.3 * t; const lit = mixColor(hair, '#ffffff', 0.22); const e = -W + 0.34 * t;
  /** Hair over the crown: `low` where it stops behind the ear, `line` the hairline, `part` where it lifts. */
  const cap = (low: number, line: number, part: number, up = 0): void => { q.shape([e + 0.02, low], [[-W - 0.2 - 0.12 * t, -0.1, -W - 0.13 * t, -0.35], [-W - 0.08 - 0.1 * t, -1.13 - up, -0.02, -1.15 - up], [W + 0.1, -1.13 - up, W + 0.02 - 0.03 * t, -0.24], [W - 0.05 + 0.02 * t, line, part + F, line - 0.06], [e + 0.35, line - 0.02, e + 0.16, -0.2]], hair, INK, 0.06); };
  switch (p.style) {
    case 'bald': q.oval(-W * 0.35, -0.74, 0.16, 0.08, mixColor(p.skin, '#ffffff', 0.5), undefined, undefined, -0.5); break;
    case 'tufts': q.shape([e + 0.05, -0.32], [[-W - 0.36 - 0.12 * t, -0.42, -W - 0.22 - 0.12 * t, 0.02], [-W - 0.2 - 0.05 * t, 0.34, e - 0.02, 0.22]], hair, INK, 0.05); if (t < 0.4) q.shape([W, -0.35], [[W + 0.3, -0.35, W + 0.15, 0.02], [W + 0.14, 0.2, W - 0.02, 0.15]], hair, INK, 0.05); q.line([-0.25, -1.02], [[0.1, -1.16, 0.45, -0.94]], hair, 0.05); break;
    case 'slick': cap(0.08, -0.5, 0.05); for (const y of [0, 0.12, 0.24]) q.line([-W * 0.75 - y * 0.3, -0.5 - y], [[-0.05, -0.92 - y * 0.4, W * 0.55, -0.66 - y]], y === 0.12 ? lit : dark, 0.035); break;
    case 'side': cap(0.12, -0.42, 0.3); q.line([F + 0.36, -0.52], [[F + 0.24, -0.9, F + 0.02, -1.08]], dark, 0.05).line([-W * 0.6, -0.78], [[-0.2, -0.98, F + 0.1, -0.86]], lit, 0.05); break;
    case 'crop': cap(-0.02, -0.56, 0.05); break;
    case 'quiff': cap(0.12, -0.46, 0, 0.02); q.shape([F - 0.45, -0.78], [[F - 0.4, -1.5, F + 0.35, -1.42], [W + 0.25, -1.2, W * 0.7 + F * 0.3, -0.62], [F + 0.2, -0.72, F - 0.45, -0.78]], hair, INK, 0.055).line([F - 0.2, -0.96], [[F + 0.05, -1.26, F + 0.4, -1.16]], lit, 0.05); break;
    case 'mop': cap(0.42, -0.24, 0); for (const x of [-0.3, 0.02, 0.34]) q.line([x + F, -0.86], [[x + F + 0.06, -0.5, x + F - 0.02, -0.32]], dark, 0.04); break;
    case 'afro': cap(0.05, -0.5, 0, 0.1); break;
    case 'curls': case 'perm': for (const [x, y, r] of [[-0.66, -0.6, 0.27], [-0.28, -0.8, 0.29], [0.14, -0.83, 0.28], [0.52, -0.66, 0.25]] as const) q.oval(x * W * 1.1 + F * 0.6, y, r, r * 0.9, hair, INK, 0.05); break;
    case 'waves': cap(0.3, -0.42, 0.35, 0.04); q.line([-W * 0.7, -0.6], [[-0.2, -1.05, F + 0.3, -0.72]], lit, 0.05).line([-W * 0.8, -0.35], [[-0.45, -0.7, F, -0.62]], dark, 0.045); break;
    case 'bun': case 'pony': cap(0.05, -0.5, 0.05); q.line([W * 0.5, -0.62], [[-0.1, -1, -W * 0.9, -0.55]], dark, 0.04).line([W * 0.2, -0.6], [[-0.3, -0.8, -W * 0.95, -0.35]], lit, 0.035); break;
    case 'bob': cap(0.7, -0.38, 0); q.line([-W * 0.5, -0.92], [[0, -1.04, W * 0.6, -0.8]], lit, 0.05); break;
    case 'beehive': cap(0.2, -0.46, -0.1); q.line([-0.6, -1.15], [[-0.05, -1.42, 0.5, -1.12]], lit, 0.05).line([-0.45, -1.45], [[-0.05, -1.62, 0.3, -1.42]], dark, 0.045); break;
    case 'long': cap(0.6, -0.5, 0.1); q.line([F + 0.1, -0.58], [[F, -0.95, -0.1, -1.1]], dark, 0.045); break;
    case 'plaits': cap(0.2, -0.4, 0.02); q.line([F, -0.5], [[-0.05, -1.1]], mixColor(hair, p.skin, 0.5), 0.05); break;
    case 'wild': cap(0.1, -0.42, 0.1); q.poly([[F - 0.2, -0.72], [F + 0.02, -0.3], [F + 0.16, -0.7]], hair, INK, 0.045); break;
  }
}

function hat(q: Pen, p: Person, t: number): void {
  const W = p.wide;
  switch (p.hat) {
    case 'trilby': case 'homburg': q.shape([-0.72, -0.7], [[-0.76, -1.5, -0.3, -1.52], [0, -1.4, 0.32, -1.54], [0.74, -1.5, 0.72, -0.7]], shadeColor(p.cloth, 0.86), INK, 0.06).shape([-0.73, -0.98], [[0, -0.86, 0.73, -0.98], [0.72, -0.7], [0, -0.6, -0.72, -0.7]], '#2a211d').oval(0.06 * t, -0.68, W + (p.hat === 'homburg' ? 0.36 : 0.5), 0.17, shadeColor(p.cloth, 0.78), INK, 0.06); break;
    case 'cap': q.shape([-W - 0.22, -0.52], [[-W - 0.2, -1.24, 0, -1.22], [W + 0.3, -1.18, W + 0.24 + 0.16 * t, -0.52], [0, -0.7, -W - 0.22, -0.52]], shadeColor(p.cloth, 0.85), INK, 0.06).shape([0.1, -0.62], [[0.7, -0.76, W + 0.42 * t + 0.2, -0.46], [0.5, -0.4, 0.1, -0.62]], shadeColor(p.cloth, 0.6), INK, 0.05); break;
    case 'beanie': q.shape([-W - 0.08, -0.42], [[-W - 0.12, -1.24, 0, -1.24], [W + 0.12, -1.24, W + 0.05, -0.42]], p.tie, INK, 0.06).box(-W - 0.12, -0.6, W * 2 + 0.22, 0.24, 0.08, shadeColor(p.tie, 0.8), INK, 0.05); break;
    default: break;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Hands and arms

export type Hold = 'flat' | 'fist' | 'point' | 'open' | 'grip' | 'pinch';
/** A hand at the wrist, fingers along `angle` on the page. `s` is the pixels of one head. */
export function drawHand(c: Ctx, x: number, y: number, angle: number, s: number, skin: string, hold: Hold, thumbUp = true): void {
  const q = new Pen(c, x, y, s, angle, 1); const k = thumbUp ? -1 : 1; const curl = hold === 'fist' || hold === 'grip' ? 1 : hold === 'point' ? 0.9 : hold === 'pinch' ? 0.55 : 0; const spread = hold === 'open' ? 0.22 : 0.06; const line = shadeColor(skin, 0.4);
  const rod = (x0: number, y0: number, x1: number, y1: number, w: number): void => { q.line([x0, y0], [[x1, y1]], line, w + 0.06); q.line([x0, y0], [[x1, y1]], skin, w); };
  if (hold !== 'fist') rod(0.14, k * 0.12, 0.34, k * (hold === 'open' ? 0.44 : 0.33), 0.13);
  for (let i = 3; i >= 0; i--) { const out = i === 0 && hold === 'point'; const y0 = (i - 1.5) * 0.125 * -k; const L = (out ? 0.42 : [0.3, 0.36, 0.33, 0.25][i]!) * (out ? 1 : 1 - curl * 0.72); const a = (i - 1.5) * spread * -k; rod(0.38, y0, 0.38 + Math.cos(a) * L, y0 + Math.sin(a) * L, 0.115); }
  q.shape([-0.04, -0.15], [[0.2, -0.27, 0.42, -0.24], [0.52, 0, 0.42, 0.24], [0.2, 0.27, -0.04, 0.15]], skin, line, 0.035);
  if (curl > 0.5) for (let i = 0; i < 3; i++) q.line([0.4, (i - 1) * 0.125], [[0.53, (i - 1) * 0.125]], line, 0.025);
  if (hold === 'fist') rod(0.16, k * 0.16, 0.44, k * 0.05, 0.13);
}

export interface Reach { readonly x: number; readonly y: number; readonly hold?: Hold; /** Angle of the hand on the page; left out, it follows the forearm. */ readonly angle?: number; readonly thumbUp?: boolean }
function arm(c: Ctx, from: readonly [number, number], to: Reach, s: number, p: Person, way: 1 | -1 | undefined, back: boolean): void {
  const cloth = back ? shadeColor(sleeve(p), 0.82) : sleeve(p); const U = 1.62 * s; const L = 1.5 * s; let dx = to.x - from[0]; let dy = to.y - from[1]; let d = Math.hypot(dx, dy) || 1; const max = (U + L) * 0.985;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; } const a = Math.acos(clamp((U * U + d * d - L * L) / (2 * U * d), -1, 1)); const to0 = Math.atan2(dy, dx);
  // Left to itself, an elbow hangs.
  const bend = way ?? (Math.sin(to0 + a) >= Math.sin(to0 - a) ? 1 : -1); const th = to0 + a * bend;
  const ex = from[0] + Math.cos(th) * U; const ey = from[1] + Math.sin(th) * U; const wx = from[0] + dx; const wy = from[1] + dy; const w = s * (0.62 + (p.build - 1) * 0.35) * (p.woman ? 0.86 : 1); const fa = Math.atan2(wy - ey, wx - ex);
  c.lineCap = 'round'; c.lineJoin = 'round'; const bare = p.dress === 'gown' || p.dress === 'pinafore';
  const path = (): void => { c.beginPath(); c.moveTo(from[0], from[1]); c.quadraticCurveTo(ex + (from[0] - ex) * 0.12, ey + (from[1] - ey) * 0.12, ex, ey); c.lineTo(wx - Math.cos(fa) * s * 0.12, wy - Math.sin(fa) * s * 0.12); };
  drawHand(c, wx, wy, to.angle ?? fa, s * (p.woman ? 0.92 : 1.05) * (p.child ? 0.8 : 1), back ? shadeColor(p.skin, 0.9) : p.skin, to.hold ?? 'flat', to.thumbUp ?? true);
  path(); c.strokeStyle = INK; c.lineWidth = w + s * 0.13; c.stroke(); path(); c.strokeStyle = cloth; c.lineWidth = w; c.stroke();
  if (!bare) { const cuff = p.dress === 'suit' || p.dress === 'waistcoat' || p.dress === 'brass' || p.dress === 'shirt' || p.dress === 'blazer'; const px = -Math.sin(fa) * w * 0.5; const py = Math.cos(fa) * w * 0.5; const bx = wx - Math.cos(fa) * s * 0.02; const by = wy - Math.sin(fa) * s * 0.02; c.beginPath(); c.moveTo(bx + px, by + py); c.lineTo(bx - px, by - py); c.strokeStyle = INK; c.lineWidth = s * 0.26; c.lineCap = 'butt'; c.stroke(); c.strokeStyle = cuff ? p.shirt : shadeColor(cloth, 0.78); c.lineWidth = s * 0.17; c.stroke(); c.lineCap = 'round'; }
  c.beginPath(); c.moveTo(ex - Math.cos(th) * s * 0.26, ey - Math.sin(th) * s * 0.26); c.lineTo(ex + Math.cos(fa) * s * 0.2, ey + Math.sin(fa) * s * 0.2); c.strokeStyle = shadeColor(cloth, 0.72); c.lineWidth = s * 0.05; c.stroke();
}
const sleeve = (p: Person): string => (p.dress === 'waistcoat' || p.dress === 'shirt' ? p.shirt : p.dress === 'gown' || p.dress === 'pinafore' ? (p.dress === 'gown' ? p.skin : p.shirt) : p.cloth);

// ---------------------------------------------------------------------------------------------------------------------
// Bodies

export interface Stance {
  /** Where the seat of the trousers is, on the page, and the pixels of one head. */
  readonly x: number; readonly y: number; readonly s: number; readonly dir: 1 | -1;
  /** + towards the way they face, − tipped back. */ readonly lean?: number; readonly breath?: number; /** 1 upright, less is slumped. */ readonly tall?: number;
  readonly near?: Reach; readonly far?: Reach;
  readonly legs?: 'none' | 'stand' | 'walk' | 'sit'; readonly stride?: number; /** Seen from behind. */ readonly away?: boolean;
  /** Arms that cross the body are drawn over it. */ readonly crossed?: boolean; readonly bendFar?: 1 | -1; readonly bendNear?: 1 | -1;
}
export interface Placed { readonly head: readonly [number, number]; readonly chest: readonly [number, number]; readonly mouth: readonly [number, number] }

export function drawPerson(c: Ctx, p: Person, f: Face, o: Stance): Placed {
  const s = o.s; const lean = (o.lean ?? 0) * o.dir; const tall = o.tall ?? 1; const q = new Pen(c, o.x, o.y + (o.breath ?? 0) * s * 0.02, s, lean, o.dir); const S = 1.3 * p.build * (p.woman ? 0.88 : 1) * (p.child ? 0.8 : 1); const H = 3.15 * tall * (p.child ? 0.82 : 1);
  if (o.legs && o.legs !== 'none') legs(c, p, o);
  const sh = (k: number): [number, number] => q.pt(k * S * 0.86, -H + 0.68); const farK = 1; const nearK = -1; const bf = o.bendFar; const bn = o.bendNear;
  if (o.far && !o.crossed) arm(c, sh(farK), o.far, s, p, bf, true);
  const hp = q.at(0.12 + (o.lean ?? 0) * 0.5, -H - 1.08, 1, -(o.lean ?? 0) * 0.75); drawFall(hp, p, f);
  torso(q, p, S, H, o.away ?? false);
  const nw = 0.36 + (p.build - 1) * 0.3; q.shape([-nw, -H + 0.12], [[-nw - 0.05, -H - 0.62], [nw + 0.05, -H - 0.62], [nw, -H + 0.12], [0, -H + 0.36, -nw, -H + 0.12]], shadeColor(p.skin, 0.84), INK, 0.05);
  if (!o.away) collar(q, p, H);
  drawHead(hp, p, f, o.away, false);
  if (o.far && o.crossed) arm(c, sh(farK), o.far, s, p, bf, false); if (o.near) arm(c, sh(nearK), o.near, s, p, bn, false);
  return { head: hp.pt(0, 0), chest: q.pt(0, -H * 0.55), mouth: hp.pt(clamp(f.turn * o.dir, -1, 1) * 0.5, 0.55) };
}

function torso(q: Pen, p: Person, S: number, H: number, away: boolean): void {
  const c = p.cloth; const deep = shadeColor(c, 0.76); const lit = mixColor(c, '#ffffff', 0.13); const belly = Math.max(0, p.build - 1.05) * 1.7; const hip = S * (p.woman ? 0.86 : 0.76) + belly * 0.3; const skirt = p.dress === 'gown' || p.dress === 'robe';
  const body = [[-S - belly * 0.35, -H * 0.42, -S, -H + 0.92], [-S * 0.94, -H + 0.3, -0.42, -H + 0.06], [0.42, -H + 0.06], [S * 0.94, -H + 0.3, S, -H + 0.92], [S + belly, -H * 0.42, hip + belly * 0.35, 0.1]] as const; const base = p.dress === 'shirt' ? p.shirt : p.dress === 'pinafore' ? p.shirt : c;
  q.shape([-hip, 0.1], body, base, INK, 0.075);
  q.within([-hip, 0.1], body, () => {
    q.shape([-S * 1.5, -H], [[-S * 0.55, -H * 0.5, -S * 0.5, 0.3], [-S * 1.5, 0.3]], shadeColor(base, 0.86));
    if (p.dress === 'jumper' || p.dress === 'cardigan') for (let i = 0; i < 7; i++) q.line([-S * 1.2, -H + 0.9 + i * 0.36], [[0, -H + 1.12 + i * 0.36, S * 1.3, -H + 0.9 + i * 0.36]], deep, 0.03);
    if (p.dress === 'fur') for (let i = 0; i < 26; i++) q.line([-S + (i % 7) * S * 0.33 + (i % 2) * 0.1, -H + 0.7 + Math.floor(i / 7) * 0.62], [[-S + (i % 7) * S * 0.33 + 0.16, -H + 0.95 + Math.floor(i / 7) * 0.62]], i % 3 ? deep : lit, 0.09);
    if (p.dress === 'frock') for (let i = 0; i < 20; i++) q.oval(-S + (i % 5) * S * 0.5 + (Math.floor(i / 5) % 2) * 0.25, -H + 0.95 + Math.floor(i / 5) * 0.52, 0.085, 0.085, p.tie);
    if (p.dress === 'gown' || p.dress === 'robe') for (const x of [-0.6, 0, 0.6]) q.line([x * S, -H + 1.2], [[x * S * 1.2, -H * 0.4, x * S * 1.1, 0.2]], deep, 0.05);
  });
  if (away) { q.line([0, -H + 0.3], [[0, 0]], deep, 0.05); if (p.dress === 'suit' || p.dress === 'cardigan') q.shape([-0.55, -H + 0.12], [[0, -H + 0.5, 0.55, -H + 0.12], [0.4, -H - 0.12], [-0.4, -H - 0.12]], deep, INK, 0.05); return; }
  const neck = -H + 0.05; const v = (depth: number, fill: string): void => { q.shape([-0.4, neck], [[0.12, neck + depth], [0.44, neck], [0.02, neck + 0.34, -0.4, neck]], fill, INK, 0.045); };
  switch (p.dress) {
    case 'suit': case 'waistcoat': case 'brass': case 'blazer': {
      const vest = p.dress === 'waistcoat'; if (vest) for (const k of [-1, 1]) q.line([k * S * 0.56, neck + 0.18], [[k * S * 0.5, -H * 0.5, k * S * 0.42, 0]], deep, 0.05);
      v(1.75, p.woman ? p.shirt : p.shirt); if (!p.woman || p.dress === 'brass' || p.dress === 'blazer') { if (p.bow) for (const k of [-1, 1]) q.poly([[0.06, neck + 0.3], [0.06 + k * 0.42, neck + 0.12], [0.06 + k * 0.42, neck + 0.5]], p.tie, INK, 0.045); else q.poly([[-0.04, neck + 0.28], [0.18, neck + 0.28], [0.27, neck + 1.28], [0.1, neck + 1.58], [-0.06, neck + 1.28]], p.tie, INK, 0.04).poly([[-0.09, neck + 0.16], [0.21, neck + 0.16], [0.16, neck + 0.4], [-0.02, neck + 0.4]], shadeColor(p.tie, 0.82), INK, 0.04); }
      for (const k of [-1, 1]) q.shape([k * 0.42, neck - 0.02], [[k * 0.86, neck + 0.5], [k * 0.66, neck + 0.66], [k * 0.78, neck + 0.84], [0.12 + k * 0.04, neck + 1.82], [k * 0.44, neck + 0.6]], vest ? c : lit, INK, 0.045);
      q.line([0.12, neck + 1.8], [[0.14, 0]], INK, 0.04); for (const y of vest ? [1.95, 2.3, 2.65] : [2.1]) q.oval(0.22, neck + y, 0.06, 0.06, p.dress === 'brass' || p.dress === 'blazer' ? '#e0c264' : INK, INK, 0.02);
      if (p.dress === 'brass') { for (let i = 0; i < 6; i++) q.box(-S * 0.72 + i * 0.13, neck + 1.0, 0.12, 0.17, 0, ['#7a2430', '#27406a', '#d9c06a', '#3f6a4a', '#efe6d2', '#8a4f2a'][i]!); for (const k of [-1, 1]) q.poly([[k * S * 0.5, neck + 0.12], [k * S * 0.95, neck + 0.45], [k * S * 0.88, neck + 0.65], [k * S * 0.46, neck + 0.32]], '#3c3a26', '#d9c06a', 0.03); }
      else if (p.dress === 'blazer') q.shape([-S * 0.68, neck + 1.02], [[-S * 0.68 + 0.42, neck + 1.02], [-S * 0.68 + 0.4, neck + 1.45, -S * 0.68 + 0.21, neck + 1.55], [-S * 0.68 + 0.02, neck + 1.45, -S * 0.68, neck + 1.02]], '#c9a544', INK, 0.03);
      else if (!vest && !p.woman) q.poly([[-S * 0.72, neck + 1.12], [-S * 0.72 + 0.12, neck + 0.96], [-S * 0.72 + 0.22, neck + 1.06], [-S * 0.72 + 0.34, neck + 0.94], [-S * 0.72 + 0.42, neck + 1.12]], p.shirt, INK, 0.025);
      if (p.chain) q.line([-S * 0.5, neck + 2.15], [[-0.1, neck + 2.65, 0.22, neck + 2.28]], '#d9b54a', 0.055); break;
    }
    case 'cardigan': v(2.1, p.shirt); q.line([0.12, neck + 2.1], [[0.14, 0]], INK, 0.045); for (let i = 0; i < 2; i++) q.oval(0.24, neck + 2.3 + i * 0.4, 0.07, 0.07, p.tie, INK, 0.03); if (!p.woman) q.poly([[-0.04, neck + 0.3], [0.18, neck + 0.3], [0.25, neck + 1.3], [0.11, neck + 1.5], [-0.05, neck + 1.3]], p.tie, INK, 0.035); break;
    case 'frock': q.shape([-0.5, neck], [[0.05, neck + 0.95, 0.54, neck], [0, neck + 0.24, -0.5, neck]], p.skin, INK, 0.045); q.box(-hip, -0.62, hip * 2 + belly * 0.3, 0.24, 0.05, deep, INK, 0.035); break;
    case 'gown': q.shape([-0.72, neck + 0.02], [[-0.55, neck + 0.95, 0.05, neck + 0.98], [0.62, neck + 0.95, 0.76, neck + 0.02], [0, neck + 0.2, -0.72, neck + 0.02]], p.skin, INK, 0.045); break;
    case 'blouse': case 'shirt': case 'prison': q.shape([-0.38, neck], [[0.08, neck + 0.62], [0.42, neck], [0, neck + 0.24, -0.38, neck]], p.skin, INK, 0.04).line([0.09, neck + 0.6], [[0.13, 0]], deep, 0.045); for (const k of [-1, 1]) q.poly([[k * 0.36, neck - 0.08], [k * 0.72, neck + 0.34], [k * 0.36 + 0.02, neck + 0.62], [0.06, neck + 0.36]], mixColor(p.dress === 'shirt' ? p.shirt : c, '#ffffff', 0.25), INK, 0.04); if (p.dress === 'shirt') for (const k of [-1, 1]) q.line([k * S * 0.55, neck + 0.2], [[k * S * 0.48, 0]], p.tie, 0.12); if (p.dress === 'prison') q.box(-S * 0.72, neck + 1.0, 0.62, 0.22, 0.02, '#f1ead8', INK, 0.03); break;
    case 'polo': q.box(-0.46, neck - 0.26, 0.94, 0.42, 0.12, lit, INK, 0.05); break;
    case 'jumper': q.line([-0.46, neck + 0.02], [[0.02, neck + 0.5, 0.48, neck + 0.02]], lit, 0.17); break;
    case 'hoodie': q.shape([-0.78, neck + 0.2], [[-0.5, neck + 0.75, 0.03, neck + 0.8], [0.6, neck + 0.75, 0.82, neck + 0.2], [0.4, neck - 0.2], [-0.4, neck - 0.2]], deep, INK, 0.05); for (const k of [-0.14, 0.22]) q.line([k, neck + 0.75], [[k + 0.02, neck + 1.4]], '#f0ead8', 0.055); break;
    case 'fur': q.shape([-0.7, neck - 0.1], [[-0.95, neck + 0.7, -0.35, neck + 1.7], [0.1, neck + 2.1], [0.5, neck + 1.7, 1.0, neck + 0.7, 0.74, neck - 0.1], [0.5, neck + 0.7, 0.06, neck + 1.35], [-0.4, neck + 0.7, -0.7, neck - 0.1]], lit, INK, 0.05); break;
    case 'leather': case 'jacket': case 'coat': v(1.5, p.shirt); for (const k of [-1, 1]) q.poly([[k * 0.4, neck - 0.06], [k * 0.98, neck + 0.38], [k * 0.66, neck + 0.86], [0.1 + k * 0.04, neck + 1.55]], lit, INK, 0.045); q.line([0.12, neck + 1.5], [[0.14, 0]], p.dress === 'leather' ? '#c9c4b8' : INK, 0.055); break;
    case 'pinafore': q.shape([-0.72, neck + 0.25], [[-0.62, neck + 1.1], [0.66, neck + 1.1], [0.76, neck + 0.25], [1.0, neck + 0.4], [hip, 0.1], [-hip, 0.1], [-0.98, neck + 0.4]], c, INK, 0.045); q.poly([[-0.03, neck + 0.2], [0.17, neck + 0.2], [0.22, neck + 0.95], [0.08, neck + 1.08], [-0.05, neck + 0.95]], p.tie, INK, 0.03); break;
    case 'robe': v(1, p.shirt); break;
  }
  if (p.pearls) for (let i = -4; i <= 4; i++) q.oval(0.03 + i * 0.125, neck + 0.42 - Math.abs(i) * 0.075, 0.07, 0.07, '#f7f1e2', INK, 0.022);
  void skirt;
}
function collar(q: Pen, p: Person, H: number): void {
  if (p.woman || !(p.dress === 'suit' || p.dress === 'waistcoat' || p.dress === 'brass' || p.dress === 'cardigan' || p.dress === 'blazer' || p.dress === 'pinafore' || p.dress === 'leather' || p.dress === 'coat')) return;
  for (const k of [-1, 1]) q.poly([[k * 0.4 + 0.03, -H - 0.16], [0.06, -H + 0.18], [k * 0.3 + 0.06, -H + 0.46], [k * 0.52 + 0.03, -H + 0.1]], mixColor(p.shirt, '#ffffff', 0.3), INK, 0.04);
}

function legs(c: Ctx, p: Person, o: Stance): void {
  const s = o.s; const d = o.dir; const col = p.legs ?? shadeColor(p.cloth, 0.72); const bare = p.woman && (p.dress === 'frock' || p.dress === 'suit' || p.dress === 'cardigan' || p.dress === 'gown' || p.dress === 'fur'); const w = s * (0.68 + (p.build - 1) * 0.5) * (p.child ? 0.75 : 1); const long = (p.child ? 2.2 : 3.3) * s; const hipY = o.y; const foot = hipY + long;
  const leg = (hx: number, kx: number, ky: number, fx: number, fy: number, back: boolean): void => {
    const shade = back ? 0.8 : 1; const skinny = bare ? w * 0.6 : w; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [lw, k] of [[skinny + s * 0.13, INK], [skinny, shadeColor(bare ? p.skin : col, shade)]] as const) { c.beginPath(); c.moveTo(hx, hipY - s * 0.1); c.lineTo(kx, ky); c.lineTo(fx, fy - s * 0.42); c.strokeStyle = k; c.lineWidth = lw; c.stroke(); }
    const q = new Pen(c, fx, fy, s, 0, d); if (bare) q.shape([-0.24, -0.34], [[0.2, -0.2, 0.62, -0.02], [0.2, 0.02], [-0.18, -0.12], [-0.26, 0.02], [-0.32, 0.02]], p.tie, INK, 0.05); else q.shape([-0.36, 0.02], [[-0.42, -0.42], [0.18, -0.42], [0.72, -0.3, 0.78, 0.02]], back ? '#1f1814' : '#33261e', INK, 0.05);
  };
  if (o.legs === 'sit') { const k = s * 1.75 * d; leg(o.x + k * 0.1, o.x + k * 1.08, hipY - s * 0.05, o.x + k * 1.2, foot, true); leg(o.x, o.x + k, hipY + s * 0.05, o.x + k * 0.95, foot, false); }
  else { const st = o.legs === 'walk' ? Math.sin((o.stride ?? 0) * Math.PI * 2) : 0; for (const k of [-1, 1]) { const sw = st * k; const lift = o.legs === 'walk' ? Math.max(0, Math.cos((o.stride ?? 0) * Math.PI * 2) * k) * s * 0.5 : 0; const hx = o.x + (o.legs === 'walk' ? 0 : k * s * 0.42); leg(hx, hx + sw * s * 0.62 + d * lift * 0.5, hipY + long * 0.5 - lift * 0.4, hx + sw * s * 1.25, foot - lift, k * d > 0); } }
  if (bare) { const q = new Pen(c, o.x, hipY, s, 0, d); const h = 1.35 * (p.dress === 'gown' ? 2.2 : 1); if (o.legs === 'sit') q.shape([-0.85, -0.5], [[0.6, -0.6], [2.15, -0.42, 2.15, 0.5], [-0.75, 0.55]], p.cloth, INK, 0.065); else q.shape([-0.9 * p.build, -0.2], [[0.95 * p.build, -0.2], [1.15 * p.build, h], [0, h + 0.16, -1.1 * p.build, h]], p.cloth, INK, 0.065); }
}
export const faceTurn = (f: Face): number => clamp01(Math.abs(f.turn));

/** Just the arms of somebody facing right, for when the table comes between them and their hands. */
export function drawArms(c: Ctx, p: Person, o: { x: number; y: number; lean: number; breath: number; s?: number; dir?: 1 | -1 }, near: Reach, far: Reach): void {
  const s = o.s ?? 78; const dir = o.dir ?? 1; const q = new Pen(c, o.x, o.y + o.breath * s * 0.02, s, o.lean * dir, dir); const S = 1.3 * p.build * (p.woman ? 0.88 : 1); const H = 3.15; arm(c, q.pt(S * 0.8, -H + 0.68), far, s, p, undefined, true); arm(c, q.pt(-S * 0.86, -H + 0.68), near, s, p, undefined, false);
}
