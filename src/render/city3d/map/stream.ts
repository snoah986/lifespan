/**
 * Only what is near you is in memory. Call `at(x, z)` as you move: squares inside NEAR get windows and kerbs, squares out
 * to REACH are plain walls, and out to SIGHT there are only the shapes of things: a skyline, not a hole. Squares are built a few milliseconds at a time, so a street never stutters.
 */
import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, type BufferGeometry, type Material } from 'three';
import { CHUNK, awayFrom, squareKey, squaresNear, type MapSquare } from '../../../world/map/chunk';
import type { Look } from '../look';
import type { CarBody } from '../../../data/cars';
import { bodyShape } from '../bodies';
import { coatPaint } from '../car';
import { PROPS, type PropKind } from '../props';
import { distantMesh, squareWork, type SquareParts, type Stood } from './square';
import { boardPaint, platePaint } from './shopSigns';

export const NEAR = 130; export const REACH = 340; export const SIGHT = 900;
/** Go this much further before letting go, so walking to and fro over a line does not load it again and again. */
const HOLD = 90;
/** Absent when nobody has baked that square: open ground, not a mistake. */
export type Fetch = (key: string) => Promise<MapSquare | undefined>;

interface Far { i: number; j: number; mesh?: Mesh; asked?: MapSquare | null; done?: boolean }
interface Held { work?: Generator<undefined, SquareParts>; i: number; j: number; data?: MapSquare | null; near?: Mesh; far?: Mesh; extra?: Mesh[]; lamps?: { x: number; z: number }[]; cars?: { x: number; z: number; turn: number }[]; plate?: { dispose: () => void } }
export class Streamer {
  readonly group = new Group();
  private readonly held = new Map<string, Held>();
  private readonly paint = new MeshLambertMaterial({ vertexColors: true });
  private readonly coat = coatPaint(true);
  private readonly lamp: BufferGeometry; private readonly bodies: BufferGeometry[]; private readonly props = new Map<PropKind, BufferGeometry>();
  private readonly distant = new Map<string, Far>(); private readonly read = new Map<string, Promise<MapSquare | undefined>>();
  private readonly boards: ReturnType<typeof boardPaint>;
  private gone = false; private filled = false; private was = 0;
  constructor(private readonly look: Look, private readonly year: number, private readonly fetch: Fetch, private readonly material: Material, /** Spots to keep parked cars off. */ private readonly clear: readonly { x: number; z: number }[] = []) {
    this.boards = boardPaint(year, look.lamps);
    this.lamp = PROPS.lamp({ year, style: 'british', lit: look.lamps });
    this.bodies = ((year < 1960 ? ['saloon'] : year < 1992 ? ['saloon', 'hatch', 'estate'] : ['hatch', 'saloon', 'suv', 'estate']) as CarBody[]).map((b) => bodyShape(b, year));
  }
  private prop(k: PropKind): BufferGeometry { let g = this.props.get(k); if (!g) this.props.set(k, (g = PROPS[k]({ year: this.year, style: 'british', lit: this.look.lamps }))); return g; }
  /** Has everything within sight arrived? */
  settled(x: number, z: number): boolean { return squaresNear(x, z, REACH).every(({ i, j }) => { const h = this.held.get(squareKey(i, j)); return h !== undefined && (h.data === null || h.near !== undefined); }); }

  /** A square's file, asked for once while it is anywhere in sight. */
  private get(key: string): Promise<MapSquare | undefined> { let r = this.read.get(key); if (!r) this.read.set(key, (r = this.fetch(key))); return r; }
  /** Has the skyline filled in? */
  seen(): boolean { return this.distant.size > 0 && [...this.distant.values()].every((f) => f.done); }
  /** The skyline, a few at a time once the street itself is in. A square being shown up close is hidden here. */
  private horizon(x: number, z: number, until: number): void {
    for (const [key, f] of this.distant) if (awayFrom(f.i, f.j, x, z) > SIGHT + HOLD) { if (f.mesh) { this.group.remove(f.mesh); f.mesh.geometry.dispose(); } this.distant.delete(key); this.read.delete(key); }
    for (const { i, j } of squaresNear(x, z, SIGHT)) {
      const key = squareKey(i, j); let f = this.distant.get(key);
      if (!f) { const mine: Far = { i, j }; f = mine; this.distant.set(key, mine); void this.get(key).then((d) => { mine.asked = d ?? null; }, () => { mine.asked = null; }); }
      if (!f.done && f.asked !== undefined && (!f.asked || performance.now() < until)) { f.done = true; if (f.asked) { const m = new Mesh(distantMesh(f.asked, this.look, this.year), this.material); m.position.set(i * CHUNK, 0, j * CHUNK); m.matrixAutoUpdate = false; m.updateMatrix(); f.mesh = m; this.group.add(m); } delete f.asked; }
      if (f.mesh) f.mesh.visible = !this.held.get(key)?.near;
    }
  }

  at(x: number, z: number): void {
    if (this.gone) return;
    for (const [key, h] of this.held) if (awayFrom(h.i, h.j, x, z) > REACH + HOLD) { this.drop(h); this.held.delete(key); }
    // Until the street has filled in once, get on with it. After that, a small part of each frame.
    const now = performance.now(); const until = now + (this.filled ? Math.min(20, Math.max(3.5, (now - this.was) * 0.2)) : 30); this.was = now;
    if (!this.filled && this.held.size && this.settled(x, z)) this.filled = true;
    for (const { i, j, away } of squaresNear(x, z, REACH)) {
      const key = squareKey(i, j); let h = this.held.get(key);
      if (!h) { const mine: Held = { i, j }; h = mine; this.held.set(key, mine); void this.get(key).then((d) => { mine.data = d ?? null; }, () => { mine.data = null; }); }
      if (h.data && !h.near) {
        h.work ??= squareWork(h.data, this.look, this.year);
        while (performance.now() < until) { const s = h.work.next(); if (s.done) { delete h.work; this.build(h, s.value); break; } }
      }
      if (h.near && h.far) { const close = away < NEAR + (h.near.visible ? 20 : 0); h.near.visible = close; h.far.visible = !close; for (const m of h.extra ?? []) m.visible = away < NEAR + 60; }
    }
    if (this.filled) this.horizon(x, z, until);
  }
  private build(h: Held, g: SquareParts): void {
    h.near = new Mesh(g.near, this.material); h.far = new Mesh(g.far, this.material);
    const [ox, oz] = [h.i * CHUNK, h.j * CHUNK];
    const cars = g.cars.filter((c) => !this.clear.some((q) => Math.hypot(q.x - c.x - ox, q.z - c.z - oz) < 7)); h.cars = cars.map((c) => ({ x: c.x + ox, z: c.z + oz, turn: c.turn }));
    h.extra = [
      this.many(this.lamp, g.lamps, h), ...this.bodies.map((b, k) => this.many(b, cars.filter((_, n) => (n * 7 + h.i + 100) % this.bodies.length === k), h, this.look.cars)),
      ...(Object.entries(g.props) as [PropKind, Stood[]][]).map(([k, spots]) => this.many(this.prop(k), spots, h)),
      this.signs(g.boards, h),
      this.plateSigns(g.plates, h),
    ].filter((x) => x !== undefined); h.near.visible = false; h.lamps = g.lamps.map((l) => ({ x: l.x + h.i * CHUNK, z: l.z + h.j * CHUNK }));
    for (const m of [h.near, h.far]) { m.position.set(h.i * CHUNK, 0, h.j * CHUNK); m.receiveShadow = true; m.castShadow = m === h.near; this.group.add(m); }
  }
  /** Street lamps in the squares close by. */
  lamps(): { x: number; z: number }[] { return [...this.held.values()].flatMap((h) => (h.near?.visible ? h.lamps ?? [] : [])); }
  /** Clear of a parked car, for something round of this size: where it ends up and which way that was. */
  out(x: number, z: number, r: number): { x: number; z: number; nx: number; nz: number } | undefined {
    for (const h of this.held.values()) if (h.near?.visible) for (const c of h.cars ?? []) {
      const [dx, dz] = [x - c.x, z - c.z]; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      const [ux, uz] = [Math.cos(c.turn), Math.sin(c.turn)]; const [f, w] = [dx * ux + dz * uz, -dx * uz + dz * ux]; const [lf, lw] = [2.1 + r - Math.abs(f), 0.84 + r - Math.abs(w)];
      if (lf <= 0 || lw <= 0) continue;
      const [nx, nz] = lw < lf ? [-uz * Math.sign(w || 1), ux * Math.sign(w || 1)] : [ux * Math.sign(f || 1), uz * Math.sign(f || 1)]; const by = Math.min(lf, lw) + 0.01;
      return { x: x + nx * by, z: z + nz * by, nx, nz };
    }
    return undefined;
  }
  private signs(g: BufferGeometry | undefined, h: Held): Mesh | undefined { if (!g || !this.boards) { g?.dispose(); return undefined; } const m = new Mesh(g, this.boards.material); m.position.set(h.i * CHUNK, 0, h.j * CHUNK); m.visible = false; this.group.add(m); return m; }
  private plateSigns(g: SquareParts['plates'], h: Held): Mesh | undefined {
    if (!g) return undefined;
    const paint = platePaint(g.names); if (!paint) { g.geom.dispose(); return undefined; }
    h.plate = paint; const m = new Mesh(g.geom, paint.material); m.position.set(h.i * CHUNK, 0, h.j * CHUNK); m.visible = false; this.group.add(m); return m;
  }
  private many(shape: BufferGeometry, spots: readonly Stood[], h: Held, colours?: readonly string[]): InstancedMesh | undefined {
    if (!spots.length) return undefined;
    const mesh = new InstancedMesh(shape, colours ? this.coat : this.paint, spots.length); const m = new Matrix4(); const c = new Color();
    spots.forEach((s, i) => { mesh.setMatrixAt(i, m.makeRotationY(-s.turn).setPosition(s.x, 0.12, s.z)); if (colours) mesh.setColorAt(i, c.set(colours[(Math.imul(Math.round(s.x * 31 + s.z * 17) + h.i * 3 + h.j, 2654435761) >>> 8) % colours.length]!)); });
    mesh.position.set(h.i * CHUNK, 0, h.j * CHUNK); mesh.castShadow = true; mesh.visible = false; mesh.computeBoundingSphere(); this.group.add(mesh); return mesh;
  }
  private drop(h: Held): void { for (const m of h.extra ?? []) { this.group.remove(m); if (m instanceof InstancedMesh) m.dispose(); else m.geometry.dispose(); } h.plate?.dispose(); for (const m of [h.near, h.far]) if (m) { this.group.remove(m); m.geometry.dispose(); } }
  /** Squares held, and megabytes of shapes in them. */
  cost(): { squares: number; megabytes: number; triangles: number } {
    let [bytes, tris] = [0, 0];
    for (const h of this.held.values()) for (const m of [h.near, h.far]) if (m) { for (const a of Object.values(m.geometry.attributes)) bytes += a.array.byteLength; if (m.visible) tris += m.geometry.getAttribute('position').count / 3; }
    return { squares: this.held.size, megabytes: bytes / 1e6, triangles: tris };
  }
  dispose(): void { this.gone = true; this.boards?.dispose(); for (const f of this.distant.values()) f.mesh?.geometry.dispose(); this.distant.clear(); this.read.clear(); for (const h of this.held.values()) this.drop(h); this.held.clear(); this.paint.dispose(); this.coat.dispose(); this.lamp.dispose(); for (const g of [...this.bodies, ...this.props.values()]) g.dispose(); }
}
