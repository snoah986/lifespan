/**
 * Era skins for the Factory Conveyor. Three looks, picked from `input.skin.palette`
 * ("1950s" … "2020s"): enamel/Bakelite, orange strip-light, and grey hi-vis scanner.
 * Plain hex numbers so the renderer needs no image assets.
 */
import type { MinigameInput } from '../types';
import { LAB } from './labTheme';

export type EraSkinId = 'enamel' | 'strip' | 'scanner' | 'lab';

export interface EraTheme {
  readonly id: EraSkinId;
  readonly decadeLabel: string;
  readonly lineName: string;
  readonly hint: string;
  readonly productNames: readonly string[];

  readonly bg: number;
  readonly bgDeep: number;
  readonly wall: number;
  readonly floor: number;
  readonly panel: number;
  readonly panelDeep: number;
  readonly machine: number;
  readonly machineDark: number;
  readonly machineLight: number;
  readonly belt: number;
  readonly beltSlat: number;
  readonly beltEdge: number;
  readonly ink: number;
  readonly accent: number;
  readonly accentSoft: number;
  readonly steel: number;
  readonly glass: number;
  readonly good: number;
  readonly bad: number;
  readonly warn: number;
  readonly text: number;
  readonly textDim: number;
  readonly glow: number;
  readonly signBg: number;
  readonly signText: number;
  readonly crateColors: readonly number[];

  readonly headingFont: string;
  readonly bodyFont: string;
  readonly monoFont: string;

  readonly props: {
    readonly rivets: boolean;
    readonly stripLights: boolean;
    readonly scanner: boolean;
    readonly pulley: boolean;
    readonly caution: boolean;
  };
}

const HEADING = '"Arial Black", "Helvetica Neue", Impact, sans-serif';
const BODY = '"Helvetica Neue", Arial, "Segoe UI", sans-serif';
const MONO = '"Courier New", "Consolas", monospace';

const ENAMEL: EraTheme = {
  id: 'enamel',
  decadeLabel: '1950s–60s',
  lineName: 'QUALITY CONTROL · LINE 4',
  hint: 'CHECK EVERY UNIT · BAKELITE INSPECTION GATE',
  productNames: ['TIN', 'JAR', 'LAMP', 'CABLE', 'RADIO'],
  bg: 0xf1e6c8,
  bgDeep: 0xdccfae,
  wall: 0xe9dcb9,
  floor: 0x8a6b45,
  panel: 0xe8dcbc,
  panelDeep: 0xcbb98f,
  machine: 0x4f7d5e,
  machineDark: 0x315441,
  machineLight: 0xb9cfae,
  belt: 0x3b3730,
  beltSlat: 0x6b5a3f,
  beltEdge: 0x2a2620,
  ink: 0x14110d,
  accent: 0xc9a227,
  accentSoft: 0xe3c766,
  steel: 0x9aa3a0,
  glass: 0xcfe3dd,
  good: 0x3f8f4a,
  bad: 0xb03a2e,
  warn: 0xd2891f,
  text: 0x1a1712,
  textDim: 0x6b6250,
  glow: 0xffe9a8,
  signBg: 0x1f2b22,
  signText: 0xfff8e6,
  crateColors: [0xd9c9a3, 0xa8bfa0, 0xc9a27a],
  headingFont: HEADING,
  bodyFont: BODY,
  monoFont: MONO,
  props: { rivets: true, stripLights: false, scanner: false, pulley: true, caution: false },
};

const STRIP: EraTheme = {
  id: 'strip',
  decadeLabel: '1970s–80s',
  lineName: 'SHIFT B · PACKING FLOOR',
  hint: 'STRIP LIGHTS ON · KEEP THE LINE MOVING',
  productNames: ['CASSETTE', 'CARTON', 'TAPE', 'BULB', 'MOTOR'],
  bg: 0x3a2415,
  bgDeep: 0x28180e,
  wall: 0x53331c,
  floor: 0x6b3a17,
  panel: 0xd9662a,
  panelDeep: 0x8f3f18,
  machine: 0xc8561f,
  machineDark: 0x7d3212,
  machineLight: 0xf0a15a,
  belt: 0x2a1c12,
  beltSlat: 0x4a2f1c,
  beltEdge: 0x150d07,
  ink: 0x120c08,
  accent: 0xf2c14e,
  accentSoft: 0xffe08a,
  steel: 0x8d8d86,
  glass: 0xffd08a,
  good: 0x5aa84a,
  bad: 0xc9302c,
  warn: 0xe8a020,
  text: 0xf6e3c6,
  textDim: 0xc9a887,
  glow: 0xffcf7a,
  signBg: 0x241206,
  signText: 0xffd89a,
  crateColors: [0xe8b04a, 0xd06a2a, 0xa9562a],
  headingFont: HEADING,
  bodyFont: BODY,
  monoFont: MONO,
  props: { rivets: false, stripLights: true, scanner: false, pulley: false, caution: true },
};

const SCANNER: EraTheme = {
  id: 'scanner',
  decadeLabel: '1990s–2020s',
  lineName: 'QC-4 · AUTO-INSPECT',
  hint: 'LASER GATE ARMED · HI-VIS REQUIRED',
  productNames: ['CHIP', 'MODULE', 'CELL', 'BOARD', 'SENSOR'],
  bg: 0x2b3138,
  bgDeep: 0x1c2126,
  wall: 0x39424c,
  floor: 0x3c454e,
  panel: 0x4a5561,
  panelDeep: 0x2f3841,
  machine: 0x5a6673,
  machineDark: 0x2f3841,
  machineLight: 0x8f9aa6,
  belt: 0x1e242a,
  beltSlat: 0x39424b,
  beltEdge: 0x0d1114,
  ink: 0x0d1114,
  accent: 0x2f7fd1,
  accentSoft: 0x7fc4ff,
  steel: 0xaab4bf,
  glass: 0x9fd8f0,
  good: 0x4cc46a,
  bad: 0xe2483d,
  warn: 0xe8d43a,
  text: 0xe6eef5,
  textDim: 0x93a3b1,
  glow: 0x66e0ff,
  signBg: 0x11161b,
  signText: 0xbfe9ff,
  crateColors: [0x9fb3c6, 0x7f93a6, 0xb8c6d4],
  headingFont: HEADING,
  bodyFont: BODY,
  monoFont: MONO,
  props: { rivets: false, stripLights: false, scanner: true, pulley: false, caution: true },
};

export const ERA_THEMES: Readonly<Record<EraSkinId, EraTheme>> = {
  enamel: ENAMEL,
  strip: STRIP,
  scanner: SCANNER,
  lab: LAB,
};

/** Era bands shown on the line sign, matching the era choices players see. */
export const ERA_BANDS: ReadonlyArray<{ readonly from: number; readonly label: string }> = [
  { from: 2010, label: '2010s–20s' },
  { from: 1990, label: '1990s–2000s' },
  { from: 1970, label: '1970s–80s' },
  { from: 0, label: '1950s–60s' },
];

/**
 * Label shown on the line sign: the era band of the selected decade ("2010s" → "2010s–20s"),
 * never the whole scanner theme's range. Falls back to the theme range when the palette is unknown.
 */
export function eraLabel(palette: string | undefined): string {
  const match = /(\d{4})/.exec(palette ?? '');
  const year = match ? Number.parseInt(match[1] ?? '', 10) : Number.NaN;
  if (!Number.isFinite(year)) return resolveEraSkin(palette).decadeLabel;
  // The newest skin covers 2010s-20s; a later date keeps that skin but the sign names its own decade.
  if (year >= 2030) return `${Math.floor(year / 10) * 10}s`;
  return ERA_BANDS.find((band) => year >= band.from)?.label ?? '1950s–60s';
}

/** Palette for a year: later years fall back to the newest painted decade. */
export function eraPalette(year: number): string {
  return year >= 2030 ? '2010s' : `${Math.floor(year / 10) * 10}s`;
}

/** Decade string ("1950s") or skin id → theme. Unknown palettes fall back on the decade. */
export function resolveEraSkin(palette: string | undefined): EraTheme {
  const raw = (palette ?? '').trim().toLowerCase();
  if (raw === 'enamel' || raw === 'strip' || raw === 'scanner') return ERA_THEMES[raw];

  const decade = /(\d{4})/.exec(raw);
  const year = decade ? Number.parseInt(decade[1] ?? '', 10) : Number.NaN;
  if (Number.isFinite(year)) {
    if (year <= 1969) return ENAMEL;
    if (year <= 1989) return STRIP;
    return SCANNER;
  }
  return STRIP;
}

/** Input-aware factory theme: campus/lab jobs get the engineering bench, everyone else their era. */
export function resolveFactorySkin(input: MinigameInput): EraTheme {
  const key = `${input.skin.id} ${input.skin.jobId}`.toLowerCase();
  if (/lab|engineering|engineer|student|university|campus|workshop|maker/.test(key)) return LAB;
  return resolveEraSkin(input.skin.palette);
}

export function factoryLabel(input: MinigameInput): string {
  return resolveFactorySkin(input).id === 'lab' ? LAB.decadeLabel : eraLabel(input.skin.palette);
}
