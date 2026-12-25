/**
 * The Room — people, from the chest up. A face is built from about twenty measurements (jaw, nose, brow, lids, ears,
 * years), so no two are the same person, and it is moved by a dozen muscles, so it never sits still.
 * `r` is half the height of the head. Everything is drawn about the middle of the face.
 */
import type { RandomStream } from '../../engine/rng';
import { mixColor, shadeColor, withAlpha } from '../kit/palette';

type Ctx = CanvasRenderingContext2D;

export type Hair = 'parting' | 'slick' | 'crew' | 'horseshoe' | 'bald' | 'mop' | 'quiff' | 'curls' | 'afro' | 'setwave' | 'beehive' | 'bob' | 'long' | 'bun' | 'perm' | 'pixie';
export type Clothes = 'suit' | 'tweed' | 'uniform' | 'brass' | 'mac' | 'knit' | 'blouse' | 'twinset' | 'leather' | 'open' | 'robe' | 'prison';

export interface Person {
  readonly woman: boolean;
  readonly skin: string; readonly hairColor: string; readonly hair: Hair; readonly eye: string;
  /** Width of head, jaw and chin, against its height. */
  readonly wide: number; readonly jaw: number; readonly chin: number; readonly cheek: number;
  readonly nose: number; readonly noseWide: number; readonly hook: number;
  readonly brow: number; readonly browLow: number; readonly eyeSize: number; readonly eyeGap: number; readonly lid: number; readonly slant: number;
  readonly lips: number; readonly mouthWide: number; readonly ears: number;
  readonly age: number; readonly build: number; readonly neck: number;
  readonly moustache: '' | 'pencil' | 'brush' | 'walrus'; readonly beard: '' | 'full' | 'goatee' | 'stubble'; readonly glasses: '' | 'round' | 'heavy' | 'half' | 'wire' | 'cat';
  readonly lipstick: string; readonly mark: '' | 'mole' | 'scar' | 'freckles';
  readonly clothes: Clothes; readonly cloth: string; readonly shirt: string; readonly tie: string;
}

/** The muscles. All zero is a face waiting. */
export interface Mood {
  /** Inner and outer ends of the brows: + up, − down. */
  inner: number; outer: number; /** One brow only. */ cock: number;
  /** 1 open, 0 shut. */ open: number; squint: number; gazeX: number; gazeY: number;
  /** + smile, − frown. */ curve: number; mouth: number; skew: number; press: number;
  turn: number; nod: number; tilt: number; flush: number; sweat: number; jut: number;
}
export const calmMood = (): Mood => ({ inner: 0, outer: 0, cock: 0, open: 0.94, squint: 0, gazeX: 0, gazeY: 0, curve: 0, mouth: 0, skew: 0, press: 0, turn: 0, nod: 0, tilt: 0, flush: 0, sweat: 0, jut: 0 });
export const FEELINGS = {
  waiting: {}, warm: { curve: 0.6, outer: 0.15, inner: 0.2, squint: 0.35, tilt: 0.05 }, doubtful: { cock: 0.9, inner: -0.3, curve: -0.2, skew: 0.5, tilt: -0.07, open: 0.7 },
  hard: { inner: -0.9, outer: 0.15, curve: -0.45, squint: 0.55, press: 0.7, jut: 0.4, open: 0.72 }, delighted: { inner: 0.5, outer: 0.5, curve: 1, open: 0.95, squint: 0.2 },
  stopped: { inner: -0.15, outer: 0.35, open: 1, curve: -0.25, press: 0.5, nod: -0.1 }, shaken: { inner: 0.95, outer: -0.25, open: 1.05, curve: -0.6, sweat: 1, skew: 0.2, tilt: 0.06 },
  writing: { gazeY: 0.9, nod: 0.45, open: 0.5 }, smug: { curve: 0.45, skew: 0.8, cock: 0.5, open: 0.6, squint: 0.2, press: 0.3 }, bored: { open: 0.45, outer: -0.2, curve: -0.15, tilt: 0.12 },
  sorry: { inner: 0.8, outer: -0.3, curve: -0.3, open: 0.7, tilt: 0.1 }, startled: { inner: 0.8, outer: 0.8, open: 1.2, mouth: 0.6, curve: -0.2 }, grin: { curve: 0.95, mouth: 0.35, squint: 0.45, outer: 0.2 },
  snarl: { inner: -1, outer: 0.4, mouth: 0.75, curve: -0.8, squint: 0.6, flush: 0.9, skew: 0.3 }, wince: { inner: 0.6, outer: -0.4, open: 0.15, curve: -0.7, press: 0.6, flush: 0.5 }, derp: { inner: 0.7, outer: -0.2, cock: 0.8, open: 0.3, mouth: 0.7, skew: 0.9, curve: -0.3, tilt: 0.22 },
} satisfies Record<string, Partial<Mood>>;
export type Feeling = keyof typeof FEELINGS;

/** A face that eases from one feeling to the next, blinks, breathes and talks. */
export class Living {
  readonly m = calmMood();
  feeling: Feeling = 'waiting';
  extra: Partial<Mood> = {};
  talking = false;
  private t: number;
  private blinkIn: number;
  constructor(private readonly seed: number) { this.t = seed * 1.7; this.blinkIn = 900 + (seed * 733) % 2600; }
  step(dt: number): void {
    this.t += dt / 1000;
    const want = { ...calmMood(), ...FEELINGS[this.feeling], ...this.extra };
    want.gazeX += Math.sin(this.t * 0.9) * 0.08 + Math.sin(this.t * 2.3 + 1) * 0.05; want.tilt += Math.sin(this.t * 0.7) * 0.02; want.nod += Math.sin(this.t * 1.6) * 0.03; want.turn += Math.sin(this.t * 0.5) * 0.05;
    if (this.talking) { want.mouth = Math.max(want.mouth, 0.12 + 0.5 * Math.abs(Math.sin(this.t * 11) * Math.sin(this.t * 4.3 + 1))); want.nod += Math.sin(this.t * 5) * 0.07; want.outer += Math.sin(this.t * 3.1) * 0.15; }
    this.blinkIn -= dt;
    if (this.blinkIn < 130) want.open = 0;
    if (this.blinkIn < 0) this.blinkIn = 1500 + ((this.seed * 977 + this.t * 4001) % 2900);
    const m = this.m as unknown as Record<string, number>;
    for (const [k, v] of Object.entries(want)) { const rate = k === 'open' || k === 'mouth' ? 26 : 9; m[k]! += (v - m[k]!) * Math.min(1, (dt / 1000) * rate); }
  }
}

const SKINS = ['#f2d3b8', '#e6bd98', '#dba87c', '#c48a5c', '#9a623c', '#6f4328', '#553220'] as const;
const HAIRS = ['#1c1512', '#2e1f16', '#4a2f1d', '#6e4526', '#94602f', '#b98a4a', '#8f3f1e'] as const;
const EYES = ['#4a3220', '#5a7a94', '#5d7048', '#3a2a1c', '#7c8a90'] as const;

export interface Casting { readonly year: number; readonly woman?: number; readonly age?: readonly [number, number]; readonly clothes?: readonly Clothes[]; /** Odds of somebody who is not white, which the year decides for a police station and nobody decides for a street. */ readonly mixed?: number }
const between = (rng: RandomStream, a: number, b: number): number => a + rng.next() * (b - a);

/** Somebody new. `unlike` keeps two people in one scene from sharing a head of hair or a build. */
export function castPerson(rng: RandomStream, c: Casting, unlike: readonly Person[] = []): Person {
  const y = c.year; const woman = rng.next() < (c.woman ?? 0.5);
  const age = between(rng, ...(c.age ?? [0.25, 0.8]));
  const menHair: Hair[] = y < 1962 ? ['parting', 'slick', 'crew', 'horseshoe', 'bald'] : y < 1983 ? ['mop', 'parting', 'curls', 'horseshoe', 'quiff', 'bald'] : ['crew', 'parting', 'bald', 'quiff', 'curls', 'horseshoe'];
  const womenHair: Hair[] = y < 1960 ? ['setwave', 'bun', 'bob'] : y < 1975 ? ['beehive', 'bob', 'long', 'bun'] : y < 1994 ? ['perm', 'bob', 'long', 'pixie'] : ['bob', 'long', 'bun', 'pixie'];
  const taken = new Set(unlike.map((p) => p.hair));
  const free = (woman ? womenHair : menHair).filter((h) => !taken.has(h) && (h !== 'bald' && h !== 'horseshoe' ? true : age > 0.4));
  const dark = rng.next() < (c.mixed ?? 0.35);
  const skin = dark ? SKINS[rng.int(3, 6)]! : SKINS[rng.int(0, 2)]!;
  let hair = free.length ? rng.pick(free) : woman ? 'bob' : 'crew';
  if (dark && rng.next() < 0.45) hair = y > 1966 && y < 1985 ? 'afro' : woman ? 'curls' : 'crew';
  const base = dark ? HAIRS[rng.int(0, 1)]! : HAIRS[rng.int(0, 6)]!;
  const grey = Math.max(0, Math.min(0.95, (age - 0.45) * 2 + between(rng, -0.15, 0.15)));
  const wardrobe = (c.clothes ?? (['suit', 'knit', 'open', 'mac'] as const)).filter((k) => woman || (k !== 'twinset' && k !== 'blouse'));
  const clothes = rng.pick(wardrobe.length ? wardrobe : (['suit'] as const));
  const builds = unlike.map((p) => p.build); let build = between(rng, 0.84, 1.3);
  if (builds.some((b) => Math.abs(b - build) < 0.12)) build = build > 1.05 ? 0.86 : 1.28;
  const heavy = (build - 0.84) / 0.46;
  const cloth = clothes === 'uniform' ? '#1f2a40' : clothes === 'brass' ? '#5b5a3a' : clothes === 'robe' ? '#1c1a20' : clothes === 'leather' ? '#2b211c' : clothes === 'mac' ? rng.pick(['#a58f66', '#7d745f', '#55585c']) : clothes === 'tweed' ? rng.pick(['#6b5a3e', '#5a5a45', '#74553a'])
    : clothes === 'suit' ? rng.pick(y < 1965 ? ['#3b3d42', '#4a4238', '#2f3644'] : y < 1980 ? ['#6a4a2e', '#4f5a48', '#7a6a4a', '#3a4658'] : ['#23262e', '#3a4150', '#4c4f55']) : clothes === 'prison' ? '#5d7fa6' : woman ? rng.pick(['#8a3f52', '#3f6a6a', '#c9a24a', '#59508a', '#7a8a5a']) : rng.pick(['#5a6b4a', '#7a3b30', '#3b5570', '#8a7a5a']);
  return {
    woman, skin, hair, age, build, clothes, cloth, eye: dark ? EYES[rng.pick([0, 3])]! : rng.pick(EYES), hairColor: mixColor(base, '#c9c6be', grey),
    wide: between(rng, 0.7, 0.8) + heavy * 0.07, jaw: between(rng, woman ? 0.6 : 0.68, woman ? 0.78 : 0.92) + heavy * 0.1, chin: between(rng, woman ? 0.17 : 0.22, woman ? 0.27 : 0.42), cheek: between(rng, 0.92, 1.05),
    nose: between(rng, 0.85, 1.25) + age * 0.08, noseWide: between(rng, dark ? 0.95 : 0.75, dark ? 1.35 : 1.15), hook: between(rng, -0.6, 1), brow: between(rng, woman ? 0.45 : 0.8, woman ? 0.8 : 1.6), browLow: between(rng, -0.03, 0.05),
    eyeSize: between(rng, 0.86, 1.16), eyeGap: between(rng, 0.94, 1.08), lid: between(rng, 0, 0.2) + age * 0.1, slant: between(rng, -0.05, 0.07), lips: between(rng, 0.6, 1.1) + (woman ? 0.25 : 0) + (dark ? 0.25 : 0), mouthWide: between(rng, 0.85, 1.18), ears: between(rng, 0.85, 1.3), neck: between(rng, 0.8, 0.95) + heavy * 0.25,
    moustache: woman || rng.next() > (y < 1960 ? 0.4 : y < 1990 ? 0.35 : 0.1) ? '' : y < 1960 ? rng.pick(['pencil', 'brush'] as const) : rng.pick(['brush', 'walrus'] as const),
    beard: woman || clothes === 'uniform' || y < 1962 || rng.next() > (y > 2008 ? 0.5 : 0.25) ? '' : rng.pick(['full', 'goatee', 'stubble'] as const),
    glasses: rng.next() < 0.22 + age * 0.35 ? (y < 1958 ? rng.pick(['round', 'half'] as const) : y < 1985 ? (woman && y < 1970 ? 'cat' : 'heavy') : y < 2008 ? 'wire' : rng.pick(['heavy', 'wire'] as const)) : '',
    lipstick: woman && rng.next() < 0.7 ? rng.pick(y < 1965 ? ['#a8262f', '#b83244'] : ['#b0525c', '#a03a50', '#c06a6a']) : '', mark: rng.pick(['', '', 'mole', 'scar', 'freckles'] as const),
    shirt: y > 1966 && y < 1980 && clothes === 'suit' ? rng.pick(['#e6c98a', '#d9a08a', '#b9cde0']) : rng.pick(['#f1ece0', '#dfe6ec', '#efe3d0']), tie: rng.pick(['#7a2430', '#27406a', '#5a5a2a', '#3a2a4a', '#8a5a24']),
  };
}

/** Absolute coordinates, so that a small movement is a small movement at any size. */
class Brush {
  constructor(readonly c: Ctx, readonly r: number) {}
  begin(): this { this.c.beginPath(); return this; }
  m(x: number, y: number): this { this.c.moveTo(x * this.r, y * this.r); return this; }
  l(x: number, y: number): this { this.c.lineTo(x * this.r, y * this.r); return this; }
  q(a: number, b: number, x: number, y: number): this { const r = this.r; this.c.quadraticCurveTo(a * r, b * r, x * r, y * r); return this; }
  b(a: number, b: number, d: number, e: number, x: number, y: number): this { const r = this.r; this.c.bezierCurveTo(a * r, b * r, d * r, e * r, x * r, y * r); return this; }
  o(x: number, y: number, rx: number, ry = rx, rot = 0): this { const r = this.r; this.c.ellipse(x * r, y * r, Math.max(0.001, rx * r), Math.max(0.001, ry * r), rot, 0, Math.PI * 2); return this; }
  fill(color: string): this { this.c.fillStyle = color; this.c.fill(); return this; }
  ink(color: string, w: number): this { this.c.strokeStyle = color; this.c.lineWidth = Math.max(0.8, w * this.r); this.c.stroke(); return this; }
  close(): this { this.c.closePath(); return this; }
}

/** The same person, sitting back out of the light. */
export function inShade(p: Person, k = 0.84): Person { const d = (c: string): string => (c ? shadeColor(c, k) : c); return { ...p, skin: d(p.skin), hairColor: d(p.hairColor), eye: d(p.eye), cloth: d(p.cloth), shirt: d(p.shirt), tie: d(p.tie), lipstick: d(p.lipstick) }; }
/** Two people whose hands are both in the picture should not have the same hands. */
export function otherSkin(p: Person, from: Person): Person { return p.skin === from.skin ? { ...p, skin: SKINS[(SKINS.indexOf(p.skin as (typeof SKINS)[number]) + 3) % SKINS.length]! } : p; }

/** Half the width of the shoulders, in heads. */
export const shoulders = (p: Person): number => 1.62 + (p.build - 0.84) * 1.25 + (p.woman ? -0.18 : 0);

/** Chest, collar and neck. Drawn first; the head goes on top. */
export function drawChest(ctx: Ctx, p: Person, x: number, y: number, r: number, m: Mood, depth = 4): void {
  const b = new Brush(ctx, r); const s = shoulders(p); const cloth = p.cloth; const dark = shadeColor(cloth, 0.62); const light = mixColor(cloth, '#ffffff', 0.12);
  const lift = Math.sin(m.nod) * 0.02;
  ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // Neck behind the collar.
  b.begin().m(-0.4 * p.neck, 0.5).l(-0.46 * p.neck, 1.4).l(0.46 * p.neck, 1.4).l(0.4 * p.neck, 0.5).close().fill(shadeColor(p.skin, 0.8));
  b.begin().m(0.4 * p.neck, 0.5).q(0.1, 1.05, -0.4 * p.neck, 0.95).l(-0.4 * p.neck, 0.78).l(0.4 * p.neck, 0.7).close().fill(withAlpha(shadeColor(p.skin, 0.5), 0.55));
  // Shoulders.
  const body = (): Brush => b.begin().m(-s, depth).b(-s * 1.04, 2.2, -s * 1.0, 1.55 + lift, -s * 0.55, 1.36 + lift).l(-0.38, 1.13).l(0.38, 1.13).l(s * 0.55, 1.36 + lift).b(s * 1.0, 1.55 + lift, s * 1.04, 2.2, s, depth).close();
  body().fill(cloth).ink(shadeColor(cloth, 0.45), 0.025);
  ctx.save(); body(); ctx.clip();
  b.begin().m(0.55, 1.1).q(s * 0.7, 2.2, s * 0.35, depth).l(s * 1.2, depth).l(s * 1.2, 1).close().fill(withAlpha('#000000', 0.2));
  b.begin().m(-s * 0.72, 1.9).q(-s * 0.66, 2.8, -s * 0.74, depth).ink(dark, 0.03); b.begin().m(s * 0.72, 1.9).q(s * 0.66, 2.8, s * 0.74, depth).ink(dark, 0.03);
  if (p.clothes === 'tweed') for (let i = -8; i < 9; i++) b.begin().m(i * 0.25, 1).l(i * 0.25 + 0.8, depth).ink(withAlpha(light, 0.35), 0.015);
  if (p.clothes === 'knit') for (let i = 0; i < 9; i++) b.begin().m(-s, 1.6 + i * 0.28).q(0, 1.9 + i * 0.28, s, 1.6 + i * 0.28).ink(withAlpha(dark, 0.35), 0.02);
  ctx.restore();
  const formal = p.clothes === 'suit' || p.clothes === 'tweed' || p.clothes === 'mac' || p.clothes === 'uniform' || p.clothes === 'brass';
  if (formal) {
    if (!p.woman || p.clothes === 'uniform' || p.clothes === 'brass') {
      b.begin().m(-0.4, 1.08).l(0.4, 1.08).l(0.16, 2.5).l(-0.16, 2.5).close().fill(p.shirt);
      b.begin().m(-0.1, 1.2).l(0.1, 1.2).l(0.075, 1.36).l(0.17, 2.3).l(0, 2.55).l(-0.17, 2.3).l(-0.075, 1.36).close().fill(p.tie).ink(shadeColor(p.tie, 0.6), 0.02);
      for (const k of [-1, 1]) b.begin().m(k * 0.42, 1.0).l(k * 0.03, 1.2).l(k * 0.27, 1.47).l(k * 0.5, 1.16).close().fill(mixColor(p.shirt, '#ffffff', 0.35)).ink(shadeColor(p.shirt, 0.72), 0.02);
    } else {
      b.begin().m(-0.42, 1.02).l(0, 1.75).l(0.42, 1.02).l(0.2, 1.3).l(-0.2, 1.3).close().fill(p.skin);
      b.begin().m(-0.46, 1.06).l(0, 1.8).l(0.46, 1.06).l(0.24, 2.6).l(-0.24, 2.6).close().fill(p.shirt);
      b.begin().m(-0.38, 1.02).l(0, 1.62).l(0.38, 1.02).close().fill(p.skin);
      if (p.age > 0.4) for (let i = -4; i <= 4; i++) b.begin().o(i * 0.085, 1.42 - Math.abs(i) * 0.075, 0.045).fill('#f0eadc').ink('#b9b0a0', 0.01);
    }
    const lap = p.clothes === 'mac' ? 0.75 : 0.58;
    for (const k of [-1, 1]) {
      b.begin().m(k * 0.44, 1.08).l(k * (0.44 + lap * 0.62), 1.44).l(k * lap, 1.72).l(k * (lap * 0.98), 1.86).l(k * 0.12, 2.9).l(k * 0.22, 2).close().fill(k < 0 ? light : cloth).ink(dark, 0.03);
    }
    if (p.clothes === 'uniform' || p.clothes === 'brass') {
      for (const k of [-1, 1]) { b.begin().m(k * s * 0.5, 1.33).l(k * s * 0.88, 1.58).l(k * s * 0.84, 1.75).l(k * s * 0.46, 1.5).close().fill(p.clothes === 'brass' ? '#7b7a50' : '#141c2c').ink('#c9b05a', 0.02); b.begin().o(k * s * 0.66, 1.54, 0.05).fill('#e8d27a'); b.begin().o(k * 0.62, 2.15, 0.055).fill('#d9c06a').ink('#6a5a24', 0.012); }
      if (p.clothes === 'brass') for (let i = 0; i < 6; i++) b.begin().m(-1.12 + i * 0.13, 2.02).l(-1.0 + i * 0.13, 2.02).l(-1.0 + i * 0.13, 2.16).l(-1.12 + i * 0.13, 2.16).close().fill(['#7a2430', '#27406a', '#d9c06a', '#3f6a4a', '#efe6d2', '#8a4f2a'][i]!);
    } else if (p.clothes === 'suit' && !p.woman) b.begin().m(-1.05, 2.02).l(-0.9, 1.88).l(-0.82, 1.98).l(-0.72, 1.86).l(-0.68, 2.03).close().fill(p.shirt);
  } else if (p.clothes === 'robe') {
    b.begin().m(-0.3, 1.1).l(0.3, 1.1).l(0.2, 2.2).l(-0.2, 2.2).close().fill('#f5f1e6');
  } else {
    b.begin().m(-0.42, 1.04).q(0, p.clothes === 'knit' ? 1.45 : 1.9, 0.42, 1.04).q(0, 1.2, -0.42, 1.04).close().fill(p.clothes === 'knit' ? shadeColor(p.skin, 0.9) : p.skin);
    b.begin().m(-0.46, 1.06).q(0, p.clothes === 'knit' ? 1.58 : 2.02, 0.46, 1.06).ink(p.clothes === 'knit' ? light : dark, p.clothes === 'knit' ? 0.11 : 0.04);
    if (p.clothes === 'open' || p.clothes === 'leather' || p.clothes === 'prison' || p.clothes === 'blouse') for (const k of [-1, 1]) b.begin().m(k * 0.42, 1.0).l(k * 0.66, 1.24).l(k * 0.5, 1.66).l(k * 0.12, 1.56).close().fill(p.clothes === 'prison' ? '#7c9cc2' : light).ink(dark, 0.025);
    if (p.clothes === 'twinset') { for (const k of [-1, 1]) b.begin().m(k * 0.5, 1.16).q(k * 0.5, 2.2, k * 0.3, depth).ink(dark, 0.05); for (let i = -4; i <= 4; i++) b.begin().o(i * 0.09, 1.52 - Math.abs(i) * 0.085, 0.048).fill('#f2ecdf').ink('#b9b0a0', 0.01); }
  }
  ctx.restore();
}

/** The head: skull, hair, and everything that moves. */
export function drawHead(ctx: Ctx, p: Person, x: number, y: number, r: number, m: Mood): void {
  const b = new Brush(ctx, r); const w = p.wide; const t = Math.max(-1, Math.min(1, m.turn));
  const skin = mixColor(p.skin, '#c0392b', m.flush * 0.22); const shade = mixColor(shadeColor(skin, 0.74), '#5a2a3a', 0.12); const line = shadeColor(skin, 0.5); const lit = mixColor(skin, '#fff1dc', 0.28);
  ctx.save(); ctx.translate(x, y + m.nod * 0.16 * r); ctx.rotate(m.tilt); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const slide = (v: number): number => v + t * 0.2 * (1 - Math.abs(v) * 0.6);
  const drop = m.nod * 0.12;
  hairBehind(b, p, t);
  // Ears: the one on the far side goes out of sight.
  for (const k of [-1, 1]) {
    const show = 1 - Math.max(0, k * t) * 1.5; if (show <= 0) continue;
    const ex = k * (w - 0.02) - t * 0.1;
    b.begin().o(ex, 0.04 + drop * 0.5, 0.14 * p.ears * show, 0.22 * p.ears, k * 0.14).fill(k > 0 ? shade : skin).ink(line, 0.02);
    b.begin().o(ex + k * 0.01, 0.05 + drop * 0.5, 0.07 * p.ears * show, 0.13 * p.ears, k * 0.14).ink(withAlpha(line, 0.6), 0.02);
  }
  const jw = w * p.jaw; const cw = p.chin; const cy = 0.98 + m.mouth * 0.07 + m.jut * 0.03; const cx = t * 0.12;
  const skull = (): Brush => b.begin().m(0, -1).b(w * 0.75, -1, w * 1.02, -0.62, w * 1.0 * p.cheek, -0.1).b(w * p.cheek, 0.2, jw * 1.06 + cx, 0.42, jw * 0.9 + cx, 0.64).b(jw * 0.72 + cx, 0.86, cw + 0.08 + cx, cy, cx, cy).b(-cw - 0.08 + cx, cy, -jw * 0.72 + cx, 0.86, -jw * 0.9 + cx, 0.64).b(-jw * 1.06 + cx, 0.42, -w * p.cheek, 0.2, -w * p.cheek, -0.1).b(-w * 1.02, -0.62, -w * 0.75, -1, 0, -1).close();
  skull().fill(skin);
  ctx.save(); skull(); ctx.clip();
  // Light from the upper left: the far cheek, the sockets and under the jaw go dark.
  b.begin().m(0.32 + t * 0.2, -1.1).q(0.5 + t * 0.2, -0.3, 0.42 + t * 0.2, 0.15).q(0.6 + t * 0.15, 0.5, 0.26, 1.1).l(1.2, 1.1).l(1.2, -1.1).close().fill(withAlpha(shade, 0.62));
  b.begin().o(-0.36 + t * 0.2, 0.28 + drop, 0.24, 0.17).fill(withAlpha(lit, 0.55)); b.begin().o(-0.16 + t * 0.15, -0.62, 0.34, 0.2).fill(withAlpha(lit, 0.45));
  for (const k of [-1, 1]) b.begin().o(slide(k * 0.35), -0.06 + drop, 0.25, 0.17).fill(withAlpha(shade, 0.42));
  if (p.woman || m.flush > 0.2) for (const k of [-1, 1]) b.begin().o(slide(k * 0.44), 0.32 + drop, 0.18, 0.12).fill(withAlpha('#c8483a', 0.12 + m.flush * 0.25));
  if (p.age > 0.55) b.begin().m(-jw, 0.55).q(-0.3, 0.8, cx - cw, cy).ink(withAlpha(line, 0.3), 0.03).begin().m(jw, 0.55).q(0.3, 0.8, cx + cw, cy).ink(withAlpha(line, 0.4), 0.03);
  if (p.beard === 'stubble' || (!p.woman && p.age > 0.3 && p.beard === '')) b.begin().o(cx, 0.78, jw * 0.95, 0.46).fill(withAlpha(shadeColor(p.hairColor, 0.7), p.beard === 'stubble' ? 0.32 : 0.09));
  if (p.beard === 'full') { b.begin().m(-w * 1.1, 0.12).q(-w * 0.7, 0.4, -0.34 + cx, 0.42).q(cx, 0.3, 0.34 + cx, 0.42).q(w * 0.7, 0.4, w * 1.1, 0.12).l(w * 1.1, 1.2).l(-w * 1.1, 1.2).close().fill(p.hairColor); for (let i = -5; i < 6; i++) b.begin().m(i * 0.1, 0.72).l(i * 0.12, 0.95).ink(withAlpha(shadeColor(p.hairColor, 0.6), 0.5), 0.02); }
  if (p.beard === 'goatee') b.begin().o(cx, 0.82, 0.24, 0.24).fill(p.hairColor);
  ctx.restore();
  skull().ink(line, 0.026);
  if (p.age > 0.42) for (let i = 0; i < (p.age > 0.66 ? 3 : 2); i++) { const ly = -0.58 + i * 0.1 + drop * 0.5 - m.inner * 0.02; b.begin().m(-0.32 + t * 0.18, ly).q(t * 0.2, ly - 0.05 - m.inner * 0.03, 0.32 + t * 0.18, ly).ink(withAlpha(line, 0.28 + p.age * 0.25), 0.018); }
  if (m.inner < -0.4) for (const k of [-1, 1]) b.begin().m(slide(k * 0.05), -0.24 + drop).l(slide(k * 0.065), -0.38 + drop).ink(withAlpha(line, -m.inner * 0.8), 0.022);

  // Eyes.
  for (const k of [-1, 1]) {
    const far = 1 - Math.max(0, k * t) * 0.35; const ex = slide(k * 0.34 * p.eyeGap); const ey = -0.05 + drop; const ew = 0.185 * p.eyeSize * far;
    const open = Math.max(0, m.open - p.lid * 0.5) * (1 - m.squint * 0.4) - (m.cock > 0 && k > 0 ? 0 : 0); const up = 0.15 * p.eyeSize * open; const lo = 0.075 * p.eyeSize * Math.min(1, open * 1.3) * (1 - m.squint * 0.6); const sl = -k * p.slant;
    if (open > 0.06) {
      const almond = (): Brush => b.begin().m(ex - ew, ey + (k < 0 ? -p.slant : 0.01)).q(ex - ew * 0.2, ey - up * 1.5, ex + ew, ey + (k > 0 ? -p.slant : 0.01)).q(ex, ey + lo * 1.9, ex - ew, ey + (k < 0 ? -p.slant : 0.01)).close();
      almond().fill('#f0e9dc'); ctx.save(); almond(); ctx.clip();
      const gx = ex + m.gazeX * 0.085 + t * 0.03; const gy = ey - 0.012 + m.gazeY * 0.06; const ir = 0.088 * p.eyeSize;
      b.begin().o(gx, gy, ir).fill(p.eye); b.begin().o(gx, gy, ir).ink(shadeColor(p.eye, 0.5), 0.018); b.begin().o(gx, gy, ir * 0.5).fill('#0d0a08'); b.begin().o(gx - ir * 0.35, gy - ir * 0.4, ir * 0.24).fill('#ffffff');
      b.begin().m(ex - ew, ey - up * 0.9).q(ex, ey - up * 1.3, ex + ew, ey - up * 0.9).ink(withAlpha('#2a1a14', 0.35), 0.05);
      ctx.restore();
    }
    b.begin().m(ex - ew * 1.06, ey + (k < 0 ? -p.slant : 0.01)).q(ex - ew * 0.1, ey - up * 1.55 + (open < 0.06 ? 0.05 : 0), ex + ew * 1.06, ey + (k > 0 ? -p.slant : 0.01)).ink('#241813', p.woman ? 0.05 : 0.036);
    if (p.woman && open > 0.06) b.begin().m(ex + k * ew, ey + sl).l(ex + k * (ew + 0.06), ey - 0.05 + sl).ink('#241813', 0.03);
    b.begin().m(ex - ew * 0.95, ey - up * 1.02 - 0.05).q(ex, ey - up * 1.35 - 0.08, ex + ew * 0.95, ey - up * 1.02 - 0.05).ink(withAlpha(line, 0.65), 0.018);
    b.begin().m(ex - ew * 0.8, ey + lo + 0.045).q(ex, ey + lo + 0.09 + m.squint * 0.01, ex + ew * 0.8, ey + lo + 0.04).ink(withAlpha(line, 0.25 + p.age * 0.4 + m.squint * 0.2), 0.02);
    if (p.age > 0.5 || m.squint > 0.3) for (const j of [-1, 0, 1]) b.begin().m(ex + k * (ew + 0.05), ey + 0.02 + j * 0.03).l(ex + k * (ew + 0.13), ey + 0.02 + j * 0.075).ink(withAlpha(line, 0.35), 0.014);
    // Brow.
    const cock = k > 0 ? m.cock * 0.13 : 0; const by = ey - 0.225 - p.browLow * -1 - up * 0.18; const inX = slide(k * 0.13); const outX = slide(k * 0.56); const midX = slide(k * 0.38);
    const iy = by - m.inner * 0.115 - cock * 0.7; const oy = by + 0.045 - m.outer * 0.1 - cock * 0.8; const my = Math.min(iy, oy) - 0.05 - cock * 0.35; const th = 0.05 * p.brow;
    b.begin().m(inX, iy - th).q(midX, my - th * 1.2, outX, oy).q(midX, my + th * 0.8, inX, iy + th).close().fill(shadeColor(p.hairColor, p.age > 0.7 ? 0.9 : 0.72));
  }
  if (p.glasses) {
    const heavy = p.glasses === 'heavy' || p.glasses === 'cat'; const g = heavy ? '#1f1814' : p.glasses === 'wire' ? '#8d8a80' : '#7a6030'; const lw = heavy ? 0.055 : 0.026; const gy = -0.02 + drop + (p.glasses === 'half' ? 0.13 : 0);
    for (const k of [-1, 1]) {
      const ex = slide(k * 0.34 * p.eyeGap); b.begin();
      if (p.glasses === 'half') b.m(ex - 0.23, gy - 0.05).l(ex + 0.23, gy - 0.05).q(ex + 0.2, gy + 0.17, ex, gy + 0.17).q(ex - 0.2, gy + 0.17, ex - 0.23, gy - 0.05).close();
      else if (p.glasses === 'cat') b.m(ex - k * 0.22, gy - 0.12).l(ex + k * 0.32, gy - 0.22).q(ex + k * 0.26, gy + 0.2, ex, gy + 0.19).q(ex - k * 0.24, gy + 0.17, ex - k * 0.22, gy - 0.12).close();
      else if (p.glasses === 'round') b.o(ex, gy, 0.235); else b.m(ex - 0.24, gy - 0.17).l(ex + 0.24, gy - 0.17).l(ex + 0.22, gy + 0.17).l(ex - 0.22, gy + 0.17).close();
      b.fill('rgba(225,240,245,0.12)').ink(g, lw); b.begin().m(ex + k * 0.24, gy - 0.05).l(k * (w - 0.02) - t * 0.1, gy - 0.02).ink(g, lw * 0.8);
      b.begin().m(ex - 0.12, gy + 0.08).l(ex - 0.02, gy - 0.1).ink('rgba(255,255,255,0.4)', 0.02);
    }
    b.begin().m(slide(-0.1), gy - 0.03).q(slide(0), gy - 0.09, slide(0.1), gy - 0.03).ink(g, lw);
  }
  // Nose.
  const nx = slide(0) * 1.7; const nt = 0.36 * p.nose + drop; const nw = 0.125 * p.noseWide;
  b.begin().m(slide(0.05), -0.12 + drop).q(nx + 0.03 + p.hook * 0.05, 0.08 + drop, nx + 0.03, nt).l(nx + nw * 1.05, nt + 0.02).q(nx + nw * 0.9, 0.06 + drop, slide(0.12), -0.12 + drop).close().fill(withAlpha(shade, 0.65));
  b.begin().m(slide(-0.055), -0.1 + drop).q(nx - 0.05 + p.hook * 0.05, 0.12 + drop, nx - nw * 0.5, nt - 0.07).ink(withAlpha(line, 0.35), 0.018);
  b.begin().m(nx - nw, nt - 0.03).q(nx - nw * 1.35, nt + 0.07, nx - nw * 0.45, nt + 0.055).q(nx, nt + 0.12, nx + nw * 0.45, nt + 0.055).q(nx + nw * 1.35, nt + 0.07, nx + nw, nt - 0.03).ink(line, 0.028);
  b.begin().o(nx - nw * 0.15, nt - 0.06, 0.035, 0.05).fill(withAlpha(lit, 0.75));
  if (p.age > 0.36 || m.curve > 0.3) for (const k of [-1, 1]) b.begin().m(nx + k * (nw + 0.05), nt + 0.0).q(slide(k * 0.33) + k * m.curve * 0.03, nt + 0.14, slide(k * (0.3 + m.curve * 0.05)), 0.62 + drop).ink(withAlpha(line, 0.2 + p.age * 0.45 + Math.max(0, m.curve) * 0.2), 0.022);
  if (p.mark === 'mole') b.begin().o(slide(-0.33), 0.5 + drop, 0.024).fill(shadeColor(skin, 0.4)); if (p.mark === 'scar') b.begin().m(slide(0.46), 0.12 + drop).l(slide(0.36), 0.42 + drop).ink(withAlpha(mixColor(skin, '#ffe0d0', 0.4), 0.9), 0.026);
  if (p.mark === 'freckles') for (let i = 0; i < 9; i++) b.begin().o(slide((i % 5) * 0.16 - 0.34), 0.2 + ((i * 7) % 4) * 0.045 + drop, 0.013).fill(withAlpha(line, 0.5));
  mouth(b, p, m, slide(0) * 1.35, 0.645 + drop, skin, line);
  if (p.moustache) {
    const mx = slide(0) * 1.45; const my = nt + 0.13; const h = p.moustache === 'pencil' ? 0.025 : p.moustache === 'brush' ? 0.08 : 0.12; const wd = p.moustache === 'walrus' ? 0.32 : p.moustache === 'brush' ? 0.2 : 0.24;
    b.begin().m(mx, my - h * 0.5).q(mx - wd * 0.7, my - h, mx - wd, my + (p.moustache === 'walrus' ? 0.16 : 0.05)).q(mx - wd * 0.5, my + h * 1.1, mx, my + h * 0.8).q(mx + wd * 0.5, my + h * 1.1, mx + wd, my + (p.moustache === 'walrus' ? 0.16 : 0.05)).q(mx + wd * 0.7, my - h, mx, my - h * 0.5).close().fill(shadeColor(p.hairColor, 0.88)).ink(shadeColor(p.hairColor, 0.6), 0.012);
  }
  hairFront(b, p, t, skull);
  for (let i = 0; i < Math.round(m.sweat * 4); i++) { const sx = [-0.5, 0.52, -0.3, 0.36][i]!; const sy = [-0.42, -0.36, -0.66, 0.05][i]! + ((m.gazeX + 1) * 0.02); b.begin().m(sx, sy - 0.07).q(sx + 0.05, sy + 0.02, sx, sy + 0.045).q(sx - 0.05, sy + 0.02, sx, sy - 0.07).fill('#cfe8f2').ink('#7fa9b8', 0.01); }
  ctx.restore();
}

function mouth(b: Brush, p: Person, m: Mood, x: number, y: number, skin: string, line: string): void {
  const w = 0.235 * p.mouthWide * (1 + m.curve * 0.18 - m.press * 0.12); const c = m.curve * 0.085; const sk = m.skew * 0.05; const gap = m.mouth * 0.21; const lip = p.lipstick || mixColor(skin, '#9a4a44', 0.42);
  const lx = x - w; const rx = x + w; const ly = y - c; const ry = y - c - sk; const mid = y + c * 0.9 + sk * 0.2;
  if (gap > 0.02) {
    b.begin().m(lx, ly).q(x, mid - gap * 0.35, rx, ry).q(x, mid + gap * 2.1, lx, ly).close().fill('#3a1512');
    b.c.save(); b.begin().m(lx, ly).q(x, mid - gap * 0.35, rx, ry).q(x, mid + gap * 2.1, lx, ly).close(); b.c.clip();
    b.begin().m(lx, ly - 0.02).l(rx, ry - 0.02).l(rx, mid + 0.02).q(x, mid + 0.045, lx, mid + 0.02).close().fill('#efe7d6'); b.begin().o(x, mid + gap * 1.15, w * 0.55, gap * 0.42).fill('#a8433f'); b.c.restore();
  }
  const th = 0.055 * p.lips * (1 - m.press * 0.65);
  b.begin().m(lx, ly).q(x - w * 0.4, mid - th * 1.8 - gap * 0.2, x, mid - th * 0.9 - gap * 0.2).q(x + w * 0.4, mid - th * 1.8 - gap * 0.2, rx, ry).q(x, mid - gap * 0.35, lx, ly).close().fill(shadeColor(lip, 0.86));
  b.begin().m(lx + w * 0.12, ly + 0.01).q(x, mid + gap * 2.1 - 0.012, rx - w * 0.12, ry + 0.01).q(x, mid + gap * 2.1 + th * 2.6, lx + w * 0.12, ly + 0.01).close().fill(lip);
  if (gap <= 0.02) b.begin().m(lx - 0.02, ly - m.curve * 0.012).q(x, mid + 0.01, rx + 0.02, ry - m.curve * 0.012).ink(shadeColor(line, 0.62), 0.03);
  b.begin().m(x - w * 0.42, y + 0.16 + gap * 1.05).q(x, y + 0.195 + gap * 1.05, x + w * 0.42, y + 0.16 + gap * 1.05).ink(withAlpha(line, 0.4), 0.022);
}

function hairBehind(b: Brush, p: Person, t: number): void {
  const h = shadeColor(p.hairColor, 0.72); const w = p.wide; const x = -t * 0.08;
  if (p.hair === 'afro') b.begin().o(x, -0.34, w * 1.5, 1.04).fill(shadeColor(p.hairColor, 0.9)).ink(h, 0.03);
  else if (p.hair === 'long') for (const k of [-1, 1]) b.begin().m(x + k * w * 0.8, -0.7).b(x + k * w * 1.5, 0.1, x + k * w * 1.4, 1.1, x + k * w * 1.3, 1.85).q(x + k * w * 1.0, 1.98, x + k * w * 0.72, 1.8).q(x + k * w * 0.9, 1.0, x + k * w * 0.7, 0.3).close().fill(h).ink(shadeColor(h, 0.7), 0.02);
  else if (p.hair === 'bob') b.begin().m(x - w * 0.95, -0.75).b(x - w * 1.5, -0.2, x - w * 1.42, 0.5, x - w * 1.12, 0.78).l(x + w * 1.12, 0.78).b(x + w * 1.42, 0.5, x + w * 1.5, -0.2, x + w * 0.95, -0.75).close().fill(h);
  else if (p.hair === 'perm') { for (let i = 0; i < 13; i++) { const a = Math.PI * (0.86 + (i / 12) * 1.28); b.begin().o(x + Math.cos(a) * w * 1.28, -0.22 + Math.sin(a) * 0.98, 0.33).fill(h); } }
  else if (p.hair === 'setwave') for (const k of [-1, 1]) b.begin().o(x + k * w * 0.98, 0.16, 0.19, 0.38, k * -0.12).fill(h);
  else if (p.hair === 'bun') b.begin().o(x + 0.12, -1.18, 0.36, 0.3).fill(h).ink(shadeColor(h, 0.6), 0.02);
  else if (p.hair === 'beehive') b.begin().o(x, -0.98, w * 1.1, 0.8).fill(h);
  else if (p.hair === 'mop') b.begin().o(x, -0.22, w * 1.24, 0.92).fill(h);
}

function hairFront(b: Brush, p: Person, t: number, skull: () => Brush): void {
  const h = p.hairColor; const dk = shadeColor(h, 0.62); const lt = mixColor(h, '#ffffff', 0.2); const w = p.wide; const x = t * 0.12;
  const strands = (n: number, x0: number, x1: number, y0: number, y1: number, bend: number): void => { for (let i = 0; i < n; i++) { const f = i / (n - 1); b.begin().m(x0 + (x1 - x0) * f, y0).q(x0 + (x1 - x0) * f + bend, (y0 + y1) / 2, x0 + (x1 - x0) * f + bend * 1.4, y1).ink(withAlpha(i % 3 ? dk : lt, 0.4), 0.02); } };
  /** A cap of hair over the skull, down to a hairline. */
  const cap = (top: number, side: number, line: (b: Brush) => void): void => { b.begin().m(-w * 1.04, side).b(-w * 1.18, -0.75, -w * 0.72, -top, 0, -top).b(w * 0.72, -top, w * 1.18, -0.75, w * 1.04, side); line(b); b.close().fill(h).ink(dk, 0.02); };
  const c = b.c;
  switch (p.hair) {
    case 'parting': cap(1.13, -0.12, () => { b.l(w * 0.9, -0.3).q(w * 0.7, -0.68, x + 0.15, -0.7).q(x - 0.2, -0.68, x - 0.34, -0.8).q(-w * 0.86, -0.6, -w * 0.9, -0.3); }); b.begin().m(x - 0.36, -0.8).q(x - 0.3, -0.98, x - 0.16, -1.1).ink(shadeColor(p.skin, 0.8), 0.03); strands(7, x - 0.2, w * 0.7, -1.04, -0.72, 0.12); break;
    case 'slick': cap(1.1, -0.18, () => { b.l(w * 0.93, -0.36).q(w * 0.62, -0.74, x + 0.28, -0.66).q(x, -0.82, x - 0.28, -0.66).q(-w * 0.62, -0.74, -w * 0.93, -0.36); }); strands(9, -w * 0.7, w * 0.7, -0.72, -1.04, 0.02); b.begin().m(-w * 0.5, -0.92).q(0, -1.08, w * 0.4, -0.96).ink('rgba(255,255,255,0.35)', 0.05); break;
    case 'crew': cap(1.06, -0.2, () => { b.l(w * 0.94, -0.44).q(w * 0.7, -0.72, x, -0.74).q(-w * 0.7, -0.72, -w * 0.94, -0.44); }); for (let i = 0; i < 12; i++) b.begin().m(-w * 0.8 + (i * w * 1.6) / 11, -0.84 - Math.sin((i / 11) * Math.PI) * 0.2).l(-w * 0.8 + (i * w * 1.6) / 11, -0.76 - Math.sin((i / 11) * Math.PI) * 0.16).ink(withAlpha(dk, 0.6), 0.022); break;
    case 'horseshoe': for (const k of [-1, 1]) b.begin().m(k * w * 1.0, 0.0).b(k * w * 1.22, -0.2, k * w * 1.16, -0.58, k * w * 0.94, -0.64).q(k * w * 0.9, -0.3, k * w * 0.9, -0.08).close().fill(h).ink(dk, 0.018); b.begin().o(-0.2, -0.8, 0.22, 0.09, -0.3).fill('rgba(255,255,255,0.25)'); for (let i = 0; i < 4; i++) b.begin().m(-w * 0.9, -0.62 - i * 0.03).q(0, -1.12 - i * 0.03, w * 0.8, -0.68 - i * 0.04).ink(withAlpha(h, 0.75), 0.022); break;
    case 'bald': b.begin().o(-0.22, -0.76, 0.26, 0.12, -0.35).fill('rgba(255,255,255,0.3)'); break;
    case 'mop': cap(1.2, 0.32, () => { b.l(w * 0.88, 0.2).q(w * 0.92, -0.3, w * 0.74, -0.42).q(x + 0.3, -0.34, x + 0.05, -0.46).q(x - 0.2, -0.32, -w * 0.74, -0.4).q(-w * 0.92, -0.3, -w * 0.88, 0.2); }); strands(10, -w * 0.7, w * 0.7, -1.05, -0.46, -0.08); break;
    case 'quiff': cap(1.12, -0.16, () => { b.l(w * 0.93, -0.36).q(w * 0.66, -0.7, 0, -0.68).q(-w * 0.66, -0.7, -w * 0.93, -0.36); }); b.begin().m(x - 0.42, -0.72).b(x - 0.6, -1.25, x + 0.2, -1.5, x + 0.5, -1.12).b(x + 0.4, -0.9, x + 0.1, -0.76, x - 0.42, -0.72).close().fill(h).ink(dk, 0.024); strands(5, x - 0.3, x + 0.3, -0.8, -1.2, 0.1); break;
    case 'curls': case 'perm': case 'afro': {
      const n = p.hair === 'curls' ? 9 : 11; const s = p.hair === 'afro' ? 0.2 : 0.19;
      for (let i = 0; i < n; i++) { const a = Math.PI * (1.06 + (i / (n - 1)) * 0.88); const cx = Math.cos(a) * w * 0.96; const cy = -0.18 + Math.sin(a) * 0.74; b.begin().o(cx, cy, s).fill(h); b.begin().o(cx, cy, s * 0.6).ink(withAlpha(dk, 0.55), 0.02); }
      for (let i = 0; i < 6; i++) { b.begin().o(-w * 0.55 + i * w * 0.22, -0.96, 0.2).fill(h); b.begin().o(-w * 0.55 + i * w * 0.22, -0.96, 0.1).ink(withAlpha(dk, 0.5), 0.02); } break;
    }
    case 'setwave': cap(1.16, 0.1, () => { b.l(w * 0.94, -0.1).q(w * 0.92, -0.5, x + 0.3, -0.64).q(x, -0.7, x - 0.24, -0.72).q(-w * 0.9, -0.44, -w * 0.94, -0.1); }); for (let i = 0; i < 4; i++) b.begin().m(-w * 0.86 + i * 0.1, -0.5 - i * 0.12).q(0, -0.96 - i * 0.05, w * 0.9 - i * 0.06, -0.46 - i * 0.12).ink(withAlpha(i % 2 ? lt : dk, 0.5), 0.028); break;
    case 'beehive': cap(1.72, -0.05, () => { b.l(w * 0.93, -0.2).q(w * 0.8, -0.66, x, -0.62).q(-w * 0.8, -0.66, -w * 0.93, -0.2); }); for (let i = 0; i < 5; i++) b.begin().m(-w * 0.9 + i * 0.03, -0.62 - i * 0.18).q(0, -0.86 - i * 0.2, w * 0.92 - i * 0.03, -0.66 - i * 0.18).ink(withAlpha(i % 2 ? lt : dk, 0.45), 0.028); break;
    case 'bob': cap(1.14, 0.6, () => { b.q(w * 0.98, 0.1, w * 0.82, -0.3).q(x + 0.2, -0.36, x, -0.36).q(x - 0.3, -0.36, -w * 0.82, -0.3).q(-w * 0.98, 0.1, -w * 1.04, 0.6); }); strands(9, -w * 0.72, w * 0.72, -1.0, -0.38, 0); break;
    case 'long': cap(1.14, 0.7, () => { b.q(w * 0.9, 0.1, w * 0.62, -0.4).q(x + 0.1, -0.72, x, -0.92).q(x - 0.1, -0.72, -w * 0.62, -0.4).q(-w * 0.9, 0.1, -w * 1.04, 0.7); }); for (const k of [-1, 1]) for (let i = 0; i < 3; i++) b.begin().m(k * 0.08, -1.0 + i * 0.03).q(k * w * (0.7 + i * 0.1), -0.7, k * w * (0.94 + i * 0.03), 0.4).ink(withAlpha(i % 2 ? lt : dk, 0.45), 0.022); break;
    case 'bun': cap(1.08, -0.05, () => { b.l(w * 0.93, -0.24).q(w * 0.7, -0.72, x, -0.74).q(-w * 0.7, -0.72, -w * 0.93, -0.24); }); strands(8, -w * 0.72, w * 0.72, -0.66, -1.02, 0.02); break;
    case 'pixie': cap(1.12, 0.12, () => { b.l(w * 0.9, -0.05).q(w * 0.9, -0.36, w * 0.7, -0.44).q(x + 0.1, -0.7, x - 0.36, -0.36).q(-w * 0.88, -0.4, -w * 0.92, 0.0); }); strands(7, -w * 0.4, w * 0.7, -1.02, -0.52, -0.16); break;
  }
  if (p.hair !== 'bald' && p.hair !== 'horseshoe' && !p.woman && p.hair !== 'mop') { c.save(); skull(); c.clip(); for (const k of [-1, 1]) b.begin().m(k * w * 1.1, -0.5).l(k * w * 0.86, -0.4).l(k * w * 0.9, 0.12).l(k * w * 1.1, 0.16).close().fill(h); c.restore(); }
}
