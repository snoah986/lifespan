/** Who somebody is, turned into numbers a body can be made from. Pure, and drawn from the same facts as the portrait. */
import { faceTraits, fnv, portraitEra, wornIn, type Era, type Hair, type PortraitInput } from '../portrait';

export type Top = 'tee' | 'shirt' | 'jumper' | 'jacket' | 'hoodie' | 'blazer' | 'coat' | 'blouse';
export type Bottom = 'trousers' | 'jeans' | 'skirt';
export interface Outfit { top: Top; bottom: Bottom; colour: string; under: string; legs: string; shoes: string; sole: string; tie?: string; /** How wide a trouser leg is at the bottom, in decimetres across the middle. */ leg: number; skirt: number }
export interface PersonSpec {
  seed: number; age: number; sex: 'female' | 'male'; era: Era;
  mix: Record<string, number>;
  skin: string; lip: string; eye: string; hair: Hair; hairColour: string; browColour: string; brow: number;
  beard?: 'moustache' | 'stubble' | 'full'; glasses?: { colour: string; shape: string }; earrings: boolean; freckles: boolean;
  /** Bare feet to crown, in metres. */
  tall: number;
  /** 0 smooth … 1 as lined as a face gets. */
  lines: number;
  ink: readonly string[];
  wear: Outfit;
}

const rgb = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const blend = (a: string, b: string, t: number): string => { const [x, y] = [rgb(a), rgb(b)]; return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`; };
const bright = (h: string): number => { const [r, g, b] = rgb(h); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
/** A steady number from 0 to 1 for this person and this question. */
const luck = (id: string, what: string): number => (fnv(`${what}|${id}|${what}`) % 9973) / 9973;
const clamp = (n: number, a = 0, b = 1): number => Math.max(a, Math.min(b, n));

const TOPS: Record<Era, Record<'female' | 'male', readonly Top[]>> = {
  fifties: { female: ['blouse', 'jumper', 'coat'], male: ['blazer', 'blazer', 'jumper', 'coat'] },
  sixties: { female: ['jumper', 'blouse', 'coat'], male: ['blazer', 'jumper', 'shirt'] },
  seventies: { female: ['blouse', 'jumper', 'coat'], male: ['shirt', 'jacket', 'jumper'] },
  eighties: { female: ['blouse', 'jumper', 'jacket'], male: ['jumper', 'jacket', 'shirt'] },
  nineties: { female: ['tee', 'jumper', 'jacket'], male: ['tee', 'jacket', 'hoodie', 'shirt'] },
  noughties: { female: ['tee', 'jacket', 'jumper'], male: ['hoodie', 'shirt', 'tee', 'jacket'] },
  now: { female: ['jumper', 'tee', 'coat', 'jacket'], male: ['hoodie', 'jacket', 'jumper', 'tee', 'shirt'] },
};
const LEG: Record<Era, number> = { fifties: 1.0, sixties: 0.8, seventies: 1.3, eighties: 0.8, nineties: 1.05, noughties: 0.92, now: 0.74 };
const SLACKS: Record<Era, readonly string[]> = {
  fifties: ['#3c3f45', '#5a5148', '#2e3440'], sixties: ['#2f333b', '#4b4a46', '#6b6353'], seventies: ['#6a4a34', '#3c4a66', '#7a6a4c'],
  eighties: ['#3f5877', '#2b2d33', '#8d8a80'], nineties: ['#4a6284', '#8b7f66', '#26282d'], noughties: ['#34435c', '#26282d', '#77705f'], now: ['#2b2e35', '#3a4a63', '#6d6656', '#23252a'],
};
const pick = <T>(l: readonly T[], id: string, what: string): T => l[Math.floor(luck(id, what) * l.length)]!;

export function outfitOf(p: PortraitInput, colour: string): Outfit {
  const era = portraitEra(p.year); const id = `${p.id}:${era}`; const child = p.age < 13;
  const top = child ? pick(['tee', 'jumper', 'jumper'] as const, id, 'top') : pick(TOPS[era][p.sex], id, p.age > 64 ? 'top-late' : 'top');
  const skirts = p.sex === 'female' && luck(id, 'skirt') < ({ fifties: 0.9, sixties: 0.75, seventies: 0.4, eighties: 0.4, nineties: 0.25, noughties: 0.2, now: 0.15 }[era] + (p.age > 64 ? 0.25 : 0));
  const legs = pick(SLACKS[era], id, 'legs');
  const denim = !skirts && era !== 'fifties' && top !== 'blazer' && luck(id, 'denim') < 0.5;
  const trainers = (child || p.age < 60) && ['nineties', 'noughties', 'now'].includes(era) && top !== 'blazer' && luck(id, 'shoes') < 0.6;
  const tie = top === 'blazer' && p.sex === 'male' ? pick(['#6b2a30', '#2f4264', '#3f5a48', '#7a6233'], id, 'tie') : undefined;
  return {
    top, bottom: skirts ? 'skirt' : denim ? 'jeans' : 'trousers', colour, legs: denim ? pick(['#35496b', '#4d678c', '#28344d'], id, 'jean') : legs,
    under: top === 'blazer' ? '#e9e8e4' : pick(['#e8e6e0', '#d9dde0', '#5c6470'], id, 'under'),
    shoes: trainers ? pick(['#e9e7e2', '#26272b', '#c9cbcc'], id, 'shoe') : pick(['#2a211d', '#1c1b1c', '#4a3023'], id, 'shoe'), sole: trainers ? '#efede8' : '#1b1715',
    leg: LEG[era] + (p.sex === 'female' ? -0.06 : 0) + (top === 'blazer' ? 0.08 : 0), skirt: era === 'sixties' || era === 'eighties' ? 0.9 : era === 'seventies' ? -1 : 0.1, ...(tie ? { tie } : {}),
  };
}

/** How much of each age's body goes in. The body comes at one, twelve, twenty-five and ninety. */
export function agesOf(age: number): Record<'baby' | 'child' | 'young' | 'old', number> {
  const at = [1, 12, 25, 90]; const o = [0, 0, 0, 0]; const a = clamp(age, 1, 90);
  const i = Math.min(2, at.findIndex((x, n) => n < 3 && a <= at[n + 1]!)); let k = (a - at[i]!) / (at[i + 1]! - at[i]!);
  // Nobody goes grey-faced at thirty: the change comes late.
  if (i === 2) k = k ** 1.35;
  o[i] = 1 - k; o[i + 1] = k;
  return { baby: o[0]!, child: o[1]!, young: o[2]!, old: o[3]! };
}

const GROWN: Record<'female' | 'male', readonly (readonly [number, number])[]> = {
  female: [[0, 0.62], [1, 0.75], [2, 0.86], [5, 1.08], [8, 1.27], [11, 1.45], [14, 1.6], [17, 1.635], [60, 1.635], [90, 1.57]],
  male: [[0, 0.63], [1, 0.76], [2, 0.87], [5, 1.09], [8, 1.28], [11, 1.44], [14, 1.64], [18, 1.77], [60, 1.77], [90, 1.7]],
};
/** Metres. `tall` runs from 0, the shortest in the class, to 1. */
export function statureOf(sex: 'female' | 'male', age: number, tall: number): number {
  const l = GROWN[sex]; const i = Math.max(1, l.findIndex(([a]) => a >= age) < 0 ? l.length - 1 : l.findIndex(([a]) => a >= age)); const [a, b] = [l[i - 1]!, l[i]!];
  return (a[1] + (b[1] - a[1]) * clamp((age - a[0]) / (b[0] - a[0]))) * (1 + (tall - 0.5) * 0.17);
}

export function specOf(p: PortraitInput): PersonSpec {
  const t = faceTraits(p); const worn = wornIn(p); const fam = p.familyKey ?? p.surname; const era = portraitEra(p.year);
  const me = (w: string): number => luck(p.id, w); const kin = (w: string): number => luck(fam, w);
  /** A family nose, with a bit of your own in it. */
  const like = (w: string, own = 0.35): number => (kin(w) * (1 - own) + me(w) * own) * 2 - 1;
  const mix: Record<string, number> = {};
  const add = (n: string, k: number): void => { if (k > 0.004) mix[n] = (mix[n] ?? 0) + k; };
  const way = (k: number, up: string, down: string): void => { add(up, k); add(down, -k); };

  // Where a family's faces come from, as far as their colouring says.
  const light = bright(faceTraits({ ...p, age: 30 }).skin); const from = kin('from');
  const race = light > 0.76 ? { caucasian: from < 0.85 ? 1 : 0.35, asian: from < 0.85 ? 0 : 0.65, african: 0 }
    : light > 0.6 ? (from < 0.5 ? { caucasian: 0.85, asian: 0.15, african: 0 } : { caucasian: 0.25, asian: 0.75, african: 0 })
    : light > 0.44 ? (from < 0.5 ? { caucasian: 0.7, asian: 0.25, african: 0.05 } : { caucasian: 0.35, asian: 0, african: 0.65 })
    : { caucasian: 0.08, asian: 0, african: 0.92 };
  const ages = agesOf(p.age);
  const heavy = clamp(0.42 + (me('weight') - 0.5) * 0.75 + (kin('weight') - 0.5) * 0.3 + clamp((p.age - 25) / 60) * 0.18 - clamp((p.age - 72) / 30) * 0.3, 0.12, 0.95);
  const strong = p.sex === 'male' ? clamp(me('strong') * 0.5 - clamp((p.age - 50) / 50) * 0.3) : clamp(me('strong') * 0.2);
  const tall = clamp(0.5 + (me('tall') - 0.5) * 0.6 + (kin('tall') - 0.5) * 0.5, 0.08, 0.92);
  for (const [a, k] of Object.entries(ages) as [keyof typeof ages, number][]) {
    if (!k) continue;
    for (const [r, m] of Object.entries(race)) add(`${r}-${p.sex}-${a}`, k * m);
    if (a === 'baby') { add(`${p.sex}-baby-average`, k); continue; }
    add(`${p.sex}-${a}-min`, k * clamp(1 - heavy * 2)); add(`${p.sex}-${a}-max`, k * clamp(heavy * 2 - 1));
    const mid = k * (1 - Math.abs(heavy * 2 - 1));
    if (a === 'child') add(`${p.sex}-child-average`, mid); else { add(`${p.sex}-${a}-average`, mid * (1 - strong)); add(`${p.sex}-${a}-strong`, mid * strong); }
    way(k * (tall * 2 - 1) * 0.3, `${p.sex}-${a}-maxheight`, `${p.sex}-${a}-minheight`);
  }
  add(`${p.sex}-ideal`, ages.young * 0.35);
  if (heavy > 0.62) add('belly', (heavy - 0.62) * (p.sex === 'male' ? 1.5 : 0.8) * (ages.young + ages.old));

  // The face. A child has all of it, only less so.
  const full = clamp((p.age - 3) / 16, 0.25);
  const f = (n: string, k: number): void => add(n, k * full);
  const g = (k: number, up: string, down: string): void => way(k * full, up, down);
  f(t.faceShape, 0.55);
  g(like('width') * 0.3, 'wide', 'narrow'); g(like('length') * 0.3, 'tall', 'small');
  g((t.famNose - 1) * 2.2 + like('nose') * 0.3, 'nose-big', 'nose-small'); g(like('nose-long') * 0.45, 'nose-long', 'nose-short'); g(like('nose-line') * 0.55, 'nose-hump', 'nose-dip'); g(like('nose-tip') * 0.45, 'nose-up', 'nose-down'); g(like('nose-out') * 0.4, 'nose-out', 'nose-flat');
  f(t.chin === 'pointed' ? 'chin-pointed' : t.chin === 'square' ? 'chin-square' : 'cheeks-full', p.sex === 'female' && t.chin === 'square' ? 0.15 : 0.35);
  g(like('chin-out') * 0.35, 'chin-out', 'chin-in'); g(like('chin-long') * 0.35, 'chin-long', 'chin-short');
  g(like('mouth') * 0.45, 'mouth-wide', 'mouth-narrow'); g(like('lips') * 0.35 + (p.sex === 'female' ? 0.15 : -0.05), 'lips-full', 'lips-thin'); f('bow', me('bow') * 0.4);
  g(like('bones') * 0.5, 'bones-high', 'bones-low'); g((heavy - 0.45) * 1.1 + like('cheeks') * 0.2, 'cheeks-full', 'cheeks-hollow'); g((heavy - 0.5) * 0.7, 'fat', 'gaunt');
  g(t.eyeShape === 'wide' ? 0.15 : t.eyeShape === 'round' ? 0.05 : t.eyeShape === 'hooded' ? -0.35 : -0.25, 'eyes-round', 'eyes-narrow'); if (t.eyeShape === 'hooded') f('eyes-hooded', 0.5);
  g(like('eye-tilt') * 0.4, 'eyes-up', 'eyes-down'); g(like('eye-gap') * 0.35, 'eyes-apart', 'eyes-close'); g(like('eye-size') * 0.3 + (p.sex === 'female' ? 0.15 : 0), 'eyes-big', 'eyes-small');
  g(like('brows') * 0.35 + (p.sex === 'female' ? 0.12 : -0.05), 'brow-up', 'brow-down'); f('brow-soft', 0.35);
  f('ears-big', Math.max(0, like('ears')) * 0.4); f('ears-out', me('ears') * 0.4);
  if (me('cleft') > 0.85) f('cleft', 0.6);
  g(p.sex === 'male' ? like('neck') * 0.2 + 0.1 : -0.12, 'neck-thick', 'neck-thin');
  // Not a passport photograph: the least trace of being about to speak.
  add('grin', 0.16 + me('sunny') * 0.16); add('brows-lift', 0.05);
  const lines = clamp((p.age - 34) / 46);
  add('bags', clamp((p.age - 40) / 60) * 0.55 * (0.5 + me('bags'))); add('double', clamp(heavy - 0.6) * 1.2 + clamp((p.age - 60) / 60) * 0.3); add('lined', ages.old * 0.35);
  if (p.sex === 'female') add('shoulders-narrow', 0.6 * full); else add('shoulders-narrow', 0.4);

  // A flat drawing can be more orange than a face under a real sky.
  const grey = `#${Math.round(bright(t.skin) * 255).toString(16).padStart(2, '0').repeat(3)}`; const skin = blend(blend(t.skin, grey, 0.14), '#c99a80', light > 0.7 ? 0.3 : 0); const hairColour = p.looks?.dyed ?? t.hairColour;
  return {
    seed: fnv(`body:${p.id}`), age: p.age, sex: p.sex, era, mix, skin,
    lip: blend(blend(skin, light > 0.44 ? '#b4504c' : '#6e2f33', p.sex === 'female' && p.age > 15 ? 0.5 : 0.36), '#a89890', lines * 0.25),
    eye: t.eyeColour, hair: t.hair, hairColour, browColour: blend(blend(p.looks?.dyed ? t.hairColour : hairColour, '#1a1210', bright(hairColour) > 0.6 ? 0.35 : 0.15), '#b9b2a8', t.greyness * 0.3), brow: t.browWeight * (p.sex === 'male' ? 1.1 : 0.62) * clamp(p.age / 12, 0.3),
    tall: statureOf(p.sex, p.age, tall),
    ...(worn.beard ? { beard: worn.beard } : {}), ...(worn.glasses ? { glasses: worn.glasses } : {}), earrings: Boolean(worn.earrings || p.looks?.pierced), freckles: t.freckles, lines, ink: p.looks?.ink ?? [],
    wear: outfitOf(p, worn.clothes),
  };
}
