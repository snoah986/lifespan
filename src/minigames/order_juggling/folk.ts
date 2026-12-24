/**
 * The people. Big heads, small feet, and faces you can read from across the room: that is where the game is played.
 * Skin, hair and clothes by decade come from the kit; the drawing, the moods and the habits are this game's own.
 */
import { defaultLook, mixColor, shadeColor, type OutfitName, type PersonLook } from '../kit';
import { Pen, dab, pickBy, type Pt } from './pen';

export type HatId = 'nurse' | 'matron' | 'flatcap' | 'trilby' | 'headscarf' | 'helmet' | 'peaked' | 'beanie' | 'bobble' | 'paper' | 'bandana' | 'sweat' | 'curlers' | 'cowboy' | 'crown' | 'space' | 'boater' | 'party' | 'headset';
export type KitId = 'pyjamas' | 'school' | 'pe' | 'tracksuit' | 'nurse' | 'matron' | 'constable' | 'pinny' | 'waistcoat' | 'spangles' | 'browncoat' | 'cowboy' | 'royal' | 'space' | 'parlour';

export interface FolkLook extends PersonLook {
  readonly hat?: HatId;
  /** Work clothes and costumes, over the kit's everyday outfits. */
  readonly kit?: KitId;
  readonly kid?: boolean;
  readonly pattern: 0 | 1 | 2 | 3;
}

export function folkLook(seed: number, year: number, options: { age?: number; outfit?: OutfitName; hat?: HatId; kit?: KitId; kid?: boolean; top?: string; bottom?: string; bareheaded?: boolean } = {}): FolkLook {
  const age = options.age ?? (options.kid ? 0.1 : 0.15 + dab(seed, 3) * 0.75);
  let look = defaultLook(seed, { year, age, ...(options.outfit ? { outfit: options.outfit } : {}) });
  // Hats are drawn here, by the decade, and a mohawk belongs to the years that had them.
  let hat = options.hat;
  let hair = look.hairStyle;
  if (hair === 'cap' || hair === 'hat') {
    if (!hat && !options.bareheaded && !options.kid) hat = year < 1965 ? (hair === 'cap' ? 'flatcap' : pickBy(['trilby', 'headscarf'] as const, seed, 5)) : year < 1990 ? 'flatcap' : 'beanie';
    hair = dab(seed, 6) < 0.5 ? 'short' : 'long';
  }
  if (hair === 'mohawk' && (year < 1977 || year > 1992)) hair = 'curly';
  if (options.kid && hair === 'bald') hair = 'short';
  look = { ...look, hairStyle: hair, facialHair: look.facialHair && !options.kid, ...(options.top ? { top: options.top } : {}), ...(options.bottom ? { bottom: options.bottom } : {}) };
  return { ...look, ...(hat ? { hat } : {}), ...(options.kit ? { kit: options.kit } : {}), ...(options.kid ? { kid: true } : {}), pattern: Math.floor(dab(seed, 8) * 4) as 0 | 1 | 2 | 3 };
}

export type Face = 'ok' | 'happy' | 'joy' | 'bored' | 'cross' | 'worried' | 'sad' | 'shock' | 'smug' | 'asleep' | 'effort' | 'shifty' | 'stern';
export type Pose = 'stand' | 'cheer' | 'wave' | 'arms_folded' | 'check_watch' | 'hips' | 'reach' | 'work' | 'slump' | 'hold' | 'wag' | 'point' | 'sit' | 'fall' | 'think' | 'clap' | 'sing' | 'hug' | 'push';

export interface FolkDraw {
  readonly x: number;
  readonly y: number;
  /** Feet to crown, in pixels of the picture. */
  readonly h: number;
  readonly look: FolkLook;
  readonly pose: Pose;
  readonly face: Face;
  /** Which way they are turned, -1 to 1; 0 looks straight out. */
  readonly turn: number;
  /** Seconds, for breathing, blinking and fidgets. */
  readonly t: number;
  readonly seed: number;
  /** Leg phase and how much they are walking, 0 to 1. */
  readonly stride?: number;
  readonly moving?: number;
  /** Lean into a run, in radians. */
  readonly lean?: number;
  readonly talking?: boolean;
  /** Tapping a foot. */
  readonly tapping?: boolean;
  /** Drawn in each hand, at the hand. */
  readonly left?: (p: Pen, x: number, y: number) => void;
  readonly right?: (p: Pen, x: number, y: number) => void;
  readonly shadow?: boolean;
}

const INK = '#241a14';

export function drawFolk(ctx: CanvasRenderingContext2D, f: FolkDraw): { headX: number; headY: number } {
  const { look } = f;
  const h = f.h * (look.kid ? 1 : look.height);
  const root = new Pen(ctx, f.x, f.y, h);
  if (f.shadow !== false) root.fade(0.22, () => root.ell(0, 0, f.pose === 'fall' ? 0.42 : 0.19, 0.045, '#120c08'));
  if (f.pose === 'fall') {
    let out = { headX: f.x, headY: f.y };
    ctx.save(); ctx.translate(f.x, f.y - h * 0.1); ctx.rotate(-1.35 * (f.turn >= 0 ? 1 : -1));
    body(new Pen(ctx, 0, h * 0.42, h), { ...f, pose: 'cheer' });
    ctx.restore();
    out = { headX: f.x - 0.4 * h * (f.turn >= 0 ? 1 : -1), headY: f.y - h * 0.15 };
    return out;
  }
  if (f.lean && Math.abs(f.lean) > 0.01) {
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.lean);
    const at = body(new Pen(ctx, 0, 0, h), f);
    ctx.restore();
    return { headX: f.x + at.headX * Math.cos(f.lean) - at.headY * Math.sin(f.lean), headY: f.y + at.headX * Math.sin(f.lean) + at.headY * Math.cos(f.lean) };
  }
  return body(root, f);
}

function body(p: Pen, f: FolkDraw): { headX: number; headY: number } {
  const { look, t, turn } = f;
  const moving = f.moving ?? 0; const stride = f.stride ?? 0;
  const sit = f.pose === 'sit';
  const kid = look.kid ? 1 : 0;
  const wide = look.build * (kid ? 0.92 : 1);
  const breath = Math.sin(t * 1.9 + f.seed) * 0.004;
  const bounce = f.pose === 'cheer' || f.pose === 'sing' || f.pose === 'clap' ? Math.abs(Math.sin(t * 7 + f.seed)) * 0.035 : Math.abs(Math.sin(stride)) * 0.022 * moving;
  const slump = f.pose === 'slump' ? 0.03 : 0;
  const hip = (sit ? -0.3 : -0.35) - bounce;
  const neck = hip - 0.29 + slump + breath + kid * 0.03;
  const facing = turn >= 0 ? 1 : -1;
  const headR = 0.145 + kid * 0.022;
  const headX = turn * 0.028 + (f.pose === 'slump' ? facing * 0.02 : 0);
  const headY = neck - headR * 0.92 + (f.pose === 'slump' ? 0.02 : 0);
  const top = look.top; const dark = shadeColor(top, 0.72); const bottom = look.bottom;
  const skirt = look.outfit === 'dress' && !look.kit || look.kit === 'nurse' || look.kit === 'matron' || look.kit === 'pinny' || look.kit === 'parlour';
  const bareLegs = skirt || look.kit === 'pe' || (look.kit === 'school' && kid === 1);

  hairBehind(p, look, headX, headY, headR);

  // Legs
  const legW = 0.075 * wide;
  const legCol = bareLegs ? look.skin : bottom;
  if (sit) {
    for (const s of [-1, 1] as const) {
      const kneeX = s * 0.05 + facing * 0.15; const footX = kneeX + facing * 0.01 + Math.sin(t * 5 + s) * (f.tapping ? 0.012 : 0);
      p.line([[s * 0.06, hip + 0.02], [kneeX, hip + 0.05]], legCol, legW * 1.15).line([[kneeX, hip + 0.05], [footX, -0.03]], legCol, legW);
      p.ell(footX + facing * 0.03, -0.02, 0.058, 0.03, look.shoes);
    }
  } else {
    for (const s of [-1, 1] as const) {
      const swing = Math.sin(stride + (s > 0 ? Math.PI : 0)) * moving; const lift = Math.max(0, Math.cos(stride + (s > 0 ? Math.PI : 0))) * moving * 0.07;
      const tap = f.tapping && s === facing ? Math.max(0, Math.sin(t * 9)) * 0.03 : 0;
      const fx = s * 0.062 * wide + swing * 0.13 * (Math.abs(turn) > 0.2 ? facing : 0.35);
      p.bend([s * 0.055 * wide, hip], [s * 0.06 + swing * 0.09 + facing * lift, hip * 0.5], [fx, -0.035 - lift], legCol, legW);
      if (look.kit === 'pe' || look.kit === 'school') p.line([[fx, -0.12 - lift], [fx, -0.05 - lift]], look.kit === 'pe' ? '#f2f0e8' : '#5c626b', legW * 1.05);
      p.line([[fx - 0.012, -0.025 - lift], [fx + facing * (0.05 - tap * 0.3), -0.022 - lift - tap]], look.shoes, 0.055);
    }
    if (bareLegs && !skirt) for (const s of [-1, 1] as const) p.line([[s * 0.055 * wide, hip], [s * 0.066 * wide, hip + 0.12]], look.kit === 'pe' ? '#f4f2ea' : '#565d68', legW * 1.5);
  }

  // Arms behind the body
  const arms = armsFor(f, neck, hip);
  const sleeve = look.kit === 'pe' || look.outfit === 'sport' && !look.kit ? 'short' : look.kit === 'waistcoat' ? 'shirt' : 'long';
  const arm = (s: -1 | 1): void => {
    const [elbow, hand] = s < 0 ? arms.left : arms.right;
    const shoulder: Pt = [s * 0.118 * wide, neck + 0.052];
    const col = sleeve === 'shirt' ? '#f2eee2' : top;
    p.bend(shoulder, elbow, hand, INK, 0.077 * wide);
    if (sleeve === 'short') { p.bend(shoulder, elbow, hand, look.skin, 0.055 * wide).line([shoulder, [(shoulder[0] + elbow[0]) / 2, (shoulder[1] + elbow[1]) / 2]], col, 0.066 * wide); } else p.bend(shoulder, elbow, hand, s === facing ? col : shadeColor(col, 0.9), 0.06 * wide);
    if (look.kit === 'pyjamas') p.line([[hand[0] - 0.02, hand[1] - 0.035], [hand[0] + 0.02, hand[1] - 0.035]], '#ffffff', 0.012);
    p.ell(hand[0], hand[1], 0.036, 0.034, INK).ell(hand[0], hand[1], 0.029, 0.028, look.skin);
  };
  const front = arms.front;
  if (!front) { arm(-1); arm(1); }

  torso(p, look, neck, hip, wide, f.seed, skirt, sit, facing, moving, stride);
  if (front) { arm(-1); arm(1); }

  // Neck and head
  p.rect(headX * 0.6 - 0.035, neck - 0.045, 0.07, 0.075, look.skinShade, 0.02);
  collar(p, look, neck, wide);
  head(p, f, headX, headY, headR);

  const l = arms.left[1]; const r = arms.right[1];
  f.left?.(p, l[0], l[1]); f.right?.(p, r[0], r[1]);
  return { headX: p.X(headX), headY: p.Y(headY) };
}

/** Elbow and hand for each arm. */
function armsFor(f: FolkDraw, neck: number, hip: number): { left: [Pt, Pt]; right: [Pt, Pt]; front: boolean } {
  const t = f.t; const m = f.moving ?? 0; const s = f.stride ?? 0; const face = f.turn >= 0 ? 1 : -1;
  const chest = neck + 0.15;
  const hangL: [Pt, Pt] = [[-0.175, neck + 0.16], [-0.155 - Math.sin(s) * 0.07 * m, hip + 0.03 - Math.abs(Math.sin(s)) * 0.03 * m]];
  const hangR: [Pt, Pt] = [[0.175, neck + 0.16], [0.155 - Math.sin(s) * 0.07 * m, hip + 0.03 - Math.abs(Math.sin(s)) * 0.03 * m]];
  const heldL: [Pt, Pt] = [[-0.24, neck + 0.18], [-0.235, chest + 0.02 + Math.sin(s * 2) * 0.008 * m]];
  const heldR: [Pt, Pt] = [[0.24, neck + 0.18], [0.235, chest + 0.02 - Math.sin(s * 2) * 0.008 * m]];
  const swap = <T,>(near: T, far: T): { left: T; right: T } => (face > 0 ? { left: far, right: near } : { left: near, right: far });
  switch (f.pose) {
    case 'cheer': return { left: [[-0.25, neck], [-0.21 + Math.sin(t * 8) * 0.03, neck - 0.33]], right: [[0.25, neck], [0.21 - Math.sin(t * 8) * 0.03, neck - 0.33]], front: false };
    case 'wave': { const w = Math.sin(t * 9) * 0.05; const up: [Pt, Pt] = [[face * 0.27, neck + 0.02], [face * (0.25) + w, neck - 0.26]]; return { ...swap(up, face > 0 ? hangL : hangR), front: false }; }
    case 'arms_folded': return { left: [[-0.2, neck + 0.17], [0.07, chest + 0.015]], right: [[0.2, neck + 0.17], [-0.07, chest - 0.015]], front: true };
    case 'check_watch': return { ...swap<[Pt, Pt]>([[face * 0.22, neck + 0.18], [face * 0.03, neck + 0.06]], face > 0 ? hangL : hangR), front: true };
    case 'hips': return { left: [[-0.27, neck + 0.14], [-0.12, hip - 0.02]], right: [[0.27, neck + 0.14], [0.12, hip - 0.02]], front: false };
    case 'reach': return { ...swap<[Pt, Pt]>([[face * 0.2, neck - 0.08], [face * 0.17, neck - 0.36]], [[face * -0.17, neck - 0.04], [face * -0.05, neck - 0.28]]), front: false };
    case 'work': case 'push': { const w = Math.sin(t * 16) * (f.pose === 'work' ? 0.02 : 0); return { ...swap<[Pt, Pt]>([[face * 0.2, neck + 0.16], [face * 0.2, chest + w]], [[face * -0.02, neck + 0.2], [face * 0.14, chest + 0.03 - w]]), front: true }; }
    case 'slump': return { left: [[-0.14, neck + 0.18], [-0.12, hip + 0.09]], right: [[0.14, neck + 0.18], [0.12, hip + 0.09]], front: false };
    case 'wag': return { ...swap<[Pt, Pt]>([[face * 0.25, neck + 0.1], [face * 0.2 + Math.sin(t * 14) * 0.03, neck - 0.1]], [[face * -0.27, neck + 0.14], [face * -0.12, hip - 0.02]]), front: true };
    case 'point': return { ...swap<[Pt, Pt]>([[face * 0.2, neck + 0.05], [face * 0.34, neck + 0.02]], face > 0 ? hangL : hangR), front: true };
    case 'think': return { ...swap<[Pt, Pt]>([[face * 0.2, neck + 0.19], [face * 0.07, neck - 0.03]], [[face * -0.16, neck + 0.18], [face * 0.05, chest + 0.03]]), front: true };
    case 'clap': { const c = Math.abs(Math.sin(t * 11 + f.seed)) * 0.06; return { left: [[-0.2, neck + 0.16], [-0.025 - c, neck + 0.06]], right: [[0.2, neck + 0.16], [0.025 + c, neck + 0.06]], front: true }; }
    case 'sing': return { ...swap<[Pt, Pt]>([[face * 0.2, neck + 0.12], [face * 0.07, neck - 0.01]], [[face * -0.26, neck - 0.02], [face * -0.28, neck - 0.24 + Math.sin(t * 6) * 0.03]]), front: true };
    case 'hug': return { ...swap<[Pt, Pt]>([[face * 0.22, neck + 0.02], [face * 0.33, neck - 0.06]], [[face * 0.1, neck + 0.1], [face * 0.3, neck + 0.06]]), front: true };
    case 'hold': return { left: f.left ? heldL : hangL, right: f.right ? heldR : hangR, front: true };
    case 'sit': return f.left || f.right ? { left: f.left ? [[-0.2, neck + 0.18], [-0.1, neck + 0.08]] : [[-0.18, neck + 0.18], [-0.08, hip]], right: f.right ? [[0.2, neck + 0.18], [0.1, neck + 0.08]] : [[0.18, neck + 0.18], [0.08, hip]], front: true } : { left: [[-0.19, neck + 0.17], [-0.05 + face * 0.08, hip - 0.02]], right: [[0.19, neck + 0.17], [0.05 + face * 0.08, hip - 0.01]], front: true };
    default: return { left: f.left ? heldL : hangL, right: f.right ? heldR : hangR, front: Boolean(f.left || f.right) };
  }
}

function torso(p: Pen, look: FolkLook, neck: number, hip: number, wide: number, seed: number, skirt: boolean, sit: boolean, facing: number, moving: number, stride: number): void {
  const top = look.top; const w = 0.142 * wide; const lw = 0.108 * wide; const edge = shadeColor(top, 0.6);
  const shape = (g: number): Pt[] => [[-w - g, neck + 0.02 - g], [-w * 0.5, neck - 0.012 - g], [w * 0.5, neck - 0.012 - g], [w + g, neck + 0.02 - g], [lw + g * 1.4, hip + 0.045 + g], [0, hip + 0.06 + g], [-lw - g * 1.4, hip + 0.045 + g]];
  if (skirt) {
    const sway = Math.sin(stride) * 0.02 * moving; const hem = sit ? hip + 0.13 : hip + (look.kit === 'nurse' || look.kit === 'matron' ? 0.2 : 0.17 + 0.05 * dab(seed, 9)); const flare = 0.15 + 0.05 * dab(seed, 10);
    const col = look.kit === 'pinny' ? '#2c3038' : top;
    p.poly([[-lw - 0.008, hip - 0.05], [lw + 0.008, hip - 0.05], [flare + sway + 0.01 + (sit ? facing * 0.07 : 0), hem + 0.008], [-flare + sway - 0.01 + (sit ? facing * 0.07 : 0), hem + 0.008]], shadeColor(col, 0.6))
      .poly([[-lw, hip - 0.05], [lw, hip - 0.05], [flare + sway + (sit ? facing * 0.07 : 0), hem], [-flare + sway + (sit ? facing * 0.07 : 0), hem]], shadeColor(col, 0.92));
    if (!look.kit && look.pattern === 1) for (let i = 0; i < 7; i++) p.ell(-0.1 + 0.2 * dab(seed, 20 + i) + sway, hip + 0.02 + 0.13 * dab(seed, 30 + i), 0.013, 0.013, look.accent);
    if (!look.kit && look.pattern === 2) p.line([[-flare + sway + 0.01, hem - 0.03], [flare + sway - 0.01, hem - 0.03]], look.accent, 0.018);
  }
  if ((look.outfit === 'coat' && !look.kit) || look.kit === 'browncoat' || look.outfit === 'doctor' && !look.kit) {
    p.poly([[-lw - 0.012, hip - 0.04], [lw + 0.012, hip - 0.04], [lw + 0.035, hip + 0.19], [-lw - 0.035, hip + 0.19]], edge).poly([[-lw, hip - 0.04], [lw, hip - 0.04], [lw + 0.024, hip + 0.18], [-lw - 0.024, hip + 0.18]], shadeColor(top, 0.93)).line([[0, hip], [0, hip + 0.18]], edge, 0.012);
  }
  p.blob(shape(0.013), edge).blob(shape(0), top);

  const buttons = (n: number, col: string, x = 0): void => { for (let i = 0; i < n; i++) p.ell(x, neck + 0.09 + i * 0.06, 0.011, 0.011, col); };
  const tie = (col: string): void => { p.poly([[-0.04, neck + 0.005], [0.04, neck + 0.005], [0, neck + 0.15]], '#f4f0e4').poly([[-0.016, neck + 0.02], [0.016, neck + 0.02], [0.022, neck + 0.13], [0, neck + 0.155], [-0.022, neck + 0.13]], col); };
  const apron = (col: string): void => {
    p.rect(-0.068, neck + 0.07, 0.136, 0.18, shadeColor(col, 0.8), 0.015).rect(-0.062, neck + 0.075, 0.124, 0.175, col, 0.012);
    p.poly([[-0.108 * wide, hip - 0.055], [0.108 * wide, hip - 0.055], [0.12, hip + 0.13], [-0.12, hip + 0.13]], shadeColor(col, 0.8)).poly([[-0.1 * wide, hip - 0.05], [0.1 * wide, hip - 0.05], [0.11, hip + 0.12], [-0.11, hip + 0.12]], col);
    p.line([[-0.055, neck + 0.08], [-0.05, neck]], col, 0.014).line([[0.055, neck + 0.08], [0.05, neck]], col, 0.014).rect(-0.05, hip, 0.07, 0.05, shadeColor(col, 0.88), 0.01);
  };
  switch (look.kit) {
    case 'pyjamas': for (const x of [-0.09, -0.045, 0, 0.045, 0.09]) p.line([[x, neck + 0.04], [x * 0.8, hip + 0.03]], '#ffffff', 0.012); break;
    case 'school': p.poly([[-0.05, neck], [0.05, neck], [0, neck + 0.14]], '#f4f0e4').line([[0, neck + 0.02], [0, neck + 0.14]], look.accent, 0.028).line([[-0.05, neck], [0, neck + 0.15], [0.05, neck]], edge, 0.012).rect(0.035, neck + 0.1, 0.045, 0.05, look.accent, 0.008); break;
    case 'pe': p.line([[-0.06, neck + 0.01], [0.09, hip + 0.02]], look.accent, 0.04); break;
    case 'tracksuit': p.line([[0, neck], [0, hip + 0.04]], '#f4f0e4', 0.014).line([[-0.11 * wide, neck + 0.06], [-0.095 * wide, hip + 0.02]], '#f4f0e4', 0.016).line([[0.11 * wide, neck + 0.06], [0.095 * wide, hip + 0.02]], '#f4f0e4', 0.016).line([[-0.03, neck + 0.01], [0.015, neck + 0.13], [0.04, neck + 0.01]], '#2a2019', 0.008).ell(0.015, neck + 0.14, 0.022, 0.016, '#d7b13f'); break;
    case 'nurse': apron('#fbfaf5'); p.rect(-0.108 * wide, hip - 0.075, 0.216 * wide, 0.035, '#24324a', 0.01).ell(0, hip - 0.058, 0.02, 0.016, '#cfd6da').line([[-0.09, neck + 0.09], [-0.09, neck + 0.12]], '#cfd6da', 0.01).ell(-0.09, neck + 0.135, 0.016, 0.018, '#f3eedd'); break;
    case 'matron': p.rect(-0.108 * wide, hip - 0.07, 0.216 * wide, 0.035, '#0d1626', 0.01).ell(0, hip - 0.053, 0.022, 0.017, '#d8dde0').poly([[-0.07, neck + 0.004], [0.07, neck + 0.004], [0.045, neck + 0.05], [-0.045, neck + 0.05]], '#ffffff'); buttons(3, '#d8dde0'); break;
    case 'constable': buttons(4, '#dfe4e8'); p.rect(-0.105 * wide, hip - 0.05, 0.21 * wide, 0.03, '#0b0f16', 0.006).rect(-0.1, neck + 0.1, 0.05, 0.045, shadeColor(top, 1.35), 0.006).rect(0.05, neck + 0.1, 0.05, 0.045, shadeColor(top, 1.35), 0.006); break;
    case 'pinny': apron('#fbf8ee'); break;
    case 'parlour': apron('#f7f2e6'); break;
    case 'waistcoat': p.blob(shape(0), '#f2eee2').poly([[-w * 0.95, neck + 0.02], [-0.03, neck + 0.02], [0, neck + 0.16], [0, hip + 0.05], [-lw * 1.05, hip + 0.04]], top).poly([[w * 0.95, neck + 0.02], [0.03, neck + 0.02], [0, neck + 0.16], [0, hip + 0.05], [lw * 1.05, hip + 0.04]], shadeColor(top, 0.88)).poly([[0, neck + 0.03], [-0.05, neck + 0.005], [-0.05, neck + 0.055]], look.accent).poly([[0, neck + 0.03], [0.05, neck + 0.005], [0.05, neck + 0.055]], look.accent); break;
    case 'spangles': for (let i = 0; i < 16; i++) p.ell(-0.1 + 0.2 * dab(seed, 40 + i), neck + 0.03 + 0.26 * dab(seed, 60 + i), 0.01, 0.01, i % 2 ? '#fff2a8' : look.accent); break;
    case 'browncoat': tie(look.accent); buttons(2, edge, 0.03); break;
    case 'cowboy': p.poly([[-w * 0.95, neck + 0.02], [-0.04, neck + 0.01], [-0.055, hip + 0.03], [-lw, hip + 0.03]], '#6b4423').poly([[w * 0.95, neck + 0.02], [0.04, neck + 0.01], [0.055, hip + 0.03], [lw, hip + 0.03]], '#6b4423').poly([[-0.06, neck], [0.06, neck], [0, neck + 0.09]], '#c5352c').poly([[-0.09, neck + 0.12], [-0.075, neck + 0.1], [-0.06, neck + 0.12], [-0.075, neck + 0.145]], '#e8c55a'); break;
    case 'royal': p.poly([[-w * 1.15, neck + 0.02], [w * 1.15, neck + 0.02], [w * 0.7, neck + 0.09], [-w * 0.7, neck + 0.09]], '#fbf8ee').line([[-0.07, neck + 0.1], [0, neck + 0.17], [0.07, neck + 0.1]], '#e8c04a', 0.02).ell(0, neck + 0.18, 0.024, 0.024, '#3fa06a'); for (const x of [-0.1, -0.05, 0.05, 0.1]) p.ell(x, neck + 0.055, 0.008, 0.012, INK); break;
    case 'space': p.rect(-0.07, neck + 0.1, 0.14, 0.09, '#39465a', 0.015).ell(-0.035, neck + 0.13, 0.014, 0.014, '#e0483e').ell(0.005, neck + 0.13, 0.014, 0.014, '#f0c23a').ell(0.04, neck + 0.13, 0.014, 0.014, '#5bd08a').rect(-0.05, neck + 0.155, 0.1, 0.015, '#9fd8f0').line([[-w * 0.9, hip - 0.02], [w * 0.9, hip - 0.02]], '#f08a3c', 0.02); break;
    default: switch (look.outfit) {
      case 'suit': tie(look.accent); p.line([[-0.05, neck], [-0.004, neck + 0.17], [0.05, neck]], edge, 0.013); buttons(2, edge, 0.005); if (look.pattern === 1) p.poly([[0.05, neck + 0.09], [0.085, neck + 0.08], [0.085, neck + 0.105]], '#ffffff'); break;
      case 'coat': p.poly([[-0.085, neck], [-0.01, neck + 0.12], [-0.075, neck + 0.12]], shadeColor(top, 0.78)).poly([[0.085, neck], [0.01, neck + 0.12], [0.075, neck + 0.12]], shadeColor(top, 0.78)); buttons(3, look.accent, -0.03); break;
      case 'doctor': tie(look.accent); p.ring(0, neck + 0.05, 0.06, 0.07, '#33424c', 0.014, 0.3, 2.84); break;
      case 'overalls': p.rect(-0.07, neck + 0.09, 0.14, 0.22, look.bottom, 0.015).line([[-0.06, neck + 0.1], [-0.065, neck]], look.bottom, 0.026).line([[0.06, neck + 0.1], [0.065, neck]], look.bottom, 0.026).ell(-0.05, neck + 0.11, 0.012, 0.012, '#e8c55a').ell(0.05, neck + 0.11, 0.012, 0.012, '#e8c55a').rect(-0.03, neck + 0.14, 0.06, 0.05, shadeColor(look.bottom, 1.25), 0.01); break;
      case 'uniform': tie('#26303c'); p.rect(-w * 0.92, neck + 0.012, 0.05, 0.02, look.accent, 0.006).rect(w * 0.92 - 0.05, neck + 0.012, 0.05, 0.02, look.accent, 0.006); buttons(3, look.accent, 0.03); break;
      case 'sport': p.line([[-0.1 * wide, neck + 0.1], [0.1 * wide, neck + 0.1]], look.accent, 0.035).line([[0, neck], [0, neck + 0.08]], '#f4f0e4', 0.012); break;
      case 'apron': apron('#f3ecd8'); break;
      case 'glam': for (let i = 0; i < 9; i++) p.ell(-0.09 + 0.18 * dab(seed, 40 + i), neck + 0.04 + 0.22 * dab(seed, 60 + i), 0.011, 0.011, look.accent); p.line([[-0.06, neck + 0.01], [0, neck + 0.05], [0.06, neck + 0.01]], '#f4f0e4', 0.014); break;
      case 'rocker': p.poly([[-0.04, neck], [0.04, neck], [0.05, hip + 0.04], [-0.05, hip + 0.04]], '#e8e4da').line([[-0.045, neck], [-0.055, hip + 0.04]], INK, 0.016).line([[0.045, neck], [0.055, hip + 0.04]], INK, 0.016).poly([[0, neck + 0.09], [0.022, neck + 0.14], [-0.022, neck + 0.14]], look.accent); break;
      case 'hoodie': p.rect(-0.06, hip - 0.07, 0.12, 0.07, shadeColor(top, 0.85), 0.02).line([[-0.02, neck + 0.02], [-0.022, neck + 0.1]], '#f4f0e4', 0.009).line([[0.02, neck + 0.02], [0.022, neck + 0.1]], '#f4f0e4', 0.009); break;
      case 'dress': p.line([[-lw, hip - 0.045], [lw, hip - 0.045]], look.accent, 0.024); if (look.pattern === 1) for (let i = 0; i < 5; i++) p.ell(-0.09 + 0.18 * dab(seed, 50 + i), neck + 0.05 + 0.15 * dab(seed, 55 + i), 0.012, 0.012, look.accent); if (look.pattern === 3) for (const x of [-0.05, 0, 0.05]) p.ell(x, neck + 0.025 + (x === 0 ? 0.012 : 0), 0.012, 0.012, '#fbf7ec'); break;
      default:
        if (look.pattern === 0) for (const y of [0.09, 0.15, 0.21]) p.line([[-0.11 * wide, neck + y], [0.11 * wide, neck + y]], look.accent, 0.018);
        else if (look.pattern === 1) for (const x of [-0.07, 0, 0.07]) p.poly([[x, neck + 0.09], [x + 0.03, neck + 0.14], [x, neck + 0.19], [x - 0.03, neck + 0.14]], look.accent);
        else if (look.pattern === 2) { p.line([[0, neck + 0.02], [0, hip + 0.04]], edge, 0.012); buttons(3, '#f4f0e4', 0.022); }
    }
  }
}

function collar(p: Pen, look: FolkLook, neck: number, wide: number): void {
  if (look.outfit === 'hoodie' && !look.kit) p.ring(0, neck + 0.005, 0.075, 0.035, shadeColor(look.top, 0.8), 0.032, 0, Math.PI);
  else if (look.outfit === 'casual' && !look.kit) p.ring(0, neck - 0.004, 0.05, 0.025, shadeColor(look.top, 0.78), 0.018, 0, Math.PI);
  else if (look.kit === 'pyjamas' || look.kit === 'waistcoat' || look.kit === 'constable') p.line([[-0.045 * wide, neck - 0.004], [0, neck + 0.028], [0.045 * wide, neck - 0.004]], look.kit === 'waistcoat' ? '#ffffff' : shadeColor(look.top, 1.25), 0.018);
}

// ---------------------------------------------------------------------------------------------------------------------
// Heads

function hairColour(look: FolkLook): string { return look.age > 0.62 ? mixColor(look.hairColor, '#dcd7cd', Math.min(0.85, (look.age - 0.62) * 2.6)) : look.hairColor; }

function hairBehind(p: Pen, look: FolkLook, x: number, y: number, r: number): void {
  const hair = hairColour(look); const edge = shadeColor(hair, 0.7);
  switch (look.hairStyle) {
    case 'long': p.blob([[x - r * 1.3, y - r * 0.9], [x + r * 1.3, y - r * 0.9], [x + r * 1.25, y + r * 1.75], [x - r * 1.25, y + r * 1.75]], edge).blob([[x - r * 1.2, y - r * 0.9], [x + r * 1.2, y - r * 0.9], [x + r * 1.15, y + r * 1.6], [x - r * 1.15, y + r * 1.6]], hair); break;
    case 'ponytail': p.blob([[x - r * 0.9, y - r * 0.9], [x - r * 1.9, y - r * 0.5], [x - r * 1.7, y + r * 1], [x - r * 1.1, y + r * 0.5]], edge).blob([[x - r * 0.9, y - r * 0.8], [x - r * 1.75, y - r * 0.45], [x - r * 1.6, y + r * 0.85], [x - r * 1.1, y + r * 0.4]], hair); break;
    case 'bun': p.ell(x, y - r * 1.12, r * 0.47, r * 0.42, edge).ell(x, y - r * 1.12, r * 0.4, r * 0.35, hair); break;
    case 'afro': p.ell(x, y - r * 0.32, r * 1.52, r * 1.4, edge).ell(x, y - r * 0.32, r * 1.45, r * 1.33, hair); break;
    case 'curly': for (const [a, b] of [[-1, 0.1], [1, 0.1], [-1.02, -0.4], [1.02, -0.4], [-0.75, -0.85], [0.75, -0.85], [-0.25, -1.1], [0.3, -1.1]] as const) p.ell(x + r * a, y + r * b, r * 0.42, r * 0.4, edge); break;
    default: break;
  }
}

function head(p: Pen, f: FolkDraw, x: number, y: number, r: number): void {
  const { look } = f; const hair = hairColour(look); const turn = Math.max(-1, Math.min(1, f.turn));
  const edge = shadeColor(look.skin, 0.62);
  // Ears, jaw, head
  p.ell(x - r * 0.97, y + r * 0.12, r * 0.2, r * 0.24, edge).ell(x + r * 0.97, y + r * 0.12, r * 0.2, r * 0.24, edge).ell(x - r * 0.96, y + r * 0.12, r * 0.15, r * 0.19, look.skin).ell(x + r * 0.96, y + r * 0.12, r * 0.15, r * 0.19, look.skin);
  const jaw = look.build > 1 ? 0.78 : 0.62;
  const shape = (g: number): Pt[] => [[x - r * (1.12 + g), y - r * (1.15 + g)], [x + r * (1.12 + g), y - r * (1.15 + g)], [x + r * (1.14 + g), y + r * 0.45], [x + r * (jaw + g), y + r * (1.12 + g)], [x - r * (jaw + g), y + r * (1.12 + g)], [x - r * (1.14 + g), y + r * 0.45]];
  p.blob(shape(0.08), edge).blob(shape(0), look.skin);

  const cx = x + turn * r * 0.3; const ey = y + r * 0.08;
  // Cheeks and age
  if (f.face === 'joy' || f.face === 'happy' || look.kid) p.fade(0.35, () => p.ell(cx - r * 0.56, y + r * 0.42, r * 0.18, r * 0.12, '#e0604f').ell(cx + r * 0.56, y + r * 0.42, r * 0.18, r * 0.12, '#e0604f'));
  if (look.age > 0.6) p.line([[cx - r * 0.62, y + r * 0.36], [cx - r * 0.44, y + r * 0.42]], edge, r * 0.045).line([[cx + r * 0.62, y + r * 0.36], [cx + r * 0.44, y + r * 0.42]], edge, r * 0.045).line([[cx - r * 0.3, y - r * 0.44], [cx + r * 0.3, y - r * 0.44]], shadeColor(look.skin, 0.84), r * 0.045);
  if (look.facialHair) p.blob([[cx - r * 0.75, y + r * 0.5], [cx, y + r * 0.42], [cx + r * 0.75, y + r * 0.5], [x + r * 0.6, y + r * 1.16], [x - r * 0.6, y + r * 1.16]], hair);

  faceOf(p, f, cx, ey, r, hair, edge);
  hairFront(p, look, x, y, r, hair, turn);
  if (look.glasses) { for (const s of [-1, 1] as const) p.ring(cx + s * r * 0.38, ey, r * 0.27, r * 0.24, '#2a2622', r * 0.07); p.line([[cx - r * 0.12, ey - r * 0.04], [cx + r * 0.12, ey - r * 0.04]], '#2a2622', r * 0.06); }
  hatOn(p, look, x, y, r, turn);
}

function faceOf(p: Pen, f: FolkDraw, cx: number, ey: number, r: number, hair: string, edge: string): void {
  const { look, t } = f; const brow = mixColor(hair, INK, 0.45);
  const blink = (t * 0.31 + dab(f.seed, 2) * 3) % 1 > 0.965; const face = f.face;
  const shut = face === 'asleep' || face === 'effort' || blink;
  const wide = face === 'shock' ? 1.45 : face === 'worried' ? 1.15 : 1;
  const side = face === 'shifty' ? Math.sin(t * 5) * 0.12 : face === 'bored' ? 0.02 : f.turn * 0.07;
  const up = face === 'bored' ? -0.07 : 0;
  for (const s of [-1, 1] as const) {
    const x = cx + s * r * 0.38;
    if (face === 'joy') { p.ring(x, ey + r * 0.05, r * 0.14, r * 0.13, INK, r * 0.085, Math.PI * 1.08, Math.PI * 1.92); continue; }
    if (shut) { p.ring(x, ey - r * 0.02, r * 0.14, r * 0.08, INK, r * 0.07, 0.2, Math.PI - 0.2); continue; }
    p.ell(x, ey, r * 0.185 * wide, r * 0.215 * wide, '#fffdf7').ell(x + r * side, ey + r * (0.02 + up), r * 0.105, r * 0.13, look.eyeColor).ell(x + r * side, ey + r * (0.02 + up), r * 0.062, r * 0.08, '#120d0a').ell(x + r * (side + 0.04), ey - r * (0.04 - up), r * 0.032, r * 0.036, '#ffffff');
    if (face === 'bored' || face === 'smug' || face === 'stern') p.rect(x - r * 0.21, ey - r * 0.25, r * 0.42, r * (face === 'bored' ? 0.2 : 0.14), look.skin).line([[x - r * 0.2, ey - r * (face === 'bored' ? 0.06 : 0.11)], [x + r * 0.2, ey - r * (face === 'bored' ? 0.06 : 0.11)]], edge, r * 0.05);
  }
  // Brows do most of the talking.
  const slant = { cross: 0.15, stern: 0.12, effort: 0.12, smug: 0.05, sad: -0.15, worried: -0.13, shock: -0.05, shifty: -0.04 }[face as string] ?? 0;
  const lift = { shock: 0.16, joy: 0.09, happy: 0.05, worried: 0.05, cross: -0.05, bored: 0.02 }[face as string] ?? 0;
  for (const s of [-1, 1] as const) {
    const quirk = face === 'smug' && s > 0 ? 0.12 : 0;
    p.line([[cx + s * r * 0.17, ey - r * (0.36 + lift - slant + quirk)], [cx + s * r * 0.58, ey - r * (0.38 + lift + slant + quirk)]], brow, r * (look.age > 0.6 ? 0.1 : 0.08));
  }
  // Nose
  p.bend([cx + f.turn * r * 0.05, ey + r * 0.14], [cx + r * (0.13 * (f.turn >= 0 ? 1 : -1)), ey + r * 0.34], [cx - r * 0.02, ey + r * 0.36], edge, r * 0.07);
  // Mouth
  const my = ey + r * 0.62; const ink = '#5a2420';
  const talk = f.talking ? 0.5 + 0.5 * Math.sin(t * 17) : 0;
  if (talk > 0.35) { p.ell(cx, my, r * 0.17, r * 0.05 + r * 0.13 * talk, ink); return; }
  switch (face) {
    case 'joy': p.poly([[cx - r * 0.34, my - r * 0.1], [cx + r * 0.34, my - r * 0.1], [cx + r * 0.2, my + r * 0.17], [cx - r * 0.2, my + r * 0.17]], ink).rect(cx - r * 0.28, my - r * 0.1, r * 0.56, r * 0.08, '#fffdf7').ell(cx, my + r * 0.12, r * 0.12, r * 0.055, '#d8596b'); break;
    case 'happy': p.ring(cx, my - r * 0.12, r * 0.3, r * 0.2, ink, r * 0.085, 0.35, Math.PI - 0.35); break;
    case 'smug': p.bend([cx - r * 0.16, my + r * 0.03], [cx + r * 0.1, my + r * 0.08], [cx + r * 0.27, my - r * 0.09], ink, r * 0.08); break;
    case 'ok': p.bend([cx - r * 0.19, my - r * 0.02], [cx, my + r * 0.08], [cx + r * 0.19, my - r * 0.02], ink, r * 0.075); break;
    case 'shock': p.ell(cx, my + r * 0.04, r * 0.13, r * 0.19, ink); break;
    case 'sad': p.ring(cx, my + r * 0.18, r * 0.22, r * 0.17, ink, r * 0.08, Math.PI + 0.35, Math.PI * 2 - 0.35); if (Math.sin(t * 2 + f.seed) > 0) p.ell(cx - r * 0.44, ey + r * 0.42, r * 0.06, r * 0.1, '#8cc7e6'); break;
    case 'cross': p.ring(cx, my + r * 0.15, r * 0.23, r * 0.12, ink, r * 0.085, Math.PI + 0.3, Math.PI * 2 - 0.3); break;
    case 'worried': p.line([[cx - r * 0.2, my], [cx - r * 0.07, my - r * 0.06], [cx + r * 0.06, my + r * 0.03], [cx + r * 0.2, my - r * 0.03]], ink, r * 0.07); p.ell(cx + r * 0.85, ey - r * 0.25 + ((t * 0.7) % 1) * r * 0.5, r * 0.07, r * 0.11, '#8cc7e6'); break;
    case 'effort': p.rect(cx - r * 0.2, my - r * 0.06, r * 0.4, r * 0.14, ink, r * 0.05).rect(cx - r * 0.16, my - r * 0.03, r * 0.32, r * 0.07, '#fffdf7'); p.poly([[cx + r * 0.2, my + r * 0.02], [cx + r * 0.34, my + r * 0.06], [cx + r * 0.2, my + r * 0.14]], '#d8596b'); break;
    case 'asleep': p.ell(cx, my + r * 0.02, r * 0.08, r * (0.06 + 0.04 * Math.sin(t * 1.6)), ink); break;
    default: p.line([[cx - r * 0.18, my], [cx + r * 0.18, my]], ink, r * 0.075);
  }
}

function hairFront(p: Pen, look: FolkLook, x: number, y: number, r: number, hair: string, turn: number): void {
  if (look.hat && !['nurse', 'sweat', 'paper', 'crown', 'party', 'headset', 'space', 'bandana', 'boater'].includes(look.hat)) {
    // Only what shows under the brim.
    p.blob([[x - r * 1.16, y - r * 0.6], [x - r * 0.75, y - r * 0.6], [x - r * 0.8, y + r * 0.3], [x - r * 1.14, y + r * 0.2]], hair).blob([[x + r * 1.16, y - r * 0.6], [x + r * 0.75, y - r * 0.6], [x + r * 0.8, y + r * 0.3], [x + r * 1.14, y + r * 0.2]], hair);
    return;
  }
  const lx = -turn * r * 0.18;
  const cap = (low: number, part: number): Pt[] => [[x - r * 1.22, y - r * 0.1], [x - r * 1.2, y - r * 1.05], [x - r * 0.5, y - r * 1.4], [x + r * 0.5, y - r * 1.4], [x + r * 1.2, y - r * 1.05], [x + r * 1.22, y - r * 0.1], [x + r * 0.86, y - r * low], [x + lx + r * part, y - r * (low + 0.22)], [x - r * 0.86, y - r * low]];
  switch (look.hairStyle) {
    case 'short': p.blob(cap(0.42, 0.3), hair).blob([[x + lx - r * 0.7, y - r * 1.05], [x + lx + r * 0.75, y - r * 1.25], [x + lx + r * 0.9, y - r * 0.55], [x + lx - r * 0.1, y - r * 0.62]], shadeColor(hair, 1.18)); break;
    case 'long': case 'bun': case 'ponytail': p.blob(cap(0.38, -0.1), hair).blob([[x - r * 1.22, y - r * 0.8], [x - r * 0.82, y - r * 0.7], [x - r * 0.86, y + r * 0.35], [x - r * 1.18, y + r * 0.4]], hair).blob([[x + r * 1.22, y - r * 0.8], [x + r * 0.82, y - r * 0.7], [x + r * 0.86, y + r * 0.35], [x + r * 1.18, y + r * 0.4]], hair).bend([x - r * 0.1, y - r * 1.12], [x - r * 0.5, y - r * 0.9], [x - r * 0.8, y - r * 0.5], shadeColor(hair, 1.22), r * 0.06); break;
    case 'curly': for (const [a, b] of [[-0.9, -0.55], [-0.55, -0.95], [-0.05, -1.08], [0.45, -1], [0.85, -0.6], [0.2, -0.72], [-0.3, -0.7]] as const) p.ell(x + r * a, y + r * b, r * 0.36, r * 0.32, hair); p.ell(x - r * 0.25, y - r * 0.95, r * 0.14, r * 0.08, shadeColor(hair, 1.3)).ell(x + r * 0.5, y - r * 0.9, r * 0.12, r * 0.08, shadeColor(hair, 1.3)); break;
    case 'afro': p.blob(cap(0.5, 0), hair); break;
    case 'mohawk': p.poly([[x - r * 0.24, y - r * 0.7], [x - r * 0.42, y - r * 1.75], [x - r * 0.1, y - r * 1.4], [x + r * 0.06, y - r * 1.95], [x + r * 0.2, y - r * 1.4], [x + r * 0.46, y - r * 1.7], [x + r * 0.26, y - r * 0.7]], '#d8437c'); break;
    default: p.blob([[x - r * 1.18, y - r * 0.5], [x - r * 0.88, y - r * 0.5], [x - r * 0.9, y + r * 0.2], [x - r * 1.14, y + r * 0.2]], hair).blob([[x + r * 1.18, y - r * 0.5], [x + r * 0.88, y - r * 0.5], [x + r * 0.9, y + r * 0.2], [x + r * 1.14, y + r * 0.2]], hair).ell(x - r * 0.3, y - r * 0.82, r * 0.24, r * 0.1, shadeColor(look.skin, 1.12), -0.4);
  }
}

function hatOn(p: Pen, look: FolkLook, x: number, y: number, r: number, turn: number): void {
  const a = look.accent;
  switch (look.hat) {
    case 'nurse': p.poly([[x - r * 0.72, y - r * 0.86], [x - r * 0.86, y - r * 1.42], [x, y - r * 1.62], [x + r * 0.86, y - r * 1.42], [x + r * 0.72, y - r * 0.86]], '#c6d0d6').poly([[x - r * 0.66, y - r * 0.9], [x - r * 0.78, y - r * 1.37], [x, y - r * 1.55], [x + r * 0.78, y - r * 1.37], [x + r * 0.66, y - r * 0.9]], '#ffffff'); break;
    case 'matron': p.blob([[x - r * 1.1, y - r * 0.55], [x - r * 1.2, y - r * 1.5], [x + r * 1.2, y - r * 1.5], [x + r * 1.1, y - r * 0.55]], '#c6d0d6').blob([[x - r * 1.02, y - r * 0.6], [x - r * 1.1, y - r * 1.44], [x + r * 1.1, y - r * 1.44], [x + r * 1.02, y - r * 0.6]], '#ffffff').line([[x - r * 0.95, y - r * 0.66], [x + r * 0.95, y - r * 0.66]], '#24324a', r * 0.12); break;
    case 'flatcap': p.blob([[x - r * 1.35, y - r * 0.5], [x - r * 1.1, y - r * 1.35], [x + r * 1.1, y - r * 1.35], [x + r * 1.35, y - r * 0.5]], shadeColor(look.bottom, 0.6)).blob([[x - r * 1.26, y - r * 0.55], [x - r * 1.04, y - r * 1.27], [x + r * 1.04, y - r * 1.27], [x + r * 1.26, y - r * 0.55]], shadeColor(look.bottom, 1.35)).ell(x + turn * r * 0.35, y - r * 0.54, r * 0.95, r * 0.16, shadeColor(look.bottom, 0.85)); break;
    case 'trilby': p.ell(x, y - r * 0.6, r * 1.6, r * 0.27, INK).ell(x, y - r * 0.63, r * 1.52, r * 0.22, shadeColor(look.top, 0.85)).blob([[x - r * 1, y - r * 0.55], [x - r * 0.95, y - r * 1.6], [x, y - r * 1.38], [x + r * 0.95, y - r * 1.6], [x + r * 1, y - r * 0.55]], shadeColor(look.top, 0.95)).poly([[x - r * 0.9, y - r * 0.95], [x + r * 0.9, y - r * 0.95], [x + r * 0.92, y - r * 0.7], [x - r * 0.92, y - r * 0.7]], INK); break;
    case 'headscarf': p.blob([[x - r * 1.35, y + r * 0.2], [x - r * 1.25, y - r * 1.3], [x + r * 1.25, y - r * 1.3], [x + r * 1.35, y + r * 0.2], [x + r * 0.92, y - r * 0.3], [x, y - r * 0.78], [x - r * 0.92, y - r * 0.3]], a).poly([[x - r * 0.16, y + r * 1.12], [x - r * 0.5, y + r * 1.42], [x - r * 0.1, y + r * 1.36]], a).poly([[x + r * 0.16, y + r * 1.12], [x + r * 0.5, y + r * 1.42], [x + r * 0.1, y + r * 1.36]], a).line([[x - r * 1.05, y + r * 0.35], [x, y + r * 1.16], [x + r * 1.05, y + r * 0.35]], a, r * 0.12); for (const [i, j] of [[-0.7, -0.75], [0, -1.05], [0.7, -0.75], [-0.35, -0.95], [0.4, -0.95]] as const) p.ell(x + r * i, y + r * j, r * 0.07, r * 0.07, '#fbf6e8'); break;
    case 'helmet': p.blob([[x - r * 1.15, y - r * 0.5], [x - r * 0.95, y - r * 1.95], [x, y - r * 2.25], [x + r * 0.95, y - r * 1.95], [x + r * 1.15, y - r * 0.5]], '#0c111b').blob([[x - r * 1.05, y - r * 0.55], [x - r * 0.86, y - r * 1.86], [x, y - r * 2.14], [x + r * 0.86, y - r * 1.86], [x + r * 1.05, y - r * 0.55]], '#1d2738').ell(x, y - r * 0.55, r * 1.3, r * 0.2, '#0c111b').poly([[x, y - r * 1.55], [x + r * 0.12, y - r * 1.28], [x + r * 0.36, y - r * 1.2], [x + r * 0.14, y - r * 1.02], [x, y - r * 0.78], [x - r * 0.14, y - r * 1.02], [x - r * 0.36, y - r * 1.2], [x - r * 0.12, y - r * 1.28]], '#d5dbe2').ell(x, y - r * 2.04, r * 0.12, r * 0.1, '#d5dbe2'); break;
    case 'peaked': p.blob([[x - r * 1.45, y - r * 0.75], [x - r * 1.2, y - r * 1.55], [x + r * 1.2, y - r * 1.55], [x + r * 1.45, y - r * 0.75]], '#1b2436').rect(x - r * 1, y - r * 0.88, r * 2, r * 0.26, '#0c111b').ell(x + turn * r * 0.3, y - r * 0.56, r * 0.92, r * 0.17, '#0c111b').ell(x, y - r * 1.12, r * 0.17, r * 0.2, '#e4c55a'); break;
    case 'beanie': case 'bobble': p.blob([[x - r * 1.2, y - r * 0.4], [x - r * 1.05, y - r * 1.5], [x + r * 1.05, y - r * 1.5], [x + r * 1.2, y - r * 0.4]], a).rect(x - r * 1.1, y - r * 0.66, r * 2.2, r * 0.3, shadeColor(a, 0.75), r * 0.1); if (look.hat === 'bobble') p.ell(x, y - r * 1.5, r * 0.26, r * 0.24, '#fbf6e8'); break;
    case 'paper': p.poly([[x - r * 0.95, y - r * 0.72], [x - r * 0.8, y - r * 1.35], [x + r * 0.8, y - r * 1.35], [x + r * 0.95, y - r * 0.72]], '#fbfaf5').line([[x - r * 0.88, y - r * 0.86], [x + r * 0.88, y - r * 0.86]], a, r * 0.1); break;
    case 'bandana': p.blob([[x - r * 1.2, y - r * 0.5], [x - r * 1.1, y - r * 1], [x + r * 1.1, y - r * 1], [x + r * 1.2, y - r * 0.5], [x, y - r * 0.72]], '#c8322b').poly([[x - r * 1.05, y - r * 0.65], [x - r * 1.6, y - r * 0.5], [x - r * 1.45, y - r * 0.25]], '#c8322b'); break;
    case 'sweat': p.line([[x - r * 1.05, y - r * 0.55], [x, y - r * 0.68], [x + r * 1.05, y - r * 0.55]], '#fbfaf5', r * 0.2).line([[x - r * 1.05, y - r * 0.55], [x, y - r * 0.68], [x + r * 1.05, y - r * 0.55]], a, r * 0.06); break;
    case 'curlers': for (const [i, j] of [[-0.75, -0.75], [-0.28, -1.08], [0.28, -1.08], [0.75, -0.75]] as const) p.ell(x + r * i, y + r * j, r * 0.3, r * 0.2, '#e58fb0', i * 0.8).line([[x + r * (i - 0.18), y + r * j], [x + r * (i + 0.18), y + r * j]], '#b8527a', r * 0.05); break;
    case 'cowboy': p.blob([[x - r * 1.9, y - r * 0.95], [x, y - r * 0.4], [x + r * 1.9, y - r * 0.95], [x + r * 1.2, y - r * 0.45], [x - r * 1.2, y - r * 0.45]], '#5c3a1c').blob([[x - r * 0.98, y - r * 0.55], [x - r * 0.85, y - r * 1.75], [x, y - r * 1.4], [x + r * 0.85, y - r * 1.75], [x + r * 0.98, y - r * 0.55]], '#8a5a2c').line([[x - r * 0.8, y - r * 0.76], [x + r * 0.8, y - r * 0.76]], '#3a2310', r * 0.13); break;
    case 'crown': p.poly([[x - r * 0.8, y - r * 0.8], [x - r * 0.95, y - r * 1.65], [x - r * 0.42, y - r * 1.2], [x, y - r * 1.8], [x + r * 0.42, y - r * 1.2], [x + r * 0.95, y - r * 1.65], [x + r * 0.8, y - r * 0.8]], '#e8c04a').ell(x, y - r * 1, r * 0.12, r * 0.12, '#c5352c').ell(x - r * 0.5, y - r * 0.98, r * 0.09, r * 0.09, '#3f86c0').ell(x + r * 0.5, y - r * 0.98, r * 0.09, r * 0.09, '#3f86c0'); break;
    case 'space': p.fade(0.28, () => p.ell(x, y - r * 0.1, r * 1.6, r * 1.62, '#bfe8f7')).ring(x, y - r * 0.1, r * 1.6, r * 1.62, '#e6edf2', r * 0.1).line([[x + r * 1.1, y - r * 1.3], [x + r * 1.4, y - r * 2]], '#c5ccd2', r * 0.08).ell(x + r * 1.4, y - r * 2.05, r * 0.15, r * 0.15, '#e0483e'); break;
    case 'boater': p.ell(x, y - r * 0.68, r * 1.5, r * 0.24, '#c9a558').ell(x, y - r * 0.71, r * 1.45, r * 0.2, '#ecd08c').rect(x - r * 0.86, y - r * 1.3, r * 1.72, r * 0.56, '#ecd08c').rect(x - r * 0.86, y - r * 0.98, r * 1.72, r * 0.24, a).ell(x, y - r * 1.3, r * 0.86, r * 0.14, '#f7e2ab'); break;
    case 'party': p.poly([[x - r * 0.55, y - r * 0.85], [x + r * 0.55, y - r * 0.85], [x + r * 0.12, y - r * 2]], a).line([[x - r * 0.4, y - r * 1.05], [x + r * 0.42, y - r * 1.2]], '#fbf6e8', r * 0.12).ell(x + r * 0.12, y - r * 2, r * 0.16, r * 0.16, '#fbf6e8'); break;
    case 'headset': p.ring(x, y - r * 0.15, r * 1.12, r * 1.15, '#23262b', r * 0.13, Math.PI, Math.PI * 2).ell(x - r * 1.08, y + r * 0.05, r * 0.24, r * 0.3, '#23262b').ell(x + r * 1.08, y + r * 0.05, r * 0.24, r * 0.3, '#23262b').bend([x + r * 1.08, y + r * 0.2], [x + r * 1, y + r * 0.85], [x + r * 0.5, y + r * 0.8], '#23262b', r * 0.07); break;
    default: break;
  }
}
