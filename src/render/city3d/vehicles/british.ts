/**
 * British blue-light vehicles by decade. Police: black saloon, then the pale blue and white panda, then white with a
 * red-orange stripe, then yellow and blue checks. Ambulance: cream, then white with an orange-red band, then yellow
 * with green checks. Fire engine: red with silver lockers and a ladder, then the red and yellow checks. No force,
 * service or maker is named: the wording is only POLICE-shaped blocks of colour, never a real badge.
 */
import type { BufferGeometry } from 'three';
import { box, slab, tube } from '../shapes';

const GLASS = '#36444f';
const BLACK = '#1b1c1f';
const BLUE = '#2f6fe0';
const POLICE_BLUE = '#1f3f94';
const YELLOW = '#f2dc1c';
const GREEN = '#14834a';
const RED = '#c21f22';
const SILVER = '#c9cdd0';
const AMBER = '#e8902a';

type Part = BufferGeometry;
type Point = readonly [number, number];

/** A strip of paint on each side only, so nothing shows through a bonnet that slopes below it. */
const sides = (long: number, tall: number, width: number, x: number, y: number, colour: string): Part[] =>
  [-1, 1].map((side) => box(long, tall, 0.04, x, y, side * (width / 2 - 0.02), colour));
/** Two rows of alternating squares along both sides: the pattern on every modern British emergency vehicle. */
function checks(from: number, to: number, low: number, tall: number, width: number, dark: string, light: string, count: number): Part[] {
  const step = (to - from) / count;
  const out: Part[] = sides(to - from, tall, width, (from + to) / 2, low + tall / 2, light);
  for (let i = 0; i < count; i++) out.push(...sides(step, tall / 2, width + 0.012, from + step * (i + 0.5), low + tall * (i % 2 ? 0.25 : 0.75), dark));
  return out;
}
/** Slanted red and yellow bars across the tail, as flat upright stripes at this size. */
const tailBars = (x: number, low: number, tall: number, width: number, a: string, b: string): Part[] =>
  Array.from({ length: 6 }, (_, i) => box(0.03, tall, width / 6, x, low + tall / 2, -width / 2 + (width / 6) * (i + 0.5), i % 2 ? a : b));
const lightBar = (x: number, y: number, width: number): Part[] => [
  box(0.24, 0.05, width, x, y, 0, BLACK),
  box(0.2, 0.11, width * 0.36, x, y + 0.07, -width * 0.3, BLUE), box(0.2, 0.11, width * 0.36, x, y + 0.07, width * 0.3, BLUE), box(0.18, 0.09, width * 0.2, x, y + 0.06, 0, '#e9ecec'),
];
const beacon = (x: number, y: number, z = 0): Part[] => [tube(0.09, 0.11, 0.05, x, y, z, BLACK, 10), tube(0.07, 0.09, 0.14, x, y + 0.09, z, BLUE, 10)];

/** A car from its side: body below, cabin above, glass a little wider than the pillars. */
function car(body: Point[], cabin: Point[], paint: string, roof: string, pillar: number): Part[] {
  const top = Math.max(...cabin.map((p) => p[1]));
  const flat = cabin.filter((p) => p[1] >= top - 0.02).map((p) => p[0]);
  const from = Math.min(...flat);
  const to = Math.max(...flat);
  return [
    slab(body, 1.7, paint),
    slab(cabin, 1.46, GLASS),
    box(to - from, 0.06, 1.48, (from + to) / 2, top + 0.02, 0, roof),
    box(0.1, top - 0.95, 1.5, pillar, (top + 0.95) / 2, 0, roof),
  ];
}

export function britishPolice(year: number): Part[] {
  if (year < 1965) return [ // black saloon with a bell and a sign on the roof
    ...car([[-2.05, 0.4], [2.0, 0.4], [2.05, 0.85], [0.75, 1.0], [-1.75, 1.0], [-2.1, 0.75]], [[-1.65, 0.98], [0.8, 0.98], [0.35, 1.5], [-1.25, 1.5]], BLACK, BLACK, -0.4),
    box(0.9, 0.12, 0.1, 1.35, 0.62, 0.88, BLACK), box(0.9, 0.12, 0.1, 1.35, 0.62, -0.88, BLACK),
    box(0.06, 0.3, 0.7, 2.06, 0.72, 0, SILVER), box(0.08, 0.1, 1.6, 2.1, 0.45, 0, SILVER), box(0.08, 0.1, 1.6, -2.1, 0.45, 0, SILVER),
    tube(0.1, 0.12, 0.12, 2.0, 0.98, 0.45, SILVER, 10),
    box(0.12, 0.18, 0.72, -0.2, 1.63, 0, '#f1eee4'), box(0.14, 0.06, 0.56, -0.2, 1.63, 0, POLICE_BLUE),
  ];
  if (year < 1985) return [ // the panda: pale blue with white doors, one lamp on the roof
    ...car([[-1.95, 0.38], [1.95, 0.38], [2.0, 0.8], [0.85, 0.96], [-1.6, 0.96], [-2.0, 0.85]], [[-1.6, 0.94], [0.9, 0.94], [0.4, 1.44], [-1.2, 1.44]], '#86b4d6', '#86b4d6', -0.35),
    box(1.15, 0.52, 1.735, -0.1, 0.68, 0, '#f4f4f0'), box(0.62, 0.1, 1.745, -0.1, 0.72, 0, POLICE_BLUE),
    box(0.08, 0.1, 1.6, 2.02, 0.45, 0, SILVER), box(0.08, 0.1, 1.6, -2.02, 0.45, 0, SILVER),
    box(0.16, 0.14, 0.6, -0.25, 1.55, 0, '#f4f4f0'), ...beacon(-0.25, 1.64),
  ];
  const modern = year >= 1999;
  const paint = year >= 2012 ? '#eef0f0' : modern ? '#d5d9dc' : '#f4f4f0';
  const body: Point[] = [[-2.08, 0.36], [2.08, 0.36], [2.12, 0.72], [1.0, 0.98], [-2.0, 0.98], [-2.12, 0.8]];
  // An estate car or hatchback: the roof runs back to the tail.
  const cabin: Point[] = [[-1.98, 0.96], [1.1, 0.96], [0.4, 1.46], [-1.7, 1.46]];
  return [
    ...car(body, cabin, paint, paint, -0.45), box(0.1, 0.48, 1.5, -1.35, 1.2, 0, paint),
    box(0.08, 0.2, 1.6, 2.12, 0.48, 0, BLACK), box(0.08, 0.16, 1.6, -2.12, 0.45, 0, BLACK),
    ...(modern
      ? [...checks(-1.95, 1.55, 0.46, 0.34, 1.725, POLICE_BLUE, YELLOW, 8), ...tailBars(-2.11, 0.62, 0.3, 1.5, RED, YELLOW)]
      : [...sides(4.0, 0.16, 1.725, 0, 0.62, '#d8402a'), ...sides(4.0, 0.04, 1.735, 0, 0.72, POLICE_BLUE), ...sides(4.0, 0.04, 1.735, 0, 0.52, POLICE_BLUE)]),
    ...lightBar(-0.35, 1.52, 1.2),
  ];
}

export function britishAmbulance(year: number): Part[] {
  const modern = year >= 1998;
  const paint = modern ? YELLOW : year < 1975 ? '#efe6cb' : '#f6f5f0';
  const cab: Point[] = [[0.75, 0.42], [2.38, 0.42], [2.42, 0.95], [1.85, 1.12], [1.35, 1.95], [0.75, 1.95]];
  const out: Part[] = [
    box(3.25, 1.75, 1.92, -0.78, 1.42, 0, paint), slab(cab, 1.82, paint),
    slab([[1.0, 1.2], [1.78, 1.2], [1.42, 1.82], [1.0, 1.82]], 1.86, GLASS),
    slab([[1.86, 1.16], [1.92, 1.16], [1.46, 1.88], [1.38, 1.88]], 1.6, GLASS),
    box(0.1, 0.18, 1.7, 2.4, 0.5, 0, modern ? BLACK : SILVER),
    box(0.03, 0.55, 0.7, -2.41, 1.75, -0.4, GLASS), box(0.03, 0.55, 0.7, -2.41, 1.75, 0.4, GLASS),
  ];
  if (modern) out.push(...checks(-2.35, 0.8, 0.72, 0.7, 1.945, GREEN, YELLOW, 7), ...checks(0.85, 2.2, 0.62, 0.3, 1.85, GREEN, YELLOW, 3), ...tailBars(-2.415, 0.62, 0.7, 1.8, RED, YELLOW), ...lightBar(1.05, 2.0, 1.5), box(0.16, 0.12, 1.5, -2.25, 2.35, 0, BLUE));
  else if (year < 1975) out.push(box(3.28, 0.06, 1.94, -0.78, 1.15, 0, '#7a1d22'), box(0.62, 0.42, 1.94, -0.2, 1.82, 0, GLASS), box(0.12, 0.2, 0.9, 1.05, 2.05, 0, '#f6f5f0'), ...beacon(0.8, 2.3));
  else out.push(box(3.28, 0.3, 1.94, -0.78, 1.18, 0, '#e2502c'), ...sides(1.5, 0.2, 1.84, 1.6, 0.84, '#e2502c'), ...beacon(1.1, 1.99, -0.55), ...beacon(1.1, 1.99, 0.55));
  // The green cross-shaped block on the side, not a real service's badge.
  if (!modern) out.push(box(0.14, 0.42, 1.95, -1.2, 1.82, 0, GREEN), box(0.42, 0.14, 1.95, -1.2, 1.82, 0, GREEN));
  return out;
}

export function britishFire(year: number): Part[] {
  const modern = year >= 1998;
  const old = year < 1970;
  const out: Part[] = [
    // Cab for the crew, then lockers, with the pump at the back.
    box(1.75, old ? 1.45 : 1.75, 2.1, 1.7, old ? 1.27 : 1.42, 0, RED),
    box(0.06, 0.66, 1.86, 2.58, old ? 1.62 : 1.78, 0, GLASS),
    box(0.62, 0.56, 2.13, 2.02, old ? 1.62 : 1.78, 0, GLASS), box(0.62, 0.56, 2.13, 1.25, old ? 1.62 : 1.78, 0, GLASS),
    box(3.4, 1.7, 2.1, -0.87, 1.4, 0, RED), box(5.1, 0.14, 2.0, 0, 0.52, 0, BLACK),
    ...[-2.0, -1.12, -0.24].map((x) => box(0.76, 1.05, 2.13, x, 1.5, 0, SILVER)),
    ...[-2.0, -1.12, -0.24].flatMap((x) => [1.2, 1.5, 1.8].map((y) => box(0.76, 0.025, 2.14, x, y, 0, '#9aa0a4'))),
    box(0.06, 0.9, 1.3, -2.58, 1.3, 0, SILVER), box(0.1, 0.24, 2.1, 2.6, 0.62, 0, old ? SILVER : '#f1eee4'),
    // The ladder: two rails and rungs along the roof.
    box(4.3, 0.09, 0.08, -0.3, 2.48, -0.32, SILVER), box(4.3, 0.09, 0.08, -0.3, 2.48, 0.32, SILVER),
    ...Array.from({ length: 11 }, (_, i) => box(0.05, 0.05, 0.6, -2.3 + i * 0.4, 2.48, 0, SILVER)),
    box(0.1, 0.24, 0.8, -1.9, 2.34, 0, '#8d9296'), box(0.1, 0.24, 0.8, 0.6, 2.34, 0, '#8d9296'),
  ];
  if (old) out.push(tube(0.13, 0.17, 0.16, 2.62, 1.12, 0.5, '#d9b24a', 12), ...beacon(1.9, 2.0));
  else if (!modern) out.push(box(5.1, 0.16, 2.14, 0, 0.8, 0, '#f1eee4'), ...beacon(1.95, 2.3, -0.7), ...beacon(1.95, 2.3, 0.7));
  else out.push(...checks(-2.5, 2.5, 0.62, 0.34, 2.15, RED, YELLOW, 10), ...tailBars(-2.6, 0.7, 1.2, 2.0, RED, YELLOW), ...lightBar(1.95, 2.32, 1.7), box(0.14, 0.12, 1.6, -2.45, 2.3, 0, BLUE), box(0.05, 0.12, 0.5, 2.6, 1.0, -0.6, BLUE), box(0.05, 0.12, 0.5, 2.6, 1.0, 0.6, BLUE));
  if (modern) out.push(box(0.05, 0.1, 1.9, -2.6, 2.05, 0, AMBER));
  return out;
}
