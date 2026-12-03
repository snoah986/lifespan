/**
 * Era palettes and colour helpers for the street view. Pure: no PixiJS, so it can be tested headlessly.
 * Colours are 0xRRGGBB numbers.
 */

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

export function mix(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

export const darken = (c: number, t: number): number => mix(c, 0x000000, t);
export const lighten = (c: number, t: number): number => mix(c, 0xffffff, t);

export const INK = 0x1b1a17;

export interface EraPalette {
  /** Short era key, e.g. "postwar". */
  era: 'postwar' | 'sixties' | 'seventies' | 'eighties' | 'nineties' | 'noughties' | 'modern';
  /** London stock brick, yellow-grey to red; darkened by soot before the Clean Air Act took hold. */
  bricks: readonly number[];
  /** 0 = clean, 1 = blackened by coal smoke. */
  soot: number;
  doors: readonly number[];
  /** Painted-brick / render colours that appear with gentrification. */
  paints: readonly number[];
  trim: number;
  roof: number;
  pavement: number;
  road: number;
  carBodies: readonly number[];
  lamp: 'gas' | 'concrete' | 'led';
  lampGlow: number;
}

/** Palette for a year. Changes are gradual (decade buckets) so the street visibly ages across a life. */
export function eraPalette(year: number): EraPalette {
  if (year < 1960) {
    return {
      era: 'postwar',
      bricks: [0x8a6d52, 0x7d5a45, 0x94785a, 0x76604c],
      soot: year < 1956 ? 0.45 : 0.35,
      doors: [0x2e3b2c, 0x4a2a22, 0x23262c, 0x5b4a33],
      paints: [],
      trim: 0xd8d0bc,
      roof: 0x4a4d52,
      pavement: 0x9a978f,
      road: 0x4d4b48,
      carBodies: [0x1f1f22, 0x3a3f46, 0x5a1f22, 0x2f4234],
      lamp: 'gas',
      lampGlow: 0xffe3a0,
    };
  }
  if (year < 1970) {
    return {
      era: 'sixties',
      bricks: [0x9a7a5c, 0x8c6a50, 0xa3856a, 0x7f6a55],
      soot: 0.25,
      doors: [0xb3332b, 0x2c5d8f, 0xe0b43c, 0x2f6a45, 0x1f1f22],
      paints: [],
      trim: 0xece6d6,
      roof: 0x4e5258,
      pavement: 0xa09d95,
      road: 0x4a4947,
      carBodies: [0xc8c2b0, 0x9b2a26, 0x2a5d86, 0xe4ddc8, 0x3d6b4b],
      lamp: 'concrete',
      lampGlow: 0xffb35c,
    };
  }
  if (year < 1980) {
    return {
      era: 'seventies',
      bricks: [0x9e7c5e, 0x8f6c50, 0xa88a6c, 0x84705a],
      soot: 0.15,
      doors: [0x7a4a22, 0xd07a2a, 0x5c6b2a, 0xe0c060, 0x6a3a2a],
      paints: [0xe8dcc0],
      trim: 0xeee6d2,
      roof: 0x55585c,
      pavement: 0xa6a39b,
      road: 0x474644,
      carBodies: [0xc98b2b, 0x7a4a22, 0x5f7a3a, 0xd9c9a0, 0x9b2a26, 0x2f5f7f],
      lamp: 'concrete',
      lampGlow: 0xffa04a,
    };
  }
  if (year < 1990) {
    return {
      era: 'eighties',
      bricks: [0xa58262, 0x977256, 0xae9072, 0x8a765f],
      soot: 0.08,
      doors: [0xf4f2ec, 0xf4f2ec, 0x8b2c2c, 0x1f3f6f, 0x3a5a3a],
      paints: [0xe8dcc0, 0xd9d4c7],
      trim: 0xf4f2ec,
      roof: 0x5a5d61,
      pavement: 0xa9a69e,
      road: 0x444443,
      carBodies: [0xb02a24, 0xc7c9cc, 0x1f3f6f, 0xf0eee8, 0x2c2c2e, 0x8a6a3a],
      lamp: 'concrete',
      lampGlow: 0xffa04a,
    };
  }
  if (year < 2000) {
    return {
      era: 'nineties',
      bricks: [0xa98666, 0x9a7558, 0xb39575, 0x8e7a62],
      soot: 0.04,
      doors: [0xf4f2ec, 0x2a3f6a, 0x6b1f2a, 0x2f4f3f, 0xf4f2ec],
      paints: [0xe8dcc0, 0xd9d4c7, 0xf0e8d6],
      trim: 0xf4f2ec,
      roof: 0x5e6165,
      pavement: 0xacaaa3,
      road: 0x40403f,
      carBodies: [0x2a3f6a, 0x6b1f2a, 0x2f4f3f, 0xb8bcc0, 0x1f1f22, 0xd8d6d0],
      lamp: 'concrete',
      lampGlow: 0xffa04a,
    };
  }
  if (year < 2010) {
    return {
      era: 'noughties',
      bricks: [0xac8a6a, 0x9c785a, 0xb69878, 0x917c64],
      soot: 0.02,
      doors: [0x1f1f22, 0x2a3f6a, 0x5a2030, 0xf4f2ec, 0x3f5a4a],
      paints: [0xe8e2d4, 0xdad6cc, 0xb9c2b6],
      trim: 0xf6f4ef,
      roof: 0x606367,
      pavement: 0xafada7,
      road: 0x3e3e3e,
      carBodies: [0xb8bcc0, 0x8c9094, 0x1f1f22, 0x2a3f6a, 0xf0f0ee, 0x6b1f2a],
      lamp: 'concrete',
      lampGlow: 0xffa04a,
    };
  }
  return {
    era: 'modern',
    bricks: [0xae8c6c, 0x9e7a5c, 0xb89a7a, 0x937e66],
    soot: 0,
    doors: [0x2b3a3a, 0x5d6b5a, 0x3d4a5c, 0x1f1f22, 0x8a9a8a, 0xc7a64a],
    paints: [0xe9e4da, 0xc9cfc6, 0xb6c0bd, 0x9aa49c, 0xe2d6c2],
    trim: 0xf6f4ef,
    roof: 0x5f6266,
    pavement: 0xb2b0aa,
    road: 0x3b3b3c,
    carBodies: [0xc9ccd0, 0x8c9094, 0x1f1f22, 0xf2f2f0, 0x2b3a4a, 0x5a6a6a],
    lamp: 'led',
    lampGlow: 0xf2f6ff,
  };
}

export interface SeasonLook {
  skyTop: number;
  skyBottom: number;
  foliage: readonly number[] | undefined; // undefined = bare branches
  blossom: boolean;
  ground: number | undefined; // snow cover colour, if any
}

export type Weather = 'clear' | 'cloudy' | 'rain' | 'snow' | 'fog';

export function seasonLook(season: Season, weather: Weather, soot: number): SeasonLook {
  const base: Record<Season, [number, number]> = {
    winter: [0x9aa6b2, 0xd0d4d6],
    spring: [0x8fbbe0, 0xdcebf2],
    summer: [0x6fa8dc, 0xd6eaf6],
    autumn: [0x9eb3c4, 0xe6dccb],
  };
  let [top, bottom] = base[season];
  if (weather === 'cloudy' || weather === 'rain') {
    top = mix(top, 0x8f969c, 0.6);
    bottom = mix(bottom, 0xb8bcbf, 0.6);
  }
  if (weather === 'snow') {
    top = mix(top, 0xc9cdd2, 0.6);
    bottom = mix(bottom, 0xe9ebec, 0.6);
  }
  if (weather === 'fog') {
    // A London particular: yellow-grey when there is coal smoke in it.
    const fog = mix(0xbfc3c4, 0xb8a978, soot * 1.6);
    top = mix(top, fog, 0.85);
    bottom = mix(bottom, fog, 0.85);
  }
  const foliage: Record<Season, readonly number[] | undefined> = {
    winter: undefined,
    spring: [0x7fae5a, 0x8fbd66],
    summer: [0x4f8a3c, 0x5e9a48],
    autumn: [0xc8762c, 0xd99a3a, 0xa8522a],
  };
  return { skyTop: top, skyBottom: bottom, foliage: foliage[season], blossom: season === 'spring', ground: weather === 'snow' ? 0xf4f6f7 : undefined };
}
