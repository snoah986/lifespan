/** What you steer by, drawn past the haze. Each is a few hundred triangles, one mesh, metres from its own middle. */
import { BufferGeometry, Mesh, MeshLambertMaterial, Quaternion, Vector3, type Group } from 'three';
import type { City } from '../../../world/historyTypes';
import { landmarksIn, type Landmark } from '../../../world/map/landmarks';
import { toMetres } from '../../../world/map/chunk';
import { box, melt, tube, turned } from '../shapes';
import { bowl, stadiumName } from './stadium';

/** A bar between two points. */
function bar(a: Vector3, b: Vector3, r: number, colour: string, sides = 5): BufferGeometry { const d = b.clone().sub(a); const m = a.clone().add(b).multiplyScalar(0.5); return tube(r, r, d.length(), 0, 0, 0, colour, sides).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())).translate(m.x, m.y, m.z); }

const SHAPES: Record<Landmark['id'], (l: Landmark) => BufferGeometry> = {
  // 315 m from foot to foot and leaning north over the stand: an open tube of steel, so the sky shows through.
  wembley_arch: (l) => {
    const n = 64; const lean = Math.tan((22 * Math.PI) / 180); const out: BufferGeometry[] = [];
    const spine = Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * 2 - 1; const y = l.height * (1 - t * t); return new Vector3(t * 157.5, y, -60 - y * lean); });
    // Four main chords form a deep, hollow box truss. Short cross-braces make the arch legible from the street,
    // instead of reducing it to a thin line against the roof.
    const chord = (i: number, k: number): Vector3 => {
      const t = i / n; const taper = 0.12 + 0.88 * Math.sin(t * Math.PI); const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const; const [y, z] = corners[k]!;
      return spine[i]!.clone().add(new Vector3(0, y * 3.2 * taper, z * 2.4 * taper));
    };
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) {
        out.push(bar(chord(i, k), chord(i + 1, k), 1.2, '#cbd3d7', 5));
        const next = (k + 1) % 4;
        if (i % 4 === 0) out.push(bar(chord(i, k), chord(i, next), 0.5, '#a8b3b9', 4));
        out.push(bar(chord(i, k), chord(i + 1, (k + (i % 2 ? 1 : 3)) % 4), 0.28, '#7d8b93', 4));
      }
    }
    for (const side of [0, 1]) for (let i = 0; i < n; i += 2) {
      const low = side === 0 ? 0 : 3; const high = side === 0 ? 1 : 2;
      out.push(bar(chord(i, low), chord(i + 2, high), 0.28, '#98a5ab', 4));
    }
    // Broad pale shoes at the two feet tie the steel into the stadium structure.
    for (const i of [0, n]) out.push(box(8, 2.2, 8, spine[i]!.x, 1.1, spine[i]!.z, '#dfe2e2', 0.12));
    return melt(out);
  },
  wembley_stadium: (l) => bowl(l.outline!, l.height),
  // The old Empire Stadium: a low white oval with two domed towers at its north front.
  wembley_towers: (l) => melt([tube(1, 1, 17, 0, 8.5, 0, '#e9e4d6', 28).scale(140, 1, 104), tube(1, 1, 0.4, 0, 17.2, 0, '#6da24f', 28).scale(72, 1, 46), ...[-1, 1].flatMap((s) => [
    box(12, 26, 12, s * 24, 13, -110, '#efeadd'), box(10, 5, 10, s * 24, 28.5, -110, '#e6e0d0'), tube(4.4, 5, 2, s * 24, 32, -110, '#efeadd', 14), tube(0.6, 4.4, 4, s * 24, 34.6, -110, '#dcd6c6', 14), tube(0.15, 0.15, l.height - 34, s * 24, 34 + (l.height - 34) / 2 + 2, -110, '#ffffff', 5),
    ...[-3, 0, 3].map((x) => box(1.4, 14, 0.2, s * 24 + x, 14, -116.1, '#7d8a8c')),
  ])]),
  // The clock tower: a tall gothic shaft, a pale clock stage on all four sides and a steep spire.
  big_ben: () => {
    const stone = '#b9a57d', stoneLight = '#cbb990', face = '#efe8cf', dark = '#3b4045', roof = '#4b5355';
    const out: BufferGeometry[] = [box(11.6, 61, 11.6, 0, 30.5, 0, stone, 0.18), box(12.4, 2.4, 12.4, 0, 61.6, 0, stoneLight), box(12.2, 17, 12.2, 0, 71.4, 0, stoneLight)];
    for (const [dx, dz, w, d] of [[0, 6.35, 8, 0.5], [0, -6.35, 8, 0.5], [6.35, 0, 0.5, 8], [-6.35, 0, 0.5, 8]] as const) {
      out.push(box(w, w, d, dx, 72.6, dz, face));
      if (dz !== 0) out.push(box(0.45, 3.2, 0.3, dx, 73.9, dz + Math.sign(dz) * 0.3, dark), box(2.4, 0.45, 0.3, dx + 0.8, 72.6, dz + Math.sign(dz) * 0.3, dark));
      else out.push(box(0.3, 3.2, 0.45, dx + Math.sign(dx) * 0.3, 73.9, dz, dark), box(0.3, 0.45, 2.4, dx + Math.sign(dx) * 0.3, 72.6, dz + 0.8, dark));
    }
    out.push(box(10.6, 5, 10.6, 0, 82.5, 0, stone, 0.1));
    for (const [px, pz] of [[-4.6, -4.6], [4.6, -4.6], [-4.6, 4.6], [4.6, 4.6]] as const) out.push(tube(0.2, 0.9, 6, px, 83, pz, stoneLight, 4));
    out.push(tube(0.2, 5.4, 9, 0, 89.5, 0, roof, 4), tube(0.35, 0.35, 3, 0, 95.5, 0, stoneLight, 6));
    return melt(out);
  },
  // The wheel on the South Bank: a white rim with pods, held by A-frame legs and back stays.
  london_eye: () => {
    const R = 60, H = 71; const steel = '#eef1f2', blue = '#9fc0d4', pod = '#e8eef1', dark = '#7a8a92';
    const out: BufferGeometry[] = [];
    const pt = (i: number, r: number): Vector3 => new Vector3(Math.cos((i / 24) * Math.PI * 2) * r, H + Math.sin((i / 24) * Math.PI * 2) * r, 0);
    for (let i = 0; i < 24; i++) {
      out.push(bar(pt(i, R), pt(i + 1, R), 0.55, blue, 5), bar(pt(i, R - 2.2), pt(i + 1, R - 2.2), 0.35, steel, 4));
      if (i % 2 === 0) {
        const a = pt(i, R); out.push(box(3.2, 2.2, 2.4, a.x, a.y, 0, pod), bar(a, new Vector3(0, H, 0), 0.25, steel, 4), bar(pt(i, R - 2.2), new Vector3(0, H, 0), 0.2, steel, 4));
      }
    }
    out.push(tube(2.6, 2.6, 4, 0, H, 0, dark, 10));
    for (const s of [-1, 1]) out.push(bar(new Vector3(s * 15, 0, 8), new Vector3(0, H, 0), 1.1, steel, 6), bar(new Vector3(s * 15, 0, -8), new Vector3(0, H, 0), 1.1, steel, 6));
    out.push(box(36, 1.2, 24, 0, 0.6, 0, dark), bar(new Vector3(0, H, 0), new Vector3(0, 0, 34), 0.5, steel, 4), bar(new Vector3(0, H, 0), new Vector3(0, 0, -34), 0.5, steel, 4));
    return melt(out);
  },
  // Two stone towers, high walkways, a blue suspension chain either side and the road deck between.
  tower_bridge: () => {
    const stone = '#d3cbb8', stoneDark = '#b7ad97', roof = '#5c6f7a', steel = '#e9eef0', blue = '#7ea7c6', road = '#5b6064';
    const out: BufferGeometry[] = [box(120, 1.4, 12, 0, 8.6, 0, road), box(46, 2, 3, 0, 40.5, 3.4, steel), box(46, 2, 3, 0, 40.5, -3.4, steel)];
    for (const s of [-1, 1]) {
      const x = s * 25;
      out.push(box(21, 7, 19, x, 3.5, 0, stoneDark, 0.2), box(15, 36, 14, x, 25, 0, stone, 0.12), box(17, 2.5, 16, x, 44.2, 0, stoneDark));
      for (const dx of [-6.6, 6.6]) for (const dz of [-6, 6]) out.push(box(3.6, 44, 3.6, x + dx, 22, dz, stone, 0.1), tube(0.1, 2.3, 5, x + dx, 46.7, dz, roof, 4));
      out.push(box(11, 8, 11, x, 49.5, 0, stone), tube(0.2, 6.8, 8, x, 57.5, 0, roof, 4));
      const A = new Vector3(s * 56, 9.4, 0), B = new Vector3(x + s * 8, 36, 0);
      for (const z of [-5.2, 5.2]) {
        out.push(bar(new Vector3(A.x, A.y, z), new Vector3(B.x, B.y, z), 0.55, blue, 5));
        for (let k = 1; k < 6; k++) { const t = k / 6; const cx = A.x + (B.x - A.x) * t, cy = A.y + (B.y - A.y) * t; out.push(bar(new Vector3(cx, cy, z), new Vector3(cx, 9.2, z), 0.18, blue, 4)); }
      }
      out.push(box(14, 1.4, 12, s * 63, 8.6, 0, road), box(8, 8, 16, s * 53, 4, 0, stoneDark, 0.2));
    }
    for (const z of [-3.4, 3.4]) for (const k of [-12, -4, 4, 12]) out.push(box(0.6, 4, 0.6, k, 43.7, z, steel));
    // The bridge crosses the Thames north to south, not east to west.
    return turned(melt(out), Math.PI / 2);
  },
  // The cathedral: a long nave, twin west towers, a colonnaded drum, the dome and its golden cross.
  st_pauls: () => {
    const stone = '#d8d2c2', stoneDark = '#bdb6a4', dome = '#b9bcb6', lead = '#868d90', gold = '#e3bd5f';
    const out: BufferGeometry[] = [box(42, 28, 34, 0, 14, 0, stone, 0.15), box(28, 26, 56, 0, 13, 0, stone, 0.15)];
    for (const sx of [-1, 1]) out.push(box(10, 38, 10, sx * 19, 19, 25, stone, 0.12), box(11.6, 2, 11.6, sx * 19, 39.5, 25, stoneDark), tube(0.4, 4.6, 6, sx * 19, 43.5, 25, stone, 8), tube(0.15, 0.8, 4, sx * 19, 48.5, 25, stone, 4));
    for (const x of [-9, -6, -3, 0, 3, 6, 9]) out.push(tube(0.9, 0.9, 14, x, 8, -17.5, stoneDark, 8));
    out.push(tube(21, 21, 16, 0, 36, 0, stone, 16), tube(22.5, 22.5, 2, 0, 44, 0, stoneDark, 16));
    out.push(tube(12, 20, 16, 0, 53, 0, dome, 16), tube(4, 12, 9, 0, 65.5, 0, dome, 16));
    out.push(tube(3.2, 3.6, 11, 0, 75.5, 0, stone, 8), tube(0.2, 3.4, 5, 0, 83.5, 0, lead, 8), tube(1.1, 1.1, 1.1, 0, 87.2, 0, gold, 8));
    out.push(box(0.5, 9, 0.5, 0, 92.5, 0, gold), box(4, 0.5, 0.5, 0, 94, 0, gold));
    return melt(out);
  },
  // The glass spire at London Bridge: eight-sided shards narrowing to an open tip.
  the_shard: (l) => {
    const glass = '#94b0c1', light = '#bfd4e0', steel = '#627887';
    return melt([
      tube(16, 21, 150, 0, 75, 0, glass, 8), tube(8, 16, 95, 0, 197.5, 0, glass, 8),
      tube(2.5, 8, 40, 0, 265, 0, light, 8), tube(0.4, 2.5, 15, 0, 292.5, 0, light, 8),
      tube(0.25, 0.25, l.height - 300, 0, 300 + (l.height - 300) / 2, 0, steel, 4),
    ]);
  },
  // The Gherkin: a rounded glass bullet with darker rings between its floors.
  gherkin: (l) => {
    const green = '#6f9a8c', greenDark = '#54776c';
    const out: BufferGeometry[] = [tube(22, 17, 35, 0, 17.5, 0, green, 16), tube(24, 22, 25, 0, 47.5, 0, green, 16), tube(22, 24, 35, 0, 77.5, 0, green, 16), tube(16, 22, 30, 0, 110, 0, green, 16), tube(8, 16, 30, 0, 140, 0, green, 16), tube(1, 8, l.height - 155, 0, 155 + (l.height - 155) / 2, 0, green, 16)];
    for (const [r, y] of [[22.4, 45], [24.2, 72], [22.3, 100], [17.2, 127], [9.2, 153]] as const) out.push(tube(r, r, 2.2, 0, y, 0, greenDark, 16));
    return melt(out);
  },
  // The telecom tower: a slim concrete shaft, a wide drum of windows and a mast.
  bt_tower: (l) => {
    const concrete = '#c4c2bc', grey = '#8f969b', dark = '#5f666b';
    return melt([
      tube(5.5, 6.5, 108, 0, 54, 0, concrete, 14), tube(8.5, 8.5, 2, 0, 110, 0, grey, 14),
      tube(10, 10, 12, 0, 122, 0, grey, 14), tube(9, 9, 2, 0, 129, 0, dark, 14),
      tube(1, 2.4, 46, 0, 153, 0, concrete, 8), tube(0.3, 0.6, l.height - 176, 0, 176 + (l.height - 176) / 2, 0, dark, 6),
    ]);
  },
  // The brick power station on the river: a long block with four tall white chimneys.
  battersea_power: (l) => {
    const brick = '#9c5f4a', brickDark = '#824b3a', white = '#e9e5da', glass = '#5c6b72';
    const out: BufferGeometry[] = [box(150, 30, 86, 0, 15, 0, brick, 0.2), box(140, 6, 74, 0, 31, 0, brickDark, 0.1), box(60, 40, 46, 0, 20, 0, brick, 0.15)];
    for (const z of [-43.3, 43.3]) out.push(box(134, 4, 0.6, 0, 20, z, glass));
    for (const x of [-70.3, 70.3]) out.push(box(0.6, 4, 70, x, 20, 0, glass));
    for (const x of [-52, 52]) for (const z of [-27, 27]) out.push(box(13, 14, 13, x, 41, z, brick), tube(3.4, 4.6, l.height - 48, x, 48 + (l.height - 48) / 2, z, white, 14), tube(3.9, 3.9, 1.5, x, l.height - 10, z, white, 14));
    return melt(out);
  },
  // One Canada Square: a plain tall block, window ribs, a pyramid roof and the mast.
  canary_wharf: (l) => {
    const steel = '#9fb3be', light = '#c8d7de', dark = '#5c6b73';
    const ribs = [-24.8, -14, 14, 24.8].flatMap((o) => [box(1.2, 196, 0.4, o, 100, 25.2, dark), box(1.2, 196, 0.4, o, 100, -25.2, dark), box(0.4, 196, 1.2, 25.2, 100, o, dark), box(0.4, 196, 1.2, -25.2, 100, o, dark)]);
    return melt([
      box(50, 200, 50, 0, 100, 0, steel, 0.05), box(51, 3, 51, 0, 201.5, 0, light), ...ribs,
      turned(tube(0.8, 35.4, 24, 0, 215, 0, light, 4), Math.PI / 4), tube(0.3, 0.3, l.height - 223, 0, 223 + (l.height - 223) / 2, 0, dark, 6),
    ]);
  },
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
