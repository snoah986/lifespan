/** What you steer by, drawn past the haze. Each is a few hundred triangles, one mesh, metres from its own middle. */
import { BufferGeometry, Mesh, MeshLambertMaterial, Quaternion, Vector3, type Group } from 'three';
import type { City } from '../../../world/historyTypes';
import { landmarksIn, type Landmark } from '../../../world/map/landmarks';
import { toMetres } from '../../../world/map/chunk';
import { box, melt, tube } from '../shapes';
import { bowl, stadiumName } from './stadium';

/** A bar between two points. */
function bar(a: Vector3, b: Vector3, r: number, colour: string, sides = 5): BufferGeometry { const d = b.clone().sub(a); const m = a.clone().add(b).multiplyScalar(0.5); return tube(r, r, d.length(), 0, 0, 0, colour, sides).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())).translate(m.x, m.y, m.z); }

const SHAPES: Record<Landmark['id'], (l: Landmark) => BufferGeometry> = {
  // 315 m from foot to foot and leaning north over the stand: an open tube of steel, so the sky shows through.
  wembley_arch: (l) => {
    const n = 40; const lean = Math.tan((22 * Math.PI) / 180); const out: BufferGeometry[] = [];
    const spine = Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * 2 - 1; const y = l.height * (1 - t * t); return new Vector3(t * 157.5, y, -60 - y * lean * 0.4); });
    const ring = (i: number, k: number): Vector3 => { const taper = 0.35 + 0.65 * Math.sin((i / n) * Math.PI); const a = (k / 4) * Math.PI * 2 + i * 0.5; return spine[i]!.clone().add(new Vector3(Math.cos(a) * 1.2, Math.sin(a) * 3.5, Math.cos(a) * 3.5).multiplyScalar(taper)); };
    for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) out.push(bar(ring(i, k), ring(i + 1, k), 0.62, '#f4f5f3', 4), bar(ring(i, k), ring(i, k + 1), 0.4, '#e6e8e6', 4)); }
    for (let i = 8; i <= n - 8; i += 3) out.push(bar(spine[i]!, new Vector3(spine[i]!.x * 0.8, 48, -30), 0.16, '#dfe2e2', 3));
    return melt(out);
  },
  wembley_stadium: (l) => bowl(l.outline!, l.height),
  // The old Empire Stadium: a low white oval with two domed towers at its north front.
  wembley_towers: (l) => melt([tube(1, 1, 17, 0, 8.5, 0, '#e9e4d6', 28).scale(140, 1, 104), tube(1, 1, 0.4, 0, 17.2, 0, '#6da24f', 28).scale(72, 1, 46), ...[-1, 1].flatMap((s) => [
    box(12, 26, 12, s * 24, 13, -110, '#efeadd'), box(10, 5, 10, s * 24, 28.5, -110, '#e6e0d0'), tube(4.4, 5, 2, s * 24, 32, -110, '#efeadd', 14), tube(0.6, 4.4, 4, s * 24, 34.6, -110, '#dcd6c6', 14), tube(0.15, 0.15, l.height - 34, s * 24, 34 + (l.height - 34) / 2 + 2, -110, '#ffffff', 5),
    ...[-3, 0, 3].map((x) => box(1.4, 14, 0.2, s * 24 + x, 14, -116.1, '#7d8a8c')),
  ])]),
};

export function addLandmarks(group: Group, city: City, year: number): Mesh[] {
  return landmarksIn(city, year).map((l) => {
    const at = toMetres(city, l.at[0], l.at[1]);
    const m = new Mesh(SHAPES[l.id](l), new MeshLambertMaterial({ vertexColors: true, fog: false, emissive: '#2c3032' }));
    m.position.set(at.x, 0, at.z); m.name = l.id; m.frustumCulled = false; group.add(m);
    if (l.id === 'wembley_stadium' && typeof document !== 'undefined') m.add(stadiumName('WEMBLEY STADIUM', l.outline!));
    return m;
  });
}
