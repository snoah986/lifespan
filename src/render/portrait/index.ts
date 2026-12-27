/**
 * Procedural, ageing portraits as SVG strings (docs/UI_DESIGN.md, "Portraits"). Pure and deterministic: no RNG stream
 * is touched, every choice comes from a hash of the family and the person, so a face never changes between renders and
 * opening a profile can never shift a gameplay roll (AGENTS.md invariant 2).
 *
 * Built from parts. The family key decides the inherited features (skin, hair colour, face shape, nose, eyes), so
 * relatives resemble each other; the person's id varies them. Age reshapes the head (baby → child → adult → elder),
 * greys and thins the hair and adds lines; the calendar year picks hair and clothes from the era; an optional city
 * adds a backdrop silhouette and a scarf accent. The city never changes the face itself: the same person always gets
 * the same face.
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
  /** Optional place, e.g. 'london', 'new_york', 'berlin'. Adds a backdrop silhouette and scarf accent only. */
  city?: string;
  /** Changes a person made to themselves: tattoos that show, dyed hair, pierced ears. */
  looks?: { ink?: readonly string[]; dyed?: string; pierced?: boolean };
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

export type Era = 'fifties' | 'sixties' | 'seventies' | 'eighties' | 'nineties' | 'noughties' | 'now';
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
/** Public alias for tests and previews: which decade wardrobe a calendar year uses. */
export const portraitEra: (year: number) => Era = eraOf;

const CLOTHES: Record<Era, readonly string[]> = {
  fifties: ['#3b4250', '#5a4a3a', '#4a5560', '#6b5d4f', '#2f3a48'],
  sixties: ['#3f5f7a', '#7a3b3b', '#556b4f', '#c9b48a', '#2f3a48'],
  seventies: ['#b5652b', '#c49a2c', '#6b4a2b', '#7a6b3a', '#a04a3a'],
  eighties: ['#2a8a8a', '#b03a7a', '#3a5ab0', '#d0d0d0', '#2a2a3a'],
  nineties: ['#4a6a8a', '#2f4f3a', '#1e1e24', '#7a2f2f', '#8a8a6a'],
  noughties: ['#5a6470', '#2a3a5a', '#e6e2da', '#1e1e24', '#7a4a5a'],
  now: ['#3a4450', '#24303f', '#dcd8d0', '#1c1c20', '#5a6a5a', '#7a5a4a'],
};
export type Hair =
  | 'wisps'
  | 'short'
  | 'side'
  | 'buzz'
  | 'crop'
  | 'mop'
  | 'long'
  | 'bob'
  | 'pixie'
  | 'ponytail'
  | 'afro'
  | 'curls'
  | 'volume'
  | 'bun'
  | 'balding'
  | 'bald';
const HAIRCUTS: Record<'female' | 'male', Record<Era, readonly Hair[]>> = {
  female: {
    fifties: ['curls', 'bob', 'curls', 'bun', 'ponytail'],
    sixties: ['bob', 'volume', 'long', 'bun', 'pixie'],
    seventies: ['long', 'long', 'curls', 'bob', 'ponytail', 'afro'],
    eighties: ['volume', 'volume', 'curls', 'long', 'pixie'],
    nineties: ['long', 'bob', 'bun', 'short', 'ponytail'],
    noughties: ['long', 'long', 'bob', 'bun', 'pixie'],
    now: ['long', 'bun', 'bob', 'curls', 'short', 'pixie', 'afro'],
  },
  male: {
    fifties: ['side', 'side', 'short', 'crop'],
    sixties: ['side', 'mop', 'short', 'crop'],
    seventies: ['mop', 'long', 'side', 'afro'],
    eighties: ['short', 'side', 'volume', 'mop', 'crop'],
    nineties: ['short', 'buzz', 'side', 'mop', 'crop'],
    noughties: ['short', 'buzz', 'side', 'crop'],
    now: ['short', 'buzz', 'side', 'curls', 'crop', 'afro'],
  },
};

/** Backdrop and prop shifts per era: the same person still gets the same face, the room around them changes. */
const ERA_LOOK: Record<Era, { readonly hueShift: number; readonly sat: number; readonly light: number; readonly accent: string; readonly pattern: 'plain' | 'stripe' | 'check' | 'bold' }> = {
  fifties: { hueShift: -12, sat: 0.72, light: 0.94, accent: '#d8c9a8', pattern: 'plain' },
  sixties: { hueShift: 14, sat: 0.9, light: 1.0, accent: '#e8c07a', pattern: 'stripe' },
  seventies: { hueShift: 30, sat: 1.05, light: 1.02, accent: '#d9a441', pattern: 'stripe' },
  eighties: { hueShift: 52, sat: 1.15, light: 1.05, accent: '#e060a0', pattern: 'bold' },
  nineties: { hueShift: 8, sat: 0.85, light: 0.96, accent: '#7a9ab8', pattern: 'check' },
  noughties: { hueShift: -4, sat: 0.7, light: 1.0, accent: '#c8d0d8', pattern: 'plain' },
  now: { hueShift: 0, sat: 0.78, light: 0.95, accent: '#9fb2c4', pattern: 'plain' },
};

export type CityKey = 'london' | 'new_york' | 'berlin' | 'other';
/** City cues: a silhouette behind the head and a scarf accent. Never a change to the face. */
export const CITY_CUES: Readonly<Record<CityKey, { readonly label: string; readonly accent: string }>> = {
  london: { label: 'London', accent: '#b23a2e' },
  new_york: { label: 'New York', accent: '#e0b23a' },
  berlin: { label: 'Berlin', accent: '#c9782a' },
  other: { label: 'Elsewhere', accent: '#8a9aa8' },
};

/** Normalise a city name or id to its cue. Returns null when no city was given. */
export function cityCueOf(city?: string): CityKey | null {
  if (!city) return null;
  const c = city.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!c) return null;
  if (c.includes('london')) return 'london';
  if (c.includes('new_york') || c === 'nyc' || c === 'ny' || c.includes('new_york_city')) return 'new_york';
  if (c.includes('berlin')) return 'berlin';
  return 'other';
}

export type FaceShape = 'oval' | 'round' | 'square' | 'long' | 'heart';
export type EyeShape = 'round' | 'almond' | 'hooded' | 'wide';
export type ChinShape = 'round' | 'square' | 'pointed';
export type AgeStage = 'baby' | 'child' | 'teen' | 'adult' | 'middle' | 'senior' | 'elder';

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
  stage: AgeStage;
  greyness: number;
  faceShape: FaceShape;
  eyeShape: EyeShape;
  chin: ChinShape;
  /** Brow thickness multiplier (family trait). */
  browWeight: number;
  freckles: boolean;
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

  // Face shape: inherited proportions, nudged by the person.
  const shapeW = famWide + me.range(-0.45, 0.45);
  const shapeL = famLong + me.range(-0.45, 0.45);
  const faceShape: FaceShape =
    shapeW > 0.8 && shapeL > 0.45
      ? 'square'
      : shapeW > 0.75
        ? 'round'
        : shapeL > 0.85
          ? 'long'
          : shapeL < -0.35 && shapeW < 0.35
            ? 'heart'
            : 'oval';
  const chin: ChinShape = faceShape === 'square' ? 'square' : faceShape === 'heart' || faceShape === 'long' ? 'pointed' : 'round';
  const eyeFam = picker(fnv(`eyes:${familySeed}`));
  const eyeBase = eyeFam.pick(['round', 'almond', 'hooded', 'wide'] as const);
  const eyeShape: EyeShape = me.chance(0.3) ? (eyeBase === 'round' ? 'almond' : eyeBase === 'almond' ? 'round' : eyeBase) : eyeBase;
  const browWeight = fam.range(0.75, 1.35);
  const freckleFam = fam.chance(0.32);
  const freckles = freckleFam && me.chance(0.65);

  let skin: string = SKIN[skinIdx]!;
  if (age >= 60) skin = mix(skin, '#c8b8a8', Math.min(0.18, (age - 60) / 160));
  const greyness = Math.max(0, Math.min(1, ((age - 38) / 40) * famGreyRate));
  const hairColour = mix(HAIR[hairBase]!, age >= 70 ? '#e8e6e2' : '#b9b6b0', greyness);
  const stage: AgeStage =
    age < 3 ? 'baby' : age < 13 ? 'child' : age < 19 ? 'teen' : age < 45 ? 'adult' : age < 65 ? 'middle' : age < 80 ? 'senior' : 'elder';

  // Haircut: babies have wisps; older men may thin; otherwise the era's pool, held steady within one era.
  const cut = picker(fnv(`${p.id}:${era}`));
  let hair: Hair = stage === 'baby' ? 'wisps' : cut.pick(HAIRCUTS[p.sex][era]);
  if (stage === 'child' && p.sex === 'male' && (hair === 'long' || hair === 'volume' || hair === 'ponytail')) hair = 'mop';
  if (curlyFamily && stage !== 'baby' && (hair === 'long' || hair === 'side' || hair === 'mop' || hair === 'volume' || hair === 'pixie' || hair === 'crop')) {
    hair = p.sex === 'female' ? (era === 'now' || era === 'seventies' ? 'curls' : 'curls') : 'short';
  }
  if (p.sex === 'male' && age >= 40) {
    if (age >= 55 && thinning < 0.35) hair = 'bald';
    else if (age >= 78 && thinning < 0.5) hair = 'bald';
    else if (thinning < 0.55) hair = 'balding';
  }
  if (p.sex === 'female' && age >= 65 && (hair === 'long' || hair === 'volume' || hair === 'ponytail')) {
    hair = cut.chance(0.5) ? 'bun' : 'curls';
  }
  // Children keep short cuts in any era.
  if (stage === 'child' && (hair === 'afro' || hair === 'bob' || hair === 'bun')) {
    hair = p.sex === 'female' ? (hair === 'afro' ? 'afro' : 'ponytail') : 'crop';
  }
  return { skin, hairColour, hair, eyeColour, stage, greyness, faceShape, eyeShape, chin, browWeight, freckles, familySeed, famWide, famLong, famNose };
}

// ---------------------------------------------------------------------------------------------------------------------
// Backdrop motifs

function cityBackdrop(city: CityKey, accent: string): string {
  const out: string[] = [];
  const dark = 'rgba(0,0,0,0.28)';
  switch (city) {
    case 'london': {
      // Low terraced roofline with chimneys on both sides of the head.
      out.push(`<path d="M0,100 L0,84 L8,84 L8,78 L20,78 L20,84 L28,84 L28,80 L34,80 L34,100 Z" fill="${dark}"/>`);
      out.push(`<path d="M66,100 L66,80 L72,80 L72,83 L82,83 L82,77 L92,77 L92,82 L100,82 L100,100 Z" fill="${dark}"/>`);
      out.push(`<rect x="12" y="73" width="3" height="5" fill="${dark}"/><rect x="86" y="72" width="3" height="5" fill="${dark}"/>`);
      break;
    }
    case 'new_york': {
      // Tall blocks and a rooftop water tower.
      out.push(`<path d="M0,100 L0,62 L9,62 L9,72 L16,72 L16,58 L26,58 L26,100 Z" fill="${dark}"/>`);
      out.push(`<path d="M74,100 L74,64 L82,64 L82,54 L92,54 L92,68 L100,68 L100,100 Z" fill="${dark}"/>`);
      out.push(`<rect x="68" y="48" width="8" height="8" fill="${dark}"/><rect x="66" y="46" width="12" height="3" fill="${dark}"/><rect x="71" y="56" width="2" height="8" fill="${dark}"/>`);
      break;
    }
    case 'berlin': {
      // TV tower sphere and spire, plus a low wall line.
      out.push(`<rect x="84" y="30" width="1.6" height="44" fill="${dark}"/>`);
      out.push(`<circle cx="84.8" cy="52" r="5.2" fill="${dark}"/>`);
      out.push(`<path d="M84.8,30 L83.6,22 L86,22 Z" fill="${dark}"/>`);
      out.push(`<path d="M0,100 L0,86 L22,86 L22,90 L32,90 L32,100 Z" fill="${dark}"/>`);
      out.push(`<path d="M56,100 L56,92 L70,92 L70,88 L74,88 L74,100 Z" fill="${dark}"/>`);
      break;
    }
    case 'other': {
      out.push(`<path d="M0,100 L0,80 L12,80 L12,84 L24,84 L24,100 Z" fill="${dark}"/>`);
      out.push(`<path d="M70,100 L70,76 L82,76 L82,82 L92,82 L92,100 Z" fill="${dark}"/>`);
      break;
    }
  }
  // A thin accent band along the bottom so the place reads even at avatar size.
  out.push(`<rect x="0" y="96" width="100" height="4" fill="${accent}" opacity="0.5"/>`);
  return out.join('');
}

// ---------------------------------------------------------------------------------------------------------------------
// Collar and clothing details

function clothesDetail(
  era: Era,
  sex: 'female' | 'male',
  age: number,
  stage: AgeStage,
  cx: number,
  shoulderY: number,
  clothes: string,
  city: CityKey | null,
  inkColour: string,
): string[] {
  const out: string[] = [];
  if (stage === 'baby') return out;
  const child = stage === 'child';
  const look = ERA_LOOK[era];
  const accent = look.accent;

  // Pattern on the chest (era flavour), clipped by the body silhouette is unnecessary at this size.
  if (look.pattern === 'stripe') {
    for (let i = 0; i < 2; i++) {
      out.push(
        `<path d="M${f(cx - 16 + i * 2)},${f(shoulderY + 12 + i * 6)} Q${f(cx)},${f(shoulderY + 18 + i * 6)} ${f(cx + 16 - i * 2)},${f(shoulderY + 12 + i * 6)}" fill="none" stroke="${accent}" stroke-width="2" opacity="0.35"/>`,
      );
    }
  } else if (look.pattern === 'check') {
    for (let i = -1; i <= 1; i++) {
      out.push(`<rect x="${f(cx + i * 8 - 1.2)}" y="${f(shoulderY + 2)}" width="2.4" height="20" fill="${accent}" opacity="0.3"/>`);
    }
    out.push(`<rect x="${f(cx - 20)}" y="${f(shoulderY + 10)}" width="40" height="2" fill="${accent}" opacity="0.3"/>`);
  } else if (look.pattern === 'bold') {
    out.push(`<path d="M${f(cx - 13)},${f(shoulderY + 2)} Q${f(cx - 8)},${f(shoulderY + 7)} ${f(cx)},${f(shoulderY + 9)} Q${f(cx + 8)},${f(shoulderY + 7)} ${f(cx + 13)},${f(shoulderY + 2)}" fill="none" stroke="${accent}" stroke-width="2.2" opacity="0.65"/>`);
  }

  switch (era) {
    case 'fifties': {
      if (sex === 'male' && !child) {
        out.push(`<path d="M${f(cx - 9)},${f(shoulderY - 2)} L${f(cx)},${f(shoulderY + 10)} L${f(cx + 9)},${f(shoulderY - 2)} Z" fill="#e8e4da"/>`);
        out.push(`<path d="M${f(cx - 1.6)},${f(shoulderY + 1)} L${f(cx + 1.6)},${f(shoulderY + 1)} L${f(cx + 2.2)},${f(shoulderY + 12)} L${f(cx)},${f(shoulderY + 14)} L${f(cx - 2.2)},${f(shoulderY + 12)} Z" fill="${shade(clothes, 0.35)}"/>`);
      } else {
        // Peter Pan collar or a plain cardigan neckline.
        out.push(`<path d="M${f(cx - 8)},${f(shoulderY - 2)} Q${f(cx - 4)},${f(shoulderY + 4)} ${f(cx)},${f(shoulderY + 2)} Q${f(cx + 4)},${f(shoulderY + 4)} ${f(cx + 8)},${f(shoulderY - 2)}" fill="#e8e4da" opacity="0.9"/>`);
        if (sex === 'female' && !child) {
          out.push(`<circle cx="${f(cx - 4)}" cy="${f(shoulderY + 5)}" r="1" fill="#f3ead0"/><circle cx="${f(cx)}" cy="${f(shoulderY + 6.4)}" r="1" fill="#f3ead0"/><circle cx="${f(cx + 4)}" cy="${f(shoulderY + 5)}" r="1" fill="#f3ead0"/>`);
        }
      }
      break;
    }
    case 'sixties': {
      // Turtleneck band.
      out.push(`<rect x="${f(cx - 6)}" y="${f(shoulderY - 4)}" width="12" height="5" rx="2" fill="${shade(clothes, 0.22)}"/>`);
      out.push(`<rect x="${f(cx - 6)}" y="${f(shoulderY + 0.5)}" width="12" height="1.2" fill="${accent}" opacity="0.55"/>`);
      break;
    }
    case 'seventies': {
      // Wide pointed collar.
      out.push(`<path d="M${f(cx - 9)},${f(shoulderY - 2)} L${f(cx - 13)},${f(shoulderY + 7)} L${f(cx - 3)},${f(shoulderY + 3)} Z" fill="${shade(clothes, 0.3)}"/>`);
      out.push(`<path d="M${f(cx + 9)},${f(shoulderY - 2)} L${f(cx + 13)},${f(shoulderY + 7)} L${f(cx + 3)},${f(shoulderY + 3)} Z" fill="${shade(clothes, 0.3)}"/>`);
      out.push(`<path d="M${f(cx - 6)},${f(shoulderY + 1)} L${f(cx + 6)},${f(shoulderY + 1)}" stroke="${accent}" stroke-width="1.4" opacity="0.7"/>`);
      break;
    }
    case 'eighties': {
      // Strong shoulders and a bold collar.
      out.push(`<path d="M${f(cx - 13)},${f(shoulderY + 1)} L${f(cx - 7)},${f(shoulderY - 1)} L${f(cx - 2)},${f(shoulderY + 5)} Z" fill="${shade(clothes, 0.3)}"/>`);
      out.push(`<path d="M${f(cx + 13)},${f(shoulderY + 1)} L${f(cx + 7)},${f(shoulderY - 1)} L${f(cx + 2)},${f(shoulderY + 5)} Z" fill="${shade(clothes, 0.3)}"/>`);
      out.push(`<path d="M${f(cx - 10)},${f(shoulderY + 9)} L${f(cx + 10)},${f(shoulderY + 9)}" stroke="${accent}" stroke-width="2" opacity="0.8"/>`);
      break;
    }
    case 'nineties': {
      // Crew neck with a ribbed edge.
      out.push(`<path d="M${f(cx - 8)},${f(shoulderY - 2)} Q${f(cx)},${f(shoulderY + 8)} ${f(cx + 8)},${f(shoulderY - 2)}" fill="none" stroke="${shade(clothes, 0.32)}" stroke-width="3"/>`);
      out.push(`<path d="M${f(cx - 7)},${f(shoulderY - 1)} Q${f(cx)},${f(shoulderY + 7)} ${f(cx + 7)},${f(shoulderY - 1)}" fill="none" stroke="${accent}" stroke-width="0.9" opacity="0.6"/>`);
      break;
    }
    case 'noughties': {
      // Hoodie neckline with two drawstrings.
      out.push(`<path d="M${f(cx - 9)},${f(shoulderY - 2)} Q${f(cx)},${f(shoulderY + 7)} ${f(cx + 9)},${f(shoulderY - 2)}" fill="none" stroke="${shade(clothes, 0.3)}" stroke-width="2.6"/>`);
      out.push(`<path d="M${f(cx - 3)},${f(shoulderY + 4)} L${f(cx - 4)},${f(shoulderY + 13)} M${f(cx + 3)},${f(shoulderY + 4)} L${f(cx + 4)},${f(shoulderY + 13)}" stroke="${inkColour}" stroke-width="1" opacity="0.65"/>`);
      break;
    }
    case 'now': {
      // High zip collar.
      out.push(`<path d="M${f(cx - 8)},${f(shoulderY - 2)} Q${f(cx)},${f(shoulderY + 5)} ${f(cx + 8)},${f(shoulderY - 2)}" fill="none" stroke="${shade(clothes, 0.32)}" stroke-width="3"/>`);
      out.push(`<path d="M${f(cx)},${f(shoulderY + 3)} L${f(cx)},${f(shoulderY + 15)}" stroke="${accent}" stroke-width="1.2" opacity="0.75"/>`);
      break;
    }
  }

  // City scarf: a simple folded band and tail in the city accent (never changes the face).
  if (city && city !== 'other' && age >= 6) {
    const scarf = CITY_CUES[city].accent;
    out.push(`<path d="M${f(cx - 9)},${f(shoulderY - 2)} Q${f(cx)},${f(shoulderY + 4)} ${f(cx + 9)},${f(shoulderY - 2)} L${f(cx + 9)},${f(shoulderY + 2)} Q${f(cx)},${f(shoulderY + 8)} ${f(cx - 9)},${f(shoulderY + 2)} Z" fill="${scarf}" opacity="0.9"/>`);
    out.push(`<path d="M${f(cx + 4)},${f(shoulderY + 5)} L${f(cx + 7)},${f(shoulderY + 16)} L${f(cx + 3)},${f(shoulderY + 16)} Z" fill="${shade(scarf, 0.15)}" opacity="0.9"/>`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Main draw

/** What somebody has on and about their face, as the portrait draws it, so that nothing else has to guess again. */
export interface Worn { clothes: string; beard?: 'moustache' | 'stubble' | 'full'; glasses?: { colour: string; shape: string }; earrings?: boolean }
export function wornIn(p: PortraitInput): Worn { const worn: Worn = { clothes: '#3a4450' }; portraitSvg(p, worn); return worn; }

export function portraitSvg(p: PortraitInput, worn?: Worn): string {
  const t = faceTraits(p);
  const me = picker(fnv(`person:${p.id}:draw`));
  const fam = picker(t.familySeed ^ 0x9e3779b9);
  const age = Math.max(0, Math.round(p.age));
  const era = eraOf(p.year);
  const city = cityCueOf(p.city);
  const look = ERA_LOOK[era];
  const { skin, hair, eyeColour, famWide, famLong, famNose, faceShape, eyeShape, chin, browWeight, freckles } = t;
  const hairColour = p.looks?.dyed ?? t.hairColour;
  const skinShadow = shade(skin, 0.18);
  const line = shade(skin, 0.42);

  const baby = t.stage === 'baby';
  const child = t.stage === 'child';
  const teen = t.stage === 'teen';
  const middle = t.stage === 'middle';
  const senior = t.stage === 'senior';
  const elder = t.stage === 'elder';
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
  if (worn) worn.clothes = clothes;
  const bgHue = (t.familySeed % 360 + look.hueShift + 360) % 360;
  const bgSat = Math.round(22 * look.sat);
  const bgLight = Math.round(26 * look.light);
  const bg = p.dead ? '#2a2a2a' : `hsl(${bgHue} ${bgSat}% ${bgLight}%)`;
  const bg2 = p.dead ? '#1a1a1a' : `hsl(${bgHue} ${Math.round(26 * look.sat)}% ${Math.round(15 * look.light)}%)`;

  const parts: string[] = [];
  const clip = `pc${fnv(`${p.id}:${age}:${p.year}`).toString(36)}`;
  parts.push(`<defs><clipPath id="${clip}"><circle cx="50" cy="50" r="50"/></clipPath><radialGradient id="${clip}g" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${bg2}"/></radialGradient></defs>`);
  parts.push(`<g clip-path="url(#${clip})"><rect width="100" height="100" fill="url(#${clip}g)"/>`);
  if (city && !p.dead) parts.push(cityBackdrop(city, CITY_CUES[city].accent));
  parts.push(`<g transform="translate(50 56) scale(1.24) translate(-50 -50)">`);

  // Hair behind the head (long styles).
  const back = backHair(hair, cx, cy, rx, ry, top);
  if (back) parts.push(`<path d="${back}" fill="${shade(hairColour, 0.12)}"/>`);

  // Body and neck. Elders stoop a little.
  const neckTop = cy + ry - 6;
  const shoulderY = (baby ? 86 : cy + ry + 9) + (elder ? 2 : 0) + (senior ? 1 : 0);
  parts.push(`<rect x="${f(cx - (baby ? 5 : 6.5))}" y="${f(neckTop)}" width="${baby ? 10 : 13}" height="${f(shoulderY - neckTop + 4)}" fill="${skinShadow}"/>`);
  const bodyW = baby ? 30 : child ? 34 : 40;
  parts.push(`<path d="M${f(cx - bodyW)},100 Q${f(cx - bodyW + 2)},${f(shoulderY)} ${f(cx - 9)},${f(shoulderY - 2)} L${f(cx + 9)},${f(shoulderY - 2)} Q${f(cx + bodyW - 2)},${f(shoulderY)} ${f(cx + bodyW)},100 Z" fill="${clothes}"/>`);
  parts.push(...clothesDetail(era, p.sex, age, t.stage, cx, shoulderY, clothes, baby || child ? null : city, shade(clothes, 0.35)));
  if (!baby) {
    // Neck shadow under the chin.
    parts.push(`<path d="M${f(cx - 6)},${f(neckTop + 1)} Q${f(cx)},${f(neckTop + 5)} ${f(cx + 6)},${f(neckTop + 1)}" fill="none" stroke="${skinShadow}" stroke-width="2" opacity="0.6"/>`);
  }

  // Ears, head.
  const earSize = 1 + fam.range(-0.12, 0.18);
  parts.push(`<ellipse cx="${f(cx - rx + 0.5)}" cy="${f(eyeY + 2.5)}" rx="${f(2.6 * earSize)}" ry="${f(4 * earSize)}" fill="${skinShadow}"/>`);
  parts.push(`<ellipse cx="${f(cx + rx - 0.5)}" cy="${f(eyeY + 2.5)}" rx="${f(2.6 * earSize)}" ry="${f(4 * earSize)}" fill="${skinShadow}"/>`);

  // Jaw widens or narrows with the face shape; the chin sets the bottom curve.
  const jawBase = baby || child ? 0.6 : p.sex === 'male' ? 0.62 : 0.6;
  const jaw =
    jawBase *
    (faceShape === 'square' ? 1.22 : faceShape === 'round' ? 1.14 : faceShape === 'heart' ? 0.78 : faceShape === 'long' ? 0.9 : 1);
  const cheek = faceShape === 'round' ? 1.05 : faceShape === 'square' ? 1.04 : faceShape === 'heart' ? 0.98 : 1;
  const midY = cy + ry * 0.55;
  const bottomY = cy + ry + (chin === 'square' ? 0.6 : chin === 'pointed' ? 0.8 : 0);
  parts.push(`<path d="M${f(cx - rx)},${f(cy - 2)} C${f(cx - rx)},${f(top - 2)} ${f(cx + rx)},${f(top - 2)} ${f(cx + rx)},${f(cy - 2)} C${f(cx + rx * cheek)},${f(midY)} ${f(cx + rx * jaw * 0.62)},${f(bottomY)} ${f(cx)},${f(bottomY)} C${f(cx - rx * jaw * 0.62)},${f(bottomY)} ${f(cx - rx * cheek)},${f(midY)} ${f(cx - rx)},${f(cy - 2)} Z" fill="${skin}"/>`);
  // A soft shadow down one side gives the face some form.
  parts.push(`<path d="M${f(cx + rx * 0.35)},${f(top + 3)} C${f(cx + rx + 1)},${f(top + 6)} ${f(cx + rx + 0.5)},${f(cy + ry * 0.6)} ${f(cx + 2)},${f(bottomY - 0.3)} C${f(cx + rx * 0.8)},${f(cy + ry * 0.4)} ${f(cx + rx * 0.8)},${f(top + 8)} ${f(cx + rx * 0.35)},${f(top + 3)} Z" fill="${skinShadow}" opacity="0.35"/>`);
  if (baby || child) parts.push(`<ellipse cx="${f(cx - eyeGap - 1)}" cy="${f(eyeY + 6)}" rx="3" ry="1.8" fill="#e07a6a" opacity="0.22"/><ellipse cx="${f(cx + eyeGap + 1)}" cy="${f(eyeY + 6)}" rx="3" ry="1.8" fill="#e07a6a" opacity="0.22"/>`);
  // Hollow cheeks for the very old.
  if (elder) parts.push(`<path d="M${f(cx - rx + 2.6)},${f(eyeY + 5)} Q${f(cx - rx + 4.2)},${f(eyeY + 9)} ${f(cx - rx + 2.8)},${f(eyeY + 12)} M${f(cx + rx - 2.6)},${f(eyeY + 5)} Q${f(cx + rx - 4.2)},${f(eyeY + 9)} ${f(cx + rx - 2.8)},${f(eyeY + 12)}" fill="none" stroke="${line}" stroke-width="0.5" opacity="0.35"/>`);

  // Eyes and brows.
  const lids = senior || elder ? 0.72 : middle ? 0.9 : 1;
  const eyeScaleX = eyeShape === 'wide' ? 1.5 : eyeShape === 'almond' ? 1.45 : 1.45;
  const eyeScaleY = eyeShape === 'wide' ? 1.25 : eyeShape === 'almond' ? 0.88 : eyeShape === 'hooded' ? 0.86 : 1;
  const browColour = mix(hairColour, skin, baby ? 0.6 : 0.15);
  const browY = eyeY - (baby ? 4.5 : 5) - me.range(-0.3, 0.5);
  const browTilt = me.range(-0.6, 0.8) + (elder ? 0.5 : 0);
  const browW = (baby ? 0.8 : p.sex === 'male' ? 1.5 : 1.2) * browWeight * (elder ? 0.85 : 1);
  for (const side of [-1, 1]) {
    const ex = cx + side * eyeGap;
    parts.push(`<ellipse cx="${f(ex)}" cy="${f(eyeY)}" rx="${f(eyeR * eyeScaleX)}" ry="${f(eyeR * eyeScaleY * lids)}" fill="#f4f1ea"/>`);
    parts.push(`<circle cx="${f(ex)}" cy="${f(eyeY + 0.1)}" r="${f(eyeR * 0.78)}" fill="${eyeColour}"/>`);
    parts.push(`<circle cx="${f(ex)}" cy="${f(eyeY + 0.1)}" r="${f(eyeR * 0.36)}" fill="#120d0a"/>`);
    parts.push(`<circle cx="${f(ex + 0.6)}" cy="${f(eyeY - 0.6)}" r="0.45" fill="#fff" opacity="0.85"/>`);
    // Upper lid fold for hooded and older eyes.
    if (eyeShape === 'hooded' || senior || elder) {
      parts.push(`<path d="M${f(ex - eyeR * 1.35)},${f(eyeY - eyeR * (eyeShape === 'hooded' ? 0.35 : 0.55))} Q${f(ex)},${f(eyeY - eyeR * 1.25)} ${f(ex + eyeR * 1.35)},${f(eyeY - eyeR * (eyeShape === 'hooded' ? 0.35 : 0.55))}" fill="${skin}" stroke="${line}" stroke-width="0.45" opacity="0.7"/>`);
    }
    // Under-eye bags with age.
    if (senior || elder) {
      parts.push(`<path d="M${f(ex - eyeR * 1.3)},${f(eyeY + eyeR * 1.35)} Q${f(ex)},${f(eyeY + eyeR * 2.15)} ${f(ex + eyeR * 1.3)},${f(eyeY + eyeR * 1.35)}" fill="none" stroke="${line}" stroke-width="0.55" opacity="${elder ? 0.55 : 0.38}"/>`);
    }
    // Inner end lower or higher by the person's tilt; outer end follows the arch.
    parts.push(`<path d="M${f(ex - side * 3.6)},${f(browY + browTilt)} Q${f(ex)},${f(browY - 1.2)} ${f(ex + side * 3.6)},${f(browY + 0.5 + (elder ? 0.5 : 0))}" fill="none" stroke="${browColour}" stroke-width="${f(browW)}" stroke-linecap="round"/>`);
  }

  // Nose and mouth.
  const noseLen = (baby ? 3 : child ? 4.5 : 6.5) * famNose * (elder ? 1.08 : 1);
  const noseWide = famNose * (faceShape === 'square' || faceShape === 'round' ? 1.12 : 1);
  parts.push(`<path d="M${f(cx - 0.4)},${f(eyeY + 2)} Q${f(cx - 2.4 * noseWide)},${f(eyeY + noseLen)} ${f(cx - 0.2)},${f(eyeY + noseLen + 0.8)} Q${f(cx + 1.4)},${f(eyeY + noseLen + 1)} ${f(cx + 2)},${f(eyeY + noseLen)}" fill="none" stroke="${line}" stroke-width="0.9" stroke-linecap="round" opacity="0.75"/>`);
  const mouthY = baby ? cy + 9 : child ? cy + 10.5 : eyeY + noseLen + 5.2;
  const mouthW = (baby ? 3 : child ? 4 : 4.8) + me.range(-0.5, 0.9) * (elder ? 0.9 : 1);
  const smile = me.range(0.3, 1.8) - (age >= 70 ? 0.6 : 0) - (elder ? 0.5 : 0);
  const lip = p.sex === 'female' && !child && !baby ? mix(shade(skin, 0.25), '#a0464a', 0.4) : shade(skin, 0.35);
  parts.push(`<path d="M${f(cx - mouthW)},${f(mouthY)} Q${f(cx)},${f(mouthY + smile * 1.4)} ${f(cx + mouthW)},${f(mouthY)}" fill="none" stroke="${lip}" stroke-width="1.3" stroke-linecap="round"/>`);
  if (p.sex === 'female' && !child && !baby) parts.push(`<path d="M${f(cx - mouthW * 0.7)},${f(mouthY + 0.3)} Q${f(cx)},${f(mouthY + 1.2)} ${f(cx + mouthW * 0.7)},${f(mouthY + 0.3)}" fill="none" stroke="${lip}" stroke-width="0.5" opacity="0.5"/>`);

  // Freckles: inherited, mostly on the young.
  if (freckles && age >= 4 && age < 45 && !baby) {
    const fr = picker(fnv(`${p.id}:freckles`));
    const dots: string[] = [];
    for (let i = 0; i < 7; i++) {
      const fx = cx + (i % 2 === 0 ? -1 : 1) * (eyeGap - 1.5 + fr.next() * 4.5);
      const fy = eyeY + 3 + fr.next() * 3.2;
      dots.push(`<circle cx="${f(fx)}" cy="${f(fy)}" r="${f(0.3 + fr.next() * 0.25)}"/>`);
    }
    parts.push(`<g fill="${shade(skin, 0.28)}" opacity="0.65">${dots.join('')}</g>`);
  }
  // A mole or beauty mark, sometimes.
  if (!baby && age >= 12 && picker(fnv(`${p.id}:mole`)).chance(0.22)) {
    const side = picker(fnv(`${p.id}:mole`)).chance(0.5) ? -1 : 1;
    parts.push(`<circle cx="${f(cx + side * (eyeGap + 2.4))}" cy="${f(eyeY + 5.4)}" r="0.72" fill="${shade(skin, 0.5)}" opacity="0.8"/>`);
  }

  // Lines that come with the years.
  if (age >= 38) {
    const o = Math.min(0.65, (age - 30) / 65);
    parts.push(`<g fill="none" stroke="${line}" stroke-width="0.6" stroke-linecap="round" opacity="${f(o)}">`);
    // Crow's feet.
    parts.push(`<path d="M${f(cx - eyeGap - 4.5)},${f(eyeY - 0.5)} l-1.6,-1 M${f(cx - eyeGap - 4.5)},${f(eyeY + 0.8)} l-1.8,0.6 M${f(cx + eyeGap + 4.5)},${f(eyeY - 0.5)} l1.6,-1 M${f(cx + eyeGap + 4.5)},${f(eyeY + 0.8)} l1.8,0.6"/>`);
    // Forehead lines.
    if (age >= 48) parts.push(`<path d="M${f(cx - 6)},${f(top + 7)} q6,-1.2 12,0"/>`);
    if (age >= 58) parts.push(`<path d="M${f(cx - 5)},${f(top + 9.2)} q5,-1 10,0"/>`);
    if (elder) parts.push(`<path d="M${f(cx - 4.6)},${f(top + 11.4)} q4.6,-0.9 9.2,0"/>`);
    // Smile lines.
    if (age >= 52) parts.push(`<path d="M${f(cx - mouthW - 1.2)},${f(mouthY - 1.6)} q-1.2,2.4 -0.8,4.6 M${f(cx + mouthW + 1.2)},${f(mouthY - 1.6)} q1.2,2.4 0.8,4.6"/>`);
    // Neck lines.
    if (elder) parts.push(`<path d="M${f(cx - 4.4)},${f(neckTop + 2.4)} q4.4,1.4 8.8,0 M${f(cx - 3.6)},${f(neckTop + 4.6)} q3.6,1.1 7.2,0"/>`);
    parts.push(`</g>`);
  }

  // Tattoos that a collar does not hide, and one on the arm that a sleeve nearly does.
  if (p.looks?.ink?.length && age >= 14) {
    const ink = mix('#24323d', skin, 0.22);
    if (p.looks.ink.includes('neck')) parts.push(`<path d="M${f(cx + 1)},${f(neckTop + 7)} q2.4,-3.4 4.6,-0.4 q-2.2,-0.6 -4.6,0.4 M${f(cx + 1.4)},${f(neckTop + 8.2)} q2.2,1.6 4,-0.4 M${f(cx - 5.4)},${f(neckTop + 7)} l1.8,3.4 l1.6,-3.2" fill="none" stroke="${ink}" stroke-width="0.9" stroke-linecap="round"/>`);
    if (p.looks.ink.includes('face')) parts.push(`<path d="M${f(cx + eyeGap + 1.2)},${f(eyeY + 4)} l0.7,1.5 l1.6,0.2 l-1.2,1.1 l0.3,1.6 l-1.4,-0.8 l-1.4,0.8 l0.3,-1.6 l-1.2,-1.1 l1.6,-0.2 Z" fill="${ink}"/>`);
  }
  // Ears pierced by choice.
  if (p.looks?.pierced) parts.push(`<circle cx="${f(cx - rx + 0.2)}" cy="${f(eyeY + 6)}" r="1.5" fill="none" stroke="#e0c060" stroke-width="0.7"/><circle cx="${f(cx + rx - 0.2)}" cy="${f(eyeY + 6)}" r="1.5" fill="none" stroke="#e0c060" stroke-width="0.7"/>`);
  // Ears pierced: a small stud in some eras and people.
  if (p.sex === 'female' && age >= 13 && (era === 'eighties' || era === 'nineties' || era === 'noughties' || era === 'now') && picker(fnv(`${p.id}:earrings`)).chance(0.7)) {
    if (worn) worn.earrings = true;
    const metal = era === 'now' || era === 'noughties' ? '#d8d8d8' : '#e0c060';
    parts.push(`<circle cx="${f(cx - rx + 0.2)}" cy="${f(eyeY + 5.8)}" r="1" fill="${metal}"/><circle cx="${f(cx + rx - 0.2)}" cy="${f(eyeY + 5.8)}" r="1" fill="${metal}"/>`);
  }

  // Facial hair: some men, more in the seventies, never on boys.
  if (p.sex === 'male' && age >= 20) {
    const beardOdds = era === 'seventies' ? 0.45 : era === 'fifties' ? 0.12 : era === 'now' ? 0.35 : 0.2;
    const beard = picker(fnv(`${p.id}:beard:${era}`));
    if (beard.chance(beardOdds)) {
      const style = beard.pick(['moustache', 'stubble', 'full'] as const);
      if (worn) worn.beard = style;
      const bc = shade(hairColour, 0.05);
      if (style === 'moustache') parts.push(`<path d="M${f(cx - mouthW - 0.6)},${f(mouthY - 1.2)} Q${f(cx)},${f(mouthY - 4)} ${f(cx + mouthW + 0.6)},${f(mouthY - 1.2)} Q${f(cx)},${f(mouthY - 2)} ${f(cx - mouthW - 0.6)},${f(mouthY - 1.2)} Z" fill="${bc}"/>`);
      else if (style === 'stubble') parts.push(`<path d="M${f(cx - rx + 1.5)},${f(eyeY + 6)} C${f(cx - rx + 2)},${f(cy + ry * 0.9)} ${f(cx + rx - 2)},${f(cy + ry * 0.9)} ${f(cx + rx - 1.5)},${f(eyeY + 6)} C${f(cx + rx * 0.5)},${f(cy + ry + 1)} ${f(cx - rx * 0.5)},${f(cy + ry + 1)} ${f(cx - rx + 1.5)},${f(eyeY + 6)} Z" fill="${bc}" opacity="0.22"/>`);
      else parts.push(`<path d="M${f(cx - rx + 0.5)},${f(eyeY + 4)} C${f(cx - rx)},${f(cy + ry + 2)} ${f(cx - 5)},${f(cy + ry + 5)} ${f(cx)},${f(cy + ry + 5)} C${f(cx + 5)},${f(cy + ry + 5)} ${f(cx + rx)},${f(cy + ry + 2)} ${f(cx + rx - 0.5)},${f(eyeY + 4)} C${f(cx + rx * 0.6)},${f(mouthY + 1)} ${f(cx + 3)},${f(mouthY - 3)} ${f(cx)},${f(mouthY - 3)} C${f(cx - 3)},${f(mouthY - 3)} ${f(cx - rx * 0.6)},${f(mouthY + 1)} ${f(cx - rx + 0.5)},${f(eyeY + 4)} Z" fill="${bc}" opacity="0.92"/><path d="M${f(cx - mouthW + 0.5)},${f(mouthY + 0.2)} Q${f(cx)},${f(mouthY + 1.6)} ${f(cx + mouthW - 0.5)},${f(mouthY + 0.2)}" fill="none" stroke="${lip}" stroke-width="1.1"/>`);
    }
  }

  // Hair in front.
  const front = frontHair(hair, cx, cy, rx, top, me.next());
  if (front) parts.push(`<path d="${front}" fill="${hairColour}"/>`);
  if (hair === 'curls' || hair === 'volume' || hair === 'afro') {
    const tex = picker(fnv(`${p.id}:curls`));
    const dots: string[] = [];
    for (let i = 0; i < 14; i++) {
      const a = Math.PI * (1.05 + tex.next() * 0.9);
      const r = (hair === 'volume' ? rx + 5 : hair === 'afro' ? rx + 6 : rx + 2) * tex.range(0.75, 1);
      dots.push(`<circle cx="${f(cx + Math.cos(a) * r)}" cy="${f(cy - 3 + Math.sin(a) * (ry * 0.95))}" r="${f(tex.range(2, 3.6))}"/>`);
    }
    parts.push(`<g fill="${shade(hairColour, 0.1)}" opacity="0.8">${dots.join('')}</g>`);
  }

  // Glasses: more likely with age, a little inherited; frames follow the era.
  const glassesOdds = age < 8 ? 0 : age < 40 ? 0.14 : age < 60 ? 0.38 : 0.65;
  const glassesRoll = picker(fnv(`${p.id}:glasses`)).next();
  if (glassesRoll < glassesOdds * fam.range(0.7, 1.3)) {
    const gr = eyeR * 1.9;
    const frameSpec = GLASSES[era];
    const frame = frameSpec.colours[Math.floor(picker(fnv(`${p.id}:frame:${era}`)).next() * frameSpec.colours.length) % frameSpec.colours.length]!;
    if (worn) worn.glasses = { colour: frame, shape: frameSpec.shape };
    const fg = `<g fill="none" stroke="${frame}" stroke-width="${frameSpec.width}">`;
    if (frameSpec.shape === 'round') {
      parts.push(`${fg}<circle cx="${f(cx - eyeGap)}" cy="${f(eyeY)}" r="${f(gr)}"/><circle cx="${f(cx + eyeGap)}" cy="${f(eyeY)}" r="${f(gr)}"/><path d="M${f(cx - eyeGap + gr)},${f(eyeY - 0.4)} Q${f(cx)},${f(eyeY - 1.6)} ${f(cx + eyeGap - gr)},${f(eyeY - 0.4)}"/></g>`);
    } else if (frameSpec.shape === 'square') {
      parts.push(`${fg}<rect x="${f(cx - eyeGap - gr)}" y="${f(eyeY - gr * 0.85)}" width="${f(gr * 2)}" height="${f(gr * 1.7)}" rx="${f(gr * 0.22)}"/><rect x="${f(cx + eyeGap - gr)}" y="${f(eyeY - gr * 0.85)}" width="${f(gr * 2)}" height="${f(gr * 1.7)}" rx="${f(gr * 0.22)}"/><path d="M${f(cx - eyeGap + gr)},${f(eyeY - 0.4)} Q${f(cx)},${f(eyeY - 1.6)} ${f(cx + eyeGap - gr)},${f(eyeY - 0.4)}"/></g>`);
    } else if (frameSpec.shape === 'oval') {
      parts.push(`${fg}<ellipse cx="${f(cx - eyeGap)}" cy="${f(eyeY)}" rx="${f(gr * 0.95)}" ry="${f(gr * 0.72)}"/><ellipse cx="${f(cx + eyeGap)}" cy="${f(eyeY)}" rx="${f(gr * 0.95)}" ry="${f(gr * 0.72)}"/><path d="M${f(cx - eyeGap + gr * 0.95)},${f(eyeY - 0.4)} Q${f(cx)},${f(eyeY - 1.4)} ${f(cx + eyeGap - gr * 0.95)},${f(eyeY - 0.4)}"/></g>`);
    } else {
      // Rectangular frames, wider than tall.
      const hw = gr * 1.1;
      const hh = gr * 0.72;
      parts.push(`${fg}<rect x="${f(cx - eyeGap - hw)}" y="${f(eyeY - hh)}" width="${f(hw * 2)}" height="${f(hh * 2)}" rx="${f(hh * 0.3)}"/><rect x="${f(cx + eyeGap - hw)}" y="${f(eyeY - hh)}" width="${f(hw * 2)}" height="${f(hh * 2)}" rx="${f(hh * 0.3)}"/><path d="M${f(cx - eyeGap + hw)},${f(eyeY - hh * 0.4)} Q${f(cx)},${f(eyeY - hh * 0.9)} ${f(cx + eyeGap - hw)},${f(eyeY - hh * 0.4)}"/></g>`);
    }
  }

  parts.push(`</g></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>${esc(`${p.firstName} ${p.surname}`)}</title>${parts.join('')}</svg>`;
}

const GLASSES: Record<Era, { readonly shape: 'round' | 'square' | 'oval' | 'rect'; readonly colours: readonly string[]; readonly width: number }> = {
  fifties: { shape: 'round', colours: ['#3a2c1e', '#8a8a84', '#5a4a32'], width: 0.9 },
  sixties: { shape: 'square', colours: ['#1a1a1a', '#4a3826', '#2a2a3a'], width: 1.1 },
  seventies: { shape: 'square', colours: ['#5a3a22', '#8a6a3a', '#2a2118'], width: 1.2 },
  eighties: { shape: 'oval', colours: ['#2a2a2a', '#8a8a8a', '#6a2a2a'], width: 1 },
  nineties: { shape: 'oval', colours: ['#1a1a1a', '#3a4450', '#7a7a7a'], width: 0.9 },
  noughties: { shape: 'rect', colours: ['#1a1a1a', '#3a3030', '#4a5a6a'], width: 1 },
  now: { shape: 'rect', colours: ['#141414', '#6a4a32', '#2a3a44', '#a07a3a'], width: 1.1 },
};

// ---------------------------------------------------------------------------------------------------------------------
// Hair shapes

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
    case 'afro':
      return `M${f(cx - rx - 7)},${f(cy + 1)} C${f(cx - rx - 13)},${f(top - 11)} ${f(cx + rx + 13)},${f(top - 11)} ${f(cx + rx + 7)},${f(cy + 1)} C${f(cx + rx + 6)},${f(cy + ry * 0.5)} ${f(cx - rx - 6)},${f(cy + ry * 0.5)} ${f(cx - rx - 7)},${f(cy + 1)} Z`;
    case 'ponytail':
      return `M${f(cx + rx * 0.55)},${f(top + 2)} C${f(cx + rx + 6)},${f(top + 2)} ${f(cx + rx + 8)},${f(cy + 5)} ${f(cx + rx + 4)},${f(cy + ry * 0.9)} C${f(cx + rx + 2)},${f(cy + ry * 0.6)} ${f(cx + rx + 1)},${f(top + 12)} ${f(cx + rx * 0.5)},${f(top + 6)} Z`;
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
    case 'crop':
      return `M${f(L + 0.2)},${f(cy - 6)} C${f(L - 0.5)},${f(top - 2.5)} ${f(R + 0.5)},${f(top - 2.5)} ${f(R - 0.2)},${f(cy - 6)} C${f(R - 1)},${f(top + 3)} ${f(cx + dir * 2)},${f(top + 4.5)} ${f(cx - dir * 2)},${f(top + 4)} C${f(L + 1)},${f(top + 3)} ${f(L + 0.6)},${f(top + 2)} ${f(L + 0.2)},${f(cy - 6)} Z`;
    case 'short':
      return `M${f(L - 0.5)},${f(cy - 3)} C${f(L - 1.5)},${f(top - 4)} ${f(R + 1.5)},${f(top - 4)} ${f(R + 0.5)},${f(cy - 3)} C${f(R - 1)},${f(top + 6)} ${f(cx + 4)},${f(top + 5)} ${f(cx)},${f(top + 6.5)} C${f(cx - 4)},${f(top + 5)} ${f(L + 1)},${f(top + 6)} ${f(L - 0.5)},${f(cy - 3)} Z`;
    case 'side':
      return `M${f(L - 0.5)},${f(cy - 3)} C${f(L - 1.5)},${f(top - 5)} ${f(R + 1.5)},${f(top - 5)} ${f(R + 0.5)},${f(cy - 3)} C${f(R - 1)},${f(top + 7)} ${f(cx + dir * 6)},${f(top + 4)} ${f(cx + dir * 3)},${f(top + 2.5)} C${f(cx - dir * 4)},${f(top + 7)} ${f(L + 1)},${f(top + 8)} ${f(L - 0.5)},${f(cy - 3)} Z`;
    case 'mop':
      return `M${f(L - 2)},${f(cy - 1)} C${f(L - 3)},${f(top - 6)} ${f(R + 3)},${f(top - 6)} ${f(R + 2)},${f(cy - 1)} C${f(R)},${f(cy - 7)} ${f(cx + 7)},${f(top + 10)} ${f(cx)},${f(top + 10.5)} C${f(cx - 7)},${f(top + 10)} ${f(L)},${f(cy - 7)} ${f(L - 2)},${f(cy - 1)} Z`;
    case 'long':
    case 'bob':
    case 'ponytail':
      return `M${f(L - 1.5)},${f(cy + 2)} C${f(L - 2)},${f(top - 5)} ${f(R + 2)},${f(top - 5)} ${f(R + 1.5)},${f(cy + 2)} C${f(R - 1)},${f(cy - 6)} ${f(cx + 5)},${f(top + 5)} ${f(cx + dir * 1.5)},${f(top + 3)} C${f(cx - 5)},${f(top + 5)} ${f(L + 1)},${f(cy - 6)} ${f(L - 1.5)},${f(cy + 2)} Z`;
    case 'pixie':
      return `M${f(L - 1)},${f(cy - 2)} C${f(L - 2)},${f(top - 4)} ${f(R + 2)},${f(top - 4)} ${f(R + 1)},${f(cy - 2)} C${f(R - 1.5)},${f(top + 4)} ${f(cx + dir * 5)},${f(top + 5)} ${f(cx + dir * 2)},${f(top + 3)} C${f(cx - dir * 3)},${f(top + 6)} ${f(L + 0.5)},${f(top + 4)} ${f(L - 1)},${f(cy - 2)} Z`;
    case 'curls':
    case 'volume':
    case 'afro':
      return `M${f(L - 2)},${f(cy - 1)} C${f(L - 3)},${f(top - 6)} ${f(R + 3)},${f(top - 6)} ${f(R + 2)},${f(cy - 1)} C${f(R - 1)},${f(top + 7)} ${f(cx + 6)},${f(top + 6)} ${f(cx)},${f(top + 7.5)} C${f(cx - 6)},${f(top + 6)} ${f(L + 1)},${f(top + 7)} ${f(L - 2)},${f(cy - 1)} Z`;
    case 'bun':
      return `M${f(L - 0.5)},${f(cy - 2)} C${f(L - 1.5)},${f(top - 4)} ${f(R + 1.5)},${f(top - 4)} ${f(R + 0.5)},${f(cy - 2)} C${f(R - 1.5)},${f(top + 5)} ${f(cx + 3)},${f(top + 3)} ${f(cx)},${f(top + 3.5)} C${f(cx - 3)},${f(top + 3)} ${f(L + 1.5)},${f(top + 5)} ${f(L - 0.5)},${f(cy - 2)} Z`;
    case 'balding':
      return `M${f(L - 0.8)},${f(cy - 1)} C${f(L - 1.2)},${f(top + 6)} ${f(cx - 8)},${f(top + 1)} ${f(cx - 4)},${f(top + 0.5)} C${f(cx - 9)},${f(top + 5)} ${f(L + 2)},${f(cy - 8)} ${f(L + 1.5)},${f(cy - 1)} Z M${f(R + 0.8)},${f(cy - 1)} C${f(R + 1.2)},${f(top + 6)} ${f(cx + 8)},${f(top + 1)} ${f(cx + 4)},${f(top + 0.5)} C${f(cx + 9)},${f(top + 5)} ${f(R - 2)},${f(cy - 8)} ${f(R - 1.5)},${f(cy - 1)} Z`;
    case 'bald':
      return `M${f(L - 0.6)},${f(cy - 1)} C${f(L - 0.8)},${f(cy - 8)} ${f(L + 0.5)},${f(cy - 10)} ${f(L + 2)},${f(cy - 9)} L${f(L + 1.5)},${f(cy - 1)} Z M${f(R + 0.6)},${f(cy - 1)} C${f(R + 0.8)},${f(cy - 8)} ${f(R - 0.5)},${f(cy - 10)} ${f(R - 2)},${f(cy - 9)} L${f(R - 1.5)},${f(cy - 1)} Z`;
  }
}
