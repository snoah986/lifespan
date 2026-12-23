/**
 * Kit palette — decade colours and night/rain variants for London, New York and Berlin.
 *
 * Pure data + small colour helpers. No DOM, no randomness: the same year, city and weather
 * always give the same palette, so scenes draw the same picture for the same seed.
 */

export type DecadeId = '1950s' | '1960s' | '1970s' | '1980s' | '1990s' | '2000s' | '2010s' | '2020s';
export type CityKey = 'london' | 'new_york' | 'berlin';

export const DECADES: readonly DecadeId[] = ['1950s', '1960s', '1970s', '1980s', '1990s', '2000s', '2010s', '2020s'];
export const CITY_KEYS: readonly CityKey[] = ['london', 'new_york', 'berlin'];

export interface KitPalette {
  // Environment
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly ground: string;
  readonly groundAlt: string;
  readonly road: string;
  readonly roadLine: string;
  readonly wall: string;
  readonly wallDark: string;
  readonly wallTrim: string;
  readonly window: string;
  readonly windowLit: string;
  readonly accent: string;
  readonly accentAlt: string;
  readonly warm: string;
  readonly cool: string;
  readonly good: string;
  readonly warn: string;
  readonly bad: string;
  // Reading surface
  readonly ink: string;
  readonly text: string;
  readonly textDim: string;
  readonly panel: string;
  readonly panelAlt: string;
  readonly outline: string;
  // Suggested clothing colours for generated people
  readonly skins: readonly string[];
  readonly hairs: readonly string[];
  readonly tops: readonly string[];
  readonly bottoms: readonly string[];
  // Flags
  readonly decade: DecadeId;
  readonly city: CityKey;
  readonly night: boolean;
  readonly rain: boolean;
}

interface DecadeBase {
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly ground: string;
  readonly groundAlt: string;
  readonly road: string;
  readonly roadLine: string;
  readonly wall: string;
  readonly wallDark: string;
  readonly wallTrim: string;
  readonly window: string;
  readonly accent: string;
  readonly accentAlt: string;
  readonly warm: string;
  readonly cool: string;
  readonly panel: string;
  readonly panelAlt: string;
  readonly ink: string;
  readonly text: string;
  readonly textDim: string;
  readonly outline: string;
  readonly tops: readonly string[];
  readonly bottoms: readonly string[];
}

const SKINS: readonly string[] = ['#f2d3b8', '#e6bd97', '#d19a6e', '#a8714a', '#7c4b2e', '#52301d'];
const HAIRS: readonly string[] = ['#17120f', '#2b1c12', '#4a2f1b', '#6b4423', '#a5773b', '#c9a35e', '#8a8a8a', '#d8d4cc'];

const DECADE_BASE: Readonly<Record<DecadeId, DecadeBase>> = {
  '1950s': {
    skyTop: '#c9d2cf', skyBottom: '#e7e0cd', ground: '#8d8672', groundAlt: '#7b7563', road: '#5d5a52', roadLine: '#d9cfae',
    wall: '#9a7a58', wallDark: '#6e5338', wallTrim: '#c8b38e', window: '#7f9aa0', accent: '#a3462f', accentAlt: '#d9a441',
    warm: '#e3b45c', cool: '#5f7f8c', panel: '#efe6d0', panelAlt: '#dfd2b4', ink: '#1d1811', text: '#241d13', textDim: '#6b604d',
    outline: '#2a2117', tops: ['#6b5a41', '#8c3c2c', '#3e5a52', '#d8c9a5', '#39465c'], bottoms: ['#40382c', '#2f3440', '#5a4a35'],
  },
  '1960s': {
    skyTop: '#c3d8dc', skyBottom: '#f0e4c2', ground: '#8f9a7a', groundAlt: '#7d8869', road: '#565a5a', roadLine: '#e8dfbd',
    wall: '#b26f4c', wallDark: '#7d4a30', wallTrim: '#e8d7b0', window: '#7fa4b2', accent: '#d4572f', accentAlt: '#e8b13c',
    warm: '#f0c15a', cool: '#4f8a93', panel: '#f2ead6', panelAlt: '#e0d4b7', ink: '#191a14', text: '#22241a', textDim: '#656452',
    outline: '#24231a', tops: ['#e2a13c', '#3f8f86', '#c74a3a', '#f0e2c0', '#6a4b8a'], bottoms: ['#39463f', '#4a3c2d', '#2f3f5a'],
  },
  '1970s': {
    skyTop: '#3c2a1a', skyBottom: '#b06a2f', ground: '#6a4526', groundAlt: '#59391f', road: '#3f3329', roadLine: '#e3b04a',
    wall: '#8a5a32', wallDark: '#5c3a1e', wallTrim: '#d8a34e', window: '#6c7f5e', accent: '#e58a2b', accentAlt: '#9bb04b',
    warm: '#f2b14c', cool: '#5a7f6a', panel: '#4a2f1a', panelAlt: '#3a2413', ink: '#f4e3c3', text: '#f6e8cc', textDim: '#c7a67c',
    outline: '#1b1009', tops: ['#b5622a', '#7b8a3a', '#d9b04a', '#8a3a2a', '#4a5c6a'], bottoms: ['#5a3c22', '#3b3b22', '#2f3a4a'],
  },
  '1980s': {
    skyTop: '#171a33', skyBottom: '#4b2a63', ground: '#2a2938', groundAlt: '#232230', road: '#1c1b26', roadLine: '#e04f9b',
    wall: '#3a3350', wallDark: '#262138', wallTrim: '#5f5878', window: '#4cc7c7', accent: '#e04f9b', accentAlt: '#3fd0d4',
    warm: '#f5c542', cool: '#5a7dff', panel: '#2e2c44', panelAlt: '#242238', ink: '#0c0b14', text: '#eceaf7', textDim: '#a6a3c6',
    outline: '#0a0912', tops: ['#e04f9b', '#3fd0d4', '#f5c542', '#7a4fff', '#eaeaf2'], bottoms: ['#25243a', '#3a2f52', '#1f3240'],
  },
  '1990s': {
    skyTop: '#21353b', skyBottom: '#7b8f86', ground: '#3a4740', groundAlt: '#303c36', road: '#22292b', roadLine: '#d8c96a',
    wall: '#5c6157', wallDark: '#3c4039', wallTrim: '#9aa08f', window: '#6fa3a8', accent: '#22a6a6', accentAlt: '#c9b458',
    warm: '#e0b84a', cool: '#4d8ea6', panel: '#263a3e', panelAlt: '#1d2d30', ink: '#e6f1f0', text: '#e6f1f0', textDim: '#95b3b4',
    outline: '#0b1416', tops: ['#3d6b7a', '#8a3b3b', '#5b6b3a', '#c9c2a8', '#2f3f55'], bottoms: ['#33424a', '#3f3a33', '#24364a'],
  },
  '2000s': {
    skyTop: '#9fb4c4', skyBottom: '#e2e7ea', ground: '#7c8285', groundAlt: '#6c7275', road: '#4b5054', roadLine: '#e8e4d2',
    wall: '#a9a39a', wallDark: '#7b766e', wallTrim: '#d9d4c8', window: '#8cb4c6', accent: '#d84f7a', accentAlt: '#46a7c9',
    warm: '#f0c86a', cool: '#5a8fb8', panel: '#e9eef0', panelAlt: '#d7dfe2', ink: '#1a1f22', text: '#1f2427', textDim: '#5f6a70',
    outline: '#1a1e21', tops: ['#d84f7a', '#46a7c9', '#8a8f96', '#e6d9c2', '#4c6a3a'], bottoms: ['#3f4a55', '#5c5346', '#2c3a4a'],
  },
  '2010s': {
    skyTop: '#a8c2d8', skyBottom: '#e6edf2', ground: '#8a9196', groundAlt: '#7a8185', road: '#565c61', roadLine: '#f0efe8',
    wall: '#c2beb6', wallDark: '#908c84', wallTrim: '#ece8df', window: '#8fc2dc', accent: '#2f8fd1', accentAlt: '#f08a3c',
    warm: '#f2cf7a', cool: '#5f9fd0', panel: '#eef2f5', panelAlt: '#dde4e9', ink: '#14191d', text: '#1c2226', textDim: '#647078',
    outline: '#14191c', tops: ['#2f8fd1', '#e8e8e8', '#3c4a5a', '#e07a5f', '#58a05a'], bottoms: ['#3a4652', '#2e3842', '#4f4338'],
  },
  '2020s': {
    skyTop: '#151b26', skyBottom: '#3c4a60', ground: '#262e38', groundAlt: '#202730', road: '#171c22', roadLine: '#8fe3c8',
    wall: '#39465a', wallDark: '#252f3f', wallTrim: '#5a6a80', window: '#7fd6c2', accent: '#3ee0a8', accentAlt: '#ff6b9d',
    warm: '#ffcf70', cool: '#6aa9ff', panel: '#1f2733', panelAlt: '#18202a', ink: '#eaf1f6', text: '#eaf1f6', textDim: '#9db0c2',
    outline: '#080c11', tops: ['#3ee0a8', '#ff6b9d', '#3a465a', '#e8e6e0', '#c9a24a'], bottoms: ['#2b3440', '#1f2833', '#3c3a33'],
  },
};

interface CityTint {
  readonly accent: string;
  readonly accentAlt: string;
  readonly wall: string;
  readonly wallDark: string;
  readonly road: string;
  readonly skyTop: string;
  readonly skyBottom: string;
  readonly tops: readonly string[];
}

const CITY_TINT: Readonly<Record<CityKey, CityTint>> = {
  london: {
    accent: '#b23a2e', accentAlt: '#d9b04a', wall: '#a4805c', wallDark: '#73553a', road: '#56544f',
    skyTop: '#b9c5c6', skyBottom: '#e3dcc8', tops: ['#7a5c3e', '#9c3a2c', '#3e5a52', '#d8c9a5', '#2f3f5a'],
  },
  new_york: {
    accent: '#d9a520', accentAlt: '#3a6ea5', wall: '#9c6a4a', wallDark: '#6a4530', road: '#4c4e52',
    skyTop: '#a9c0d4', skyBottom: '#e8dfd0', tops: ['#2f3f5a', '#b8452f', '#e0b43a', '#5c6b4a', '#d9d0bd'],
  },
  berlin: {
    accent: '#3f7f9c', accentAlt: '#d86a3a', wall: '#9aa0a4', wallDark: '#6c7276', road: '#55595d',
    skyTop: '#adb8c2', skyBottom: '#dde2e6', tops: ['#4a5560', '#7a3a3a', '#c2b89a', '#33505a', '#8a6a3a'],
  },
};

/** Decade band for an in-game year; clamps to the eight supported decades. */
export function decadeOf(year: number): DecadeId {
  const y = Number.isFinite(year) ? year : 1960;
  if (y < 1960) return '1950s';
  if (y < 1970) return '1960s';
  if (y < 1980) return '1970s';
  if (y < 1990) return '1980s';
  if (y < 2000) return '1990s';
  if (y < 2010) return '2000s';
  if (y < 2020) return '2010s';
  return '2020s';
}

/** Normalise a city string from the input (e.g. "New York", "new_york", "nyc") to a palette city. */
export function cityKey(city?: string): CityKey {
  const key = (city ?? '').toLowerCase().replace(/[\s-]+/g, '_');
  if (key.includes('new_york') || key === 'ny' || key === 'nyc' || key === 'newyork') return 'new_york';
  if (key.includes('berlin')) return 'berlin';
  return 'london';
}

/* ------------------------------------------------------------------ colour helpers */

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`;
}

/** Linear mix between two hex colours; t=0 gives a, t=1 gives b. */
export function mixColor(a: string, b: string, t: number): string {
  const k = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

/** Multiply a colour's brightness; amount 0.2 darkens to 20%, amount 1 leaves it unchanged. */
export function shadeColor(hex: string, amount: number): string {
  const k = Math.max(0, Math.min(2, Number.isFinite(amount) ? amount : 1));
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r * k, g * k, b * k);
}

/** RGBA string from a hex colour and alpha 0..1. */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  return `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

/** Perceived brightness 0..1 (for choosing readable ink on a swatch). */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/* ------------------------------------------------------------------ palette builders */

function basePalette(year: number, city?: string): KitPalette {
  const decade = decadeOf(year);
  const key = cityKey(city);
  const d = DECADE_BASE[decade];
  const c = CITY_TINT[key];
  const accent = key === 'london' && decade !== '1950s' && decade !== '1960s' ? d.accent : c.accent;
  const accentAlt = key === 'berlin' ? c.accentAlt : decade === '1950s' || decade === '1960s' ? d.accentAlt : c.accentAlt;
  const wall = mixColor(d.wall, c.wall, 0.45);
  const wallDark = mixColor(d.wallDark, c.wallDark, 0.45);
  const road = mixColor(d.road, c.road, 0.4);
  return {
    skyTop: mixColor(d.skyTop, c.skyTop, 0.35),
    skyBottom: mixColor(d.skyBottom, c.skyBottom, 0.35),
    ground: d.ground,
    groundAlt: d.groundAlt,
    road,
    roadLine: d.roadLine,
    wall,
    wallDark,
    wallTrim: d.wallTrim,
    window: d.window,
    windowLit: '#ffd98a',
    accent,
    accentAlt,
    warm: d.warm,
    cool: d.cool,
    good: '#3f9b5a',
    warn: '#d9a02a',
    bad: '#c9412f',
    ink: d.ink,
    text: d.text,
    textDim: d.textDim,
    panel: d.panel,
    panelAlt: d.panelAlt,
    outline: d.outline,
    skins: SKINS,
    hairs: HAIRS,
    tops: d.tops.length ? d.tops : c.tops,
    bottoms: d.bottoms,
    decade,
    city: key,
    night: false,
    rain: false,
  };
}

export interface WeatherOptions {
  readonly night?: boolean;
  readonly rain?: boolean;
}

/** Apply night and/or rain to a palette. Night darkens the sky and street; rain cools and greys it. */
export function applyWeather(palette: KitPalette, weather: WeatherOptions = {}): KitPalette {
  let p = palette;
  if (weather.night) {
    p = {
      ...p,
      skyTop: mixColor(p.skyTop, '#070b16', 0.78),
      skyBottom: mixColor(p.skyBottom, '#16213a', 0.62),
      ground: mixColor(p.ground, '#10151c', 0.62),
      groundAlt: mixColor(p.groundAlt, '#0c1016', 0.62),
      road: mixColor(p.road, '#0b0e13', 0.6),
      wall: mixColor(p.wall, '#1a1d2c', 0.55),
      wallDark: mixColor(p.wallDark, '#0f111b', 0.55),
      wallTrim: mixColor(p.wallTrim, '#2a2c3c', 0.45),
      window: '#2c3a4c',
      panel: mixColor(p.panel, '#141820', 0.5),
      panelAlt: mixColor(p.panelAlt, '#0e1117', 0.5),
      night: true,
    };
  }
  if (weather.rain) {
    p = {
      ...p,
      skyTop: mixColor(p.skyTop, '#5b6672', 0.42),
      skyBottom: mixColor(p.skyBottom, '#8c98a2', 0.42),
      ground: mixColor(p.ground, '#4c5660', 0.34),
      groundAlt: mixColor(p.groundAlt, '#3f4852', 0.34),
      road: mixColor(p.road, '#39414a', 0.4),
      wall: mixColor(p.wall, '#5a6068', 0.22),
      wallDark: mixColor(p.wallDark, '#3b4047', 0.22),
      cool: mixColor(p.cool, '#8fc7e8', 0.35),
      panel: mixColor(p.panel, '#5d6a75', 0.18),
      panelAlt: mixColor(p.panelAlt, '#4a5660', 0.18),
      rain: true,
    };
  }
  return p;
}

/** Palette for an era and city, with optional night/rain variants. */
export function pickPalette(year: number, city?: string, weather: WeatherOptions = {}): KitPalette {
  return applyWeather(basePalette(year, city), weather);
}

/** Alias kept short for scenes: `eraPalette(year, city, { night, rain })`. */
export function eraPalette(year: number, city?: string, weather: WeatherOptions = {}): KitPalette {
  return pickPalette(year, city, weather);
}

/** Daylight palette for the era and city, without weather. */
export function decadePalette(year: number, city?: string): KitPalette {
  return basePalette(year, city);
}

/** Readable foreground colour for text on top of a hex background. */
export function readableInk(background: string, dark = '#17130d', light = '#f4eedf'): string {
  return luminance(background) > 0.55 ? dark : light;
}
