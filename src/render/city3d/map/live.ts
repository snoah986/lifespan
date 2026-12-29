/**
 * The real London round the player, as a scene needs it: where they start, where every door of the district is, the
 * pumps, the walls and the roads. Everything handed out is in metres from `center`, which never moves in one outing.
 * Data only; scene.ts draws and moves through it.
 */
import type { CityPlace, DistrictPlan, Spot } from '../../../contracts/city';
import { CHUNK, squareAt, squareKey, squaresNear, toMetres, type MapSquare } from '../../../world/map/chunk';
import { route, type Near } from '../../../world/map/net';
import { fuelStationsFor } from '../../../world/map/pois';
import { byCity } from '../../../world/countries';
import { COORDS } from '../../../world/places';
import { Ground, PAVED, drivable, edgeOf, walkable, type Pt, type RoadLine, type Shape } from './ground';
import { DOOR, PLOT } from './standing';
import { bakedIn, squaresOf } from './squares';

export interface LiveDoor { id: string; x: number; z: number; name: string; kind: CityPlace['kind']; /** Which way it faces, in radians, and whether there is a wall behind it. */ turn: number; wall: boolean }
export interface LiveFuelStation { id: string; x: number; z: number; name: string; district: string; /** The way the road beside it runs. */ turn: number; openFromYear?: number; closedAfterYear?: number }
export interface LiveAsk { from?: Spot; to?: Spot; driving?: boolean; people?: readonly Spot[] }

/** Streets are ready this far out, and the next lot is fetched after moving this far. */
const FIRST = 520; const REACH = 420; const STEP = 150;
const far = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.z - b.z);
const LIKES: Partial<Record<CityPlace['kind'], readonly string[]>> = { home: ['home'], shop: ['shop'], cafe: ['shop'], pub: ['shop'], garage: ['shop', 'big'], work: ['big', 'shop'], park: ['grass'], pitch: ['grass'], allotment: ['grass'] };

export class LiveMap {
  readonly center: Pt;
  readonly doors: LiveDoor[] = [];
  start = { x: 0, z: 0, angle: 0 };
  car = { x: 0, z: 0, angle: 0 };
  /** Where they are heading, and where the people they know are standing. */
  target: Pt | undefined;
  people: Pt[] = [];
  /** Goes up whenever a new stretch of streets is swapped in. */
  version = 0;
  private middle: Pt;
  private busy = false;
  private readonly stations = new Map<string, LiveFuelStation>();
  private path: Pt[] = [];

  constructor(public ground: Ground, center: Pt, private readonly held: Map<string, MapSquare>, private readonly plan: DistrictPlan, private readonly year: number) { this.center = center; this.middle = center; this.findStations(); }

  // ---- Between the two frames
  private up(x: number, z: number): Pt { return { x: x + this.center.x, z: z + this.center.z }; }
  private down<T extends Pt>(p: T): T { return { ...p, x: p.x - this.center.x, z: p.z - this.center.z }; }

  // ---- What the scene asks
  nearRoad(x: number, z: number): Near | undefined { const p = this.up(x, z); const n = this.ground.road(p.x, p.z); return n && this.down(n); }
  isOnRoad(x: number, z: number): boolean { const n = this.nearRoad(x, z); return Boolean(n && n.off <= n.edge.w / 2); }
  height(x: number, z: number): number { const n = this.nearRoad(x, z); return !n ? 0.04 : n.off <= n.edge.w / 2 ? 0.13 : n.off <= n.edge.w / 2 + PAVED ? 0.1 : 0.05; }
  roadName(x: number, z: number): string { const p = this.up(x, z); const walk = this.isOnRoad(x, z) ? undefined : this.ground.walk(p.x, p.z); if (walk?.name) return walk.name; const n = this.ground.road(p.x, p.z, (e) => drivable(e) && e.name !== ''); return n && n.off < 60 ? n.edge.name : 'Off the road'; }
  inWall(x: number, z: number, r: number): boolean { const p = this.up(x, z); return this.ground.inWall(p.x, p.z, r); }
  out(x: number, z: number, r: number): { x: number; z: number; nx: number; nz: number } | undefined { const p = this.up(x, z); const o = this.ground.out(p.x, p.z, r); return o && this.down(o); }
  /** Streets that exist to be walked on. Past them, nothing has been drawn. */
  open(x: number, z: number): boolean { const p = this.up(x, z); return this.ground.has(p.x, p.z); }
  roads(): RoadLine[] { return this.ground.roads.map((r) => ({ ...r, points: r.points.map((p) => this.down(p)) })); }
  fuelStations(): LiveFuelStation[] { return [...this.stations.values()]; }
  /** Set or clear where they are heading. Any route already worked out is dropped and found again from here. */
  setTarget(target: Pt | undefined): void { this.target = target; this.path = []; }
  /** By road from here to where they are going: metres, and the line to follow. */
  way(x: number, z: number): { metres: number; line: Pt[] } | undefined {
    if (!this.target) return undefined;
    // Looked up once; after that the part already driven is cut off, and it is looked up again only when they leave it.
    const here = { x, z }; let at = -1; let best = 30;
    this.path.forEach((p, i) => { const d = far(p, here); if (d < best) { best = d; at = i; } });
    if (at < 0) { const t = this.up(this.target.x, this.target.z); this.path = dense(route(this.ground.net, this.up(x, z), t).map((p) => this.down(p))); at = 0; }
    const line = this.path.slice(at);
    if (line.length < 2) return { metres: far(here, this.target), line: [here, this.target] };
    return { metres: far(here, line[0]!) + length(line), line };
  }

  /** Call as the player moves. Resolves when the streets round them are in; most calls do nothing. */
  async follow(x: number, z: number): Promise<void> {
    const p = this.up(x, z);
    if (this.busy || far(p, this.middle) < STEP) return;
    this.busy = true;
    try {
      await fetchRound(this.held, p);
      const near = squaresNear(p.x, p.z, REACH).map(({ i, j }) => this.held.get(squareKey(i, j))).filter((s): s is MapSquare => Boolean(s));
      // Let go of what is far behind.
      for (const [k, s] of this.held) if (Math.hypot((s.x + 0.5) * CHUNK - p.x, (s.z + 0.5) * CHUNK - p.z) > REACH * 2.2) this.held.delete(k);
      this.ground = new Ground(near, this.year); this.middle = p; this.version++; this.findStations();
    } finally { this.busy = false; }
  }

  // ---- Doors
  /** A front door on a wall: beside a real road, with a clear way to it, and nothing else on the step. */
  private doorOf(s: Shape, taken: readonly Pt[]): (Pt & { turn: number }) | undefined {
    let best: (Pt & { turn: number; off: number }) | undefined;
    const grass = s.kind === 'grass';
    // A house already has its doors, one to a plot, in the wall nearest the road: use one of those.
    let front = -1;
    if (s.kind === 'home') { let near = Infinity; s.points.forEach((a, i) => { const b = s.points[(i + 1) % s.points.length]!; if (far(a, b) < 3) return; const n = this.ground.road((a.x + b.x) / 2, (a.z + b.z) / 2, (e) => e.c !== 'path' && e.c !== 'lane'); if (n && n.off < near) { near = n.off; front = i; } }); if (front < 0) return undefined; }
    s.points.forEach((a, i) => {
      if (front >= 0 && i !== front) return;
      const b = s.points[(i + 1) % s.points.length]!; const l = far(a, b); if (l < 1.8) return;
      const plots = Math.max(1, Math.round(l / PLOT)); const wide = l / plots;
      for (const t of front >= 0 ? Array.from({ length: plots }, (_, k) => (k * wide + (k % 2 ? wide - DOOR : DOOR)) / l) : l > 24 ? [0.2, 0.5, 0.8] : [0.5]) {
        const m = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
        const n = this.ground.road(m.x, m.z, walkable); if (!n || n.off > n.edge.w / 2 + 8.5 || (best && n.off >= best.off)) continue;
        // Straight out from the wall, on the side the road is.
        let [nx, nz] = [(b.z - a.z) / l, -(b.x - a.x) / l]; if (nx * (n.x - m.x) + nz * (n.z - m.z) < 0) [nx, nz] = [-nx, -nz];
        const d = { x: m.x + nx * 0.8, z: m.z + nz * 0.8 };
        const r = this.ground.road(d.x, d.z)!;
        if (r.off < r.edge.w / 2 + 0.4 || r.off > r.edge.w / 2 + 8 || (nx * (n.x - m.x) + nz * (n.z - m.z)) / (n.off || 1) < 0.6) continue;
        if (this.ground.inWall(d.x, d.z, 0.5) || !this.ground.clear(d, n, grass ? 0.2 : 0.35) || taken.some((q) => far(q, d) < 7)) continue;
        best = { ...d, turn: Math.atan2(nz, nx), off: n.off };
      }
    });
    return best && { x: best.x, z: best.z, turn: best.turn };
  }
  /** The nearest bit of pavement with nothing on it, for a place with no building to have. */
  private pavement(at: Pt, taken: readonly Pt[]): Pt & { turn: number } {
    let best: (Pt & { turn: number }) | undefined; let score = Infinity;
    for (const r of this.ground.roads) for (const p of dense(r.points, 9)) {
      const d = far(p, at); if (d >= score) continue;
      const n = this.ground.road(p.x, p.z, walkable); if (!n || n.off > 1) continue; const u = this.ground.along(n);
      for (const s of [1, -1]) {
        const q = { x: n.x - u.z * s * (n.edge.w / 2 + 1.6), z: n.z + u.x * s * (n.edge.w / 2 + 1.6) }; const back = this.ground.road(q.x, q.z);
        if (!back || back.off < back.edge.w / 2 + 0.4 || this.ground.inWall(q.x, q.z, 0.5) || taken.some((t) => far(t, q) < 7)) continue;
        best = { ...q, turn: Math.atan2(-u.x * s, u.z * s) }; score = d;
      }
    }
    return best ?? { ...at, turn: 0 };
  }
  /** Puts every place of the district on a real street, each keeping its own id and name. */
  place(): void {
    const taken: Pt[] = []; const used = new Set<Shape>();
    // Never a garage or a shed: a place has a proper building.
    const all = [...this.ground.buildings.filter((b) => b.high >= 4.6 && (b.x1 - b.x0) * (b.z1 - b.z0) > 40), ...this.ground.greens.filter((g) => (g.x1 - g.x0) * (g.z1 - g.z0) > 500)].map((s) => ({ s, m: { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 } }));
    for (const place of this.plan.places) {
      const at = { x: this.center.x + place.door.x, z: this.center.z + place.door.z }; const likes = LIKES[place.kind] ?? ['big'];
      const list = all.filter((c) => !used.has(c.s) && (c.s.kind === 'grass') === likes.includes('grass'))
        .map((c) => ({ s: c.s, score: (c.s.kind === 'grass' ? edgeOf(c.s.points, at.x, at.z).off : far(c.m, at)) + (likes[0] === c.s.kind ? 0 : likes.includes(c.s.kind) ? 25 : c.s.kind === 'home' ? 260 : 90) })).filter((c) => c.score < 480).sort((a, b) => a.score - b.score);
      let door: (Pt & { turn: number }) | undefined; let wall = false;
      for (const c of list) { door = this.doorOf(c.s, taken); if (door) { used.add(c.s); wall = c.s.kind !== 'grass'; break; } }
      door ??= this.pavement(at, taken);
      taken.push(door); this.doors.push({ ...this.down(door), id: place.id, name: place.name, kind: place.kind, wall });
    }
  }

  // ---- Where the outing starts and ends
  private doorFor(spot: Spot): LiveDoor { const p = [...this.plan.places].sort((a, b) => far(a.door, spot) - far(b.door, spot))[0]!; return this.doors.find((d) => d.id === p.id)!; }
  /** In the left-hand lane beside a spot, facing along it. */
  private lane(at: Pt, toward?: Pt): { x: number; z: number; angle: number } {
    const p = this.up(at.x, at.z); const n = this.ground.road(p.x, p.z)!; let u = this.ground.along(n);
    if (toward && !n.edge.one && (toward.x - at.x) * u.x + (toward.z - at.z) * u.z < 0) u = { x: -u.x, z: -u.z };
    const o = n.edge.one ? 0 : -laneOf(n.edge.w); return this.down({ x: n.x - u.z * o, z: n.z + u.x * o, angle: Math.atan2(u.z, u.x) });
  }
  /** At the kerb by a door, clear of any corner. */
  private kerb(at: Pt): { x: number; z: number; angle: number } {
    const p = this.up(at.x, at.z); const n = this.ground.road(p.x, p.z, walkable) ?? this.ground.road(p.x, p.z)!; const u = this.ground.along(n);
    const side = -(p.x - n.x) * u.z + (p.z - n.z) * u.x < 0 ? -1 : 1; const off = kerbOf(n.edge.w) * side;
    const flip = side === 1 && !n.edge.one; const angle = Math.atan2(u.z, u.x) + (flip ? Math.PI : 0);
    for (const d of [5, -5, 7, -7, 9, -9, 12, -12, 16, -16, 0]) {
      const q = { x: n.x + u.x * d - u.z * off, z: n.z + u.z * d + u.x * off }; const r = this.ground.road(q.x, q.z);
      if (!r || Math.abs(r.off - Math.abs(off)) > 0.6 || r.off > r.edge.w / 2 + 0.3 || [-2.2, 0, 2.2].some((k) => this.ground.inWall(q.x + u.x * k, q.z + u.z * k, 0.8)) || this.ground.net.nodes.some((m, i) => this.ground.links[i]!.length > 2 && far(m, q) < 8)) continue;
      return this.down({ ...q, angle });
    }
    return this.lane(at);
  }
  set(ask: LiveAsk): void {
    const home = ask.from ? this.doorFor(ask.from) : this.doors.find((d) => d.kind === 'home') ?? this.doors[0]!;
    // Out on the pavement, not with their back against the bricks.
    const step = (d: LiveDoor): Pt => { const r = this.nearRoad(d.x, d.z); const on = r ? Math.max(0, Math.min(2.2, r.off - r.edge.w / 2 - 0.9)) : 0; return { x: d.x + Math.cos(d.turn) * on, z: d.z + Math.sin(d.turn) * on }; };
    let at: Pt = step(home); let next: Pt | undefined;
    if (ask.to && ask.from) {
      const goal = this.doorFor(ask.to); this.target = { x: goal.x, z: goal.z };
      // The time allowed was set for so many metres, so start that far off by road, on the way from where they were.
      const metres = Math.max(60, Math.abs(ask.from.x - ask.to.x) + Math.abs(ask.from.z - ask.to.z));
      const line = dense(route(this.ground.net, this.up(at.x, at.z), this.up(goal.x, goal.z)).map((p) => this.down(p)));
      let left = length(line);
      while (line.length > 2 && left > metres) { left -= far(line[0]!, line[1]!); line.shift(); at = line[0]!; }
      next = line[Math.min(3, line.length - 1)];
    }
    const n = this.nearRoad(at.x, at.z)!; const u = this.ground.along(n);
    if (ask.driving) this.start = this.lane(at, next);
    else {
      if (next && at === next) next = undefined;
      const on = this.isOnRoad(at.x, at.z); const p = on ? this.down(this.pavement(this.up(at.x, at.z), [])) : at;
      const way = next ? { x: next.x - p.x, z: next.z - p.z } : u; this.start = { x: p.x, z: p.z, angle: Math.atan2(way.z, way.x) };
    }
    this.car = this.kerb(at);
    this.people = (ask.people ?? []).map((s, i) => { const d = this.doorFor(s); const a = d.turn + Math.PI / 2; for (const k of [1.9 + i * 0.5, -1.9 - i * 0.5, 0]) { const q = { x: d.x + Math.cos(a) * k + Math.cos(d.turn) * 0.7, z: d.z + Math.sin(a) * k + Math.sin(d.turn) * 0.7 }; if (!this.inWall(q.x, q.z, 0.35) && !this.isOnRoad(q.x, q.z)) return q; } return { x: d.x, z: d.z }; });
  }

  // ---- Petrol
  /** The addresses are near enough, not exact: each pump goes on the first clear ground beside a road round there. */
  private findStations(): void {
    for (const s of fuelStationsFor('london', this.year)) {
      if (this.stations.has(s.id) || far(s.position, this.middle) > REACH - 130) continue;
      let best: (Pt & { turn: number }) | undefined; let score = Infinity;
      for (const r of this.ground.roads) for (const p of dense(r.points, 6)) {
        if (far(p, s.position) > 140) continue; const n = this.ground.road(p.x, p.z, walkable); if (!n || n.off > 1) continue; const u = this.ground.along(n);
        for (const k of [1, -1]) {
          const reach = n.edge.w / 2 + PAVED + 4.6; const q = { x: n.x - u.z * k * reach, z: n.z + u.x * k * reach }; const d = far(q, s.position) + (n.edge.c === 'main' ? 0 : 60);
          const back = this.ground.road(q.x, q.z)!;
          if (d >= score || !this.ground.has(q.x, q.z) || back.off < reach - 0.6 || !this.ground.clear(q, n, 0.9) || [-6, -3, 0, 3, 6].some((a) => [-3.4, 0, 3.4].some((b) => this.ground.inWall(q.x + u.x * a - u.z * b, q.z + u.z * a + u.x * b, 0.9)))) continue;
          score = d; best = { ...q, turn: Math.atan2(u.z, u.x) };
        }
      }
      if (best) this.stations.set(s.id, { ...this.down(best), id: s.id, name: s.name, district: s.area, ...(s.openFromYear === undefined ? {} : { openFromYear: s.openFromYear }), ...(s.closedAfterYear === undefined ? {} : { closedAfterYear: s.closedAfterYear }) });
    }
  }
}

/** Half the gap between the two lanes, leaving room for what is parked at the kerb. */
export const laneOf = (w: number): number => Math.max(0.5, Math.min(w / 4, w / 2 - 1.95));
/** Parked with two wheels up, the way narrow streets are. */
export const kerbOf = (w: number): number => w / 2 - 0.2;
const length = (l: readonly Pt[]): number => l.reduce((n, p, i) => (i ? n + far(p, l[i - 1]!) : 0), 0);
/** The same line with a point at least every few metres. */
function dense(l: readonly Pt[], every = 5): Pt[] {
  return l.flatMap((p, i) => { const q = l[i + 1]; if (!q) return [p]; const n = Math.max(1, Math.ceil(far(p, q) / every)); return Array.from({ length: n }, (_, k) => ({ x: p.x + ((q.x - p.x) * k) / n, z: p.z + ((q.z - p.z) * k) / n })); });
}
async function fetchRound(held: Map<string, MapSquare>, p: Pt, reach = REACH): Promise<void> {
  const get = squaresOf('london');
  await Promise.all(squaresNear(p.x, p.z, reach).map(async ({ i, j }) => { const k = squareKey(i, j); if (held.has(k) || !bakedIn('london', k)) return; const sq = await get(k); if (sq) held.set(k, sq); }));
}

/** The real streets of a district, or nothing where none have been drawn: the scene then uses its own street. */
export async function liveMapFor(plan: DistrictPlan, year: number, ask: LiveAsk = {}): Promise<LiveMap | undefined> {
  const coords = byCity(plan.city, { london: COORDS.london[plan.district], new_york: undefined, berlin: undefined });
  if (!coords) return undefined;
  const at = toMetres('london', coords[0], coords[1]);
  if (!bakedIn('london', squareKey(...squareAt(at.x, at.z)))) return undefined;
  const held = new Map<string, MapSquare>(); await fetchRound(held, at, FIRST);
  const ground = new Ground([...held.values()], year); const near = ground.road(at.x, at.z);
  if (!near) return undefined;
  const map = new LiveMap(ground, { x: near.x, z: near.z }, held, plan, year);
  map.place(); map.set(ask);
  return map;
}
