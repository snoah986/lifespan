/**
 * The people in court. Everyone is drawn from the same parts, and no two get the same ones: head, jaw, nose, brows,
 * hair of the decade, hats, wigs, robes. Faces are numbers, not masks, so a face can cloud over while you watch.
 * All sizes are in heads: a pen of size R draws a head about 2R tall, centred on its origin.
 */
import { shadeColor, mixColor } from '../kit';
import { INK, Pen, dab, type Pt } from './pen';

export type Hair = 'crop' | 'slick' | 'side' | 'mop' | 'bob' | 'long' | 'bun' | 'curls' | 'afro' | 'bald' | 'beehive' | 'waves' | 'perm' | 'pony' | 'scarf' | 'spikes' | 'tufts';
export type Hat = 'flatcap' | 'trilby' | 'headscarf' | 'peaked' | 'helmet' | 'cloche' | 'pillbox' | 'none';
export type Dress = 'suit' | 'waistcoat' | 'cardigan' | 'frock' | 'blouse' | 'jumper' | 'overall' | 'coat' | 'tee' | 'hoodie' | 'police' | 'prison' | 'lab' | 'barrister' | 'red_robe' | 'black_robe' | 'german_robe';
export type Wig = 'bar' | 'judge';

export interface Who {
  readonly seed: number;
  readonly female: boolean;
  /** 0 young to 1 very old. */
  readonly age: number;
  readonly skin: string;
  readonly hair: string;
  readonly style: Hair;
  /** Width of the face, squareness of the jaw, size of the nose, weight of the brows. */
  readonly w: number;
  readonly jaw: number;
  readonly nose: 0 | 1 | 2 | 3;
  readonly brow: number;
  readonly build: number;
  readonly specs: 0 | 1 | 2;
  readonly tash: 0 | 1 | 2 | 3;
  readonly hat: Hat;
  readonly wig?: Wig;
  readonly dress: Dress;
  readonly top: string;
  readonly shirt: string;
  readonly tie: string;
  readonly flower?: string;
}

export interface Face {
  /** -1 pleading to 1 furious. */
  readonly brow: number;
  readonly lift: number;
  /** 0 shut to 1 wide. */
  readonly lid: number;
  readonly smile: number;
  readonly open: number;
  readonly gx: number;
  readonly gy: number;
  readonly sweat: number;
  readonly flush: number;
  readonly tilt: number;
  /** One brow up: not convinced. */
  readonly doubt: number;
}
export type Mood = 'neutral' | 'stern' | 'cross' | 'worried' | 'afraid' | 'smug' | 'happy' | 'sad' | 'shock' | 'doubt' | 'bored' | 'asleep' | 'thinking' | 'keen' | 'ashamed';
const F = (brow: number, lift: number, lid: number, smile: number, rest: Partial<Face> = {}): Face => ({ brow, lift, lid, smile, open: 0, gx: 0, gy: 0, sweat: 0, flush: 0, tilt: 0, doubt: 0, ...rest });
export const FACES: Readonly<Record<Mood, Face>> = {
  neutral: F(0, 0.1, 0.82, 0.05), stern: F(0.5, -0.1, 0.72, -0.3), cross: F(1, -0.2, 0.7, -0.75), worried: F(-0.7, 0.35, 0.95, -0.4, { sweat: 0.5 }),
  afraid: F(-1, 0.7, 1.15, -0.7, { open: 0.3, sweat: 1 }), smug: F(0.15, 0.2, 0.55, 0.6, { doubt: 0.7, tilt: 0.05 }), happy: F(-0.15, 0.4, 0.75, 1), sad: F(-0.9, 0.1, 0.6, -0.7, { gy: 0.6 }),
  shock: F(-0.2, 1.1, 1.35, -0.2, { open: 0.8 }), doubt: F(0.25, 0, 0.7, -0.35, { doubt: 1, tilt: -0.06 }), bored: F(0, -0.05, 0.42, -0.2, { gy: 0.35, tilt: 0.08 }), asleep: F(-0.05, 0, 0, -0.05, { tilt: 0.24, open: 0.12 }),
  thinking: F(0.1, 0.3, 0.75, -0.05, { gx: 0.6, gy: -0.7, doubt: 0.4 }), keen: F(-0.15, 0.55, 1.05, 0.3), ashamed: F(-0.8, 0, 0.35, -0.5, { gy: 0.9, flush: 0.7, tilt: 0.08 }),
};
export function blend(a: Face, b: Face, t: number): Face {
  const k = Math.max(0, Math.min(1, t)); const m = (x: number, y: number): number => x + (y - x) * k;
  return { brow: m(a.brow, b.brow), lift: m(a.lift, b.lift), lid: m(a.lid, b.lid), smile: m(a.smile, b.smile), open: m(a.open, b.open), gx: m(a.gx, b.gx), gy: m(a.gy, b.gy), sweat: m(a.sweat, b.sweat), flush: m(a.flush, b.flush), tilt: m(a.tilt, b.tilt), doubt: m(a.doubt, b.doubt) };
}

const hairBase = (w: Who): string => (w.age > 0.6 ? mixColor(w.hair, '#dcd8d0', Math.min(0.92, (w.age - 0.55) * 2.2)) : w.hair);

export interface HeadOptions { readonly t?: number; readonly back?: boolean; readonly specsAt?: 'on' | 'low' | 'off'; readonly bare?: boolean }

export function drawHead(p: Pen, w: Who, face: Face, o: HeadOptions = {}): void {
  p.turned(0, 0.9, face.tilt, (q0) => headAt(q0.at(0, -0.9), w, face, o));
}

function headAt(p: Pen, w: Who, f: Face, o: HeadOptions): void {
  const hair = hairBase(w); const dark = shadeColor(hair, 0.72); const W = w.w; const t = o.t ?? 0;
  const skin = f.flush > 0.05 ? mixColor(w.skin, '#d8553f', f.flush * 0.3) : w.skin; const shade = shadeColor(w.skin, 0.8);
  const covered = w.wig !== undefined && !o.bare; const hatted = w.hat !== 'none' && !covered;
  if (covered) wigBehind(p, w.wig!, W); else hairBehind(p, w, W, hair, dark);

  if (o.back) {
    p.path([-W, -0.1], [[-W, -1.05, 0, -1.05], [W, -1.05, W, -0.1], [W, 1, 0, 1], [-W, 1, -W, -0.1]], covered ? '#e9e4d4' : w.style === 'bald' ? skin : hair, INK, 0.07);
    if (covered) for (let r = 0; r < 4; r++) for (let i = -2; i <= 2; i++) p.ell(i * 0.36, -0.35 + r * 0.32, 0.17, 0.12, '#f6f2e6', '#b9b29d', 0.03);
    return;
  }

  // Ears
  for (const s of [-1, 1] as const) p.ell(s * (W + 0.02), 0.06, 0.15, 0.22, skin, INK, 0.055).ell(s * (W + 0.02), 0.07, 0.06, 0.11, shade);
  // Skull, cheeks and chin
  const jw = 0.34 + w.jaw * 0.36; const chin = 0.98 + (w.jaw > 0.6 ? -0.04 : 0.05) - (w.build > 1.1 ? 0.02 : 0);
  p.path([-W, -0.12], [[-W, -1.02, 0, -1.02], [W, -1.02, W, -0.12], [W, 0.55, jw, chin], [0, chin + 0.09, -jw, chin], [-W, 0.55, -W, -0.12]], skin, INK, 0.07);
  if (w.build > 1.12) p.arc(0, chin - 0.02, jw * 0.8, 0.12, 0.2, Math.PI - 0.2, shade, 0.05);
  // Cheeks
  p.fade(0.2 + f.flush * 0.5, () => { p.ell(-W * 0.62, 0.32, 0.18, 0.12, '#e0604a').ell(W * 0.62, 0.32, 0.18, 0.12, '#e0604a'); });

  if (w.tash >= 2) beard(p, w, hair, W, jw, chin);
  if (w.age > 0.45) {
    p.line([[-0.5, 0.17], [-0.22, 0.2]], shade, 0.045).line([[0.5, 0.17], [0.22, 0.2]], shade, 0.045);
    if (w.age > 0.62) { p.arc(-0.24, 0.42, 0.14, 0.2, Math.PI * 0.75, Math.PI * 1.35, shade, 0.045).arc(0.24, 0.42, 0.14, 0.2, -Math.PI * 0.35, Math.PI * 0.25, shade, 0.045); if (!covered && !hatted) for (let i = 0; i < 2; i++) p.arc(0, -0.42 - i * 0.12, 0.34, 0.07, Math.PI * 1.15, Math.PI * 1.85, shade, 0.035); }
  }

  // Eyes: they follow, narrow, widen and blink
  const blink = f.lid > 0.05 && (t * 0.31 + dab(w.seed, 40)) % 1 < 0.035 ? 0.04 : 1;
  const lid = Math.max(0.03, f.lid * blink); const gx = Math.max(-1, Math.min(1, f.gx)) * 0.075; const gy = Math.max(-1, Math.min(1, f.gy)) * 0.075;
  for (const s of [-1, 1] as const) {
    const ex = s * 0.35;
    if (lid < 0.12) p.arc(ex, -0.05, 0.16, 0.07, 0.15, Math.PI - 0.15, INK, 0.06);
    else {
      const h = 0.17 * Math.min(1.35, 0.35 + lid * 0.75);
      p.ell(ex, -0.03, 0.17, h, '#fffdf6', INK, 0.045).ell(ex + gx, -0.03 + gy, 0.078, Math.min(0.092, h * 0.8), INK).ell(ex + gx + 0.025, -0.06 + gy, 0.024, 0.024, '#fff');
      if (lid < 0.75) p.path([ex - 0.19, -0.05], [[ex, -0.32, ex + 0.19, -0.05], [ex, -0.05 - 0.17 * lid, ex - 0.19, -0.05]], skin).arc(ex, -0.03, 0.17, 0.17 * lid * 0.7, Math.PI * 1.02, Math.PI * 1.98, INK, 0.055);
      if (w.female) p.line([[ex + s * 0.15, -0.1], [ex + s * 0.24, -0.17]], INK, 0.05);
    }
  }
  // Brows
  const browInk = w.style === 'bald' || w.age > 0.7 ? shadeColor(mixColor(w.hair, '#b5afa5', w.age), 0.75) : shadeColor(w.hair, 0.8);
  for (const s of [-1, 1] as const) {
    const up = f.lift * 0.13 + (s > 0 ? f.doubt * 0.16 : -f.doubt * 0.03);
    p.path([s * 0.14, -0.34 - up + f.brow * 0.12], [[s * 0.38, -0.42 - up, s * 0.58, -0.34 - up - f.brow * 0.07]], undefined, browInk, (w.female ? 0.065 : 0.1) * w.brow);
  }
  // Nose
  if (w.nose === 0) p.path([0.02, 0.04], [[0.13, 0.26, 0, 0.27]], undefined, shadeColor(w.skin, 0.62), 0.055);
  else if (w.nose === 1) p.ell(0.02, 0.2, 0.13, 0.1, mixColor(skin, '#d8705a', 0.22)).arc(0.02, 0.2, 0.13, 0.1, 0.1, Math.PI - 0.1, shadeColor(w.skin, 0.62), 0.05);
  else if (w.nose === 2) p.path([-0.03, -0.12], [[0.2, 0.18, 0.13, 0.3], [0, 0.35, -0.08, 0.27]], undefined, shadeColor(w.skin, 0.6), 0.058);
  else p.path([-0.1, 0.24], [[-0.12, 0.32, 0, 0.32], [0.13, 0.32, 0.1, 0.24]], undefined, shadeColor(w.skin, 0.6), 0.055);
  // Mouth
  const my = 0.56; const mw = 0.24 + Math.abs(f.smile) * 0.05;
  if (f.open > 0.08) {
    const h = 0.05 + f.open * 0.2;
    p.path([-mw * 0.8, my - f.smile * 0.03], [[0, my - 0.05 - (f.smile < 0 ? 0.05 : 0), mw * 0.8, my - f.smile * 0.03], [mw * 0.75, my + h, 0, my + h], [-mw * 0.75, my + h, -mw * 0.8, my - f.smile * 0.03]], '#5a221c', INK, 0.05);
    if (f.smile > 0.3) p.rect(-mw * 0.5, my - 0.02, mw, 0.05, '#fff');
  } else p.path([-mw, my - f.smile * 0.07], [[0, my + f.smile * 0.14, mw, my - f.smile * 0.07 - f.doubt * 0.04]], undefined, w.female ? '#8d2f2c' : '#5d2a22', w.female ? 0.075 : 0.06);
  if (w.tash === 1 || w.tash === 3) p.path([-0.34, 0.47], [[-0.16, 0.3, 0, 0.39], [0.16, 0.3, 0.34, 0.47], [0.14, 0.47, 0, 0.45], [-0.14, 0.47, -0.34, 0.47]], hair, INK, 0.035);

  if (covered) wigFront(p, w.wig!, W); else if (hatted) { fringe(p, w, W, hair); hat(p, w, W); } else hairFront(p, w, W, hair, dark);
  if (w.specs && o.specsAt !== 'off') {
    const low = o.specsAt === 'low' ? 0.22 : 0; const r = w.specs === 1 ? 0.23 : 0.21;
    for (const s of [-1, 1] as const) {
      if (w.specs === 1) p.ell(s * 0.35, -0.02 + low, r, r, 'rgba(235,245,248,0.22)', '#2b2320', 0.055);
      else p.path([s * 0.35 - 0.22, low - 0.02], [[s * 0.35 + 0.22, low - 0.02], [s * 0.35 + 0.2, low + 0.22, s * 0.35, low + 0.22], [s * 0.35 - 0.2, low + 0.22, s * 0.35 - 0.22, low - 0.02]], 'rgba(235,245,248,0.25)', '#8a6d2c', 0.05);
      p.line([[s * 0.56, -0.03 + low], [s * W, -0.06 + low * 0.4]], w.specs === 1 ? '#2b2320' : '#8a6d2c', 0.045);
    }
    p.line([[-0.13, -0.02 + low], [0.13, -0.02 + low]], w.specs === 1 ? '#2b2320' : '#8a6d2c', 0.05);
  }
  if (f.sweat > 0.2) {
    const n = Math.min(4, Math.round(f.sweat * 1.8)); const spots: readonly Pt[] = [[-0.62, -0.3], [0.66, -0.1], [-0.72, 0.2], [0.55, -0.45]];
    for (let i = 0; i < n; i++) { const run = (t * 0.45 + i * 0.37) % 1; const [x, y] = spots[i]!; p.fade(1 - run * 0.7, () => p.path([x, y + run * 0.4 - 0.1], [[x + 0.09, y + run * 0.4 + 0.03, x, y + run * 0.4 + 0.07], [x - 0.09, y + run * 0.4 + 0.03, x, y + run * 0.4 - 0.1]], '#a9dcf0', '#4f94b5', 0.025)); }
  }
}

function beard(p: Pen, w: Who, hair: string, W: number, jw: number, chin: number): void {
  if (w.tash === 2) p.path([-W * 0.97, 0.12], [[-W * 0.98, 0.7, -jw, chin + 0.12], [0, chin + 0.3, jw, chin + 0.12], [W * 0.98, 0.7, W * 0.97, 0.12], [W * 0.7, 0.42, 0.34, 0.4], [0, 0.3, -0.34, 0.4], [-W * 0.7, 0.42, -W * 0.97, 0.12]], hair, INK, 0.05);
  else p.path([-0.2, 0.74], [[0, 0.68, 0.2, 0.74], [0.18, 1.2, 0, 1.24], [-0.18, 1.2, -0.2, 0.74]], hair, INK, 0.045);
}

function hairBehind(p: Pen, w: Who, W: number, hair: string, dark: string): void {
  switch (w.style) {
    case 'long': for (const s of [-1, 1] as const) p.path([s * W * 0.6, -0.6], [[s * (W + 0.34), -0.5, s * (W + 0.26), 0.9], [s * (W + 0.2), 1.7, s * (W - 0.1), 1.85], [s * (W - 0.42), 1.5, s * (W - 0.3), 0.8]], dark, INK, 0.065); break;
    case 'bob': p.path([-W - 0.05, -0.4], [[-W - 0.4, 0.5, -W - 0.05, 0.86], [0, 1, W + 0.05, 0.86], [W + 0.4, 0.5, W + 0.05, -0.4], [0, -1.3, -W - 0.05, -0.4]], dark, INK, 0.07); break;
    case 'waves': for (const s of [-1, 1] as const) for (const [x, y, r] of [[1, 0.1, 0.25], [1.06, 0.45, 0.27], [0.92, 0.8, 0.24]] as const) p.ell(s * x * W * 1.02, y, r, r, dark, INK, 0.06); break;
    case 'bun': p.ell(0, -1.12, 0.4, 0.33, hair, INK, 0.07); break;
    case 'beehive': p.path([-W - 0.02, 0.35], [[-W - 0.3, -1.1, -0.3, -1.75], [0, -1.86, 0.3, -1.75], [W + 0.3, -1.1, W + 0.02, 0.35]], dark, INK, 0.07); break;
    case 'afro': p.ell(0, -0.42, W + 0.55, 1.12, dark, INK, 0.07); break;
    case 'perm': for (let i = 0; i < 11; i++) { const a = Math.PI * (0.92 + i * 0.116); p.ell(Math.cos(a) * (W + 0.16), Math.sin(a) * 0.98 + 0.1, 0.32, 0.32, dark, INK, 0.05); } break;
    case 'pony': p.path([W * 0.5, -0.8], [[W + 0.75, -0.9, W + 0.4, 0.7], [W + 0.12, 0.2, W * 0.6, -0.3]], dark, INK, 0.06); break;
    case 'curls': for (let i = 0; i < 9; i++) { const a = Math.PI * (0.98 + i * 0.13); p.ell(Math.cos(a) * (W + 0.02), Math.sin(a) * 0.86 - 0.1, 0.27, 0.27, dark, INK, 0.05); } break;
    case 'mop': p.path([-W - 0.1, 0.5], [[-W - 0.35, -0.9, 0, -1.28], [W + 0.35, -0.9, W + 0.1, 0.5], [W * 0.8, 0.2], [-W * 0.8, 0.2]], dark, INK, 0.07); break;
    case 'scarf': p.path([-W - 0.1, -0.3], [[-W - 0.35, 0.9, -W + 0.05, 1.5], [0, 1.8, W - 0.05, 1.5], [W + 0.35, 0.9, W + 0.1, -0.3], [0, -1.4, -W - 0.1, -0.3]], w.tie, INK, 0.07); break;
    default: break;
  }
}
/** What shows under a hat. */
function fringe(p: Pen, w: Who, W: number, hair: string): void {
  if (w.style === 'bald' || w.style === 'tufts') return;
  for (const s of [-1, 1] as const) p.path([s * W, -0.5], [[s * (W + 0.02), 0.05], [s * (W - 0.12), 0.08], [s * (W - 0.16), -0.5]], hair, INK, 0.04);
}
function hairFront(p: Pen, w: Who, W: number, hair: string, dark: string): void {
  const shine = shadeColor(hair, 1.35);
  const cap = (low: number, part: number): void => { p.path([-W - 0.03, low], [[-W - 0.12, -1.12, 0, -1.14], [W + 0.12, -1.12, W + 0.03, low], [W * 0.85, -0.45, part, -0.55], [-W * 0.75, -0.5, -W - 0.03, low]], hair, INK, 0.065); };
  switch (w.style) {
    case 'bald': break;
    case 'tufts': for (const s of [-1, 1] as const) p.path([s * W, -0.42], [[s * (W + 0.24), -0.3, s * (W + 0.18), 0.02], [s * (W + 0.2), 0.2, s * (W - 0.02), 0.2], [s * (W - 0.14), -0.1, s * W, -0.42]], hair, INK, 0.05); break;
    case 'slick': cap(-0.05, 0.1); p.path([-W * 0.5, -0.92], [[0, -1.02, W * 0.6, -0.82]], undefined, shine, 0.05); break;
    case 'side': cap(0.02, 0.35); p.path([W * 0.42, -0.6], [[W * 0.3, -0.95, 0.12, -1.1]], undefined, dark, 0.05).path([-W * 0.7, -0.75], [[-0.2, -0.95, 0.2, -0.88]], undefined, shine, 0.05); break;
    case 'crop': cap(-0.34, 0); break;
    case 'mop': p.path([-W - 0.05, 0.2], [[-W - 0.15, -1.15, 0, -1.16], [W + 0.15, -1.15, W + 0.05, 0.2], [W * 0.9, -0.2, W * 0.55, -0.4], [0.2, -0.24, 0, -0.42], [-0.3, -0.22, -W * 0.55, -0.4], [-W * 0.9, -0.2, -W - 0.05, 0.2]], hair, INK, 0.06); break;
    case 'bob': p.path([-W - 0.05, 0.5], [[-W - 0.16, -1.15, 0, -1.15], [W + 0.16, -1.15, W + 0.05, 0.5], [W * 0.85, 0, W * 0.8, -0.42], [0, -0.5, -W * 0.8, -0.42], [-W * 0.85, 0, -W - 0.05, 0.5]], hair, INK, 0.06); break;
    case 'long': p.path([-W - 0.04, 0.3], [[-W - 0.16, -1.15, 0, -1.16], [W + 0.16, -1.15, W + 0.04, 0.3], [W * 0.9, -0.4, 0.06, -0.86], [-W * 0.9, -0.4, -W - 0.04, 0.3]], hair, INK, 0.06); break;
    case 'waves': p.path([-W - 0.05, 0.05], [[-W - 0.2, -1.1, -0.1, -1.16], [W + 0.25, -1.2, W + 0.05, 0.05], [W * 0.95, -0.45, 0.4, -0.52], [0.05, -0.9, -0.25, -0.55], [-W * 0.9, -0.5, -W - 0.05, 0.05]], hair, INK, 0.06).path([-0.35, -0.75], [[0, -1.05, 0.5, -0.78]], undefined, shine, 0.05); break;
    case 'bun': case 'pony': cap(-0.1, 0); p.path([-W * 0.6, -0.65], [[0, -1, W * 0.6, -0.65]], undefined, dark, 0.045); break;
    case 'beehive': p.path([-W - 0.03, 0.15], [[-W - 0.2, -1.05, 0, -1.1], [W + 0.2, -1.05, W + 0.03, 0.15], [W * 0.8, -0.55, -0.1, -0.68], [-W * 0.8, -0.5, -W - 0.03, 0.15]], hair, INK, 0.06).path([-0.5, -1.25], [[0, -1.5, 0.5, -1.25]], undefined, shine, 0.05); break;
    case 'afro': p.path([-W - 0.05, -0.1], [[-W - 0.2, -1.2, 0, -1.25], [W + 0.2, -1.2, W + 0.05, -0.1], [W * 0.8, -0.6, 0, -0.6], [-W * 0.8, -0.6, -W - 0.05, -0.1]], dark); break;
    case 'perm': case 'curls': for (const [x, y, r] of [[-0.62, -0.62, 0.27], [-0.25, -0.8, 0.29], [0.18, -0.82, 0.29], [0.58, -0.64, 0.27]] as const) p.ell(x * W * 1.15, y, r, r * 0.9, hair, INK, 0.05); break;
    case 'scarf': p.path([-W - 0.02, 0.6], [[-W - 0.2, -1.16, 0, -1.16], [W + 0.2, -1.16, W + 0.02, 0.6], [W * 1, -0.62, 0, -0.62], [-W * 1, -0.62, -W - 0.02, 0.6]], w.tie, INK, 0.06); break;
    case 'spikes': p.poly([[-W - 0.02, -0.25], [-W - 0.12, -0.8], [-0.66, -1.02], [-0.5, -1.18], [-0.3, -1.1], [-0.12, -1.27], [0.06, -1.13], [0.3, -1.25], [0.44, -1.08], [0.66, -1.05], [W + 0.12, -0.8], [W + 0.02, -0.25], [0.5, -0.58], [0, -0.5], [-0.5, -0.58]], hair, INK, 0.06); break;
  }
}
function hat(p: Pen, w: Who, W: number): void {
  const c = w.top;
  switch (w.hat) {
    case 'flatcap': p.path([-W - 0.18, -0.5], [[-W - 0.1, -1.18, 0.05, -1.16], [W + 0.25, -1.12, W + 0.14, -0.5], [0, -0.68, -W - 0.18, -0.5]], shadeColor(c, 0.82), INK, 0.065).path([-0.55, -0.56], [[0, -0.74, 0.6, -0.56], [0.55, -0.36, 0, -0.38], [-0.55, -0.36, -0.55, -0.56]], shadeColor(c, 0.62), INK, 0.055); break;
    case 'trilby': p.ell(0, -0.6, W + 0.5, 0.19, shadeColor(c, 0.7), INK, 0.06).path([-0.68, -0.64], [[-0.72, -1.32, -0.3, -1.36], [0, -1.24, 0.3, -1.36], [0.72, -1.32, 0.68, -0.64], [0, -0.52, -0.68, -0.64]], shadeColor(c, 0.8), INK, 0.06).path([-0.69, -0.76], [[0, -0.62, 0.69, -0.76]], undefined, shadeColor(c, 0.45), 0.14); break;
    case 'headscarf': p.path([-W - 0.1, 0.4], [[-W - 0.3, -1.2, 0, -1.22], [W + 0.3, -1.2, W + 0.1, 0.4], [W * 0.95, -0.6, 0, -0.66], [-W * 0.95, -0.6, -W - 0.1, 0.4]], w.tie, INK, 0.06).path([-0.3, 1.02], [[0, 0.92, 0.3, 1.02], [0.45, 1.42], [0, 1.16], [-0.45, 1.42]], w.tie, INK, 0.05); for (const [x, y] of [[-0.6, -0.75], [0, -0.95], [0.6, -0.75], [-0.85, -0.2], [0.85, -0.2]] as const) p.ell(x, y, 0.06, 0.06, '#f6ecd4'); break;
    case 'peaked': p.path([-W - 0.18, -0.72], [[-W - 0.3, -1.34, 0, -1.36], [W + 0.3, -1.34, W + 0.18, -0.72]], '#222a3a', INK, 0.06).rect(-W - 0.02, -0.76, W * 2 + 0.04, 0.2, '#161c28', 0.04, INK, 0.05).path([-0.66, -0.57], [[0, -0.68, 0.66, -0.57], [0, -0.26, -0.66, -0.57]], '#0f131c', INK, 0.05).ell(0, -0.94, 0.12, 0.14, '#e3c35a', INK, 0.04); break;
    case 'helmet': p.path([-W - 0.08, -0.5], [[-W - 0.02, -1.6, 0, -1.68], [W + 0.02, -1.6, W + 0.08, -0.5], [0, -0.66, -W - 0.08, -0.5]], '#222a3a', INK, 0.06).ell(0, -0.96, 0.2, 0.23, '#d9d9d2', INK, 0.045); break;
    case 'cloche': p.path([-W - 0.18, -0.42], [[-W - 0.15, -1.3, 0, -1.3], [W + 0.15, -1.3, W + 0.18, -0.42], [0, -0.68, -W - 0.18, -0.42]], c, INK, 0.06).ell(W * 0.7, -0.72, 0.2, 0.17, w.tie, INK, 0.05); break;
    case 'pillbox': p.path([-0.62, -0.78], [[-0.66, -1.3], [0, -1.42, 0.66, -1.3], [0.62, -0.78], [0, -0.66, -0.62, -0.78]], c, INK, 0.06).ell(0.4, -1.02, 0.12, 0.12, w.tie, INK, 0.04); break;
    default: break;
  }
}
const HORSEHAIR = '#eeeadc'; const HORSE_LINE = '#b7af98';
function wigBehind(p: Pen, wig: Wig, W: number): void {
  if (wig === 'judge') p.path([-W - 0.16, -0.5], [[-W - 0.42, 0.5, -W - 0.2, 1.1], [-W + 0.16, 1.2], [W - 0.16, 1.2], [W + 0.2, 1.1], [W + 0.42, 0.5, W + 0.16, -0.5]], '#ddd7c4', INK, 0.06);
  else for (const s of [-1, 1] as const) p.path([s * 0.35, 0.9], [[s * 0.55, 1.35, s * 0.42, 1.7]], undefined, HORSEHAIR, 0.1);
}
function wigFront(p: Pen, wig: Wig, W: number): void {
  p.path([-W - 0.14, 0.1], [[-W - 0.25, -1.22, 0, -1.3], [W + 0.25, -1.22, W + 0.14, 0.1], [W * 0.86, 0.02, W * 0.84, -0.4], [0, -0.68, -W * 0.84, -0.4], [-W * 0.86, 0.02, -W - 0.14, 0.1]], HORSEHAIR, INK, 0.065);
  for (let i = -3; i <= 3; i++) p.path([i * 0.21, -0.6], [[i * 0.27, -0.95, i * 0.17, -1.2]], undefined, HORSE_LINE, 0.035);
  const rows = wig === 'judge' ? 5 : 3;
  for (const s of [-1, 1] as const) for (let i = 0; i < rows; i++) p.rect(s < 0 ? -W - 0.32 : W - 0.02, -0.3 + i * 0.27, 0.34, 0.22, HORSEHAIR, 0.1, INK, 0.045).ell(s * (W + 0.15), -0.19 + i * 0.27, 0.06, 0.05, HORSE_LINE);
}

// ---------------------------------------------------------------------------------------------------------------------
// Shoulders, arms and hands

export type Arms = 'down' | 'rail' | 'collar' | 'wipe' | 'point' | 'shrug' | 'folded' | 'notes' | 'chin' | 'gasp' | 'open' | 'clasped' | 'raised' | 'lapels' | 'mop' | 'specs' | 'reach' | 'up';
/** How far below the head's centre a bust is painted: about to the belt. */
export const WAIST = 3.5;

export function drawBust(p: Pen, w: Who, face: Face, o: HeadOptions & { arms?: Arms; lean?: number; breath?: number; hold?: (p: Pen) => void; penDown?: boolean } = {}): void {
  const t = o.t ?? 0; const rise = Math.sin(t * 1.7 + w.seed) * 0.02 + (o.breath ?? 0);
  const q = p.at(0, rise);
  torso(q, w);
  // Neck
  const neckW = 0.36 + (w.build - 1) * 0.3;
  q.path([-neckW, 0.6], [[-neckW - 0.05, 1.22], [0, 1.42, neckW + 0.05, 1.22], [neckW, 0.6]], shadeColor(w.skin, 0.86), INK, 0.055);
  neckwear(q, w);
  drawHead(q.at((o.lean ?? 0) * 0.35, (o.lean ?? 0) * 0.06), w, face, o);
  if (o.arms) arms(q, w, o.arms, t, o.penDown);
  o.hold?.(q);
}
const halfShoulder = (w: Who): number => 1.34 * w.build * (w.female ? 0.92 : 1);
const robed = (w: Who): boolean => w.dress === 'barrister' || w.dress === 'red_robe' || w.dress === 'black_robe' || w.dress === 'german_robe';
export function cloth(w: Who): string {
  switch (w.dress) { case 'barrister': return '#22212a'; case 'black_robe': return '#1f1f26'; case 'german_robe': return '#24232b'; case 'red_robe': return '#a5261f'; case 'police': return '#26304a'; case 'lab': return '#eef1ee'; case 'prison': return '#7f93a8'; default: return w.top; }
}
function torso(p: Pen, w: Who): void {
  const S = halfShoulder(w) + (robed(w) ? 0.12 : 0); const c = cloth(w); const deep = shadeColor(c, robed(w) ? 1.5 : 0.76); const B = WAIST;
  p.path([-0.42, 1.08], [[-S * 0.75, 1.2, -S, 1.62], [-S - 0.1, 2.4, -S * 0.86, B], [S * 0.86, B], [S + 0.1, 2.4, S, 1.62], [S * 0.75, 1.2, 0.42, 1.08], [0, 1.5, -0.42, 1.08]], c, INK, 0.075);
  switch (w.dress) {
    case 'suit': case 'coat': case 'waistcoat': case 'lab': {
      p.path([-0.4, 1.12], [[0, B * 0.72], [0.4, 1.12], [0, 1.45, -0.4, 1.12]], w.shirt, INK, 0.05);
      if (w.dress !== 'lab') p.poly([[-0.1, 1.36], [0.1, 1.36], [0.13, 2.1], [0, 2.3], [-0.13, 2.1]], w.tie, INK, 0.04).poly([[-0.13, 1.26], [0.13, 1.26], [0.09, 1.42], [-0.09, 1.42]], shadeColor(w.tie, 0.8), INK, 0.035);
      for (const s of [-1, 1] as const) p.path([s * 0.42, 1.08], [[s * 0.78, 1.55], [s * 0.6, 1.68], [s * 0.72, 1.84], [s * 0.02, B * 0.74], [s * 0.38, 1.12]], deep, INK, 0.05);
      p.line([[0, B * 0.74], [0, B]], INK, 0.045).ell(0.08, B * 0.82, 0.06, 0.06, INK);
      if (w.flower) p.ell(-S * 0.55, 1.78, 0.16, 0.16, w.flower, INK, 0.04).ell(-S * 0.55, 1.78, 0.05, 0.05, shadeColor(w.flower, 0.6));
      break;
    }
    case 'cardigan': p.path([-0.4, 1.12], [[0, 2.5], [0.4, 1.12], [0, 1.5, -0.4, 1.12]], w.shirt, INK, 0.05); p.line([[0, 2.5], [0, B]], INK, 0.05); for (let i = 0; i < 3; i++) p.ell(0.1, 2.6 + i * 0.32, 0.06, 0.06, w.tie, INK, 0.03); break;
    case 'frock': p.path([-0.5, 1.12], [[0, 1.95, 0.5, 1.12], [0, 1.5, -0.5, 1.12]], w.skin, INK, 0.05); for (let i = 0; i < 12; i++) p.ell(-S * 0.75 + (i % 4) * S * 0.5 + (i % 8 < 4 ? 0 : S * 0.2), 1.9 + Math.floor(i / 4) * 0.5, 0.08, 0.08, w.tie); for (let i = -3; i <= 3; i++) p.ell(i * 0.13, 1.42 - Math.abs(i) * 0.045, 0.065, 0.065, '#f7f1e4', INK, 0.025); break;
    case 'blouse': p.path([-0.46, 1.1], [[-0.16, 1.72], [0, 1.42], [0.16, 1.72], [0.46, 1.1], [0, 1.5, -0.46, 1.1]], shadeColor(c, 1.18), INK, 0.05).line([[0, 1.5], [0, B]], deep, 0.05); break;
    case 'jumper': p.path([-0.46, 1.1], [[0, 1.66, 0.46, 1.1]], undefined, deep, 0.16); for (let i = 0; i < 3; i++) p.path([-S * 0.86, 2 + i * 0.4], [[0, 2.2 + i * 0.4, S * 0.86, 2 + i * 0.4]], undefined, i % 2 ? w.tie : deep, 0.09); break;
    case 'overall': p.path([-0.42, 1.12], [[0, 1.55, 0.42, 1.12]], undefined, w.shirt, 0.18).rect(-0.62, 2, 1.24, B - 2, deep, 0.08, INK, 0.05); for (const s of [-1, 1] as const) p.line([[s * 0.5, 2.05], [s * 0.72, 1.2]], deep, 0.18).ell(s * 0.5, 2.12, 0.07, 0.07, '#d9c26a', INK, 0.03); break;
    case 'tee': p.path([-0.46, 1.1], [[0, 1.62, 0.46, 1.1]], undefined, deep, 0.1); break;
    case 'hoodie': p.path([-0.62, 1.2], [[-0.4, 1.7, 0, 1.76], [0.4, 1.7, 0.62, 1.2], [0, 1.5, -0.62, 1.2]], deep, INK, 0.05); for (const s of [-1, 1] as const) p.line([[s * 0.16, 1.7], [s * 0.18, 2.3]], '#f0ead8', 0.05); break;
    case 'police': p.line([[0, 1.42], [0, B]], INK, 0.045); for (let i = 0; i < 4; i++) p.ell(0.1, 1.75 + i * 0.42, 0.075, 0.075, '#d8c26a', INK, 0.03); for (const s of [-1, 1] as const) p.rect(s * S * 0.8 - 0.2, 1.36, 0.4, 0.13, '#d8c26a', 0.03, INK, 0.03).rect(s * 0.62 - 0.2, 1.95, 0.4, 0.34, shadeColor(c, 1.2), 0.04, INK, 0.035); break;
    case 'prison': p.path([-0.46, 1.1], [[-0.18, 1.75], [0, 1.48], [0.18, 1.75], [0.46, 1.1], [0, 1.5, -0.46, 1.1]], shadeColor(c, 1.15), INK, 0.05).line([[0, 1.6], [0, B]], deep, 0.05).rect(0.36, 2, 0.5, 0.42, deep, 0.04, INK, 0.04); break;
    case 'barrister': p.path([-0.44, 1.12], [[0, B], [0.44, 1.12], [0, 1.5, -0.44, 1.12]], '#fbfaf4', INK, 0.05); for (const s of [-1, 1] as const) p.path([s * 0.42, 1.08], [[s * 0.9, 1.7], [s * 0.5, B], [s * 0.05, B], [s * 0.4, 1.4]], '#2f2e39', INK, 0.05); break;
    case 'german_robe': p.path([-0.44, 1.12], [[0, 2.3], [0.44, 1.12], [0, 1.5, -0.44, 1.12]], '#fbfaf4', INK, 0.05); for (const s of [-1, 1] as const) p.path([s * 0.42, 1.08], [[s * 0.95, 1.4], [s * 0.72, B], [s * 0.04, B], [s * 0.04, 2.3]], w.tie, INK, 0.05); break;
    case 'red_robe': p.path([-0.5, 1.12], [[-S * 0.72, 1.5, -S * 0.5, B], [-0.12, B], [-0.12, 1.6]], '#22202a', INK, 0.05).path([0.5, 1.12], [[0.7, 1.6, 0.5, B], [0.12, B], [0.12, 1.6]], '#f1ece0', INK, 0.05); break;
    case 'black_robe': for (const s of [-1, 1] as const) { p.path([s * 0.3, 1.36], [[s * 0.42, 2.4, s * 0.3, B]], undefined, '#3a3a45', 0.07).path([s * 0.8, 1.5], [[s * 0.9, 2.5, s * 0.75, B]], undefined, '#34343e', 0.07); } break;
  }
}
function neckwear(p: Pen, w: Who): void {
  if (w.dress === 'barrister' || w.dress === 'red_robe') { p.rect(-0.4, 1.06, 0.8, 0.22, '#fff', 0.05, INK, 0.04); for (const s of [-1, 1] as const) p.poly([[s * 0.02, 1.26], [s * 0.18, 1.26], [s * 0.28, 1.86], [s * 0.05, 1.86]], '#fff', INK, 0.04); }
  else if (w.dress === 'german_robe') p.rect(-0.38, 1.06, 0.76, 0.2, '#fff', 0.05, INK, 0.04).poly([[-0.1, 1.24], [0.1, 1.24], [0.14, 1.95], [0, 2.1], [-0.14, 1.95]], '#fbfaf4', INK, 0.04);
  else if (w.dress === 'black_robe') p.path([-0.34, 1.12], [[0, 1.5, 0.34, 1.12]], undefined, '#fff', 0.13);
  else if (w.dress === 'suit' || w.dress === 'coat' || w.dress === 'waistcoat' || w.dress === 'lab' || w.dress === 'police') for (const s of [-1, 1] as const) p.poly([[s * 0.04, 1.36], [s * 0.36, 1.02], [s * 0.46, 1.26], [s * 0.24, 1.52]], w.dress === 'police' ? '#dfe6ee' : w.shirt, INK, 0.04);
}

export function drawHand(p: Pen, x: number, y: number, skin: string, r = 0.27, kind: 'fist' | 'point' | 'flat' = 'fist', angle = 0): void {
  if (kind === 'point') p.turned(x, y, angle, (q) => { q.rect(-r * 0.3, -r * 2.1, r * 0.55, r * 1.9, skin, r * 0.27, INK, 0.05).ell(0, 0, r, r * 0.95, skin, INK, 0.06); });
  else if (kind === 'flat') p.turned(x, y, angle, (q) => { for (let i = 0; i < 4; i++) q.rect(-r * 0.95 + i * r * 0.48, -r * 1.5 + Math.abs(i - 1.4) * r * 0.15, r * 0.44, r * 1.4, skin, r * 0.2, INK, 0.045); q.rect(-r, -r * 0.5, r * 2, r * 1.3, skin, r * 0.5, INK, 0.055).rect(-r * 0.92, -r * 0.42, r * 1.84, r * 0.5, skin); });
  else p.ell(x, y, r, r * 0.92, skin, INK, 0.06);
}
function arms(p: Pen, w: Who, pose: Arms, t: number, penDown = false): void {
  const S = halfShoulder(w); const c = cloth(w); const wide = robed(w) ? 0.66 : 0.5;
  const limb = (s: -1 | 1, elbow: Pt, hand: Pt): void => {
    const from: Pt = [s * S * 0.84, 1.72];
    for (const [ink, extra] of [[INK, 0.12], [c, 0]] as const) p.path(from, [[elbow[0], elbow[1], hand[0], hand[1]]], undefined, ink, wide + extra);
    const dx = hand[0] - elbow[0]; const dy = hand[1] - elbow[1]; const n = Math.hypot(dx, dy) || 1;
    const cuff = w.dress === 'suit' || robed(w) || w.dress === 'coat' ? '#fbfaf4' : shadeColor(c, 0.7);
    p.line([[hand[0] - (dx / n) * 0.06, hand[1] - (dy / n) * 0.06], [hand[0] + (dx / n) * 0.06, hand[1] + (dy / n) * 0.06]], cuff, wide * 0.86);
  };
  const hand = (x: number, y: number, kind: 'fist' | 'point' | 'flat' = 'fist', a = 0): void => drawHand(p, x, y, w.skin, 0.27, kind, a);
  const both = (e: Pt, h: Pt, kind: 'fist' | 'flat' = 'fist'): void => { for (const s of [-1, 1] as const) { limb(s, [s * e[0], e[1]], [s * h[0], h[1]]); hand(s * (h[0] + (h[0] > e[0] ? 0.16 : -0.1)), h[1] + 0.12, kind, 0); } };
  const j = Math.sin(t * 7) * 0.03;
  switch (pose) {
    case 'rail': both([S + 0.25, 2.5], [S * 0.72, 3.05]); break;
    case 'collar': limb(1, [S + 0.3, 2.6], [S * 0.7, 3.05]); hand(S * 0.65, 3.15); limb(-1, [-S - 0.35, 2.7], [-0.62, 1.9 + j]); hand(-0.42, 1.55 + j); break;
    case 'wipe': limb(1, [S + 0.3, 2.6], [S * 0.7, 3.05]); hand(S * 0.65, 3.15); limb(-1, [-S - 0.6, 1.9], [-0.95, 0.35]); p.path([-0.95, -0.35 + j * 2], [[-0.4, -0.75 + j * 2, -0.35, -0.3 + j * 2], [-0.4, 0.05, -0.8, 0.12]], '#f8f5ea', INK, 0.045); hand(-0.88, 0.02 + j * 2); break;
    case 'mop': limb(1, [S + 0.3, 2.6], [S * 0.7, 3.05]); hand(S * 0.65, 3.15); limb(-1, [-S - 0.4, 2.4], [-0.9, 1.3]); hand(-0.75, 1.02 + j); break;
    case 'point': limb(-1, [-S - 0.2, 2.6], [-S * 0.6, 3.05]); hand(-S * 0.55, 3.15); limb(1, [S + 0.5, 1.9], [S + 0.95, 1.05]); hand(S + 1.08, 0.86, 'point', 0.6 + j); break;
    case 'raised': limb(-1, [-S - 0.2, 2.6], [-S * 0.6, 3.05]); hand(-S * 0.55, 3.15); limb(1, [S + 0.4, 1.5], [S + 0.35, 0.3]); hand(S + 0.35, 0.02, 'flat', 0.1 + j); break;
    case 'shrug': case 'open': both([S + 0.55, 2.75], [S + 0.62, 1.95], 'flat'); break;
    case 'folded': limb(1, [S + 0.35, 2.95], [-0.2, 2.75]); limb(-1, [-S - 0.35, 2.95], [0.35, 2.55]); hand(0.58, 2.52); hand(-0.42, 2.84); break;
    case 'notes': limb(1, [S + 0.3, 2.9], [0.7, 2.8]); limb(-1, [-S - 0.3, 2.9], [-0.35, 2.85]); p.poly([[-0.75, 2.5], [0.55, 2.42], [0.65, 3.2], [-0.68, 3.26]], '#fbf7ea', INK, 0.05); for (let i = 0; i < 3; i++) p.line([[-0.5, 2.7 + i * 0.17], [0.2, 2.66 + i * 0.17]], '#8b8577', 0.035); if (penDown) p.line([[-0.55, 3.12], [0.35, 3.16]], '#8a2f22', 0.09); else { const k = Math.sin(t * 13) * 0.05; p.line([[0.2 + k, 2.78], [0.68 + k, 2.16]], '#8a2f22', 0.09); hand(0.5 + k, 2.62); } hand(-0.62, 2.9); break;
    case 'chin': limb(-1, [-S - 0.2, 2.8], [0.15, 2.85]); hand(-0.3, 2.95); limb(1, [S + 0.25, 2.9], [0.5, 1.5]); hand(0.36, 1.12); break;
    case 'gasp': limb(-1, [-S - 0.2, 2.8], [-0.2, 2.9]); limb(1, [S + 0.35, 2.4], [0.42, 1.1]); hand(0.18, 0.72, 'flat', -0.7); break;
    case 'clasped': limb(1, [S + 0.25, 2.8], [0.42, 2.8]); limb(-1, [-S - 0.25, 2.8], [-0.42, 2.8]); hand(-0.14, 2.78); hand(0.16, 2.82); break;
    case 'lapels': both([S + 0.45, 2.7], [0.72, 2.0]); break;
    case 'specs': limb(-1, [-S - 0.2, 2.8], [-0.35, 2.9]); hand(-0.4, 2.95); limb(1, [S + 0.45, 2.3], [S * 0.8, 1.35]); for (const s of [-1, 1] as const) p.ell(S * 0.72 + s * 0.24, 0.78 + s * 0.08, 0.19, 0.19, 'rgba(235,245,248,0.5)', '#6e5623', 0.05); hand(S * 0.82, 1.05); break;
    case 'reach': limb(-1, [S * 0.2, 2.6], [S + 0.55, 2.0]); limb(1, [S + 0.5, 2.3], [S + 0.85, 1.75]); hand(S + 0.62, 1.95); hand(S + 1.0, 1.66); break;
    case 'up': both([S + 0.5, 0.9], [S + 0.15, -0.55]); break;
    case 'down': break;
  }
}

/** A whole person, head to foot, `p.s` pixels tall with their feet on the origin. For photographs and endings. */
export function drawFigure(p: Pen, w: Who, face: Face, o: { t?: number; arms?: Arms; walk?: number; sit?: boolean; hold?: (p: Pen) => void; bare?: boolean } = {}): void {
  const R = 0.135; const hip = o.sit ? -0.3 : -0.42; const legs = w.dress === 'frock' ? w.skin : robed(w) ? '#2a2830' : shadeColor(w.dress === 'suit' || w.dress === 'police' || w.dress === 'prison' ? cloth(w) : '#4b4d58', 0.85);
  const k = o.walk === undefined ? 0 : Math.sin(o.walk) * 0.1;
  for (const s of [-1, 1] as const) {
    const fx = s * 0.075 + s * k; const mid: Pt = o.sit ? [s * 0.08 + 0.16, hip + 0.02] : [s * 0.08 + s * k * 0.4, hip * 0.5]; const foot: Pt = o.sit ? [s * 0.08 + 0.17, -0.02] : [fx, -0.03 - Math.max(0, s * k) * 0.3];
    for (const [ink, x] of [[INK, 0.022], [legs, 0]] as const) p.line([[s * 0.07, hip], mid, foot], ink, 0.1 + x);
    p.ell(foot[0] + 0.03, -0.022, 0.075, 0.034, '#241d19', INK, 0.012);
  }
  const bust = p.at(0, hip - R * 3.1, R);
  if (w.dress === 'frock') p.path([-0.17, hip - 0.06], [[-0.26, hip + 0.2], [0, hip + 0.25, 0.26, hip + 0.2], [0.17, hip - 0.06]], w.top, INK, 0.012);
  else if (robed(w) || w.dress === 'coat' || w.dress === 'lab') p.path([-0.17, hip - 0.06], [[-0.22, hip + 0.24], [0.22, hip + 0.24], [0.17, hip - 0.06]], cloth(w), INK, 0.012);
  drawBust(bust, w, face, { arms: o.arms ?? 'rail', ...(o.t !== undefined ? { t: o.t } : {}), ...(o.hold ? { hold: o.hold } : {}), ...(o.bare ? { bare: true } : {}) });
}
