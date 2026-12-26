/** What each thing for sale looks like: nose towards +x, wheels on the ground, painted white so it can be sprayed. */
import type { BufferGeometry } from 'three';
import type { CarBody } from '../../data/cars';
import { Color } from 'three';
import { ball, box, melt, slab, tube } from './shapes';

type Side = readonly (readonly [number, number])[];
const GLASS = '#36444f'; const DARK = '#24262a'; const TYRE = '#1b1c1f'; const LAMP = '#fff1c4'; const TAIL = '#c0322c';

interface Make { chrome: boolean; bevel: number; /** Taller, rounder and wider as the years go on. */ tall: number; wide: number }
const makeOf = (year: number): Make => (year < 1965 ? { chrome: true, bevel: 0.13, tall: 0.1, wide: -0.1 } : year < 1986 ? { chrome: true, bevel: 0.05, tall: -0.02, wide: -0.06 } : year < 2004 ? { chrome: false, bevel: 0.1, tall: 0, wide: 0 } : { chrome: false, bevel: 0.13, tall: 0.06, wide: 0.08 });

interface Shape4 { long: number; nose: number; deck: number; tail: number; sill: number; roof: number; glass: [number, number, number, number]; width: number; wheel: number; axle: number; grille?: number; wing?: boolean; rails?: boolean }
/** `glass`: where the windscreen starts, where the roof starts, where it ends, and where the back window lands. */
const CARS4: Record<Exclude<CarBody, 'moped' | 'bike' | 'sportbike'>, Shape4> = {
  hatch: { long: 1.88, nose: 0.86, deck: 0.96, tail: 0.98, sill: 0.34, roof: 1.46, glass: [0.95, 0.3, -1.05, -1.72], width: 1.66, wheel: 0.31, axle: 1.18 },
  saloon: { long: 2.25, nose: 0.86, deck: 0.96, tail: 0.98, sill: 0.34, roof: 1.42, glass: [0.95, 0.25, -0.75, -1.42], width: 1.74, wheel: 0.33, axle: 1.35 },
  estate: { long: 2.35, nose: 0.86, deck: 0.96, tail: 1, sill: 0.34, roof: 1.45, glass: [0.95, 0.25, -1.95, -2.25], width: 1.76, wheel: 0.33, axle: 1.38, rails: true },
  suv: { long: 2.28, nose: 1.08, deck: 1.18, tail: 1.2, sill: 0.46, roof: 1.76, glass: [0.95, 0.4, -1.7, -2.12], width: 1.88, wheel: 0.41, axle: 1.36, rails: true },
  luxury: { long: 2.62, nose: 0.98, deck: 1.05, tail: 1.02, sill: 0.34, roof: 1.5, glass: [0.8, 0.1, -1.1, -1.85], width: 1.88, wheel: 0.37, axle: 1.6, grille: 0.62 },
  coupe: { long: 2.12, nose: 0.74, deck: 0.84, tail: 0.88, sill: 0.27, roof: 1.24, glass: [0.55, -0.1, -0.7, -1.75], width: 1.8, wheel: 0.34, axle: 1.3 },
  super: { long: 2.2, nose: 0.52, deck: 0.74, tail: 0.9, sill: 0.2, roof: 1.1, glass: [1.05, 0.15, -0.35, -1.5], width: 1.94, wheel: 0.36, axle: 1.32, wing: true },
};

function four(b: Shape4, year: number): BufferGeometry {
  const m = makeOf(year);
  // The rounded edge stands this far proud of the outline, so whatever is fixed to the ends goes out with it.
  const e = m.bevel;
  const w = b.width + m.wide; const L = b.long; const roof = b.roof + m.tall;
  const [a, r0, r1, z] = b.glass;
  const body: Side = [[-L, b.sill + 0.04], [L, b.sill + 0.04], [L + 0.08, (b.sill + b.nose) / 2 + 0.04], [L - 0.14, b.nose], [a, b.deck], [z, b.tail + 0.02], [-L + 0.03, b.tail - 0.05], [-L - 0.05, (b.sill + b.tail) / 2]];
  const cabin: Side = [[z, b.tail - 0.04], [a, b.deck - 0.03], [r0, roof - 0.05], [(r0 + r1) / 2, roof], [r1, roof - 0.03]];
  const top = r0 - r1;
  const parts = [
    slab(body, w, '#ffffff', m.bevel), slab(cabin, w - 0.24, GLASS, 0.05),
    box(top * 0.98 + 0.12, 0.08, w - 0.28, (r0 + r1) / 2, roof + 0.07, 0, '#ffffff'),
    // The post between the doors, and the darker sill the wheels sit in.
    box(0.07, roof - b.deck, w - 0.2, (r0 + r1) / 2 - 0.05, (roof + b.deck) / 2, 0, '#ffffff'),
    box(L * 1.72, 0.14, w - 0.1, 0, b.sill, 0, DARK),
    box(0.1, 0.11, w - 0.3, L + e + 0.07, b.sill + 0.13, 0, m.chrome ? '#d8dadb' : DARK), box(0.1, 0.11, w - 0.3, -L - e - 0.03, b.sill + 0.13, 0, m.chrome ? '#d8dadb' : DARK),
    ...[-1, 1].map((s) => box(0.16, 0.12, 0.14, a - 0.22, b.deck + 0.12, s * (w / 2 + 0.05), '#ffffff')),
  ];
  if (b.grille) parts.push(box(0.09, b.grille * 0.72, b.grille, L + e + 0.02, b.nose - 0.24, 0, '#cfd2d4'), ...[-2, -1, 0, 1, 2].map((i) => box(0.03, b.grille! * 0.66, 0.025, L + e + 0.07, b.nose - 0.24, i * 0.1, DARK)));
  if (b.rails) for (const s of [-1, 1]) parts.push(box(top * 0.9, 0.05, 0.05, (r0 + r1) / 2, roof + 0.1, s * (w / 2 - 0.24), m.chrome ? '#d8dadb' : DARK));
  if (b.wing) parts.push(box(0.3, 0.04, w - 0.16, -L + 0.12, b.tail + 0.25, 0, '#ffffff'), ...[-1, 1].map((s) => box(0.08, 0.26, 0.05, -L + 0.14, b.tail + 0.12, s * 0.62, DARK)), ...[-1, 1].map((s) => box(0.7, 0.24, 0.05, -0.75, 0.62, s * (w / 2), DARK)), box(0.4, 0.05, w - 0.05, L - 0.1, b.sill - 0.02, 0, DARK));
  for (const s of [-1, 1]) {
    parts.push(b.wing ? box(0.3, 0.05, 0.36, L - 0.34, b.nose + 0.05 + e, s * (w / 2 - 0.36), LAMP) : year >= 2004 && !b.grille ? box(0.16, 0.09, 0.4, L + e - 0.05, b.nose - 0.08, s * (w / 2 - 0.3), LAMP) : ball(0.13, L + e - 0.05, b.nose - 0.14, s * (w / 2 - 0.27), LAMP, 0.85));
    parts.push(box(0.08, 0.12, 0.34, -L - e - 0.02, b.tail - 0.18, s * (w / 2 - 0.26), TAIL));
    for (const x of [-b.axle, b.axle]) {
      const r = b.wheel;
      parts.push(tube(r, r, 0.23, 0, 0, 0, TYRE, 18).rotateX(Math.PI / 2).translate(x, r, s * (w / 2 - 0.09)), tube(r * 0.62, r * 0.62, 0.25, 0, 0, 0, m.chrome ? '#d3d5d6' : '#a3a8ad', 12).rotateX(Math.PI / 2).translate(x, r, s * (w / 2 - 0.08)), tube(r * 0.2, r * 0.2, 0.27, 0, 0, 0, DARK, 8).rotateX(Math.PI / 2).translate(x, r, s * (w / 2 - 0.08)));
    }
  }
  return melt(parts);
}

const wheel2 = (x: number, r: number, w: number): BufferGeometry[] => [tube(r, r, w, 0, 0, 0, TYRE, 20).rotateX(Math.PI / 2).translate(x, r, 0), tube(r * 0.66, r * 0.66, w + 0.02, 0, 0, 0, '#a3a8ad', 14).rotateX(Math.PI / 2).translate(x, r, 0), tube(r * 0.58, r * 0.58, w + 0.03, 0, 0, 0, DARK, 14).rotateX(Math.PI / 2).translate(x, r, 0), box(0.09, r * 1.25, w + 0.04, x, r, 0, '#a3a8ad')];
/** A round bar from one point to another, seen from the side. */
const bar = (x0: number, y0: number, x1: number, y1: number, z: number, r: number, c: string): BufferGeometry => tube(r, r, Math.hypot(x1 - x0, y1 - y0), 0, 0, 0, c, 8).rotateZ(-Math.atan2(x1 - x0, y1 - y0)).translate((x0 + x1) / 2, (y0 + y1) / 2, z);

function moped(): BufferGeometry {
  return melt([
    ...wheel2(-0.58, 0.23, 0.1), ...wheel2(0.62, 0.23, 0.1),
    // Leg shield, footboard, and the round body the engine hides in.
    slab([[0.24, 0.3], [0.4, 0.3], [0.6, 0.92], [0.5, 0.95]], 0.46, '#ffffff', 0.03), box(0.52, 0.06, 0.4, 0.05, 0.3, 0, DARK), slab([[-0.86, 0.42], [-0.16, 0.28], [-0.1, 0.62], [-0.3, 0.74], [-0.8, 0.7]], 0.4, '#ffffff', 0.08),
    box(0.62, 0.1, 0.26, -0.46, 0.79, 0, '#3a2f2a'), bar(0.62, 0.24, 0.5, 0.98, 0, 0.03, '#b9bcbe'), box(0.2, 0.14, 0.22, 0.52, 1, 0, '#ffffff'), ball(0.075, 0.62, 0.98, 0, LAMP), box(0.04, 0.04, 0.62, 0.45, 1.07, 0, DARK), box(0.05, 0.07, 0.14, -0.88, 0.62, 0, TAIL), box(0.26, 0.05, 0.16, 0.6, 0.48, 0, '#ffffff'),
  ]);
}
function bike(sport: boolean): BufferGeometry {
  const r = 0.31;
  return melt([
    ...wheel2(-0.7, r, sport ? 0.18 : 0.13), ...wheel2(0.74, r, 0.12),
    ...[-1, 1].flatMap((s) => [bar(0.74, r, 0.48, 0.96, s * 0.1, 0.025, '#b9bcbe'), bar(-0.7, r, -0.1, 0.42, s * 0.1, 0.03, sport ? DARK : '#b9bcbe'), bar(-0.75, sport ? 0.62 : r + 0.02, 0.05, 0.34, s * 0.17, 0.045, '#c9cdd0')]),
    // Engine, then the tank and the seat over it.
    box(0.46, 0.36, 0.3, 0.05, 0.5, 0, '#4a4e53'), ...(sport ? [] : [0.56, 0.62, 0.68].map((y) => box(0.3, 0.02, 0.36, 0.08, y, 0, '#8d9297'))), box(0.6, 0.06, 0.08, 0.05, 0.74, 0, DARK),
    slab([[-0.16, 0.74], [0.36, 0.76], [0.42, 0.9], [0.26, 1], [-0.06, 0.94]], 0.3, '#ffffff', 0.07),
    slab(sport ? [[-0.86, 0.98], [-0.8, 0.9], [-0.14, 0.76], [-0.1, 0.86], [-0.5, 0.88]] : [[-0.78, 0.8], [-0.72, 0.72], [-0.14, 0.74], [-0.1, 0.84], [-0.5, 0.86]], 0.24, '#2b2422', 0.03),
    ...(sport ? [slab([[0.1, 0.42], [0.55, 0.4], [0.86, 0.82], [0.62, 1.08], [0.34, 0.92]], 0.4, '#ffffff', 0.05), slab([[0.56, 1.02], [0.78, 0.92], [0.5, 1.2]], 0.26, GLASS, 0.02), box(0.08, 0.08, 0.3, 0.82, 0.84, 0, LAMP), slab([[-0.92, 1.0], [-0.42, 0.84], [-0.4, 0.92], [-0.84, 1.06]], 0.18, '#ffffff', 0.02)]
      : [ball(0.1, 0.64, 0.94, 0, LAMP), tube(0.11, 0.11, 0.1, 0, 0, 0, '#d3d5d6', 14).rotateZ(Math.PI / 2).translate(0.57, 0.94, 0), box(0.46, 0.03, 0.16, -0.72, 0.68, 0, '#ffffff')]),
    box(0.04, 0.04, sport ? 0.56 : 0.74, 0.42, sport ? 0.98 : 1.08, 0, DARK), box(0.05, 0.07, 0.14, -0.92, sport ? 0.98 : 0.72, 0, TAIL),
  ]);
}

/** Paint the bodywork and leave the tyres, glass and lamps as they are. */
export function sprayed(g: BufferGeometry, hex: string): BufferGeometry {
  const c = new Color(hex); const a = g.getAttribute('color');
  for (let i = 0; i < a.count; i++) if (a.getX(i) > 0.97 && a.getY(i) > 0.97 && a.getZ(i) > 0.97) a.setXYZ(i, c.r, c.g, c.b);
  return g;
}
export const bodyShape = (body: CarBody, year: number): BufferGeometry => (body === 'moped' ? moped() : body === 'bike' ? bike(false) : body === 'sportbike' ? bike(true) : four(CARS4[body], year));
/** Half length, half width, how high the rider sits, and how far back a camera should be. */
export const sizeOf = (body: CarBody): { half: number; wide: number; seat: number; back: number } => (body === 'moped' || body === 'bike' || body === 'sportbike' ? { half: 0.85, wide: 0.38, seat: body === 'moped' ? 0.02 : 0.06, back: 6 } : { half: CARS4[body].long, wide: CARS4[body].width / 2, seat: 0, back: 8.2 + (CARS4[body].long - 2) * 1.6 });
