/** What you steer by, drawn past the haze. Each is a few hundred triangles, one mesh, metres from its own middle. */
import { BufferGeometry, Mesh, MeshLambertMaterial, Quaternion, Vector3, type Group } from 'three';
import type { City } from '../../../world/historyTypes';
import { landmarksIn, type Landmark } from '../../../world/map/landmarks';
import { toMetres } from '../../../world/map/chunk';
import { box, melt, tube } from '../shapes';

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
  // The old Empire Stadium: a low white oval with two domed towers at its north front.
  wembley_towers: (l) => melt([tube(1, 1, 17, 0, 8.5, 0, '#e9e4d6', 28).scale(140, 1, 104), tube(1, 1, 0.4, 0, 17.2, 0, '#6da24f', 28).scale(72, 1, 46), ...[-1, 1].flatMap((s) => [
    box(12, 26, 12, s * 24, 13, -110, '#efeadd'), box(10, 5, 10, s * 24, 28.5, -110, '#e6e0d0'), tube(4.4, 5, 2, s * 24, 32, -110, '#efeadd', 14), tube(0.6, 4.4, 4, s * 24, 34.6, -110, '#dcd6c6', 14), tube(0.15, 0.15, l.height - 34, s * 24, 34 + (l.height - 34) / 2 + 2, -110, '#ffffff', 5),
    ...[-3, 0, 3].map((x) => box(1.4, 14, 0.2, s * 24 + x, 14, -116.1, '#7d8a8c')),
  ])]),
  tower_bridge: () => melt([box(78, 1.8, 10, 0, 7, 0, '#667078'), ...[-1,1].flatMap((s)=>[box(12,38,12,s*23,20,0,'#9a9a91'),box(13,2,13,s*23,40,0,'#747b7d'),box(3,24,3,s*23,20,0,'#50616a')]),...[-1,1].flatMap((s)=>[bar(new Vector3(s*23,34,-3),new Vector3(0,39,-3),0.32,'#65727a'),bar(new Vector3(s*23,34,3),new Vector3(0,39,3),0.32,'#65727a')])]),
  battersea_power_station: (l) => melt([box(80,Math.min(42,l.height*0.42),34,0,Math.min(21,l.height*0.21),0,'#9b5b45'),...[-1,1].flatMap((x)=>[-1,1].map((z)=>box(8,l.height*0.58,8,x*27,l.height*0.29+20,z*9,'#9f6a56'))),...[-1,1].flatMap((x)=>[-1,1].map((z)=>box(8,1,8,x*27,l.height*0.58+20,z*9,'#d4c8b1')))]),
  bt_tower: (l) => melt([tube(5,5,l.height,0,l.height/2,0,'#b8b9b7',12),tube(7,7,5,0,l.height*0.68,0,'#9ba3a5',12),tube(8,8,4,0,l.height*0.8,0,'#b2b5b1',12),tube(6,6,7,0,l.height*0.9,0,'#8c9699',12),tube(2,2,18,0,l.height+9,0,'#899194',8)]),
  canary_wharf: (l) => melt([box(35,l.height,35,0,l.height/2,0,'#98a8ac'),box(36,4,36,0,l.height,0,'#d0d3d1'),tube(1,1,9,0,l.height+4.5,0,'#98a8ac',4),box(40,1.2,40,0,0.6,0,'#7c8588')]),
  westway: () => melt([box(160,2.2,18,0,12,0,'#72777a'),...[-1,1].flatMap((s)=>[-60,-30,0,30,60].map((x)=>box(2,12,2,x,6,s*7,'#62696c'))),box(160,0.6,18,0,13.4,0,'#4e5458')]),
  alexandra_palace: () => melt([box(54,14,26,0,7,0,'#b99e7d'),box(28,8,26,0,18,0,'#89664e'),...[-1,1].flatMap((s)=>[box(12,11,24,s*23,5,0,'#c3a882'),tube(5,6,8,s*22,24,0,'#86775f',8)]),box(12,9,12,0,26,0,'#92836b')]),
  crystal_palace_mast: (l) => {const parts:BufferGeometry[]=[];for(let i=0;i<4;i++){const a=i*Math.PI/2;const base=new Vector3(Math.cos(a)*11,0,Math.sin(a)*11),top=new Vector3(0,l.height,0);parts.push(bar(base,top,0.24,'#858c8f',4));for(let y=12;y<l.height;y+=18){const r=11*(1-y/l.height);parts.push(bar(new Vector3(Math.cos(a)*r,y,Math.sin(a)*r),new Vector3(Math.cos(a+Math.PI/2)*r,y,Math.sin(a+Math.PI/2)*r),0.12,'#a0a5a5',4));}}return melt(parts);},
};

export function addLandmarks(group: Group, city: City, year: number): Mesh[] {
  return landmarksIn(city, year).map((l) => {
    const at = toMetres(city, l.at[0], l.at[1]);
    const m = new Mesh(SHAPES[l.id](l), new MeshLambertMaterial({ vertexColors: true, fog: false, emissive: '#2c3032' }));
    m.position.set(at.x, 0, at.z); m.name = l.id; m.frustumCulled = false; group.add(m);
    return m;
  });
}
