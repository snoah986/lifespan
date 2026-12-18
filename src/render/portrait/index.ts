/**
 * Procedural, ageing portraits as SVG strings (docs/UI_DESIGN.md, "Portraits"). Pure and deterministic: no RNG stream
 * is touched, every choice comes from a hash of the family and the person, so a face never changes between renders and
 * opening a profile can never shift a gameplay roll (AGENTS.md invariant 2).
 *
 * Built from parts. The family key decides the inherited features (skin, hair colour, face shape, nose, eyes), so
 * relatives resemble each other; the person's id varies them. Age reshapes the head (baby → child → adult), greys and
 * thins the hair and adds lines; the calendar year picks hair and clothes from the era.
 */

export interface PortraitInput {
  id: string;
  firstName: string;
  surname: string;
  sex: 'female' | 'male';
  age: number;
  year: number;
  familyKey?: string;
  dead?: boolean;
}

export function fnv(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** A small deterministic sequence from a seed (mulberry32), for picking parts. Cosmetic only. */
function picker(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo: number, hi: number) => lo + next() * (hi - lo),
    pick: <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length) % list.length]!,
    chance: (p: number) => next() < p,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Colour helpers

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
}
function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}
const shade = (c: string, t: number) => mix(c, '#000000', t);

const SKIN = ['#f6d7c3', '#efc3a4', '#e2a882', '#d0956c', '#b97a52', '#9a5f3c', '#7a4529', '#5c321d'] as const;
const HAIR = ['#1c1714', '#2e211a', '#4a3121', '#6b4428', '#8d5a2b', '#b07a3c', '#d4a862', '#a3401f'] as const;
const EYES = ['#3b2a1e', '#5a3d24', '#2f5a7a', '#4d6b3a', '#6e7f8c', '#2a1d15'] as const;

type Era = 'fifties' | 'sixties' | 'seventies' | 'eighties' | 'nineties' | 'noughties' | 'now';
/** Era wardrobes and haircuts, by decade of the year shown. */
function eraOf(year: number): Era {
  if (year < 1960) return 'fifties';
  if (year < 1970) return 'sixties';
  if (year < 1980) return 'seventies';
  if (year < 1990) return 'eighties';
  if (year < 2000) return 'nineties';
  if (year < 2015) return 'noughties';
  return 'now';
}
const CLOTHES: Record<Era, readonly string[]> = {
  fifties: ['#3b4250', '#5a4a3a', '#4a5560', '#6b5d4f', '#2f3a48'],
  sixties: ['#3f5f7a', '#7a3b3b', '#556b4f', '#c9b48a', '#2f3a48'],
  seventies: ['#b5652b', '#c49a2c', '#6b4a2b', '#7a6b3a', '#a04a3a'],
  eighties: ['#2a8a8a', '#b03a7a', '#3a5ab0', '#d0d0d0', '#2a2a3a'],
  nineties: ['#4a6a8a', '#2f4f3a', '#1e1e24', '#7a2f2f', '#8a8a6a'],
  noughties: ['#5a6470', '#2a3a5a', '#e6e2da', '#1e1e24', '#7a4a5a'],
  now: ['#3a4450', '#24303f', '#dcd8d0', '#1c1c20', '#5a6a5a', '#7a5a4a'],
};
export type Hair = 'wisps' | 'short' | 'side' | 'buzz' | 'mop' | 'long' | 'bob' | 'curls' | 'volume' | 'bun' | 'balding' | 'bald';
const HAIRCUTS: Record<'female' | 'male', Record<Era, readonly Hair[]>> = {
  female: {
    fifties: ['curls', 'bob', 'curls', 'bun'],
    sixties: ['bob', 'volume', 'long', 'bun'],
    seventies: ['long', 'long', 'curls', 'bob'],
    eighties: ['volume', 'volume', 'curls', 'long'],
    nineties: ['long', 'bob', 'bun', 'short'],
    noughties: ['long', 'long', 'bob', 'bun'],
    now: ['long', 'bun', 'bob', 'curls', 'short'],
  },
  male: {
    fifties: ['side', 'side', 'short'],
    sixties: ['side', 'mop', 'short'],
    seventies: ['mop', 'long', 'side'],
    eighties: ['short', 'side', 'volume', 'mop'],
    nineties: ['short', 'buzz', 'side', 'mop'],
    noughties: ['short', 'buzz', 'side'],
    now: ['short', 'buzz', 'side', 'curls'],
  },
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
const f = (n: number) => n.toFixed(1);

/** The inherited and personal features of a face, before it is drawn. Exposed for tests. */
export interface FaceTraits {
  skin: string;
  hairColour: string;
  hair: Hair;
  eyeColour: string;
  stage: 'baby' | 'child' | 'teen' | 'adult';
  greyness: number;
}

export function faceTraits(p: PortraitInput): FaceTraits & { familySeed: number; famWide: number; famLong: number; famNose: number } {
  const familySeed = fnv(`family:${p.familyKey ?? p.surname}`);
  const fam = picker(familySeed);
  const me = picker(fnv(`person:${p.id}`));
  const age = Math.max(0, Math.round(p.age));
  const era = eraOf(p.year);

  // Inherited: skin and hair from a family-centred spread, so siblings are close but not identical.
  const skinBase = Math.floor(fam.next() * SKIN.length);
  const skinIdx = Math.max(0, Math.min(SKIN.length - 1, skinBase + (me.chance(0.25) ? (me.chance(0.5) ? 1 : -1) : 0)));
  const darkSkin = skinIdx >= 5;
  let hairBase = darkSkin ? Math.floor(fam.next() * 3) : Math.floor(fam.next() * HAIR.length);
  if (me.chance(0.3)) hairBase = Math.max(0, Math.min(HAIR.length - 1, hairBase + (me.chance(0.5) ? 1 : -1)));
  const eyeColour = darkSkin ? EYES[fam.chance(0.5) ? 0 : 5]! : fam.pick(EYES);
  const famWide = fam.range(-1.5, 1.5);
  const famLong = fam.range(-1.5, 2);
  const famNose = fam.range(0.8, 1.25);
  const famGreyRate = fam.range(0.7, 1.3);
  const curlyFamily = darkSkin ? fam.chance(0.7) : fam.chance(0.15);
  const thinning = fam.next();

  let skin: string = SKIN[skinIdx]!;
  if (age >= 60) skin = mix(skin, '#c8b8a8', Math.min(0.18, (age - 60) / 160));
  const greyness = Math.max(0, Math.min(1, ((age - 38) / 40) * famGreyRate));
  const hairColour = mix(HAIR[hairBase]!, age >= 70 ? '#e8e6e2' : '#b9b6b0', greyness);
  const stage = age < 3 ? 'baby' : age < 13 ? 'child' : age < 19 ? 'teen' : 'adult';

  // Haircut: babies have wisps; older men may thin; otherwise the era's pool, held steady within one era.
  const cut = picker(fnv(`${p.id}:${era}`));
  let hair: Hair = stage === 'baby' ? 'wisps' : cut.pick(HAIRCUTS[p.sex][era]);
  if (stage === 'child' && p.sex === 'male' && (hair === 'long' || hair === 'volume')) hair = 'mop';
  if (curlyFamily && stage !== 'baby' && (hair === 'long' || hair === 'side' || hair === 'mop' || hair === 'volume')) hair = p.sex === 'female' ? 'curls' : 'short';
  if (p.sex === 'male' && age >= 40) {
    if (age >= 55 && thinning < 0.35) hair = 'bald';
    else if (thinning < 0.55) hair = 'balding';
  }
  if (p.sex === 'female' && age >= 65 && (hair === 'long' || hair === 'volume')) hair = cut.chance(0.5) ? 'bun' : 'curls';
  return { skin, hairColour, hair, eyeColour, stage, greyness, familySeed, famWide, famLong, famNose };
}

// ---------------------------------------------------------------------------------------------------------------------

export function portraitSvg(p: PortraitInput): string {
  const t = faceTraits(p);
  const me = picker(fnv(`person:${p.id}:draw`));
  const fam = picker(t.familySeed ^ 0x9e3779b9);
  const age = Math.max(0, Math.round(p.age));
  const era = eraOf(p.year);
  const { skin, hairColour, hair, eyeColour, famWide, famLong, famNose } = t;
  const skinShadow = shade(skin, 0.18);
  const line = shade(skin, 0.42);

  const baby = t.stage === 'baby';
  const child = t.stage === 'child';
  const teen = t.stage === 'teen';
  const cx = 50;
  const rx = baby ? 19 : child ? 17.5 : teen ? 16.5 + famWide * 0.6 : 16.5 + famWide + me.range(-0.6, 0.6);
  const ry = baby ? 18.5 : child ? 19.5 : teen ? 21 + famLong * 0.6 : 21.5 + famLong + me.range(-0.6, 0.6);
  const cy = baby ? 53 : child ? 50 : 47;
  const top = cy - ry;
  const eyeY = baby ? cy + 3 : child ? cy + 1.5 : cy - 1;
  const eyeGap = (baby || child ? 7 : 6.8) + me.range(-0.5, 0.6) + famWide * 0.2;
  const eyeR = baby ? 2.6 : child ? 2.4 : 2.1;

  // Clothes and background.
  const kidColours = ['#e07a5f', '#3d85c6', '#f2cc8f', '#81b29a', '#b5838d', '#6d9dc5'];
  const clothes = baby ? me.pick(['#f1e3d3', '#d8e6f0', '#f0d8e0', '#e6efd8']) : child ? me.pick(kidColours) : me.pick(CLOTHES[era]);
  const bgHue = t.familySeed % 360;
  const bg = p.dead ? '#2a2a2a' : `hsl(${bgHue} 22% 26%)`;
  const bg2 = p.dead ? '#1a1a1a' : `hsl(${bgHue} 26% 15%)`;

  const parts: string[] = [];
  const clip = `pc${fnv(`${p.id}:${age}:${p.year}`).toString(36)}`;
  parts.push(`<defs><clipPath id="${clip}"><circle cx="50" cy="50" r="50"/></clipPath><radialGradient id="${clip}g" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${bg2}"/></radialGradient></defs>`);
  parts.push(`<g clip-path="url(#${clip})"><rect width="100" height="100" fill="url(#${clip}g)"/><g transform="translate(50 56) scale(1.24) translate(-50 -50)">`);

  // Hair behind the head (long styles).
  const back = backHair(hair, cx, cy, rx, ry, top);
  if (back) parts.push(`<path d="${back}" fill="${shade(hairColour, 0.12)}"/>`);

  // Body and neck.
  const neckTop = cy + ry - 6;
  const shoulderY = baby ? 86 : cy + ry + 9;
  parts.push(`<rect x="${f(cx - (baby ? 5 : 6.5))}" y="${f(neckTop)}" width="${baby ? 10 : 13}" height="${f(shoulderY - neckTop + 4)}" fill="${skinShadow}"/>`);
  const bodyW = baby ? 30 : child ? 34 : 40;
  parts.push(`<path d="M${f(cx - bodyW)},100 Q${f(cx - bodyW + 2)},${f(shoulderY)} ${f(cx - 9)},${f(shoulderY - 2)} L${f(cx + 9)},${f(shoulderY - 2)} Q${f(cx + bodyW - 2)},${f(shoulderY)} ${f(cx + bodyW)},100 Z" fill="${clothes}"/>`);
  if (!baby) {
    const formal = !child && (era === 'fifties' || era === 'sixties') && p.sex === 'male';
    if (formal) {
      parts.push(`<path d="M${f(cx - 9)},${f(shoulderY - 2)} L${f(cx)},${f(shoulderY + 10)} L${f(cx + 9)},${f(shoulderY - 2)} Z" fill="#e8e4da"/>`);
      parts.push(`<path d="M${f(cx - 1.6)},${f(shoulderY + 1)} L${f(cx + 1.6)},${f(shoulderY + 1)} L${f(cx + 2.2)},${f(shoulderY + 12)} L${f(cx)},${f(shoulderY + 14)} L${f(cx - 2.2)},${f(shoulderY + 12)} Z" fill="${shade(clothes, 0.35)}"/>`);
    } else {
      parts.push(`<path d="M${f(cx - 8)},${f(shoulderY - 2)} Q${f(cx)},${f(shoulderY + 6)} ${f(cx + 8)},${f(shoulderY - 2)}" fill="none" stroke="${shade(clothes, 0.3)}" stroke-width="1.4"/>`);
    }
  }

  // Ears, head.
  parts.push(`<ellipse cx="${f(cx - rx + 0.5)}" cy="${f(eyeY + 2.5)}" rx="2.6" ry="4" fill="${skinShadow}"/>`);
  parts.push(`<ellipse cx="${f(cx + rx - 0.5)}" cy="${f(eyeY + 2.5)}" rx="2.6" ry="4" fill="${skinShadow}"/>`);
  const jaw = baby || child ? 1 : p.sex === 'male' ? 0.9 : 0.94;
  parts.push(`<path d="M${f(cx - rx)},${f(cy - 2)} C${f(cx - rx)},${f(top - 2)} ${f(cx + rx)},${f(top - 2)} ${f(cx + rx)},${f(cy - 2)} C${f(cx + rx)},${f(cy + ry * 0.55)} ${f(cx + rx * jaw * 0.55)},${f(cy + ry)} ${f(cx)},${f(cy + ry)} C${f(cx - rx * jaw * 0.55)},${f(cy + ry)} ${f(cx - rx)},${f(cy + ry * 0.55)} ${f(cx - rx)},${f(cy - 2)} Z" fill="${skin}"/>`);
  // A soft shadow down one side gives the face some form.
  parts.push(`<path d="M${f(cx + rx * 0.35)},${f(top + 3)} C${f(cx + rx + 1)},${f(top + 6)} ${f(cx + rx + 0.5)},${f(cy + ry * 0.6)} ${f(cx + 2)},${f(cy + ry - 0.3)} C${f(cx + rx * 0.8)},${f(cy + ry * 0.4)} ${f(cx + rx * 0.8)},${f(top + 8)} ${f(cx + rx * 0.35)},${f(top + 3)} Z" fill="${skinShadow}" opacity="0.35"/>`);
  if (baby || child) parts.push(`<ellipse cx="${f(cx - eyeGap - 1)}" cy="${f(eyeY + 6)}" rx="3" ry="1.8" fill="#e07a6a" opacity="0.22"/><ellipse cx="${f(cx + eyeGap + 1)}" cy="${f(eyeY + 6)}" rx="3" ry="1.8" fill="#e07a6a" opacity="0.22"/>`);

  // Eyes and brows.
  const lids = age >= 60 ? 0.75 : 1;
  const browColour = mix(hairColour, skin, baby ? 0.6 : 0.15);
  const browY = eyeY - (baby ? 4.5 : 5) - me.range(-0.3, 0.5);
  const browTilt = me.range(-0.6, 0.8);
  for (const side of [-1, 1]) {
    const ex = cx + side * eyeGap;
    parts.push(`<ellipse cx="${f(ex)}" cy="${f(eyeY)}" rx="${f(eyeR * 1.45)}" ry="${f(eyeR * lids)}" fill="#f4f1ea"/>`);
    parts.push(`<circle cx="${f(ex)}" cy="${f(eyeY + 0.1)}" r="${f(eyeR * 0.78)}" fill="${eyeColour}"/>`);
    parts.push(`<circle cx="${f(ex)}" cy="${f(eyeY + 0.1)}" r="${f(eyeR * 0.36)}" fill="#120d0a"/>`);
    parts.push(`<circle cx="${f(ex + 0.6)}" cy="${f(eyeY - 0.6)}" r="0.45" fill="#fff" opacity="0.85"/>`);
    if (age >= 60) parts.push(`<path d="M${f(ex - eyeR * 1.5)},${f(eyeY - eyeR * 0.5)} Q${f(ex)},${f(eyeY - eyeR * 1.2)} ${f(ex + eyeR * 1.5)},${f(eyeY - eyeR * 0.5)}" fill="${skin}"/>`);
    // Inner end lower or higher by the person's tilt; outer end follows the arch.
    parts.push(`<path d="M${f(ex - side * 3.6)},${f(browY + browTilt)} Q${f(ex)},${f(browY - 1.2)} ${f(ex + side * 3.6)},${f(browY + 0.5)}" fill="none" stroke="${browColour}" stroke-width="${f(baby ? 0.8 : p.sex === 'male' ? 1.6 : 1.2)}" stroke-linecap="round"/>`);
  }

  // Nose and mouth.
  const noseLen = (baby ? 3 : child ? 4.5 : 6.5) * famNose;
  parts.push(`<path d="M${f(cx - 0.4)},${f(eyeY + 2)} Q${f(cx - 2.4 * famNose)},${f(eyeY + noseLen)} ${f(cx - 0.2)},${f(eyeY + noseLen + 0.8)} Q${f(cx + 1.4)},${f(eyeY + noseLen + 1)} ${f(cx + 2)},${f(eyeY + noseLen)}" fill="none" stroke="${line}" stroke-width="0.9" stroke-linecap="round" opacity="0.75"/>`);
  const mouthY = baby ? cy + 9 : child ? cy + 10.5 : eyeY + noseLen + 5.2;
  const mouthW = (baby ? 3 : child ? 4 : 4.8) + me.range(-0.5, 0.9);
  const smile = me.range(0.3, 1.8) - (age >= 70 ? 0.6 : 0);
  const lip = p.sex === 'female' && !child && !baby ? mix(shade(skin, 0.25), '#a0464a', 0.4) : shade(skin, 0.35);
  parts.push(`<path d="M${f(cx - mouthW)},${f(mouthY)} Q${f(cx)},${f(mouthY + smile * 1.4)} ${f(cx + mouthW)},${f(mouthY)}" fill="none" stroke="${lip}" stroke-width="1.3" stroke-linecap="round"/>`);

  // Lines that come with the years.
  if (age >= 45) {
    const o = Math.min(0.55, (age - 40) / 70);
    parts.push(`<g fill="none" stroke="${line}" stroke-width="0.6" stroke-linecap="round" opacity="${f(o)}">`);
    parts.push(`<path d="M${f(cx - eyeGap - 4.5)},${f(eyeY - 0.5)} l-1.6,-1 M${f(cx - eyeGap - 4.5)},${f(eyeY + 0.8)} l-1.8,0.6 M${f(cx + eyeGap + 4.5)},${f(eyeY - 0.5)} l1.6,-1 M${f(cx + eyeGap + 4.5)},${f(eyeY + 0.8)} l1.8,0.6"/>`);
    if (age >= 55) parts.push(`<path d="M${f(cx - 6)},${f(top + 7)} q6,-1.2 12,0 M${f(cx - 5)},${f(top + 9.2)} q5,-1 10,0"/>`);
    if (age >= 62) parts.push(`<path d="M${f(cx - 4.2)},${f(eyeY + noseLen + 1)} q-1.4,3 -0.6,5.6 M${f(cx + 4.2)},${f(eyeY + noseLen + 1)} q1.4,3 0.6,5.6"/>`);
    parts.push(`</g>`);
  }

  // Facial hair: some men, more in the seventies, never on boys.
  if (p.sex === 'male' && age >= 20) {
    const beardOdds = era === 'seventies' ? 0.45 : era === 'fifties' ? 0.12 : era === 'now' ? 0.35 : 0.2;
    const beard = picker(fnv(`${p.id}:beard:${era}`));
    if (beard.chance(beardOdds)) {
      const style = beard.pick(['moustache', 'stubble', 'full'] as const);
      const bc = shade(hairColour, 0.05);
      if (style === 'moustache') parts.push(`<path d="M${f(cx - mouthW - 0.6)},${f(mouthY - 1.2)} Q${f(cx)},${f(mouthY - 4)} ${f(cx + mouthW + 0.6)},${f(mouthY - 1.2)} Q${f(cx)},${f(mouthY - 2)} ${f(cx - mouthW - 0.6)},${f(mouthY - 1.2)} Z" fill="${bc}"/>`);
      else if (style === 'stubble') parts.push(`<path d="M${f(cx - rx + 1.5)},${f(eyeY + 6)} C${f(cx - rx + 2)},${f(cy + ry * 0.9)} ${f(cx + rx - 2)},${f(cy + ry * 0.9)} ${f(cx + rx - 1.5)},${f(eyeY + 6)} C${f(cx + rx * 0.5)},${f(cy + ry + 1)} ${f(cx - rx * 0.5)},${f(cy + ry + 1)} ${f(cx - rx + 1.5)},${f(eyeY + 6)} Z" fill="${bc}" opacity="0.22"/>`);
      else parts.push(`<path d="M${f(cx - rx + 0.5)},${f(eyeY + 4)} C${f(cx - rx)},${f(cy + ry + 2)} ${f(cx - 5)},${f(cy + ry + 5)} ${f(cx)},${f(cy + ry + 5)} C${f(cx + 5)},${f(cy + ry + 5)} ${f(cx + rx)},${f(cy + ry + 2)} ${f(cx + rx - 0.5)},${f(eyeY + 4)} C${f(cx + rx * 0.6)},${f(mouthY + 1)} ${f(cx + 3)},${f(mouthY - 3)} ${f(cx)},${f(mouthY - 3)} C${f(cx - 3)},${f(mouthY - 3)} ${f(cx - rx * 0.6)},${f(mouthY + 1)} ${f(cx - rx + 0.5)},${f(eyeY + 4)} Z" fill="${bc}" opacity="0.92"/><path d="M${f(cx - mouthW + 0.5)},${f(mouthY + 0.2)} Q${f(cx)},${f(mouthY + 1.6)} ${f(cx + mouthW - 0.5)},${f(mouthY + 0.2)}" fill="none" stroke="${lip}" stroke-width="1.1"/>`);
    }
  }

  // Hair in front.
  const front = frontHair(hair, cx, cy, rx, top, me.next());
  if (front) parts.push(`<path d="${front}" fill="${hairColour}"/>`);
  if (hair === 'curls' || hair === 'volume') {
    const tex = picker(fnv(`${p.id}:curls`));
    const dots: string[] = [];
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * (1.05 + tex.next() * 0.9);
      const r = (hair === 'volume' ? rx + 5 : rx + 2) * tex.range(0.75, 1);
      dots.push(`<circle cx="${f(cx + Math.cos(a) * r)}" cy="${f(cy - 3 + Math.sin(a) * (ry * 0.95))}" r="${f(tex.range(2, 3.6))}"/>`);
    }
    parts.push(`<g fill="${shade(hairColour, 0.1)}" opacity="0.8">${dots.join('')}</g>`);
  }

  // Glasses: more likely with age, a little inherited.
  const glassesOdds = age < 8 ? 0 : age < 40 ? 0.12 : age < 60 ? 0.35 : 0.6;
  if (picker(fnv(`${p.id}:glasses`)).next() < glassesOdds * fam.range(0.7, 1.3)) {
    const gr = eyeR * 1.9;
    const frame = me.pick(['#1a1a1a', '#5a3a22', '#8a8a8a', '#2a2a3a']);
    parts.push(`<g fill="none" stroke="${frame}" stroke-width="0.9"><circle cx="${f(cx - eyeGap)}" cy="${f(eyeY)}" r="${f(gr)}"/><circle cx="${f(cx + eyeGap)}" cy="${f(eyeY)}" r="${f(gr)}"/><path d="M${f(cx - eyeGap + gr)},${f(eyeY - 0.4)} Q${f(cx)},${f(eyeY - 1.6)} ${f(cx + eyeGap - gr)},${f(eyeY - 0.4)}"/></g>`);
  }

  parts.push(`</g></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>${esc(`${p.firstName} ${p.surname}`)}</title>${parts.join('')}</svg>`;
}

function backHair(hair: Hair, cx: number, cy: number, rx: number, ry: number, top: number): string | undefined {
  switch (hair) {
    case 'long':
      return `M${f(cx - rx - 3)},${f(cy - 4)} C${f(cx - rx - 6)},${f(top - 4)} ${f(cx + rx + 6)},${f(top - 4)} ${f(cx + rx + 3)},${f(cy - 4)} C${f(cx + rx + 5)},${f(cy + ry)} ${f(cx + rx + 4)},${f(cy + ry + 14)} ${f(cx + rx - 2)},${f(cy + ry + 18)} L${f(cx - rx + 2)},${f(cy + ry + 18)} C${f(cx - rx - 4)},${f(cy + ry + 14)} ${f(cx - rx - 5)},${f(cy + ry)} ${f(cx - rx - 3)},${f(cy - 4)} Z`;
    case 'bob':
      return `M${f(cx - rx - 3)},${f(cy - 4)} C${f(cx - rx - 5)},${f(top - 4)} ${f(cx + rx + 5)},${f(top - 4)} ${f(cx + rx + 3)},${f(cy - 4)} L${f(cx + rx + 3)},${f(cy + ry * 0.55)} Q${f(cx + rx)},${f(cy + ry * 0.7)} ${f(cx + rx - 3)},${f(cy + ry * 0.6)} L${f(cx - rx + 3)},${f(cy + ry * 0.6)} Q${f(cx - rx)},${f(cy + ry * 0.7)} ${f(cx - rx - 3)},${f(cy + ry * 0.55)} Z`;
    case 'volume':
      return `M${f(cx - rx - 8)},${f(cy + 6)} C${f(cx - rx - 12)},${f(top - 10)} ${f(cx + rx + 12)},${f(top - 10)} ${f(cx + rx + 8)},${f(cy + 6)} C${f(cx + rx + 8)},${f(cy + ry * 0.7)} ${f(cx - rx - 8)},${f(cy + ry * 0.7)} ${f(cx - rx - 8)},${f(cy + 6)} Z`;
    case 'curls':
      return `M${f(cx - rx - 4)},${f(cy + 2)} C${f(cx - rx - 7)},${f(top - 6)} ${f(cx + rx + 7)},${f(top - 6)} ${f(cx + rx + 4)},${f(cy + 2)} C${f(cx + rx + 3)},${f(cy + ry * 0.45)} ${f(cx - rx - 3)},${f(cy + ry * 0.45)} ${f(cx - rx - 4)},${f(cy + 2)} Z`;
    case 'bun':
      return `M${f(cx - 6)},${f(top - 1)} a6,5.5 0 1,1 12,0 a6,5.5 0 1,1 -12,0 Z`;
    default:
      return undefined;
  }
}

function frontHair(hair: Hair, cx: number, cy: number, rx: number, top: number, flip: number): string | undefined {
  const L = cx - rx;
  const R = cx + rx;
  const dir = flip < 0.5 ? -1 : 1;
  switch (hair) {
    case 'wisps':
      return `M${f(cx - 6)},${f(top + 2.5)} Q${f(cx - 2)},${f(top - 2)} ${f(cx + 1)},${f(top + 1.5)} Q${f(cx + 3)},${f(top - 1.5)} ${f(cx + 6)},${f(top + 2.5)} Q${f(cx)},${f(top + 0.5)} ${f(cx - 6)},${f(top + 2.5)} Z`;
    case 'buzz':
      return `M${f(L + 0.5)},${f(cy - 5)} C${f(L)},${f(top - 1.5)} ${f(R)},${f(top - 1.5)} ${f(R - 0.5)},${f(cy - 5)} C${f(R - 2)},${f(top + 4)} ${f(L + 2)},${f(top + 4)} ${f(L + 0.5)},${f(cy - 5)} Z`;
    case 'short':
      return `M${f(L - 0.5)},${f(cy - 3)} C${f(L - 1.5)},${f(top - 4)} ${f(R + 1.5)},${f(top - 4)} ${f(R + 0.5)},${f(cy - 3)} C${f(R - 1)},${f(top + 6)} ${f(cx + 4)},${f(top + 5)} ${f(cx)},${f(top + 6.5)} C${f(cx - 4)},${f(top + 5)} ${f(L + 1)},${f(top + 6)} ${f(L - 0.5)},${f(cy - 3)} Z`;
    case 'side':
      return `M${f(L - 0.5)},${f(cy - 3)} C${f(L - 1.5)},${f(top - 5)} ${f(R + 1.5)},${f(top - 5)} ${f(R + 0.5)},${f(cy - 3)} C${f(R - 1)},${f(top + 7)} ${f(cx + dir * 6)},${f(top + 4)} ${f(cx + dir * 3)},${f(top + 2.5)} C${f(cx - dir * 4)},${f(top + 7)} ${f(L + 1)},${f(top + 8)} ${f(L - 0.5)},${f(cy - 3)} Z`;
    case 'mop':
      return `M${f(L - 2)},${f(cy - 1)} C${f(L - 3)},${f(top - 6)} ${f(R + 3)},${f(top - 6)} ${f(R + 2)},${f(cy - 1)} C${f(R)},${f(cy - 7)} ${f(cx + 7)},${f(top + 10)} ${f(cx)},${f(top + 10.5)} C${f(cx - 7)},${f(top + 10)} ${f(L)},${f(cy - 7)} ${f(L - 2)},${f(cy - 1)} Z`;
    case 'long':
    case 'bob':
      return `M${f(L - 1.5)},${f(cy + 2)} C${f(L - 2)},${f(top - 5)} ${f(R + 2)},${f(top - 5)} ${f(R + 1.5)},${f(cy + 2)} C${f(R - 1)},${f(cy - 6)} ${f(cx + 5)},${f(top + 5)} ${f(cx + dir * 1.5)},${f(top + 3)} C${f(cx - 5)},${f(top + 5)} ${f(L + 1)},${f(cy - 6)} ${f(L - 1.5)},${f(cy + 2)} Z`;
    case 'curls':
    case 'volume':
      return `M${f(L - 2)},${f(cy - 1)} C${f(L - 3)},${f(top - 6)} ${f(R + 3)},${f(top - 6)} ${f(R + 2)},${f(cy - 1)} C${f(R - 1)},${f(top + 7)} ${f(cx + 6)},${f(top + 6)} ${f(cx)},${f(top + 7.5)} C${f(cx - 6)},${f(top + 6)} ${f(L + 1)},${f(top + 7)} ${f(L - 2)},${f(cy - 1)} Z`;
    case 'bun':
      return `M${f(L - 0.5)},${f(cy - 2)} C${f(L - 1.5)},${f(top - 4)} ${f(R + 1.5)},${f(top - 4)} ${f(R + 0.5)},${f(cy - 2)} C${f(R - 1.5)},${f(top + 5)} ${f(cx + 3)},${f(top + 3)} ${f(cx)},${f(top + 3.5)} C${f(cx - 3)},${f(top + 3)} ${f(L + 1.5)},${f(top + 5)} ${f(L - 0.5)},${f(cy - 2)} Z`;
    case 'balding':
      return `M${f(L - 0.8)},${f(cy - 1)} C${f(L - 1.2)},${f(top + 6)} ${f(cx - 8)},${f(top + 1)} ${f(cx - 4)},${f(top + 0.5)} C${f(cx - 9)},${f(top + 5)} ${f(L + 2)},${f(cy - 8)} ${f(L + 1.5)},${f(cy - 1)} Z M${f(R + 0.8)},${f(cy - 1)} C${f(R + 1.2)},${f(top + 6)} ${f(cx + 8)},${f(top + 1)} ${f(cx + 4)},${f(top + 0.5)} C${f(cx + 9)},${f(top + 5)} ${f(R - 2)},${f(cy - 8)} ${f(R - 1.5)},${f(cy - 1)} Z`;
    case 'bald':
      return `M${f(L - 0.6)},${f(cy - 1)} C${f(L - 0.8)},${f(cy - 8)} ${f(L + 0.5)},${f(cy - 10)} ${f(L + 2)},${f(cy - 9)} L${f(L + 1.5)},${f(cy - 1)} Z M${f(R + 0.6)},${f(cy - 1)} C${f(R + 0.8)},${f(cy - 8)} ${f(R - 0.5)},${f(cy - 10)} ${f(R - 2)},${f(cy - 9)} L${f(R - 1.5)},${f(cy - 1)} Z`;
  }
}
