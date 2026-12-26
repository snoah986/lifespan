/** Small building blocks: coloured pieces that melt into one mesh, so a whole street is a handful of draw calls. */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, Matrix4, Shape, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const C = new Color();
/** Paint a shape one colour. `grime` darkens it towards the ground, which is what makes a wall sit on a street. */
export function paint(geo: BufferGeometry, colour: string, grime = 0): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position');
  const out = new Float32Array(pos.count * 3);
  C.set(colour);
  g.computeBoundingBox();
  const low = g.boundingBox!.min.y;
  const span = Math.max(0.01, g.boundingBox!.max.y - low);
  for (let i = 0; i < pos.count; i++) {
    const k = 1 - grime * (1 - Math.min(1, (pos.getY(i) - low) / span));
    out[i * 3] = C.r * k; out[i * 3 + 1] = C.g * k; out[i * 3 + 2] = C.b * k;
  }
  g.setAttribute('color', new BufferAttribute(out, 3));
  return g;
}
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, colour: string, grime = 0): BufferGeometry => paint(new BoxGeometry(w, h, d).translate(x, y, z), colour, grime);
export const tube = (r0: number, r1: number, h: number, x: number, y: number, z: number, colour: string, sides = 8): BufferGeometry => paint(new CylinderGeometry(r0, r1, h, sides).translate(x, y, z), colour);
export const ball = (r: number, x: number, y: number, z: number, colour: string, squash = 1): BufferGeometry => paint(new SphereGeometry(r, 10, 8).scale(1, squash, 1).translate(x, y, z), colour);
export const lump = (r: number, x: number, y: number, z: number, colour: string, squash = 1): BufferGeometry => paint(new IcosahedronGeometry(r, 1).scale(1, squash, 1).translate(x, y, z), colour, 0.35);

/** A side view given a width: roofs, cars. Points are [along, up]; the shape is centred across. */
export function slab(points: readonly (readonly [number, number])[], width: number, colour: string, bevel = 0): BufferGeometry {
  const s = new Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return paint(g, colour);
}
export const turned = (g: BufferGeometry, angle: number, x = 0, z = 0): BufferGeometry => g.applyMatrix4(new Matrix4().makeRotationY(angle)).translate(x, 0, z);
export const melt = (pieces: BufferGeometry[]): BufferGeometry => {
  const g = mergeGeometries(pieces, false);
  for (const p of pieces) p.dispose();
  g.computeBoundingSphere();
  return g;
};
export const UP = new Vector3(0, 1, 0);

/** Steady numbers from a seed; the picture may never use the simulation's dice, or Math.random. */
export function steady(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Between two colours. */
export const blend = (a: string, b: string, t: number): string => `#${new Color(a).lerp(new Color(b), Math.max(0, Math.min(1, t))).getHexString()}`;
