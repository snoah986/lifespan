/**
 * Working vehicles in the traffic (owned by Freebuff: docs/agents/FREEBUFF_VEHICLES.md). Every one is a function that
 * returns one coloured shape: wheels on the ground at 0,0, nose towards +x, one unit is a metre. No textures, no state.
 */
import type { BufferGeometry } from 'three';
import { box, melt, tube } from '../shapes';
import { britishAmbulance, britishFire, britishPolice } from './british';
import type { Style } from '../look';

export const VEHICLE_KINDS = ['bus', 'taxi', 'police', 'ambulance', 'fire', 'delivery', 'binlorry'] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];
export interface VehicleAsk { year: number; style: Style }

const GLASS = '#36444f';
const DARK = '#24262a';
const LAMP = '#fff1c4';
const TAIL = '#c0322c';

/** Four wheels: how far forward each pair is, how big, and how far apart. */
const wheels = (front: number, back: number, radius: number, width: number): BufferGeometry[] =>
  [front, back].flatMap((x) => [-1, 1].flatMap((side) => [
    tube(radius, radius, 0.24, 0, 0, 0, '#1b1c1f', 14).rotateX(Math.PI / 2).translate(x, radius, side * (width / 2 - 0.1)),
    tube(radius * 0.5, radius * 0.5, 0.26, 0, 0, 0, '#b9bcbe', 10).rotateX(Math.PI / 2).translate(x, radius, side * (width / 2 - 0.09)),
  ]));
/** Two headlamps at the nose and two red lamps at the tail. */
const lamps = (nose: number, tail: number, y: number, width: number): BufferGeometry[] =>
  [-1, 1].flatMap((side) => [box(0.06, 0.18, 0.24, nose, y, side * (width / 2 - 0.25), LAMP), box(0.06, 0.18, 0.2, tail, y, side * (width / 2 - 0.22), TAIL)]);

export const VEHICLES: Record<VehicleKind, (ask: VehicleAsk) => BufferGeometry> = {
  taxi: ({ year, style }) => {
    const paint = style === 'british' ? '#1b1c1f' : style === 'german' ? '#e8dcc0' : '#e8b21e';
    const old = year < 1985;
    return melt([
      box(old ? 3 : 4.2, 0.55, 1.7, old ? -0.55 : 0, 0.68, 0, paint),
      ...(old ? [box(1.3, 0.5, 1.2, 1.45, 0.66, 0, paint), box(1.1, 0.14, 1.7, 1.4, 0.68, 0, paint)] : [box(1.2, 0.16, 1.5, 1.4, 1, 0, paint)]),
      box(2.3, 0.5, 1.5, -0.35, 1.2, 0, GLASS),
      box(2.1, 0.1, 1.5, -0.35, 1.5, 0, paint),
      box(0.1, 0.5, 1.54, -0.35, 1.2, 0, paint),
      box(0.2, 0.16, 0.6, -0.1, 1.63, 0, '#f3e2a0'),
      box(0.1, 0.14, 1.5, 2.12, 0.48, 0, old ? '#d8dadb' : DARK),
      box(0.1, 0.14, 1.5, -2.12, 0.48, 0, old ? '#d8dadb' : DARK),
      ...wheels(1.35, -1.35, 0.34, 1.7),
      ...lamps(2.12, -2.12, 0.78, 1.7),
    ]);
  },
  bus: ({ year, style }) => {
    const double = style === 'british';
    const paint = double ? '#b3262a' : style === 'german' ? '#e6b522' : year < 1980 ? '#4d6b52' : '#e9ecec';
    const top = double ? 3.9 : 2.7;
    return melt([
      box(5.2, 0.95, 2.1, 0, 0.9, 0, paint),
      box(5.1, 0.65, 2, 0, 1.7, 0, GLASS),
      box(5.2, 0.3, 2.1, 0, 2.15, 0, paint),
      ...(double ? [box(5.2, 0.35, 2.1, 0, 2.45, 0, paint), box(5.1, 0.65, 2, 0, 2.95, 0, GLASS), box(5.2, 0.3, 2.1, 0, 3.4, 0, paint)] : []),
      box(5, 0.1, 1.9, 0, top - 0.35, 0, '#e9e4d6'),
      ...[-1.7, -0.85, 0, 0.85, 1.7].flatMap((x) => (double ? [1.7, 2.95] : [1.7]).map((y) => box(0.08, 0.66, 2.08, x, y, 0, paint))),
      box(0.04, 0.28, 1.2, 2.61, top - 0.6, 0, DARK),
      ...wheels(1.6, -1.6, 0.45, 2.1),
      ...lamps(2.6, -2.6, 0.75, 2.1),
    ]);
  },
  police: ({ year, style }) => {
    if (style === 'british') return melt([...britishPolice(year), ...wheels(1.3, -1.3, 0.33, 1.72), ...lamps(year < 1965 ? 2.06 : year < 1985 ? 2.0 : 2.12, year < 1985 ? -2.02 : -2.13, 0.68, 1.7)]);
    const old = year < 1985;
    const paint = style === 'german' ? (year < 2005 ? '#2f6b4f' : '#e9ecec') : '#1b1c1f';
    const bandColour = style === 'american' ? '#f1eee4' : (year < 2005 ? '#f1eee4' : '#2a4b8d');
    const lightBefore = year < 1975;
    return melt([
      box(old ? 3 : 4.2, 0.55, 1.7, old ? -0.55 : 0, 0.68, 0, paint),
      ...(old ? [box(1.3, 0.5, 1.2, 1.45, 0.66, 0, paint), box(1.1, 0.14, 1.7, 1.4, 0.68, 0, paint)] : [box(1.2, 0.16, 1.5, 1.4, 1, 0, paint)]),
      box(2.3, 0.5, 1.5, -0.35, 1.2, 0, GLASS),
      box(2.1, 0.1, 1.5, -0.35, 1.5, 0, paint),
      box(0.1, 0.5, 1.54, -0.35, 1.2, 0, paint),
      box(0.1, 0.14, 1.5, 2.12, 0.48, 0, old ? '#d8dadb' : DARK),
      box(0.1, 0.14, 1.5, old ? -2.05 : -2.12, 0.48, 0, old ? '#d8dadb' : DARK),
      ...(lightBefore ? [tube(0.08, 0.1, 0.14, -0.35, 1.62, 0, '#3d7bd9', 10)] : style === 'american' ? [box(0.22, 0.12, 0.55, -0.35, 1.61, -0.275, '#3d7bd9'), box(0.22, 0.12, 0.55, -0.35, 1.61, 0.275, TAIL)] : [box(0.22, 0.12, 1.1, -0.35, 1.61, 0, '#3d7bd9')]),
      old ? box(2.8, 0.16, 1.73, -0.55, 0.78, 0, bandColour) : box(3.4, 0.16, 1.73, 0, 0.78, 0, bandColour),
      ...wheels(1.35, -1.35, 0.34, 1.7),
      ...lamps(2.12, old ? -2.05 : -2.12, 0.78, 1.7),
    ]);
  },
  ambulance: ({ year, style }) => {
    if (style === 'british') return melt([...britishAmbulance(year), ...wheels(1.55, -1.5, 0.38, 1.94), ...lamps(2.42, -2.42, 0.78, 1.9)]);
    const white = '#f1eee4';
    const bandColour = style === 'american' ? '#d9742b' : '#b3262a';
    const lightBefore = year < 1975;
    return melt([
      box(3.3, 1.75, 1.9, -0.75, 1.45, 0, white),
      box(1.5, 0.75, 1.8, 1.65, 0.85, 0, white),
      box(0.75, 0.7, 1.7, 1.25, 1.55, 0, GLASS),
      box(0.85, 0.1, 1.75, 1.25, 1.95, 0, white),
      box(3.34, 0.22, 1.94, -0.75, 1.3, 0, bandColour),
      ...(lightBefore ? [tube(0.08, 0.1, 0.14, 1.25, 2.07, 0, '#3d7bd9', 10)] : [box(0.22, 0.12, 1.1, 1.25, 2.06, 0, '#3d7bd9')]),
      box(0.18, 0.5, 1.94, -0.75, 1.85, 0, '#2f6b4f'),
      box(0.5, 0.18, 1.94, -0.75, 1.85, 0, '#2f6b4f'),
      ...wheels(1.5, -1.5, 0.38, 1.9),
      ...lamps(2.4, -2.4, 0.8, 1.9),
    ]);
  },
  fire: ({ year, style }) => {
    if (style === 'british') return melt([...britishFire(year), ...wheels(1.65, -1.6, 0.46, 2.14), ...lamps(2.62, -2.62, 0.78, 2.1)]);
    return melt([
      box(1.8, 1.7, 2.1, 1.6, 1.4, 0, '#c21f22'), box(0.06, 0.6, 1.8, 2.52, 1.75, 0, GLASS), box(1.4, 0.5, 2.13, 1.65, 1.75, 0, GLASS),
      box(3.3, 1.6, 2.1, -0.9, 1.35, 0, '#c21f22'), box(3.3, 0.18, 2.13, -0.9, 0.95, 0, '#f1eee4'),
      ...[-1.9, -0.9, 0.1].map((x) => box(0.8, 0.8, 2.13, x, 1.6, 0, '#c9cdd0')),
      box(4.6, 0.1, 0.7, -0.2, 2.4, 0, '#c9cdd0'), box(0.22, 0.14, 1.6, 1.8, 2.34, 0, style === 'american' ? TAIL : '#3d7bd9'),
      ...wheels(1.6, -1.6, 0.46, 2.1), ...lamps(2.55, -2.58, 0.78, 2.1),
    ]);
  },
  delivery: ({ year, style }) => {
    if (year < 1985) {
      const bed = '#e9e4d6';
      const crates = [];
      const positions: [number, number][] = [[-1.5, -0.4], [-0.7, -0.4], [0.1, -0.4], [-1.5, 0.4], [-0.7, 0.4], [0.1, 0.4]];
      for (const [cx, cz] of positions) {
        crates.push(box(0.7, 0.4, 0.7, cx, 1.02, cz, '#8fa7b0'));
        crates.push(tube(0.04, 0.05, 0.2, cx - 0.15, 1.32, cz, '#f1eee4', 6));
        crates.push(tube(0.04, 0.05, 0.2, cx + 0.15, 1.32, cz, '#f1eee4', 6));
      }
      const posts = [-2.0, 0.6].flatMap((x) => [-0.75, 0.75].map((z) => box(0.06, 1.2, 0.06, x, 1.4, z, bed)));
      return melt([
        box(2.9, 0.2, 1.7, -0.7, 0.72, 0, bed),
        box(1.2, 0.6, 1.7, 1.4, 0.6, 0, bed),
        box(1.3, 0.1, 1.8, 1.4, 2.0, 0, bed),
        box(2.9, 0.1, 1.8, -0.7, 2.0, 0, bed),
        ...posts,
        box(0.06, 1.05, 0.06, 1.95, 1.425, 0.75, bed),
        box(0.06, 1.05, 0.06, 1.95, 1.425, -0.75, bed),
        ...crates,
        ...wheels(1.3, -1.3, 0.32, 1.7),
        ...lamps(2.0, -2.15, 0.7, 1.7),
      ]);
    }
    const paint = style === 'german' ? '#e6b522' : '#6b4a2f';
    const noScreen = year >= 2030;
    return melt([
      box(3.0, 1.6, 1.8, -0.6, 1.35, 0, paint),
      box(1.4, 0.75, 1.7, 1.5, 0.825, 0, paint),
      ...(noScreen ? [box(0.75, 0.7, 1.7, 1.25, 1.55, 0, paint), box(0.07, 0.1, 1.7, 1.64, 1.6, 0, LAMP)] : [box(0.75, 0.7, 1.7, 1.25, 1.55, 0, GLASS), box(0.85, 0.1, 1.75, 1.25, 1.95, 0, paint)]),
      box(4.4, 0.16, 1.83, 0, 0.78, 0, '#e9e4d6'),
      ...wheels(1.5, -1.5, 0.34, 1.8),
      ...lamps(2.2, -2.2, 0.7, 1.8),
    ]);
  },
  binlorry: ({ year, style }) => {
    const bodyColour = style === 'american' ? '#f1eee4' : style === 'german' ? '#d9742b' : '#4d6b52';
    const cabColour = style === 'american' ? '#4d6b52' : bodyColour;
    return melt([
      // The body rides on the axles, not on the road.
      ...[
        box(1.3, 1.9, 2.1, 1.7, 0.95, 0, cabColour),
        box(0.04, 1.4, 1.7, 2.372, 1.0, 0, GLASS),
        box(1.0, 1.2, 0.04, 1.7, 1.0, 1.055, GLASS),
        box(1.0, 1.2, 0.04, 1.7, 1.0, -1.055, GLASS),
        box(3.2, 2.1, 2.1, -0.5, 1.05, 0, bodyColour),
        box(3.2, 0.06, 0.08, -0.5, 1.8, 1.06, DARK),
        box(3.2, 0.06, 0.08, -0.5, 1.2, 1.06, DARK),
        box(3.2, 0.06, 0.08, -0.5, 1.8, -1.06, DARK),
        box(3.2, 0.06, 0.08, -0.5, 1.2, -1.06, DARK),
        box(0.5, 1.6, 1.9, -2.35, 0.8, 0, DARK),
        box(0.6, 0.12, 2.0, -2.35, 0.1, 0, DARK),
        box(0.4, 0.5, 0.4, -2.35, 0.4, 0, '#30343a'),
        ...(year >= 1975 ? [tube(0.08, 0.1, 0.14, 1.7, 1.95, 0, '#e8902a', 10)] : []),
      ].map((part) => part.translate(0, 0.4, 0)),
      ...wheels(1.7, -1.6, 0.45, 2.1),
      ...lamps(2.36, -2.6, 0.8, 2.1),
    ]);
  },
};
