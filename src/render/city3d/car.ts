/** Cars by decade. Drawn nose towards +x, wheels on the ground, body white so each one can be sprayed its own colour. */
import { MeshLambertMaterial, MeshStandardMaterial, type BufferGeometry } from 'three';
import { ball, box, melt, slab, tube, turned } from './shapes';

type Side = readonly (readonly [number, number])[];
interface Model { body: Side; cabin: Side; width: number; wheel: number; axles: [number, number]; bevel: number; chrome: boolean }

const MODELS: [number, Model][] = [
  [1965, { body: [[-2, 0.42], [2, 0.42], [2.08, 0.72], [1.95, 0.98], [0.95, 1.06], [-1.3, 1.06], [-1.95, 0.88], [-2.08, 0.62]], cabin: [[-1.35, 1], [0.75, 1], [0.35, 1.5], [0.02, 1.6], [-0.75, 1.58], [-1.1, 1.42]], width: 1.62, wheel: 0.34, axles: [-1.25, 1.28], bevel: 0.13, chrome: true }],
  [1986, { body: [[-2.02, 0.38], [2.02, 0.38], [2.06, 0.72], [2, 0.9], [0.95, 0.96], [-1.35, 0.98], [-2, 0.94], [-2.06, 0.6]], cabin: [[-1.45, 0.94], [0.85, 0.94], [0.3, 1.4], [-0.95, 1.42], [-1.3, 1.36]], width: 1.64, wheel: 0.31, axles: [-1.24, 1.3], bevel: 0.05, chrome: true }],
  [2004, { body: [[-1.95, 0.34], [1.98, 0.34], [2.08, 0.62], [1.8, 0.86], [0.9, 0.98], [-1.5, 1.02], [-1.98, 0.92], [-2.02, 0.56]], cabin: [[-1.7, 0.96], [1.05, 0.96], [0.25, 1.44], [-0.6, 1.49], [-1.35, 1.42]], width: 1.7, wheel: 0.32, axles: [-1.24, 1.28], bevel: 0.12, chrome: false }],
  [2034, { body: [[-2, 0.36], [2.02, 0.36], [2.14, 0.7], [1.85, 0.98], [1, 1.1], [-1.55, 1.16], [-2.05, 1.05], [-2.1, 0.6]], cabin: [[-1.8, 1.08], [1.1, 1.08], [0.35, 1.6], [-0.65, 1.66], [-1.5, 1.56]], width: 1.8, wheel: 0.36, axles: [-1.28, 1.34], bevel: 0.13, chrome: false }],
  [9999, { body: [[-1.95, 0.32], [1.98, 0.32], [2.12, 0.6], [1.95, 0.86], [1.2, 1.06], [-1.6, 1.1], [-2, 0.9], [-2.05, 0.55]], cabin: [[-1.75, 1], [1.45, 1], [0.7, 1.5], [-0.4, 1.62], [-1.4, 1.48]], width: 1.78, wheel: 0.35, axles: [-1.35, 1.42], bevel: 0.16, chrome: false }],
];

export function carShape(year: number, van = false): BufferGeometry {
  const m = MODELS.find(([until]) => year < until)![1];
  const w = m.width;
  const cabin: Side = van ? [[-1.95, 1], [1.05, 1], [0.6, 1.95], [-1.95, 1.98]] : m.cabin;
  const mid = van ? 1.92 : Math.max(...cabin.map((p) => p[1]));
  const parts = [
    slab(m.body, w, '#ffffff', m.bevel),
    // Glass all round, then the roof and pillars over it.
    slab(cabin, w - 0.24, van ? '#ffffff' : '#36444f', 0.05),
    box(van ? 2.5 : (cabin[2]![0] - cabin.at(-1)![0]) * 0.74, 0.05, w - 0.26, van ? -0.72 : (cabin[2]![0] + cabin.at(-1)![0]) / 2, mid + 0.03, 0, '#ffffff'),
    box(0.06, 0.5, w - 0.22, van ? -0.1 : (cabin[2]![0] + cabin.at(-1)![0]) / 2, mid - 0.26, 0, '#ffffff'),
    box(0.1, 0.12, w - 0.3, 2.04, 0.5, 0, m.chrome ? '#d8dadb' : '#2a2d31'),
    box(0.1, 0.12, w - 0.3, -2.04, 0.5, 0, m.chrome ? '#d8dadb' : '#2a2d31'),
    box(3.4, 0.16, w - 0.12, 0, 0.36, 0, '#24262a'),
  ];
  if (van) parts.push(box(0.05, 0.5, w - 0.4, 0.86, 1.48, 0, '#36444f'));
  for (const side of [-1, 1]) {
    parts.push(ball(m.chrome ? 0.14 : 0.12, 1.98, 0.72, side * (w / 2 - 0.26), '#fff1c4', 0.8));
    parts.push(box(0.08, 0.14, 0.24, -2.04, 0.78, side * (w / 2 - 0.24), '#c0322c'));
    for (const x of m.axles) {
      const tyre = tube(m.wheel, m.wheel, 0.22, 0, 0, 0, '#1b1c1f', 14).rotateX(Math.PI / 2).translate(x, m.wheel, side * (w / 2 - 0.06));
      const hub = tube(m.wheel * 0.52, m.wheel * 0.52, 0.24, 0, 0, 0, m.chrome ? '#d3d5d6' : '#8b9096', 10).rotateX(Math.PI / 2).translate(x, m.wheel, side * (w / 2 - 0.05));
      parts.push(tyre, hub);
    }
  }
  return melt(parts);
}

/** A bicycle with nobody on it; the rider is a person in the saddle. */
export function bicycleShape(): BufferGeometry {
  const parts = [box(0.9, 0.05, 0.05, 0, 0.62, 0, '#ffffff'), box(0.05, 0.42, 0.05, -0.28, 0.72, 0, '#ffffff'), box(0.05, 0.6, 0.05, 0.46, 0.76, 0, '#ffffff'), box(0.05, 0.05, 0.5, 0.42, 1.06, 0, '#222428'), box(0.26, 0.06, 0.16, -0.3, 0.95, 0, '#222428')];
  for (const x of [-0.52, 0.52]) parts.push(turned(tube(0.33, 0.33, 0.045, 0, 0, 0, '#26282c', 16).rotateX(Math.PI / 2), 0, x, 0).translate(0, 0.33, 0));
  return melt(parts);
}

/** Bodywork takes each car's own colour; the glass, tyres and lamps keep theirs. Polished where there is a sky to show in it. */
export function coatPaint(polished: boolean): MeshLambertMaterial | MeshStandardMaterial {
  const m = polished ? new MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.12, envMapIntensity: 0.9 }) : new MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => { shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#if defined( USE_COLOR ) && defined( USE_INSTANCING_COLOR )\n\tif ( min( color.r, min( color.g, color.b ) ) < 0.97 ) vColor.rgb = color.rgb;\n#endif'); };
  return m;
}
