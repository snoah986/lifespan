/** A stadium that stands up to being walked round: glass and pale panels outside, a ring of roof, red seats and grass within. */
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';

type P = readonly [number, number];
type At = readonly [number, number, number];

/** The outline with a corner every few metres, so the wall curves. */
function round(line: readonly number[], every: number): P[] {
  const p: P[] = []; for (let i = 0; i + 1 < line.length; i += 2) p.push([line[i]!, line[i + 1]!]);
  return p.flatMap((a, i): P[] => { const b = p[(i + 1) % p.length]!; const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / every)); return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] as const); });
}
const middle = (p: readonly P[]): P => { const x = p.map((q) => q[0]); const z = p.map((q) => q[1]); return [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...z) + Math.max(...z)) / 2]; };

export function bowl(outline: readonly number[], top: number): BufferGeometry {
  const ring = round(outline, 5); const m = middle(ring); const n = ring.length; const at: number[] = []; const paint: number[] = []; const c = new Color();
  const area = ring.reduce((s, a, i) => { const b = ring[(i + 1) % n]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0); if (area < 0) ring.reverse();
  const on = (i: number, k: number, y: number): At => { const q = ring[((i % n) + n) % n]!; return [m[0] + (q[0] - m[0]) * k, y, m[1] + (q[1] - m[1]) * k]; };
  const part = (i: number, t: number, k: number, y: number): At => { const [a, b] = [on(i, k, y), on(i + 1, k, y)]; return [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]; };
  const quad = (a: At, b: At, d: At, e: At, colour: string): void => { c.set(colour); for (const v of [a, d, b, a, e, d]) { at.push(...v); paint.push(c.r, c.g, c.b); } };
  /** From one ring up, or in, to another. */
  const band = (k0: number, y0: number, k1: number, y1: number, colour: (i: number) => string): void => { for (let i = 0; i < n; i++) quad(on(i, k0, y0), on(i + 1, k0, y0), on(i + 1, k1, y1), on(i, k1, y1), colour(i)); };
  const one = (s: string) => (): string => s; const by = (list: readonly string[]) => (i: number): string => list[i % list.length]!;
  const north = Math.min(...ring.map((p) => p[1]));
  // The ground floor is set back in shade, with doors between the piers.
  band(0.975, 0, 0.975, 6.5, (i) => (i % 4 === 1 || i % 4 === 2 ? '#26333b' : '#6e7478')); band(0.975, 6.5, 1.012, 6.5, one('#8b9094')); band(1.012, 6.5, 1.012, 8.2, one('#e4e7e7'));
  for (let i = 0; i < n; i += 4) { quad(part(i, 0.35, 1.004, 0), part(i, 0.65, 1.004, 0), part(i, 0.65, 1.004, 6.5), part(i, 0.35, 1.004, 6.5), '#c9cdce'); }
  // Four deep glazed entrance bays face the Olympic Way approach. The pale piers keep them visible at street height.
  for (let i = 0; i < n; i += 1) {
    const z = (ring[i]![1] + ring[(i + 1) % n]![1]) / 2;
    if (z > north + 34 || i % 8 !== 0) continue;
    quad(part(i, 0.2, 1.006, 0.7), part(i, 0.8, 1.006, 0.7), part(i, 0.8, 1.006, 5.8), part(i, 0.2, 1.006, 5.8), '#364b58');
    quad(part(i, 0.12, 1.01, 0.5), part(i, 0.2, 1.01, 0.5), part(i, 0.2, 1.01, 6.5), part(i, 0.12, 1.01, 6.5), '#d9ddde');
    quad(part(i, 0.8, 1.01, 0.5), part(i, 0.88, 1.01, 0.5), part(i, 0.88, 1.01, 6.5), part(i, 0.8, 1.01, 6.5), '#d9ddde');
    quad(part(i, 0.18, 1.012, 5.9), part(i, 0.82, 1.012, 5.9), part(i, 0.82, 1.012, 6.55), part(i, 0.18, 1.012, 6.55), '#b42e36');
  }
  // Glass, floor by floor, behind white fins.
  for (let f = 0; f < 5; f++) { const y = 8.2 + f * 3.9; band(0.992, y, 0.992, y + 3.3, by(['#48606d', '#526b78', '#435a66', '#5a7480'])); band(0.996, y + 3.3, 0.996, y + 3.9, one('#aeb6ba')); }
  for (let i = 0; i < n; i++) for (const s of [0, 0.5]) quad(part(i, s, 1.004, 8.2), part(i, s + 0.07, 1.004, 8.2), part(i, s + 0.07, 1.004, 27.7), part(i, s, 1.004, 27.7), '#dfe3e4');
  // The upper stand leans out over it: metal panels in two greys, with an open slot under the roof.
  band(0.992, 27.7, 1.014, 28.4, one('#8f979b')); const lip = top - 5;
  for (let f = 0; f < 4; f++) { const y = 28.4 + ((lip - 28.4) * f) / 4; const z = 28.4 + ((lip - 28.4) * (f + 1)) / 4; band(1.014 + f * 0.004, y, 1.018 + f * 0.004, z - 0.25, by(f % 2 ? ['#d5dadb', '#dde1e2', '#cfd5d7'] : ['#dee2e2', '#d2d8da'])); band(1.018 + f * 0.004, z - 0.25, 1.018 + f * 0.004, z, one('#a4acb0')); }
  band(0.985, lip, 0.985, lip + 2, one('#3b474e')); band(1.03, lip, 0.985, lip, one('#b9c0c2'));
  // The roof: a white edge, long panels in towards the middle, and nothing over the pitch.
  band(1.035, lip + 2, 1.035, top - 1, one('#f1f3f2')); band(0.985, lip + 2, 1.035, lip + 2, one('#c7cdcf'));
  band(1.035, top - 1, 0.8, top + 1, by(['#e4e8e8', '#dadfe0'])); band(0.8, top + 1, 0.52, top - 1.5, by(['#d3d9db', '#c8cfd2'])); band(0.52, top - 1.5, 0.52, top - 3.5, one('#f1f3f2')); band(0.52, top - 3.5, 0.95, top - 4, one('#7d878c'));
  // The roof is carried by visible radial ribs at regular intervals, not a featureless grey ring.
  const ribs = Math.max(12, Math.floor(n / 8));
  for (let k = 0; k < ribs; k++) {
    const i = Math.floor((k * n) / ribs);
    quad(on(i, 1.025, lip + 1.5), on(i + 1, 1.025, lip + 1.5), on(i + 1, 0.78, top - 3.8), on(i, 0.78, top - 3.8), k % 3 ? '#aeb6ba' : '#c1c7c9');
  }
  // Seats in three tiers, with the aisles picked out, down to the grass.
  const seats = by(['#a52a2c', '#b23133', '#a52a2c', '#9b2628', '#c9c4bd']);
  band(0.94, top - 7, 0.76, 27, seats); band(0.76, 27, 0.76, 23, one('#dfe2e1')); band(0.78, 23, 0.68, 16, seats); band(0.68, 16, 0.68, 13, one('#dfe2e1')); band(0.72, 13, 0.46, 1.2, seats); band(0.46, 1.2, 0.46, 0.3, one('#e9ebea'));
  for (let i = 0; i < n; i++) { const [a, b] = [on(i, 0.46, 0.3), on(i + 1, 0.46, 0.3)]; c.set('#4f8a3c'); for (const v of [[m[0], 0.3, m[1]] as const, b, a]) { at.push(...v); paint.push(c.r, c.g, c.b); } }
  for (let k = -5; k < 5; k += 2) quad([m[0] + k * 10.5, 0.36, m[1] + 34], [m[0] + (k + 1) * 10.5, 0.36, m[1] + 34], [m[0] + (k + 1) * 10.5, 0.36, m[1] - 34], [m[0] + k * 10.5, 0.36, m[1] - 34], '#5c9a46');
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

/** The name in tall letters over the north doors, where everybody comes from the station. */
export function stadiumName(text: string, outline: readonly number[]): Mesh {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 96; const g = c.getContext('2d')!; g.font = '700 78px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.fillText(text, 512, 52, 1000);
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  const ring = round(outline, 5); const [x, z] = middle(ring); const north = Math.min(...ring.filter((p) => Math.abs(p[0] - x) < 30).map((p) => p[1]));
  const s = new Mesh(new PlaneGeometry(64, 6), new MeshBasicMaterial({ map, transparent: true, fog: false, side: DoubleSide })); s.position.set(x, 18, z + (north - z) * 1.012 - 0.8); s.rotation.y = Math.PI; return s;
}
