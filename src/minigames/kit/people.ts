/**
 * Kit people — one jointed figure drawn in code, plus a large bust for conversations.
 *
 * A person is built from joint angles (hips, knees, shoulders, elbows, torso lean) so poses blend
 * and react at once. Poses: idle, walk, run, jump, carry, punch, duck, sit, talk, cheer, fall, plus
 * guard, throw and kick. Clothes, skin tones, hair, build, height and age vary by seed and decade.
 *
 * `drawPerson` draws in world units: `x`/`y` are the feet, `scale` is roughly the body height in
 * pixels. `drawBust` draws a large head and shoulders with eyes, brows and mouth.
 */
import type { DecadeId } from './palette';
import { decadeOf, mixColor, shadeColor } from './palette';

export type OutfitName =
  | 'casual'
  | 'suit'
  | 'coat'
  | 'dress'
  | 'overalls'
  | 'uniform'
  | 'sport'
  | 'apron'
  | 'doctor'
  | 'glam'
  | 'rocker'
  | 'hoodie';

export type HairStyle = 'short' | 'long' | 'bun' | 'bald' | 'curly' | 'afro' | 'ponytail' | 'mohawk' | 'cap' | 'hat';

export type PoseName = 'idle' | 'walk' | 'run' | 'jump' | 'carry' | 'punch' | 'duck' | 'sit' | 'talk' | 'cheer' | 'fall' | 'guard' | 'throw' | 'kick';

export const POSE_NAMES: readonly PoseName[] = ['idle', 'walk', 'run', 'jump', 'carry', 'punch', 'duck', 'sit', 'talk', 'cheer', 'fall', 'guard', 'throw', 'kick'];

export const OUTFIT_NAMES: readonly OutfitName[] = [
  'casual',
  'suit',
  'coat',
  'dress',
  'overalls',
  'uniform',
  'sport',
  'apron',
  'doctor',
  'glam',
  'rocker',
  'hoodie',
];

export const HAIR_STYLES: readonly HairStyle[] = ['short', 'long', 'bun', 'bald', 'curly', 'afro', 'ponytail', 'mohawk', 'cap', 'hat'];

export interface SkinTone {
  readonly id: string;
  readonly skin: string;
  readonly shade: string;
}

export const SKIN_TONES: readonly SkinTone[] = [
  { id: 'porcelain', skin: '#f3d6bd', shade: '#d8b393' },
  { id: 'fair', skin: '#e8c19b', shade: '#c99d77' },
  { id: 'olive', skin: '#d4a373', shade: '#b28254' },
  { id: 'tan', skin: '#b57c50', shade: '#925f38' },
  { id: 'brown', skin: '#8a5634', shade: '#6b3f22' },
  { id: 'deep', skin: '#5c3620', shade: '#422514' },
];

export const HAIR_COLOURS: readonly string[] = ['#17120f', '#2b1c12', '#4a2f1b', '#6b4423', '#a5773b', '#c9a35e', '#8a8a8a', '#d8d4cc'];

export interface PersonLook {
  readonly tone: string;
  readonly skin: string;
  readonly skinShade: string;
  readonly hairStyle: HairStyle;
  readonly hairColor: string;
  readonly eyeColor: string;
  readonly build: number;
  readonly height: number;
  /** 0 = young adult, 1 = old. Drives grey hair, posture and face lines. */
  readonly age: number;
  readonly outfit: OutfitName;
  readonly top: string;
  readonly bottom: string;
  readonly shoes: string;
  readonly accent: string;
  readonly facialHair: boolean;
  readonly glasses: boolean;
}

export interface JointAngles {
  /** Torso tilt forward in radians (positive leans towards the facing direction). */
  readonly lean: number;
  /** 0 standing … 1 hips dropped low. */
  readonly crouch: number;
  /** Small vertical offset in body heights (negative is up). */
  readonly bob: number;
  /** Whole-body rotation for falls, in radians. */
  readonly tilt: number;
  readonly headTilt: number;
  /** [shoulder angle, elbow bend], measured from straight down, positive swings forward. */
  readonly armBack: readonly [number, number];
  readonly armFront: readonly [number, number];
  /** [hip angle, knee bend], measured from straight down, knee bends backwards. */
  readonly legBack: readonly [number, number];
  readonly legFront: readonly [number, number];
  readonly mouthOpen: number;
}

/* ------------------------------------------------------------------ looks */

export interface LookOptions {
  readonly year?: number;
  readonly age?: number;
  readonly outfit?: OutfitName;
  readonly skinIndex?: number;
  readonly build?: number;
  readonly hairStyle?: HairStyle;
  readonly seed?: number;
}

interface ClothSet {
  readonly tops: readonly string[];
  readonly bottoms: readonly string[];
  readonly accents: readonly string[];
  readonly shoes: readonly string[];
  readonly outfits: readonly OutfitName[];
}

const CLOTHES: Readonly<Record<DecadeId, ClothSet>> = {
  '1950s': {
    tops: ['#6b5a41', '#8c3c2c', '#3e5a52', '#d8c9a5', '#39465c', '#7a3f55'],
    bottoms: ['#40382c', '#2f3440', '#5a4a35', '#3d3d3d'],
    accents: ['#a3462f', '#d9a441', '#3f5a6a'],
    shoes: ['#2a2118', '#3b2b1d', '#1d1a16'],
    outfits: ['suit', 'coat', 'dress', 'uniform', 'casual', 'apron', 'overalls'],
  },
  '1960s': {
    tops: ['#e2a13c', '#3f8f86', '#c74a3a', '#f0e2c0', '#6a4b8a', '#2f5a7a'],
    bottoms: ['#39463f', '#4a3c2d', '#2f3f5a', '#5a4a6a'],
    accents: ['#d4572f', '#e8b13c', '#2f8f86'],
    shoes: ['#241d16', '#4a3a2a', '#e8e2d2'],
    outfits: ['suit', 'dress', 'coat', 'casual', 'sport', 'uniform', 'glam'],
  },
  '1970s': {
    tops: ['#b5622a', '#7b8a3a', '#d9b04a', '#8a3a2a', '#4a5c6a', '#c9883a'],
    bottoms: ['#5a3c22', '#3b3b22', '#2f3a4a', '#6a4a3a'],
    accents: ['#e58a2b', '#9bb04b', '#f2d06a'],
    shoes: ['#3a2a1a', '#5c3d22', '#1f1a14'],
    outfits: ['casual', 'coat', 'dress', 'suit', 'rocker', 'overalls', 'sport'],
  },
  '1980s': {
    tops: ['#e04f9b', '#3fd0d4', '#f5c542', '#7a4fff', '#eaeaf2', '#2f3f6a'],
    bottoms: ['#25243a', '#3a2f52', '#1f3240', '#404858'],
    accents: ['#ff4fa3', '#3fd0d4', '#f5c542'],
    shoes: ['#16141f', '#e8e8f0', '#3a2a4a'],
    outfits: ['casual', 'suit', 'glam', 'rocker', 'sport', 'uniform', 'coat'],
  },
  '1990s': {
    tops: ['#3d6b7a', '#8a3b3b', '#5b6b3a', '#c9c2a8', '#2f3f55', '#6b6b72'],
    bottoms: ['#33424a', '#3f3a33', '#24364a', '#454a50'],
    accents: ['#22a6a6', '#c9b458', '#d96a5a'],
    shoes: ['#22201c', '#3a3a3a', '#d8d2c2'],
    outfits: ['casual', 'hoodie', 'coat', 'suit', 'sport', 'overalls', 'uniform'],
  },
  '2000s': {
    tops: ['#d84f7a', '#46a7c9', '#8a8f96', '#e6d9c2', '#4c6a3a', '#333a44'],
    bottoms: ['#3f4a55', '#5c5346', '#2c3a4a', '#4a4640'],
    accents: ['#d84f7a', '#46a7c9', '#f0c86a'],
    shoes: ['#1e1e20', '#e2e2e2', '#4a3a30'],
    outfits: ['casual', 'hoodie', 'suit', 'sport', 'coat', 'uniform', 'glam'],
  },
  '2010s': {
    tops: ['#2f8fd1', '#e8e8e8', '#3c4a5a', '#e07a5f', '#58a05a', '#2a2f36'],
    bottoms: ['#3a4652', '#2e3842', '#4f4338', '#252b32'],
    accents: ['#2f8fd1', '#f08a3c', '#3ee0a8'],
    shoes: ['#17191c', '#e8e8e8', '#5a4636'],
    outfits: ['casual', 'hoodie', 'suit', 'sport', 'coat', 'doctor', 'uniform'],
  },
  '2020s': {
    tops: ['#3ee0a8', '#ff6b9d', '#3a465a', '#e8e6e0', '#c9a24a', '#242c36'],
    bottoms: ['#2b3440', '#1f2833', '#3c3a33', '#20262e'],
    accents: ['#3ee0a8', '#ff6b9d', '#6aa9ff'],
    shoes: ['#101318', '#e8e8e8', '#2d2f33'],
    outfits: ['casual', 'hoodie', 'sport', 'suit', 'coat', 'doctor', 'uniform', 'rocker'],
  },
};

/** Clothing colours and outfit choices that fit a decade. */
export function clothesFor(year: number): ClothSet {
  return CLOTHES[decadeOf(year)];
}

function hashNumber(value: number | string): number {
  const text = String(value);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function pickFrom<T>(items: readonly T[], roll: number): T {
  return items[Math.floor(roll * items.length) % items.length] as T;
}

/**
 * Build a deterministic look from a seed and optional era, age and outfit. Same arguments always
 * give the same person — useful for keeping a named rival or a regular customer recognisable.
 */
export function defaultLook(seed = 1, options: LookOptions = {}): PersonLook {
  let state = hashNumber(options.seed ?? seed);
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const year = options.year ?? 1960;
  const age = Math.max(0, Math.min(1, options.age ?? 0.35));
  const clothes = clothesFor(year);
  const toneIndex = options.skinIndex !== undefined ? Math.max(0, Math.min(SKIN_TONES.length - 1, Math.floor(options.skinIndex))) : Math.floor(next() * SKIN_TONES.length);
  const tone = SKIN_TONES[toneIndex] ?? SKIN_TONES[1]!;
  const build = options.build ?? 0.88 + next() * 0.26;
  const height = 0.94 + next() * 0.12;

  let hairStyle: HairStyle;
  if (options.hairStyle) hairStyle = options.hairStyle;
  else {
    const roll = next();
    if (age > 0.72) hairStyle = roll < 0.45 ? 'short' : roll < 0.65 ? 'bald' : roll < 0.82 ? 'bun' : roll < 0.92 ? 'curly' : 'hat';
    else {
      const pool: HairStyle[] = year < 1970 ? ['short', 'short', 'long', 'bun', 'curly', 'ponytail', 'cap', 'hat', 'bald'] : ['short', 'long', 'curly', 'afro', 'ponytail', 'bun', 'mohawk', 'cap', 'hat', 'short'];
      hairStyle = pickFrom(pool, roll);
    }
  }

  let hairColor = pickFrom(HAIR_COLOURS.slice(0, 6), next());
  if (age > 0.55) {
    const grey = Math.min(1, (age - 0.55) * 2.2);
    hairColor = mixColor(hairColor, next() < 0.5 ? '#c9c4ba' : '#e2ded4', grey * (0.55 + next() * 0.4));
  }
  if (hairStyle === 'bald') hairColor = mixColor(hairColor, '#b9b3a8', 0.35);

  const outfit = options.outfit ?? pickFrom(clothes.outfits, next());
  const top = pickFrom(clothes.tops, next());
  const bottom = pickFrom(clothes.bottoms, next());
  const accent = pickFrom(clothes.accents, next());
  const shoes = pickFrom(clothes.shoes, next());
  const eyeRoll = next();
  const eyeColor = eyeRoll < 0.45 ? '#3b2c1e' : eyeRoll < 0.75 ? '#4b6a80' : eyeRoll < 0.92 ? '#4a5a3a' : '#5a6a70';

  return {
    tone: tone.id,
    skin: tone.skin,
    skinShade: tone.shade,
    hairStyle,
    hairColor,
    eyeColor,
    build,
    height,
    age,
    outfit,
    top,
    bottom,
    shoes,
    accent,
    facialHair: next() < (outfit === 'suit' || outfit === 'coat' ? 0.28 : 0.18) && age > 0.25 && hairStyle !== 'long' && hairStyle !== 'bun' && hairStyle !== 'ponytail',
    glasses: next() < (age > 0.5 ? 0.34 : 0.14),
  };
}

/** A look for a named role in a year (e.g. a referee, a guard, a barmaid). */
export function lookFor(year: number, seed: number | string, options: LookOptions = {}): PersonLook {
  return defaultLook(typeof seed === 'number' ? seed : hashNumber(seed), { year, ...options });
}

/* ------------------------------------------------------------------ poses */

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function neutralAngles(): JointAngles {
  return {
    lean: 0.02,
    crouch: 0,
    bob: 0,
    tilt: 0,
    headTilt: 0,
    armBack: [0.06, 0.24] as const,
    armFront: [0.1, 0.28] as const,
    legBack: [-0.03, 0.04] as const,
    legFront: [0.03, 0.04] as const,
    mouthOpen: 0,
  };
}

/** Evaluate the joint angles for a pose at a walk-cycle phase (0..1) and clock time (seconds). */
export function poseAngles(pose: PoseName, phase = 0, time = 0): JointAngles {
  const p = phase - Math.floor(phase);
  const cycle = Math.PI * 2 * p;
  const s = Math.sin(cycle);
  const c = Math.cos(cycle);
  const base = neutralAngles();

  switch (pose) {
    case 'idle': {
      const breath = Math.sin(time * 1.8) * 0.006;
      return {
        ...base,
        bob: breath,
        headTilt: Math.sin(time * 0.7) * 0.03,
        armBack: [0.06 + breath * 1.5, 0.26] as const,
        armFront: [0.11 + breath * 1.5, 0.3] as const,
      };
    }
    case 'walk':
      return {
        ...base,
        lean: 0.06,
        bob: -0.008 + Math.abs(c) * 0.014,
        headTilt: -0.02,
        legFront: [0.52 * s + 0.05, 0.14 + 0.62 * Math.max(0, -c)] as const,
        legBack: [-0.52 * s + 0.05, 0.14 + 0.62 * Math.max(0, c)] as const,
        armFront: [-0.42 * s, 0.34] as const,
        armBack: [0.42 * s, 0.34] as const,
      };
    case 'run':
      return {
        ...base,
        lean: 0.24,
        bob: -0.02 + Math.abs(c) * 0.03,
        headTilt: -0.12,
        legFront: [0.92 * s, 0.55 + 0.85 * Math.max(0, c)] as const,
        legBack: [-0.92 * s, 0.55 + 0.85 * Math.max(0, -c)] as const,
        armFront: [-0.85 * s, 1.45] as const,
        armBack: [0.85 * s, 1.45] as const,
      };
    case 'jump':
      return {
        ...base,
        lean: 0.06,
        bob: -0.06,
        headTilt: -0.08,
        legFront: [0.82, 1.25] as const,
        legBack: [0.5, 1.4] as const,
        armFront: [2.5, 0.22] as const,
        armBack: [2.25, 0.38] as const,
      };
    case 'carry':
      return {
        ...base,
        lean: 0.07,
        bob: Math.sin(time * 2.2) * 0.005,
        armFront: [1.24, 0.5] as const,
        armBack: [1.12, 0.62] as const,
        legFront: [0.06, 0.05] as const,
        legBack: [-0.06, 0.05] as const,
      };
    case 'punch':
      return {
        ...base,
        lean: 0.15,
        bob: -0.008,
        headTilt: 0.04,
        armFront: [1.56, 0.04] as const,
        armBack: [0.92, 1.95] as const,
        legFront: [0.3, 0.2] as const,
        legBack: [-0.3, 0.3] as const,
      };
    case 'guard':
      return {
        ...base,
        lean: -0.03,
        crouch: 0.12,
        armFront: [1.15, 1.95] as const,
        armBack: [0.95, 2.0] as const,
        legFront: [0.22, 0.22] as const,
        legBack: [-0.24, 0.3] as const,
      };
    case 'duck':
      return {
        ...base,
        lean: 0.36,
        crouch: 0.55,
        headTilt: 0.16,
        armFront: [1.18, 1.9] as const,
        armBack: [1.02, 1.96] as const,
        legFront: [0.88, 1.5] as const,
        legBack: [0.5, 1.45] as const,
      };
    case 'sit':
      return {
        ...base,
        lean: 0.05,
        crouch: 0.62,
        headTilt: 0.02 + Math.sin(time * 1.3) * 0.03,
        armFront: [0.55, 0.9] as const,
        armBack: [0.5, 0.95] as const,
        legFront: [1.5, 1.45] as const,
        legBack: [1.4, 1.4] as const,
      };
    case 'talk': {
      const wave = Math.sin(time * 3.1);
      return {
        ...base,
        lean: 0.03,
        bob: Math.sin(time * 1.9) * 0.005,
        headTilt: Math.sin(time * 2.3) * 0.06,
        armFront: [0.72 + wave * 0.26, 1.15 + Math.sin(time * 3.1 + 0.6) * 0.2] as const,
        armBack: [0.08, 0.26] as const,
        mouthOpen: 0.35 + 0.35 * Math.max(0, Math.sin(time * 8)),
      };
    }
    case 'cheer': {
      const bounce = Math.abs(Math.sin(time * 6));
      return {
        ...base,
        lean: -0.04,
        bob: -0.015 - bounce * 0.03,
        headTilt: -0.1,
        armFront: [2.65 + Math.sin(time * 6) * 0.12, 0.14] as const,
        armBack: [2.42 - Math.sin(time * 6) * 0.12, 0.2] as const,
        legFront: [0.12, 0.06] as const,
        legBack: [-0.14, 0.06] as const,
        mouthOpen: 0.6,
      };
    }
    case 'fall':
      return {
        ...base,
        lean: -0.12,
        crouch: 0.3,
        tilt: -1.32,
        headTilt: 0.2,
        armFront: [1.95, 0.5] as const,
        armBack: [2.25, 0.3] as const,
        legFront: [0.58, 0.7] as const,
        legBack: [0.2, 0.38] as const,
        mouthOpen: 0.5,
      };
    case 'throw':
      return {
        ...base,
        lean: -0.1,
        headTilt: -0.05,
        armFront: [2.25, 0.3] as const,
        armBack: [1.05, 1.2] as const,
        legFront: [0.34, 0.16] as const,
        legBack: [-0.36, 0.24] as const,
      };
    case 'kick':
      return {
        ...base,
        lean: -0.16,
        headTilt: 0.04,
        armFront: [0.7, 0.95] as const,
        armBack: [-0.55, 0.6] as const,
        legFront: [1.3, 0.1] as const,
        legBack: [-0.16, 0.16] as const,
      };
  }
  return base;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPair(a: readonly [number, number], b: readonly [number, number], t: number): readonly [number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)] as const;
}

/** Blend two poses. t=0 gives a, t=1 gives b. */
export function blendAngles(a: JointAngles, b: JointAngles, t: number): JointAngles {
  const k = clamp01(t);
  if (k <= 0) return a;
  if (k >= 1) return b;
  return {
    lean: lerp(a.lean, b.lean, k),
    crouch: lerp(a.crouch, b.crouch, k),
    bob: lerp(a.bob, b.bob, k),
    tilt: lerp(a.tilt, b.tilt, k),
    headTilt: lerp(a.headTilt, b.headTilt, k),
    armBack: lerpPair(a.armBack, b.armBack, k),
    armFront: lerpPair(a.armFront, b.armFront, k),
    legBack: lerpPair(a.legBack, b.legBack, k),
    legFront: lerpPair(a.legFront, b.legFront, k),
    mouthOpen: lerp(a.mouthOpen, b.mouthOpen, k),
  };
}

/* ------------------------------------------------------------------ drawing helpers */

type Ctx = CanvasRenderingContext2D;

function circle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.0001, r), 0, Math.PI * 2);
}

function roundedRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function limb(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, width: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function rot(px: number, py: number, ang: number): [number, number] {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [px * c - py * s, px * s + py * c];
}

function effectiveHair(look: PersonLook): string {
  if (look.age > 0.55) return mixColor(look.hairColor, '#d8d4cc', Math.min(0.85, (look.age - 0.55) * 1.3));
  return look.hairColor;
}

interface HairGeometry {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

function drawHairBehind(ctx: Ctx, g: HairGeometry, look: PersonLook, hair: string): void {
  const { cx, cy, r } = g;
  ctx.fillStyle = hair;
  switch (look.hairStyle) {
    case 'long':
      roundedRect(ctx, cx - r * 0.98, cy - r * 0.35, r * 1.55, r * 2.15, r * 0.5);
      ctx.fill();
      break;
    case 'ponytail':
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.7, cy - r * 0.55);
      ctx.quadraticCurveTo(cx - r * 2.1, cy - r * 0.25, cx - r * 1.55, cy + r * 1.05);
      ctx.quadraticCurveTo(cx - r * 0.95, cy + r * 0.7, cx - r * 0.62, cy + r * 0.1);
      ctx.closePath();
      ctx.fill();
      break;
    case 'bun':
      circle(ctx, cx - r * 0.78, cy - r * 0.62, r * 0.52);
      ctx.fill();
      break;
    case 'afro':
      circle(ctx, cx - r * 0.1, cy - r * 0.26, r * 1.42);
      ctx.fill();
      break;
    case 'curly':
      circle(ctx, cx - r * 0.72, cy - r * 0.55, r * 0.5);
      ctx.fill();
      circle(ctx, cx - r * 0.25, cy - r * 0.95, r * 0.52);
      ctx.fill();
      circle(ctx, cx + r * 0.3, cy - r * 0.9, r * 0.45);
      ctx.fill();
      break;
    case 'mohawk':
      break;
    default:
      break;
  }
}

function drawHairFront(ctx: Ctx, g: HairGeometry, look: PersonLook, hair: string, accent: string): void {
  const { cx, cy, r } = g;
  const style = look.hairStyle;
  if (style === 'cap') {
    ctx.fillStyle = shadeColor(accent, 0.9);
    circle(ctx, cx, cy - r * 0.28, r * 1.02);
    ctx.fill();
    ctx.save();
    ctx.strokeStyle = shadeColor(accent, 0.72);
    ctx.lineWidth = r * 0.22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.3, cy - r * 0.42);
    ctx.lineTo(cx + r * 1.38, cy - r * 0.28);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (style === 'hat') {
    ctx.fillStyle = shadeColor(hair, 0.78);
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.72, r * 1.62, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    roundedRect(ctx, cx - r * 0.82, cy - r * 1.42, r * 1.64, r * 0.78, r * 0.24);
    ctx.fill();
    ctx.fillStyle = accent;
    roundedRect(ctx, cx - r * 0.82, cy - r * 0.95, r * 1.64, r * 0.18, r * 0.06);
    ctx.fill();
    return;
  }

  // Clipped to the head so the hairline always sits on the skull.
  ctx.save();
  circle(ctx, cx, cy, r * 1.0);
  ctx.clip();
  ctx.fillStyle = hair;
  switch (style) {
    case 'short':
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.12, cy - r * 0.52, r * 1.08, r * 0.66, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'long':
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.12, cy - r * 0.55, r * 1.08, r * 0.64, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.78, cy + r * 0.2, r * 0.36, r * 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'bun':
    case 'ponytail':
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.1, cy - r * 0.56, r * 1.04, r * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'curly':
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.1, cy - r * 0.56, r * 1.05, r * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, cx + r * 0.55, cy - r * 0.52, r * 0.34);
      ctx.fill();
      break;
    case 'afro':
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.05, cy - r * 0.58, r * 1.02, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'mohawk':
      roundedRect(ctx, cx - r * 0.2, cy - r * 1.15, r * 0.5, r * 0.8, r * 0.18);
      ctx.fill();
      break;
    case 'bald':
      circle(ctx, cx - r * 0.82, cy - r * 0.02, r * 0.24);
      ctx.fill();
      circle(ctx, cx + r * 0.25, cy - r * 0.9, r * 0.16);
      ctx.fill();
      break;
  }
  ctx.restore();
}

function drawFace(ctx: Ctx, g: HairGeometry, look: PersonLook, headAngle: number, mouthOpen: number): void {
  const { cx, cy, r } = g;
  const ink = '#1b1510';
  // eye
  circle(ctx, cx + r * 0.42, cy - r * 0.06, r * 0.085);
  ctx.fillStyle = ink;
  ctx.fill();
  // brow
  ctx.strokeStyle = shadeColor(effectiveHair(look), 0.8);
  ctx.lineWidth = r * 0.09;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.24, cy - r * 0.28);
  ctx.lineTo(cx + r * 0.56, cy - r * 0.25);
  ctx.stroke();
  // nose
  ctx.strokeStyle = look.skinShade;
  ctx.lineWidth = r * 0.08;
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.86, cy + r * 0.02);
  ctx.quadraticCurveTo(cx + r * 1.04, cy + r * 0.14, cx + r * 0.84, cy + r * 0.2);
  ctx.stroke();
  // mouth
  if (mouthOpen > 0.25) {
    ctx.fillStyle = '#3a1c18';
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.62, cy + r * 0.45, r * 0.15, r * 0.12 + r * 0.08 * mouthOpen, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#5a2f25';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.46, cy + r * 0.46);
  ctx.quadraticCurveTo(cx + r * 0.62, cy + r * 0.52 + mouthOpen * r * 0.05, cx + r * 0.78, cy + r * 0.44);
  ctx.stroke();
  // age lines
  if (look.age > 0.58) {
    ctx.strokeStyle = shadeColor(look.skin, 0.72);
    ctx.lineWidth = r * 0.05;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.2, cy - r * 0.52);
    ctx.quadraticCurveTo(cx + r * 0.45, cy - r * 0.58, cx + r * 0.68, cy - r * 0.5);
    ctx.stroke();
  }
  // ear
  ctx.fillStyle = look.skin;
  circle(ctx, cx - r * 0.82 + Math.sin(headAngle) * 0, cy + r * 0.08, r * 0.19);
  ctx.fill();
  ctx.fillStyle = look.skinShade;
  circle(ctx, cx - r * 0.82, cy + r * 0.08, r * 0.09);
  ctx.fill();
  // glasses (side view: one lens)
  if (look.glasses) {
    ctx.strokeStyle = '#2a2622';
    ctx.lineWidth = r * 0.075;
    circle(ctx, cx + r * 0.42, cy - r * 0.05, r * 0.26);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.16, cy - r * 0.09);
    ctx.lineTo(cx - r * 0.68, cy - r * 0.12);
    ctx.stroke();
  }
  // facial hair
  if (look.facialHair) {
    ctx.save();
    circle(ctx, cx, cy, r);
    ctx.clip();
    ctx.fillStyle = effectiveHair(look);
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.16, cy + r * 0.72, r * 0.72, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = effectiveHair(look);
    roundedRect(ctx, cx + r * 0.38, cy + r * 0.33, r * 0.42, r * 0.13, r * 0.06);
    ctx.fill();
  }
}

/* ------------------------------------------------------------------ person drawing */

export interface PersonOptions {
  readonly x: number;
  readonly y: number;
  /** Body height in pixels (before the look's own height factor); default 120. */
  readonly scale?: number;
  readonly facing?: 1 | -1;
  readonly pose?: PoseName;
  /** Walk/run cycle 0..1. */
  readonly phase?: number;
  /** Clock time in seconds (idle breathing, talking gestures, cheering). */
  readonly time?: number;
  readonly look?: PersonLook;
  /** Draw with an explicit skeleton instead of a pose (used by Figure for blending). */
  readonly angles?: JointAngles;
  readonly alpha?: number;
  readonly shadow?: boolean;
  /** Colour of a box carried in front of the chest (pose 'carry'). */
  readonly carryColor?: string;
  /** Seed/year shorthand when `look` is not supplied. */
  readonly lookSeed?: number;
  readonly year?: number;
  readonly age?: number;
}

export function drawPerson(ctx: Ctx, options: PersonOptions): void {
  const look = options.look ?? defaultLook(options.lookSeed ?? 1, { year: options.year ?? 1960, age: options.age ?? 0.35 });
  const pose = options.pose ?? 'idle';
  const phase = options.phase ?? 0;
  const time = options.time ?? 0;
  const a = options.angles ?? poseAngles(pose, phase, time);
  const S = Math.max(12, options.scale ?? 120) * look.height;
  const facing = options.facing ?? 1;
  const alpha = options.alpha ?? 1;
  const hair = effectiveHair(look);
  const bw = look.build;
  const top = look.top;
  const bottom = look.bottom;
  const outfit = look.outfit;
  const hasSkirt = outfit === 'dress';
  const hasLongCoat = outfit === 'coat' || outfit === 'doctor';
  const shortSleeves = outfit === 'sport';

  ctx.save();
  if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);
  ctx.translate(options.x, options.y);

  // Ground shadow
  if (options.shadow !== false) {
    ctx.save();
    ctx.globalAlpha = 0.2 * Math.max(0, alpha);
    ctx.fillStyle = '#080706';
    const spread = 1 + Math.abs(Math.sin(a.tilt)) * 0.85;
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.27 * S * spread, 0.058 * S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.scale(facing * S, S);
  if (Math.abs(a.tilt) > 0.002) {
    ctx.translate(0, -0.16);
    ctx.rotate(a.tilt);
    ctx.translate(0, 0.16);
  }

  const hipY = -0.47 + 0.16 * a.crouch + a.bob;
  const hipX = 0;

  /* --- legs --- */
  const drawLeg = (side: 'back' | 'front', angles: readonly [number, number]): { x: number; y: number } => {
    const thigh = angles[0];
    const bend = angles[1];
    const hx = hipX + (side === 'front' ? 0.035 : -0.035) * bw;
    const kneeX = hx + Math.sin(thigh) * 0.235;
    const kneeY = hipY + Math.cos(thigh) * 0.235;
    const shinA = thigh - bend;
    const ankleX = kneeX + Math.sin(shinA) * 0.235;
    const ankleY = kneeY + Math.cos(shinA) * 0.235;
    const legColor = side === 'back' ? shadeColor(bottom, 0.82) : bottom;
    limb(ctx, hx, hipY, kneeX, kneeY, 0.086 * bw, legColor);
    limb(ctx, kneeX, kneeY, ankleX, ankleY, 0.07 * bw, legColor);
    // shoe
    const shoeColor = side === 'back' ? shadeColor(look.shoes, 0.82) : look.shoes;
    limb(ctx, ankleX - 0.008, ankleY + 0.012, ankleX + 0.088, ankleY + 0.022, 0.06, shoeColor);
    return { x: ankleX, y: ankleY };
  };

  /* --- arms --- */
  const drawArm = (side: 'back' | 'front', angles: readonly [number, number]): { x: number; y: number } => {
    const shoulderA = angles[0];
    const bend = angles[1];
    const localX = side === 'front' ? 0.078 : -0.08;
    const [rx, ry] = rot(localX * bw, -0.258, a.lean);
    const sx = hipX + rx;
    const sy = hipY + ry;
    const elbowX = sx + Math.sin(shoulderA) * 0.155;
    const elbowY = sy + Math.cos(shoulderA) * 0.155;
    const foreA = shoulderA + bend;
    const handX = elbowX + Math.sin(foreA) * 0.155;
    const handY = elbowY + Math.cos(foreA) * 0.155;
    const skin = side === 'back' ? shadeColor(look.skin, 0.88) : look.skin;
    const sleeve = side === 'back' ? shadeColor(top, 0.84) : top;
    // skin under-layer
    limb(ctx, sx, sy, elbowX, elbowY, 0.058 * bw, skin);
    limb(ctx, elbowX, elbowY, handX, handY, 0.052 * bw, skin);
    // sleeve
    if (shortSleeves) {
      limb(ctx, sx, sy, sx + (elbowX - sx) * 0.68, sy + (elbowY - sy) * 0.68, 0.074 * bw, sleeve);
    } else {
      limb(ctx, sx, sy, elbowX, elbowY, 0.074 * bw, sleeve);
      limb(ctx, elbowX, elbowY, handX, handY, 0.064 * bw, sleeve);
    }
    // shoulder cap
    ctx.fillStyle = sleeve;
    circle(ctx, sx, sy, 0.044 * bw);
    ctx.fill();
    // hand
    ctx.fillStyle = skin;
    circle(ctx, handX, handY, 0.037);
    ctx.fill();
    return { x: handX, y: handY };
  };

  drawArm('back', a.armBack);
  drawLeg('back', a.legBack);

  if (hasSkirt) {
    // dress skirt flares from the hips over the tops of the legs (front leg still shows below)
    ctx.fillStyle = top;
    ctx.beginPath();
    ctx.moveTo(hipX - 0.085 * bw, hipY - 0.06);
    ctx.quadraticCurveTo(hipX - 0.16 * bw, hipY + 0.12, hipX - 0.165 * bw, hipY + 0.24);
    ctx.quadraticCurveTo(hipX, hipY + 0.3, hipX + 0.18 * bw, hipY + 0.22);
    ctx.quadraticCurveTo(hipX + 0.15 * bw, hipY + 0.1, hipX + 0.085 * bw, hipY - 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = shadeColor(top, 0.68);
    ctx.lineWidth = 0.012;
    ctx.stroke();
  }

  drawLeg('front', a.legFront);

  if (hasLongCoat) {
    // coat tails cover the hips and upper thighs
    ctx.fillStyle = shadeColor(top, 0.92);
    ctx.beginPath();
    ctx.moveTo(hipX - 0.092 * bw, hipY - 0.08);
    ctx.quadraticCurveTo(hipX - 0.14 * bw, hipY + 0.1, hipX - 0.13 * bw, hipY + 0.23);
    ctx.quadraticCurveTo(hipX, hipY + 0.26, hipX + 0.135 * bw, hipY + 0.22);
    ctx.quadraticCurveTo(hipX + 0.13 * bw, hipY + 0.08, hipX + 0.095 * bw, hipY - 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = shadeColor(top, 0.65);
    ctx.lineWidth = 0.012;
    ctx.stroke();
  }

  /* --- torso --- */
  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(a.lean);
  const hipHalf = 0.088 * bw;
  const shoulderHalf = 0.12 * bw;
  ctx.beginPath();
  ctx.moveTo(-hipHalf, 0.025);
  ctx.quadraticCurveTo(-shoulderHalf * 0.94, -0.15, -shoulderHalf, -0.29);
  ctx.quadraticCurveTo(0, -0.338, shoulderHalf, -0.29);
  ctx.quadraticCurveTo(shoulderHalf * 0.94, -0.15, hipHalf, 0.025);
  ctx.quadraticCurveTo(0, 0.06, -hipHalf, 0.025);
  ctx.closePath();
  ctx.fillStyle = top;
  ctx.fill();
  ctx.strokeStyle = shadeColor(top, 0.62);
  ctx.lineWidth = 0.013;
  ctx.stroke();

  // Outfit details (all in torso-local coordinates)
  const detail = (color: string, width = 0.016): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
  };
  switch (outfit) {
    case 'suit':
      ctx.fillStyle = '#f2ecdc';
      ctx.beginPath();
      ctx.moveTo(-0.045, -0.295);
      ctx.lineTo(0.05, -0.295);
      ctx.lineTo(0.008, -0.15);
      ctx.closePath();
      ctx.fill();
      detail(look.accent, 0.024);
      ctx.beginPath();
      ctx.moveTo(0.004, -0.275);
      ctx.lineTo(0.008, -0.16);
      ctx.stroke();
      detail(shadeColor(top, 0.55), 0.014);
      ctx.beginPath();
      ctx.moveTo(-0.045, -0.295);
      ctx.lineTo(-0.006, -0.16);
      ctx.moveTo(0.05, -0.295);
      ctx.lineTo(0.02, -0.16);
      ctx.stroke();
      ctx.fillStyle = shadeColor(top, 0.5);
      circle(ctx, 0.004, -0.1, 0.012);
      ctx.fill();
      circle(ctx, 0.004, -0.03, 0.012);
      ctx.fill();
      break;
    case 'coat':
    case 'doctor':
      detail(shadeColor(top, 0.58), 0.014);
      ctx.beginPath();
      ctx.moveTo(0.0, -0.28);
      ctx.lineTo(0.0, 0.22);
      ctx.stroke();
      ctx.fillStyle = outfit === 'doctor' ? '#4a5a66' : look.accent;
      circle(ctx, -0.045, -0.16, 0.013);
      ctx.fill();
      circle(ctx, -0.045, -0.08, 0.013);
      ctx.fill();
      circle(ctx, -0.045, 0.0, 0.013);
      ctx.fill();
      if (outfit === 'doctor') {
        detail('#33424c', 0.018);
        ctx.beginPath();
        ctx.moveTo(0.08, -0.3);
        ctx.quadraticCurveTo(0.12, -0.16, 0.04, -0.13);
        ctx.stroke();
      } else {
        // wide lapels
        ctx.fillStyle = shadeColor(top, 0.8);
        ctx.beginPath();
        ctx.moveTo(-0.085, -0.28);
        ctx.lineTo(-0.015, -0.13);
        ctx.lineTo(-0.07, -0.1);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0.09, -0.28);
        ctx.lineTo(0.025, -0.13);
        ctx.lineTo(0.08, -0.1);
        ctx.closePath();
        ctx.fill();
      }
      break;
    case 'dress':
      detail(shadeColor(top, 0.6), 0.013);
      ctx.beginPath();
      ctx.moveTo(-0.055, -0.28);
      ctx.quadraticCurveTo(0, -0.235, 0.005, -0.2);
      ctx.stroke();
      detail(look.accent, 0.02);
      ctx.beginPath();
      ctx.moveTo(-hipHalf, -0.01);
      ctx.lineTo(hipHalf, -0.01);
      ctx.stroke();
      break;
    case 'overalls':
      ctx.fillStyle = bottom;
      roundedRect(ctx, -0.058, -0.23, 0.116, 0.2, 0.02);
      ctx.fill();
      detail(bottom, 0.03);
      ctx.beginPath();
      ctx.moveTo(-0.055, -0.22);
      ctx.lineTo(-0.075, -0.3);
      ctx.moveTo(0.055, -0.22);
      ctx.lineTo(0.075, -0.3);
      ctx.stroke();
      ctx.fillStyle = look.accent;
      circle(ctx, -0.038, -0.2, 0.012);
      ctx.fill();
      circle(ctx, 0.038, -0.2, 0.012);
      ctx.fill();
      break;
    case 'uniform':
      ctx.fillStyle = look.accent;
      roundedRect(ctx, -shoulderHalf - 0.012, -0.305, 0.06, 0.028, 0.012);
      ctx.fill();
      roundedRect(ctx, shoulderHalf - 0.048, -0.305, 0.06, 0.028, 0.012);
      ctx.fill();
      detail(shadeColor(top, 0.55), 0.013);
      ctx.beginPath();
      ctx.moveTo(0.0, -0.3);
      ctx.lineTo(0.0, 0.03);
      ctx.stroke();
      ctx.fillStyle = look.accent;
      for (const y of [-0.24, -0.16, -0.08, 0.0]) {
        circle(ctx, 0.0, y, 0.012);
        ctx.fill();
      }
      break;
    case 'sport':
      detail(look.accent, 0.036);
      ctx.beginPath();
      ctx.moveTo(-shoulderHalf, -0.19);
      ctx.lineTo(shoulderHalf, -0.23);
      ctx.stroke();
      detail(shadeColor(top, 0.6), 0.012);
      ctx.beginPath();
      ctx.moveTo(0, -0.31);
      ctx.lineTo(0, -0.16);
      ctx.stroke();
      break;
    case 'apron':
      ctx.fillStyle = '#efe9d8';
      roundedRect(ctx, -0.06, -0.21, 0.12, 0.25, 0.02);
      ctx.fill();
      ctx.strokeStyle = shadeColor('#efe9d8', 0.75);
      ctx.lineWidth = 0.012;
      ctx.stroke();
      detail('#efe9d8', 0.02);
      ctx.beginPath();
      ctx.moveTo(-0.06, -0.12);
      ctx.lineTo(-hipHalf - 0.01, -0.05);
      ctx.moveTo(0.06, -0.12);
      ctx.lineTo(hipHalf + 0.01, -0.05);
      ctx.stroke();
      break;
    case 'glam':
      detail(look.accent, 0.02);
      ctx.beginPath();
      ctx.moveTo(-0.06, -0.29);
      ctx.quadraticCurveTo(0, -0.22, 0.065, -0.29);
      ctx.stroke();
      ctx.fillStyle = look.accent;
      circle(ctx, 0.012, -0.235, 0.016);
      ctx.fill();
      break;
    case 'rocker':
      detail('#2a2622', 0.022);
      ctx.beginPath();
      ctx.moveTo(0.0, -0.3);
      ctx.lineTo(0.0, 0.03);
      ctx.stroke();
      ctx.fillStyle = '#2a2622';
      ctx.beginPath();
      ctx.moveTo(-0.07, -0.3);
      ctx.lineTo(0.0, -0.24);
      ctx.lineTo(0.075, -0.3);
      ctx.lineTo(0.075, -0.26);
      ctx.lineTo(0.0, -0.2);
      ctx.lineTo(-0.07, -0.26);
      ctx.closePath();
      ctx.fill();
      break;
    case 'hoodie':
      detail(shadeColor(top, 0.6), 0.013);
      ctx.beginPath();
      ctx.moveTo(-0.05, 0.0);
      ctx.lineTo(0.05, 0.0);
      ctx.moveTo(-0.045, -0.265);
      ctx.lineTo(-0.02, -0.34);
      ctx.moveTo(0.045, -0.265);
      ctx.lineTo(0.02, -0.34);
      ctx.stroke();
      break;
    default:
      detail(shadeColor(top, 0.58), 0.014);
      ctx.beginPath();
      ctx.moveTo(-0.045, -0.295);
      ctx.quadraticCurveTo(0, -0.245, 0.05, -0.295);
      ctx.stroke();
      break;
  }
  ctx.restore();

  /* --- neck and head --- */
  const neckX = hipX + Math.sin(a.lean) * 0.3;
  const neckY = hipY - Math.cos(a.lean) * 0.3;
  const headAng = a.lean + a.headTilt;
  const headR = 0.094;
  const headX = neckX + Math.sin(headAng) * 0.118 + 0.014;
  const headY = neckY - Math.cos(headAng) * 0.118;

  limb(ctx, neckX - 0.006, neckY + 0.015, headX - 0.01, headY + 0.055, 0.058, look.skinShade);
  limb(ctx, neckX - 0.004, neckY + 0.005, headX - 0.004, headY + 0.04, 0.05, look.skin);

  const hairGeo: HairGeometry = { cx: headX, cy: headY, r: headR };
  if (outfit === 'hoodie') {
    ctx.fillStyle = shadeColor(top, 0.82);
    ctx.beginPath();
    ctx.ellipse(headX - headR * 0.65, headY + headR * 0.2, headR * 0.75, headR * 0.95, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  drawHairBehind(ctx, hairGeo, look, hair);

  // head silhouette
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.arc(headX, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = look.skinShade;
  ctx.lineWidth = 0.012;
  ctx.stroke();

  drawHairFront(ctx, hairGeo, look, hair, look.accent ?? look.top);
  drawFace(ctx, hairGeo, look, headAng, a.mouthOpen);

  /* --- front arm and carried box --- */
  const frontHand = drawArm('front', a.armFront);

  if (pose === 'carry' || options.carryColor) {
    const boxColor = options.carryColor ?? look.accent;
    const bx = hipX + 0.145;
    const by = hipY - 0.27 + Math.sin(time * 4.4) * 0.004;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(a.lean * 0.4 + Math.sin(time * 2.2) * 0.02);
    roundedRect(ctx, -0.085, -0.075, 0.17, 0.15, 0.016);
    ctx.fillStyle = boxColor;
    ctx.fill();
    ctx.strokeStyle = shadeColor(boxColor, 0.6);
    ctx.lineWidth = 0.013;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -0.075);
    ctx.lineTo(0, 0.075);
    ctx.strokeStyle = shadeColor(boxColor, 0.78);
    ctx.lineWidth = 0.022;
    ctx.stroke();
    ctx.fillStyle = look.skin;
    circle(ctx, -0.085, 0.035, 0.03);
    ctx.fill();
    ctx.restore();
  } else if (pose === 'punch' && frontHand.x > 0) {
    // a small speed flick behind the fist
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 0.013;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(frontHand.x - 0.11, frontHand.y - 0.015);
    ctx.lineTo(frontHand.x - 0.02, frontHand.y);
    ctx.moveTo(frontHand.x - 0.1, frontHand.y + 0.03);
    ctx.lineTo(frontHand.x - 0.025, frontHand.y + 0.03);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

/* ------------------------------------------------------------------ animated figure */

export interface FigureOptions extends PersonOptions {
  /** Blend time constant in seconds for pose changes; default 0.045 (about 90 ms to settle). */
  readonly blendSec?: number;
}

/** A stateful person: holds the current pose, blends limb angles and draws itself. */
export class Figure {
  x: number;
  y: number;
  scale: number;
  facing: 1 | -1;
  look: PersonLook;
  pose: PoseName;
  phase: number;
  time: number;
  alpha: number;
  shadow: boolean;
  carryColor: string | undefined;
  blendSec: number;

  private angles: JointAngles;

  constructor(options: FigureOptions) {
    this.x = options.x;
    this.y = options.y;
    this.scale = options.scale ?? 120;
    this.facing = options.facing ?? 1;
    this.look = options.look ?? defaultLook(options.lookSeed ?? 1, { year: options.year ?? 1960, age: options.age ?? 0.35 });
    this.pose = options.pose ?? 'idle';
    this.phase = options.phase ?? 0;
    this.time = options.time ?? 0;
    this.alpha = options.alpha ?? 1;
    this.shadow = options.shadow !== false;
    this.carryColor = options.carryColor;
    this.blendSec = options.blendSec ?? 0.045;
    this.angles = options.angles ?? poseAngles(this.pose, this.phase, this.time);
  }

  /** Change pose; limbs blend to the new pose over roughly 90 ms. */
  setPose(pose: PoseName): void {
    if (this.pose !== pose) this.pose = pose;
  }

  setLook(look: PersonLook): void {
    this.look = look;
  }

  get currentAngles(): JointAngles {
    return this.angles;
  }

  /** Advance time and blend the limbs towards the current pose's angles. */
  update(dtSec: number): void {
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(dtSec) ? dtSec : 0));
    this.time += dt;
    const target = poseAngles(this.pose, this.phase, this.time);
    const k = this.blendSec > 0 ? 1 - Math.exp(-dt / this.blendSec) : 1;
    this.angles = blendAngles(this.angles, target, k);
  }

  draw(ctx: Ctx): void {
    drawPerson(ctx, {
      x: this.x,
      y: this.y,
      scale: this.scale,
      facing: this.facing,
      look: this.look,
      pose: this.pose,
      phase: this.phase,
      time: this.time,
      alpha: this.alpha,
      shadow: this.shadow,
      carryColor: this.carryColor,
      angles: this.angles,
    });
  }
}

/* ------------------------------------------------------------------ bust */

export type BustExpression = 'neutral' | 'happy' | 'angry' | 'worried' | 'sad' | 'surprised' | 'thinking' | 'smug' | 'tired' | 'afraid' | 'stern';

export const BUST_EXPRESSIONS: readonly BustExpression[] = [
  'neutral',
  'happy',
  'angry',
  'worried',
  'sad',
  'surprised',
  'thinking',
  'smug',
  'tired',
  'afraid',
  'stern',
];

export interface BustOptions {
  readonly x: number;
  readonly y: number;
  /** Head radius in pixels (the whole bust is roughly 4.4 radii wide and 4 radii tall). */
  readonly radius: number;
  readonly look?: PersonLook;
  readonly expression?: BustExpression;
  /** 0 open … 1 closed. */
  readonly blink?: number;
  /** Gaze offset -1..1 on each axis. */
  readonly lookAt?: { readonly x: number; readonly y: number };
  /** 0 closed … 1 open (speaking). */
  readonly mouthOpen?: number;
  /** 0..1 amount of sweat on the brow/temple. */
  readonly sweat?: number;
  readonly facing?: 1 | -1;
  readonly alpha?: number;
  /** Small head roll in radians (e.g. a sigh or a flinch). */
  readonly tilt?: number;
  /** Seed/year shorthand when no look is supplied. */
  readonly lookSeed?: number;
  readonly year?: number;
  readonly age?: number;
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));
}

/**
 * Draw a large conversational bust: shoulders in period clothes, a big expressive head, eyes
 * that follow `lookAt`, brows and a mouth that change with `expression` and `mouthOpen`.
 */
export function drawBust(ctx: Ctx, options: BustOptions): void {
  const r = Math.max(12, options.radius);
  const look = options.look ?? defaultLook(options.lookSeed ?? 1, { year: options.year ?? 1960, age: options.age ?? 0.4 });
  const expression = options.expression ?? 'neutral';
  const blink = clamp01(options.blink ?? 0);
  const lookX = clampUnit(options.lookAt?.x ?? 0);
  const lookY = clampUnit(options.lookAt?.y ?? 0);
  const mouthOpen = clamp01(options.mouthOpen ?? 0);
  const sweat = clamp01(options.sweat ?? 0);
  const tilt = Math.max(-0.4, Math.min(0.4, Number.isFinite(options.tilt) ? options.tilt ?? 0 : 0));
  const alpha = options.alpha ?? 1;
  const hair = effectiveHair(look);
  const top = look.top;
  const bw = look.build;
  const outfit = look.outfit;

  ctx.save();
  if (alpha < 1) ctx.globalAlpha = Math.max(0, alpha);
  ctx.translate(options.x, options.y);
  if (options.facing === -1) ctx.scale(-1, 1);

  /* shoulders and clothes (below the head, centred on the neck) */
  const shoulderW = r * 2.25 * (0.9 + 0.1 * bw);
  ctx.save();
  ctx.translate(0, r * 0.95);
  ctx.beginPath();
  ctx.moveTo(-shoulderW, r * 1.85);
  ctx.quadraticCurveTo(-shoulderW * 0.96, r * 0.7, -r * 0.72, r * 0.5);
  ctx.lineTo(-r * 0.36, r * 0.38);
  ctx.lineTo(r * 0.36, r * 0.38);
  ctx.lineTo(r * 0.72, r * 0.5);
  ctx.quadraticCurveTo(shoulderW * 0.96, r * 0.7, shoulderW, r * 1.85);
  ctx.closePath();
  ctx.fillStyle = top;
  ctx.fill();
  ctx.strokeStyle = shadeColor(top, 0.6);
  ctx.lineWidth = Math.max(1.5, r * 0.035);
  ctx.stroke();

  // collars / necklines
  ctx.fillStyle = shadeColor(top, 0.82);
  switch (outfit) {
    case 'suit': {
      ctx.fillStyle = '#f2ecdc';
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, r * 0.42);
      ctx.lineTo(r * 0.42, r * 0.42);
      ctx.lineTo(0, r * 1.15);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = look.accent;
      ctx.lineWidth = r * 0.14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, r * 0.5);
      ctx.lineTo(0, r * 1.05);
      ctx.stroke();
      ctx.strokeStyle = shadeColor(top, 0.55);
      ctx.lineWidth = r * 0.07;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, r * 0.42);
      ctx.lineTo(-r * 0.12, r * 1.05);
      ctx.moveTo(r * 0.5, r * 0.42);
      ctx.lineTo(r * 0.12, r * 1.05);
      ctx.stroke();
      break;
    }
    case 'coat':
    case 'doctor': {
      ctx.fillStyle = '#f2ecdc';
      ctx.beginPath();
      ctx.moveTo(-r * 0.4, r * 0.42);
      ctx.lineTo(r * 0.4, r * 0.42);
      ctx.lineTo(r * 0.25, r * 0.95);
      ctx.lineTo(-r * 0.25, r * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = shadeColor(top, 0.58);
      ctx.lineWidth = r * 0.06;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.45);
      ctx.lineTo(0, r * 1.8);
      ctx.stroke();
      if (outfit === 'doctor') {
        ctx.strokeStyle = '#33424c';
        ctx.lineWidth = r * 0.07;
        ctx.beginPath();
        ctx.moveTo(-r * 0.55, r * 0.45);
        ctx.quadraticCurveTo(-r * 0.8, r * 1.2, -r * 0.28, r * 1.25);
        ctx.stroke();
      }
      break;
    }
    case 'dress': {
      ctx.fillStyle = look.skin;
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, r * 0.48);
      ctx.quadraticCurveTo(0, r * 1.08, r * 0.62, r * 0.48);
      ctx.quadraticCurveTo(0, r * 0.72, -r * 0.62, r * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = look.accent;
      ctx.lineWidth = r * 0.07;
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, r * 0.52);
      ctx.quadraticCurveTo(0, r * 1.15, r * 0.75, r * 0.52);
      ctx.stroke();
      break;
    }
    case 'apron':
    case 'overalls': {
      ctx.fillStyle = outfit === 'apron' ? '#efe9d8' : look.bottom;
      roundedRect(ctx, -r * 0.38, r * 0.55, r * 0.76, r * 1.3, r * 0.08);
      ctx.fill();
      ctx.strokeStyle = outfit === 'apron' ? '#efe9d8' : look.bottom;
      ctx.lineWidth = r * 0.14;
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, r * 0.65);
      ctx.lineTo(-r * 0.7, r * 0.45);
      ctx.moveTo(r * 0.34, r * 0.65);
      ctx.lineTo(r * 0.7, r * 0.45);
      ctx.stroke();
      break;
    }
    case 'hoodie': {
      ctx.fillStyle = shadeColor(top, 0.8);
      ctx.beginPath();
      ctx.ellipse(-r * 0.55, r * 0.55, r * 0.55, r * 0.32, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(r * 0.55, r * 0.55, r * 0.55, r * 0.32, 0.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'uniform': {
      ctx.fillStyle = look.accent;
      roundedRect(ctx, -shoulderW * 0.94, r * 0.52, r * 0.52, r * 0.2, r * 0.08);
      ctx.fill();
      roundedRect(ctx, shoulderW * 0.94 - r * 0.52, r * 0.52, r * 0.52, r * 0.2, r * 0.08);
      ctx.fill();
      ctx.strokeStyle = shadeColor(top, 0.55);
      ctx.lineWidth = r * 0.055;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.5);
      ctx.lineTo(0, r * 1.8);
      ctx.stroke();
      ctx.fillStyle = look.accent;
      for (const y of [0.85, 1.15, 1.45]) {
        circle(ctx, 0, r * y, r * 0.055);
        ctx.fill();
      }
      break;
    }
    case 'sport':
    case 'glam':
    case 'rocker':
    case 'casual':
    default: {
      ctx.fillStyle = shadeColor(top, 0.86);
      ctx.beginPath();
      ctx.ellipse(0, r * 0.55, r * 0.52, r * 0.22, 0, 0, Math.PI);
      ctx.fill();
      if (outfit === 'sport' || outfit === 'glam' || outfit === 'rocker') {
        ctx.strokeStyle = look.accent;
        ctx.lineWidth = r * 0.09;
        ctx.beginPath();
        ctx.moveTo(-r * 0.52, r * 0.98);
        ctx.lineTo(r * 0.52, r * 0.98);
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();

  /* head group (tilted as one) */
  ctx.save();
  ctx.rotate(tilt);
  const cx = 0;
  const cy = -r * 0.32;
  const hr = r;

  // neck
  ctx.fillStyle = look.skinShade;
  roundedRect(ctx, -r * 0.42, r * 0.72, r * 0.84, r * 0.75, r * 0.2);
  ctx.fill();
  ctx.fillStyle = mixColor(look.skin, look.skinShade, 0.35);
  roundedRect(ctx, -r * 0.38, r * 0.7, r * 0.76, r * 0.4, r * 0.16);
  ctx.fill();

  drawHairBehind(ctx, { cx, cy, r: hr }, look, hair);

  // ears
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.ellipse(-hr * 0.92, cy + hr * 0.05, hr * 0.2, hr * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(hr * 0.92, cy + hr * 0.05, hr * 0.2, hr * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = look.skinShade;
  ctx.beginPath();
  ctx.ellipse(-hr * 0.94, cy + hr * 0.06, hr * 0.08, hr * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(hr * 0.94, cy + hr * 0.06, hr * 0.08, hr * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  // head
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.ellipse(cx, cy, hr * 0.9, hr * 1.06, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = look.skinShade;
  ctx.lineWidth = Math.max(1, r * 0.02);
  ctx.stroke();

  // subtle cheek/jaw shade
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, hr * 0.9, hr * 1.06, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = shadeColor(look.skin, 0.93);
  ctx.beginPath();
  ctx.ellipse(cx, cy + hr * 1.16, hr * 0.9, hr * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawHairFront(ctx, { cx, cy, r: hr }, look, hair, look.accent ?? look.top);

  // sideburn for some styles
  if (look.hairStyle === 'short' || look.hairStyle === 'curly' || look.hairStyle === 'long') {
    ctx.fillStyle = hair;
    roundedRect(ctx, -hr * 0.9, cy - hr * 0.35, hr * 0.18, hr * 0.55, hr * 0.07);
    ctx.fill();
    roundedRect(ctx, hr * 0.72, cy - hr * 0.35, hr * 0.18, hr * 0.55, hr * 0.07);
    ctx.fill();
  }

  /* brows */
  const browInk = shadeColor(hair, 0.86);
  let browInner = 0;
  let browOuter = 0;
  let raise = 0;
  let oneRaised = false;
  switch (expression) {
    case 'happy':
      browInner = -hr * 0.03;
      browOuter = hr * 0.02;
      break;
    case 'angry':
      browInner = hr * 0.11;
      browOuter = -hr * 0.08;
      break;
    case 'worried':
    case 'sad':
    case 'afraid':
      browInner = -hr * 0.09;
      browOuter = hr * 0.05;
      if (expression === 'afraid') raise = -hr * 0.05;
      break;
    case 'surprised':
      raise = -hr * 0.1;
      break;
    case 'thinking':
      oneRaised = true;
      break;
    case 'smug':
      oneRaised = true;
      break;
    case 'tired':
      browInner = hr * 0.02;
      browOuter = hr * 0.06;
      break;
    case 'stern':
      browInner = hr * 0.09;
      browOuter = -hr * 0.03;
      break;
    default:
      break;
  }
  const drawBrow = (side: -1 | 1, innerDy: number, outerDy: number, extraRaise: number): void => {
    const innerX = side * hr * 0.17;
    const outerX = side * hr * 0.57;
    const y = cy - hr * 0.34 + extraRaise;
    ctx.strokeStyle = browInk;
    ctx.lineWidth = hr * 0.095;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(innerX, y + innerDy);
    ctx.quadraticCurveTo(side * hr * 0.37, y + (innerDy + outerDy) * 0.5 - hr * 0.03, outerX, y + outerDy);
    ctx.stroke();
  };
  drawBrow(-1, oneRaised ? -hr * 0.1 : browInner, oneRaised ? -hr * 0.06 : browOuter, raise);
  drawBrow(1, browInner, browOuter, raise);
  if (oneRaised) drawBrow(1, 0, 0, raise);

  /* eyes */
  const eyeX = hr * 0.36;
  const eyeY = cy - hr * 0.05;
  const eyeW = hr * 0.3;
  const open = Math.max(0.08, 1 - blink);
  const eyeH = hr * 0.2 * open;
  const irisDx = lookX * hr * 0.075;
  const irisDy = lookY * hr * 0.05;

  for (const side of [-1, 1] as const) {
    const ex = side * eyeX;
    // white
    ctx.fillStyle = '#f7f2e8';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeW, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();
    // iris + pupil (clipped to the eye)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, eyeW, eyeH, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = look.eyeColor;
    circle(ctx, ex + irisDx, eyeY + irisDy, hr * 0.095);
    ctx.fill();
    ctx.fillStyle = '#120e0b';
    circle(ctx, ex + irisDx, eyeY + irisDy, hr * 0.048);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    circle(ctx, ex + irisDx - hr * 0.028, eyeY + irisDy - hr * 0.03, hr * 0.022);
    ctx.fill();
    ctx.restore();
    // lash line / lid
    ctx.strokeStyle = '#2a2018';
    ctx.lineWidth = hr * 0.045;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (blink > 0.6) {
      ctx.moveTo(ex - eyeW, eyeY);
      ctx.quadraticCurveTo(ex, eyeY + hr * 0.05, ex + eyeW, eyeY);
    } else {
      ctx.moveTo(ex - eyeW, eyeY - eyeH * 0.2);
      ctx.quadraticCurveTo(ex, eyeY - eyeH * 1.15, ex + eyeW, eyeY - eyeH * 0.2);
      if (expression === 'tired' || expression === 'smug') {
        ctx.moveTo(ex - eyeW, eyeY + eyeH * 0.4);
        ctx.lineTo(ex + eyeW, eyeY + eyeH * 0.4);
      }
    }
    ctx.stroke();
  }

  /* nose */
  ctx.strokeStyle = shadeColor(look.skin, 0.66);
  ctx.lineWidth = hr * 0.055;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(hr * 0.02, cy + hr * 0.02);
  ctx.quadraticCurveTo(hr * 0.14, cy + hr * 0.26, hr * 0.02, cy + hr * 0.34);
  ctx.quadraticCurveTo(-hr * 0.06, cy + hr * 0.37, -hr * 0.13, cy + hr * 0.3);
  ctx.stroke();

  /* mouth */
  const my = cy + hr * 0.62;
  const mouthInk = '#4a231d';
  const drawOpenMouth = (wide: number, tall: number, downturned = false): void => {
    ctx.fillStyle = '#341814';
    ctx.beginPath();
    ctx.ellipse(0, my + (downturned ? hr * 0.02 : 0), hr * wide, hr * (tall + 0.02), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2e9d8';
    roundedRect(ctx, -hr * wide * 0.7, my - hr * (tall + 0.02), hr * wide * 1.4, hr * 0.055, hr * 0.02);
    ctx.fill();
  };
  ctx.strokeStyle = mouthInk;
  ctx.lineWidth = hr * 0.07;
  ctx.lineCap = 'round';
  ctx.beginPath();
  switch (expression) {
    case 'happy':
      if (mouthOpen > 0.2) drawOpenMouth(0.26, 0.12 + 0.16 * mouthOpen);
      ctx.beginPath();
      ctx.moveTo(-hr * 0.28, my - hr * 0.02);
      ctx.quadraticCurveTo(0, my + hr * 0.2 + mouthOpen * hr * 0.12, hr * 0.28, my - hr * 0.02);
      ctx.stroke();
      break;
    case 'angry':
      if (mouthOpen > 0.2) drawOpenMouth(0.22, 0.1 + 0.14 * mouthOpen, true);
      ctx.beginPath();
      ctx.moveTo(-hr * 0.24, my + hr * 0.07);
      ctx.quadraticCurveTo(0, my - hr * 0.09, hr * 0.24, my + hr * 0.07);
      ctx.stroke();
      break;
    case 'worried':
      if (mouthOpen > 0.2) drawOpenMouth(0.14, 0.08 + 0.08 * mouthOpen, true);
      ctx.beginPath();
      ctx.moveTo(-hr * 0.2, my + hr * 0.02);
      ctx.quadraticCurveTo(-hr * 0.08, my - hr * 0.04, 0, my + hr * 0.03);
      ctx.quadraticCurveTo(hr * 0.08, my + hr * 0.09, hr * 0.2, my + hr * 0.02);
      ctx.stroke();
      break;
    case 'sad':
      if (mouthOpen > 0.2) drawOpenMouth(0.13, 0.07 + 0.06 * mouthOpen, true);
      ctx.beginPath();
      ctx.moveTo(-hr * 0.22, my + hr * 0.09);
      ctx.quadraticCurveTo(0, my - hr * 0.1, hr * 0.22, my + hr * 0.09);
      ctx.stroke();
      break;
    case 'surprised':
      if (mouthOpen > 0.05) drawOpenMouth(0.16, 0.13 + 0.08 * mouthOpen);
      else {
        circle(ctx, 0, my, hr * 0.13);
        ctx.fillStyle = '#341814';
        ctx.fill();
      }
      break;
    case 'afraid':
      if (mouthOpen > 0.05) drawOpenMouth(0.2, 0.1 + 0.1 * mouthOpen, true);
      ctx.beginPath();
      ctx.moveTo(-hr * 0.2, my + hr * 0.05);
      ctx.quadraticCurveTo(0, my - hr * 0.06, hr * 0.2, my + hr * 0.05);
      ctx.stroke();
      break;
    case 'thinking':
      ctx.moveTo(-hr * 0.02, my + hr * 0.02);
      ctx.quadraticCurveTo(hr * 0.12, my - hr * 0.02, hr * 0.24, my + hr * 0.04);
      ctx.stroke();
      if (mouthOpen > 0.2) drawOpenMouth(0.1, 0.05 + 0.05 * mouthOpen);
      break;
    case 'smug':
      ctx.moveTo(-hr * 0.24, my + hr * 0.05);
      ctx.quadraticCurveTo(hr * 0.02, my + hr * 0.1, hr * 0.26, my - hr * 0.08);
      ctx.stroke();
      break;
    case 'tired':
      ctx.moveTo(-hr * 0.2, my);
      ctx.lineTo(hr * 0.2, my + hr * 0.02);
      ctx.stroke();
      if (mouthOpen > 0.2) drawOpenMouth(0.12, 0.05 + 0.07 * mouthOpen);
      break;
    case 'stern':
      ctx.moveTo(-hr * 0.24, my + hr * 0.03);
      ctx.lineTo(hr * 0.24, my + hr * 0.01);
      ctx.stroke();
      if (mouthOpen > 0.2) drawOpenMouth(0.15, 0.06 + 0.07 * mouthOpen);
      break;
    case 'neutral':
    default:
      if (mouthOpen > 0.15) drawOpenMouth(0.17, 0.06 + 0.1 * mouthOpen);
      ctx.beginPath();
      ctx.moveTo(-hr * 0.2, my);
      ctx.quadraticCurveTo(0, my + hr * 0.05, hr * 0.2, my - hr * 0.01);
      ctx.stroke();
      break;
  }

  /* teeth moustache / facial hair */
  if (look.facialHair) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, hr * 0.9, hr * 1.06, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.ellipse(0, cy + hr * 0.92, hr * 0.72, hr * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // moustache
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.ellipse(0, my - hr * 0.13, hr * 0.3, hr * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /* age lines */
  if (look.age > 0.5) {
    ctx.strokeStyle = shadeColor(look.skin, 0.72);
    ctx.lineWidth = hr * 0.03;
    ctx.lineCap = 'round';
    const lines = look.age > 0.75 ? 3 : 1;
    for (let i = 0; i < lines; i++) {
      const ly = cy - hr * (0.62 + i * 0.1);
      ctx.beginPath();
      ctx.moveTo(-hr * 0.3, ly);
      ctx.quadraticCurveTo(0, ly - hr * 0.05, hr * 0.3, ly);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(hr * (0.36 + 0.3), eyeY - hr * 0.02);
    ctx.lineTo(hr * 0.78, eyeY - hr * 0.08);
    ctx.moveTo(hr * (0.36 + 0.3), eyeY + hr * 0.03);
    ctx.lineTo(hr * 0.78, eyeY + hr * 0.09);
    ctx.moveTo(-hr * 0.66, eyeY - hr * 0.02);
    ctx.lineTo(-hr * 0.78, eyeY - hr * 0.08);
    ctx.stroke();
    if (look.age > 0.68) {
      ctx.beginPath();
      ctx.moveTo(-hr * 0.16, cy + hr * 0.32);
      ctx.quadraticCurveTo(-hr * 0.3, cy + hr * 0.48, -hr * 0.26, my - hr * 0.04);
      ctx.moveTo(hr * 0.16, cy + hr * 0.32);
      ctx.quadraticCurveTo(hr * 0.3, cy + hr * 0.48, hr * 0.26, my - hr * 0.04);
      ctx.stroke();
    }
  }

  /* glasses */
  if (look.glasses) {
    ctx.strokeStyle = '#2a2622';
    ctx.lineWidth = hr * 0.055;
    for (const side of [-1, 1] as const) {
      circle(ctx, side * eyeX, eyeY, hr * 0.27);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-hr * 0.1, eyeY);
    ctx.lineTo(hr * 0.1, eyeY);
    ctx.moveTo(-eyeX - hr * 0.27, eyeY);
    ctx.lineTo(-hr * 0.88, eyeY + hr * 0.04);
    ctx.moveTo(eyeX + hr * 0.27, eyeY);
    ctx.lineTo(hr * 0.88, eyeY + hr * 0.04);
    ctx.stroke();
  }

  /* sweat */
  const drops = Math.round(sweat * 3);
  for (let i = 0; i < drops; i++) {
    const dx = (i % 2 === 0 ? 1 : -1) * hr * (0.62 + 0.08 * i);
    const dy = cy - hr * (0.52 + 0.12 * i);
    ctx.fillStyle = 'rgba(150, 210, 240, 0.85)';
    ctx.beginPath();
    ctx.ellipse(dx, dy, hr * 0.05, hr * 0.085, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    circle(ctx, dx - hr * 0.015, dy - hr * 0.02, hr * 0.018);
    ctx.fill();
  }

  ctx.restore();
  ctx.restore();
}
