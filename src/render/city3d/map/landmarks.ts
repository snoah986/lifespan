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
  // A low studio campus: the older white lodge in front of broad, plain sound stages.
  ealing_studios: () => melt([
    box(27, 10, 16, 0, 5, 8, '#e6dfca'), box(29, 1, 18, 0, 10.5, 8, '#73716a'),
    box(15, 7, 13, -28, 3.5, -5, '#b3a68b'), box(17, 1, 15, -28, 7.5, -5, '#5d5850'),
    box(19, 8, 15, 0, 4, -7, '#b7a98d'), box(21, 1, 17, 0, 8.5, -7, '#5d5850'),
    box(15, 7, 13, 29, 3.5, -5, '#b3a68b'), box(17, 1, 15, 29, 7.5, -5, '#5d5850'),
    ...[-8, 0, 8].map((x) => box(1.1, 7, 0.3, x, 5, 16.2, '#8c887c')),
  ]),
  // Two masonry towers hold the suspension cables above a narrow deck over the Thames.
  hammersmith_bridge: () => {
    const parts: BufferGeometry[] = [box(190, 1.8, 8, 0, 7, 0, '#6a777b')];
    for (const x of [-83, 83]) {
      parts.push(box(7, 19, 8, x, 16, 0, '#aaa79a'), box(11, 2, 12, x, 26, 0, '#8e8c82'));
      for (const z of [-3.5, 3.5]) parts.push(box(0.65, 13, 0.5, x, 12.5, z, '#d0cbbb'));
    }
    for (const z of [-4, 4]) {
      const points = Array.from({ length: 13 }, (_, i) => {
        const x = -95 + (190 * i) / 12;
        const sag = Math.abs((i - 6) / 6);
        return new Vector3(x, 13 + (1 - sag) * 13, z);
      });
      for (let i = 0; i + 1 < points.length; i++) parts.push(bar(points[i]!, points[i + 1]!, 0.28, '#53646b', 4));
      for (let i = 1; i < points.length - 1; i++) parts.push(bar(points[i]!, new Vector3(points[i]!.x, 8, z), 0.12, '#7b8587', 3));
    }
    return melt(parts);
  },
  // Ten shrinking octagonal storeys and a finial: Kew's Great Pagoda is a landmark, not a generic tower.
  kew_pagoda: (l) => {
    const parts: BufferGeometry[] = [tube(13, 12, 2, 0, 1, 0, '#a89073', 8)];
    for (let level = 0; level < 10; level++) {
      const y = 3 + level * 4.3; const radius = 10.7 - level * 0.78;
      parts.push(tube(radius, radius * 0.93, 3.1, 0, y + 1.55, 0, level % 2 ? '#b88055' : '#c18a5e', 8));
      parts.push(tube(radius + 1.2, Math.max(2.7, radius * 0.67), 0.8, 0, y + 3.35, 0, '#4d5b4c', 8));
      for (let corner = 0; corner < 8; corner++) {
        const a = (corner / 8) * Math.PI * 2;
        parts.push(box(0.48, 1.45, 0.48, Math.cos(a) * radius, y + 2.7, Math.sin(a) * radius, '#88745d'));
      }
    }
    parts.push(tube(0.85, 0.35, Math.max(8, l.height - 46), 0, l.height - 4, 0, '#9b845e', 8));
    return melt(parts);
  },
  // Airport House's broad Art Deco terminal with a control tower; the surrounding airfield stays open ground.
  croydon_airport_house: (l) => melt([
    box(70, 12, 23, 0, 6, 0, '#d6c8ae'), box(74, 1.2, 25, 0, 12.4, 0, '#9a8d7a'),
    box(18, 14, 20, 0, 13, -1.5, '#e0d2b9'), box(20, 1.2, 22, 0, 20.5, -1.5, '#897b68'),
    box(10, 9, 10, 8, 24, -1.5, '#d7c7ab'), box(12, 1, 12, 8, 29, -1.5, '#6d7474'),
    box(7, Math.min(17, l.height * 0.7), 9, 32, 10, -4, '#cdbda2'),
    ...[-27, -18, -9, 0, 9, 18, 27].map((x) => box(1.2, 5, 0.35, x, 6.5, 11.7, '#667276')),
  ]),
  // The medieval hall and the 1930s house are one unusual, broad composition.
  eltham_palace: () => melt([
    box(38, 11, 20, 0, 5.5, 8, '#a44f3c'), box(41, 1.3, 23, 0, 11.6, 8, '#676253'),
    box(24, 9, 19, -28, 4.5, 0, '#b55e48'), box(26, 1, 21, -28, 9.5, 0, '#797364'),
    box(25, 9, 19, 27, 4.5, 0, '#b55e48'), box(27, 1, 21, 27, 9.5, 0, '#797364'),
    box(30, 19, 18, 0, 9.5, -10, '#a99a7e'), box(32, 1.3, 20, 0, 19.5, -10, '#625b4c'),
    box(14, 1.2, 14, 0, 21, -10, '#d0c4a9'),
  ]),
  // A compact Palladian villa: central portico, balanced wings and a shallow roof.
  chiswick_house: () => melt([
    box(32, 11, 20, 0, 5.5, 0, '#e5ddc9'), box(34, 1.4, 22, 0, 11.7, 0, '#827764'),
    box(15, 7, 19, -24, 3.5, 0, '#d6cbb6'), box(16, 1, 21, -24, 7.5, 0, '#777064'),
    box(15, 7, 19, 24, 3.5, 0, '#d6cbb6'), box(16, 1, 21, 24, 7.5, 0, '#777064'),
    box(10, 1, 10, 0, 13, -3, '#9f9279'),
    ...[-1, 0, 1].map((x) => box(0.48, 6, 0.48, x * 3.4, 3, 10.4, '#8b816f')),
    box(14, 0.7, 4, 0, 7.1, 11.3, '#e5ddc9'),
  ]),
  // The Forest Hill museum's broad stone front and distinctive clock tower.
  horniman_museum: (l) => melt([
    box(46, 13, 23, 0, 6.5, 0, '#c6a87d'), box(48, 1.3, 25, 0, 13.6, 0, '#786b57'),
    box(13, Math.min(22, l.height - 4), 13, 16, Math.min(22, l.height - 4) / 2 + 4, -2, '#c7aa7d'),
    box(15, 1, 15, 16, Math.min(22, l.height - 4) + 4.5, -2, '#756653'),
    tube(1.8, 1.8, 0.4, 16, Math.min(22, l.height - 4) + 5.1, 5.5, '#eadfbf', 12),
    ...[-16, -8, 0, 8].flatMap((x) => [box(2.1, 4.4, 0.38, x, 7, 11.75, '#6c6860'), box(1.9, 4, 0.4, x, 7, -11.75, '#6c6860')]),
  ]),
  // A long, calm Soane gallery: low brick wings around a brighter central entrance.
  dulwich_gallery: () => melt([
    box(48, 7, 13, 0, 3.5, 0, '#c7a978'), box(50, 0.9, 15, 0, 7.4, 0, '#716650'),
    box(15, 8, 14, -31, 4, 0, '#d2bb91'), box(17, 1, 16, -31, 8.5, 0, '#726650'),
    box(15, 8, 14, 31, 4, 0, '#d2bb91'), box(17, 1, 16, 31, 8.5, 0, '#726650'),
    box(9, 2, 7, 0, 8.2, -1, '#e0d1ae'),
    ...[-27, -18, -9, 9, 18, 27].map((x) => box(1.8, 3.7, 0.35, x, 4.2, 7.1, '#746a57')),
  ]),
  // A long blue bathing lake, pale surround and a row of the famous bright changing huts.
  tooting_bec_lido: () => melt([
    box(92, 0.5, 36, 0, 0.25, 0, '#b4ad98'), box(84, 0.36, 29, 0, 0.52, 0, '#4c8190'),
    box(92, 0.7, 1.2, 0, 0.55, 18, '#ddd2b7'), box(92, 0.7, 1.2, 0, 0.55, -18, '#ddd2b7'),
    ...Array.from({ length: 12 }, (_, i) => box(4.5, 3, 5.5, -39 + i * 7.1, 2.1, 25, ['#d65344', '#e4c345', '#4f9a72', '#4977a5'][i % 4]!)),
  ]),
};

export function addLandmarks(group: Group, city: City, year: number): Mesh[] {
  return landmarksIn(city, year).map((l) => {
    const at = toMetres(city, l.at[0], l.at[1]);
    const m = new Mesh(SHAPES[l.id](l), new MeshLambertMaterial({ vertexColors: true, fog: false, emissive: '#2c3032' }));
    m.position.set(at.x, 0, at.z); m.name = l.id; m.frustumCulled = false; group.add(m);
    return m;
  });
}
