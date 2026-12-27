/**
 * Only what is near you is in memory. Call `at(x, z)` as you move: squares inside NEAR get windows and kerbs, squares out
 * to REACH are plain walls, and anything further has gone. At most one square is built a frame, so a street never stutters.
 */
import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, type BufferGeometry, type Material } from 'three';
import { CHUNK, awayFrom, squareKey, squaresNear, type MapSquare } from '../../../world/map/chunk';
import type { Look } from '../look';
import { carShape } from '../car';
import { PROPS } from '../props';
import { squareMeshes, type Stood } from './square';

export const NEAR = 130; export const REACH = 340;
/** Go this much further before letting go, so walking to and fro over a line does not load it again and again. */
const HOLD = 90;
/** Absent when nobody has baked that square: open ground, not a mistake. */
export type Fetch = (key: string) => Promise<MapSquare | undefined>;

interface Held { i: number; j: number; data?: MapSquare | null; near?: Mesh; far?: Mesh; extra?: InstancedMesh[]; lamps?: { x: number; z: number }[]; obstacles?: CircleObstacle[]; polygons?: BuildingObstacle[] }
export interface CircleObstacle { x: number; z: number; r: number; kind: 'lamp' | 'tree' | 'parked-car' }
export interface BuildingObstacle { p: { x: number; z: number }[] }
export class Streamer {
  readonly group = new Group();
  private readonly held = new Map<string, Held>();
  private readonly paint = new MeshLambertMaterial({ vertexColors: true });
  private readonly lamp: BufferGeometry; private readonly car: BufferGeometry;
  private gone = false;
  constructor(private readonly look: Look, private readonly year: number, private readonly fetch: Fetch, private readonly material: Material) { this.lamp = PROPS.lamp({ year, style: 'british', lit: look.lamps }); this.car = carShape(year); }
  /** Has everything within sight arrived? */
  settled(x: number, z: number): boolean { return squaresNear(x, z, REACH).every(({ i, j }) => { const h = this.held.get(squareKey(i, j)); return h !== undefined && (h.data === null || h.near !== undefined); }); }
  /** False until its data is known; missing data is a closed edge, never a made-up street. */
  loadedAt(x: number, z: number): boolean { const key = squareKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK)); const h = this.held.get(key); return h !== undefined && h.data !== undefined; }

  at(x: number, z: number): void {
    if (this.gone) return;
    for (const [key, h] of this.held) if (awayFrom(h.i, h.j, x, z) > REACH + HOLD) { this.drop(h); this.held.delete(key); }
    let built = false;
    for (const { i, j, away } of squaresNear(x, z, REACH)) {
      const key = squareKey(i, j); let h = this.held.get(key);
      if (!h) { const mine: Held = { i, j }; h = mine; this.held.set(key, mine); void this.fetch(key).then((d) => { mine.data = d ?? null; }, () => { mine.data = null; }); }
      if (h.data && !h.near && !built) { this.build(h, h.data); built = true; }
      if (h.near && h.far) { const close = away < NEAR + (h.near.visible ? 20 : 0); h.near.visible = close; h.far.visible = !close; for (const m of h.extra ?? []) m.visible = away < NEAR + 60; }
    }
  }
  private build(h: Held, data: MapSquare): void {
    const g = squareMeshes(data, this.look, this.year);
    h.near = new Mesh(g.near, this.material); h.far = new Mesh(g.far, this.material);
    h.extra = [this.many(this.lamp, g.lamps, h), this.many(this.car, g.cars, h, this.look.cars)].filter((x) => x !== undefined); h.near.visible = false; h.lamps = g.lamps.map((l) => ({ x: l.x + h.i * CHUNK, z: l.z + h.j * CHUNK }));
    h.obstacles = [
      ...g.lamps.map((a) => ({ x: h.i * CHUNK + a.x, z: h.j * CHUNK + a.z, r: 0.42, kind: 'lamp' as const })),
      ...g.cars.map((a) => ({ x: h.i * CHUNK + a.x, z: h.j * CHUNK + a.z, r: 1.3, kind: 'parked-car' as const })),
      ...g.trees.map((a) => ({ x: h.i * CHUNK + a.x, z: h.j * CHUNK + a.z, r: 0.38, kind: 'tree' as const })),
    ];
    h.polygons = data.buildings.map((b) => ({ p: Array.from({ length: b.p.length / 2 }, (_, i) => ({ x: h.i * CHUNK + b.p[i * 2]! / 10, z: h.j * CHUNK + b.p[i * 2 + 1]! / 10 })) }));
    for (const m of [h.near, h.far]) { m.position.set(h.i * CHUNK, 0, h.j * CHUNK); m.receiveShadow = true; m.castShadow = m === h.near; this.group.add(m); }
  }
  /** Street lamps in the squares close by. */
  lamps(): { x: number; z: number }[] { return [...this.held.values()].flatMap((h) => (h.near?.visible ? h.lamps ?? [] : [])); }
  /** Close collisions in already-built squares. Building outlines stay polygonal; these are round street props. */
  obstacles(): CircleObstacle[] {
    const out: CircleObstacle[] = [];
    for (const h of this.held.values()) if (h.near?.visible) out.push(...(h.obstacles ?? []));
    return out;
  }
  buildings(): BuildingObstacle[] {
    return [...this.held.values()].filter((h) => h.near?.visible).flatMap((h) => h.polygons ?? []);
  }
  roadNameAt(x: number, z: number): string {
    let best = 45, name = 'Unmapped road';
    for (const h of this.held.values()) if (h.data) for (const r of h.data.roads) {
      if (r.c === 'path') continue;
      for (let i = 0; i + 3 < r.p.length; i += 2) { const ax=h.i*CHUNK+r.p[i]!/10,az=h.j*CHUNK+r.p[i+1]!/10,bx=h.i*CHUNK+r.p[i+2]!/10,bz=h.j*CHUNK+r.p[i+3]!/10,dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1))),d=Math.hypot(x-ax-dx*t,z-az-dz*t);if(d<best){best=d;name=r.ref&&r.n?`${r.n} (${r.ref})`:r.n??r.ref??'London road';}}
    }
    return name;
  }
  private many(shape: BufferGeometry, spots: readonly Stood[], h: Held, colours?: readonly string[]): InstancedMesh | undefined {
    if (!spots.length) return undefined;
    const mesh = new InstancedMesh(shape, this.paint, spots.length); const m = new Matrix4(); const c = new Color();
    spots.forEach((s, i) => { mesh.setMatrixAt(i, m.makeRotationY(-s.turn).setPosition(s.x, 0.12, s.z)); if (colours) mesh.setColorAt(i, c.set(colours[Math.abs(i * 7 + h.i * 3 + h.j) % colours.length]!)); });
    mesh.position.set(h.i * CHUNK, 0, h.j * CHUNK); mesh.castShadow = true; mesh.visible = false; mesh.computeBoundingSphere(); this.group.add(mesh); return mesh;
  }
  private drop(h: Held): void { for (const m of h.extra ?? []) { this.group.remove(m); m.dispose(); } for (const m of [h.near, h.far]) if (m) { this.group.remove(m); m.geometry.dispose(); } }
  /** Squares held, and megabytes of shapes in them. */
  cost(): { squares: number; megabytes: number; triangles: number; drawCalls: number } {
    let [bytes, tris, drawCalls] = [0, 0, 0];
    for (const h of this.held.values()) for (const m of [h.near, h.far, ...(h.extra ?? [])]) if (m) { for (const a of Object.values(m.geometry.attributes)) bytes += a.array.byteLength; if (m.visible) { tris += m.geometry.getAttribute('position').count / 3; drawCalls++; } }
    return { squares: this.held.size, megabytes: bytes / 1e6, triangles: tris, drawCalls };
  }
  dispose(): void { this.gone = true; for (const h of this.held.values()) this.drop(h); this.held.clear(); this.paint.dispose(); this.lamp.dispose(); this.car.dispose(); }
}
