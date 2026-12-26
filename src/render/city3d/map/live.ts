/** The playable, real-road patch around one London district. Data only; scene.ts draws and moves through it. */
import type { CityPlace, DistrictPlan } from '../../../contracts/city';
import type { MapBuilding, MapSquare } from '../../../world/map/chunk';
import { CHUNK, squaresNear, toMetres } from '../../../world/map/chunk';
import { COORDS } from '../../../world/places';
import { fuelStationsFor } from '../../../world/map/pois';
import { netOf, type Near, type Net } from '../../../world/map/net';
import { squaresOf } from './squares';

export interface LiveRoadLine { points: { x: number; z: number }[]; width: number; name: string }
export interface LiveDoor { id: string; x: number; z: number; name: string; kind: CityPlace['kind'] }
export interface LiveFuelStation { id: string; x: number; z: number; name: string; district: string; openFromYear?: number; closedAfterYear?: number }
export interface LiveMap {
  center: { x: number; z: number };
  start: { x: number; z: number; angle: number };
  car: { x: number; z: number; angle: number };
  edge: { x0: number; x1: number; z0: number; z1: number };
  roads: LiveRoadLine[];
  doors: LiveDoor[];
  fuelStations: LiveFuelStation[];
  isOnRoad: (x: number, z: number) => boolean;
  roadName: (x: number, z: number) => string;
  nearRoad: (x: number, z: number) => Near | undefined;
  blockedAt: (x: number, z: number, radius: number) => { x0: number; x1: number; z0: number; z1: number } | undefined;
}

interface Poly { points: { x: number; z: number }[] }
const linePoints = (sq: MapSquare, p: number[]): { x: number; z: number }[] => {
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i + 1 < p.length; i += 2) out.push({ x: sq.x * CHUNK + p[i]! / 10, z: sq.z * CHUNK + p[i + 1]! / 10 });
  return out;
};
const centreOf = (p: readonly { x: number; z: number }[]): { x: number; z: number } => ({ x: p.reduce((n, q) => n + q.x, 0) / Math.max(1, p.length), z: p.reduce((n, q) => n + q.z, 0) / Math.max(1, p.length) });
const distance = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
const inPoly = (p: readonly { x: number; z: number }[], x: number, z: number): boolean => {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!; const b = p[j]!;
    if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
};
const segmentDistance = (p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }): number => {
  const dx = b.x - a.x; const dz = b.z - a.z; const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return distance(p, { x: a.x + dx * t, z: a.z + dz * t });
};
const touches = (poly: Poly, x: number, z: number, r: number): boolean => {
  if (inPoly(poly.points, x, z)) return true;
  const p = { x, z };
  for (let i = 0; i < poly.points.length; i++) if (segmentDistance(p, poly.points[i]!, poly.points[(i + 1) % poly.points.length]!) < r) return true;
  return false;
};

/** Loads enough nearby OSM squares to put the player and real doors on a connected local road network. */
export async function liveMapFor(plan: DistrictPlan, year: number): Promise<LiveMap | undefined> {
  if (plan.city !== 'london') return undefined;
  const coords = COORDS.london[plan.district];
  if (!coords) return undefined;
  const districtCentre = toMetres('london', coords[0], coords[1]);
  const fetch = squaresOf('london');
  const local = (await Promise.all(squaresNear(districtCentre.x, districtCentre.z, 520).map(({ i, j }) => fetch(`${i}_${j}`)))).filter((sq): sq is MapSquare => Boolean(sq));
  const net = netOf(local);
  const startRoad = net.nearest(districtCentre.x, districtCentre.z);
  if (!startRoad) return undefined;
  const center = { x: startRoad.x, z: startRoad.z };
  const buildings: Poly[] = local.flatMap((sq) => sq.buildings.map((building) => ({ points: linePoints(sq, building.p) })));
  const solids = buildings.filter((b) => b.points.length >= 3);
  const blocked = (x: number, z: number, r: number): { x0: number; x1: number; z0: number; z1: number } | undefined => {
    const gx = center.x + x; const gz = center.z + z;
    for (const b of solids) {
      if (!touches(b, gx, gz, r)) continue;
      const xs = b.points.map((p) => p.x - center.x); const zs = b.points.map((p) => p.z - center.z);
      return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    }
    return undefined;
  };
  const along = (near: Near): number => Math.atan2(net.nodes[near.b]!.z - net.nodes[near.a]!.z, net.nodes[near.b]!.x - net.nodes[near.a]!.x);
  const normalSpot = (near: Near, side: number, offset: number): { x: number; z: number } => {
    const a = along(near); return { x: near.x - center.x - Math.sin(a) * side * offset, z: near.z - center.z + Math.cos(a) * side * offset };
  };
  const roadHalf = startRoad.edge.w / 2;
  const sides = [1, -1].map((side) => normalSpot(startRoad, side, roadHalf + 2.2));
  const startSide = sides.find((p) => !blocked(p.x, p.z, 0.55)) ?? sides[0]!;
  const carSide = normalSpot(startRoad, startSide.z < 0 ? -1 : 1, roadHalf + 4.4);
  const start = { ...startSide, angle: along(startRoad) };
  const car = { ...carSide, angle: along(startRoad) };
  const roads: LiveRoadLine[] = [];
  for (const sq of local) for (const r of sq.roads) {
    if (r.c === 'path') continue;
    const points = linePoints(sq, r.p).map((p) => ({ x: p.x - center.x, z: p.z - center.z }));
    if (points.some((p) => Math.abs(p.x) <= 175 && Math.abs(p.z) <= 175)) roads.push({ points, width: r.w / 10, name: r.ref && r.n ? `${r.n} (${r.ref})` : r.n ?? r.ref ?? 'London road' });
  }
  const preferred: Record<CityPlace['kind'], MapBuilding['k'][]> = {
    home: ['home'], work: ['big', 'shop'], school: ['big', 'home'], shop: ['shop', 'big'], cafe: ['shop', 'big'], pub: ['shop', 'big'], park: ['big', 'home'], library: ['big', 'home'], youth_club: ['big', 'home'], allotment: ['home', 'big'], pitch: ['big', 'home'], hospital: ['big'], police: ['big'], station: ['big'], garage: ['big', 'shop'],
  };
  const used = new Set<string>();
  const pavementDoor = (spot: { x: number; z: number }): { x: number; z: number } => {
    const near = net.nearest(center.x + spot.x, center.z + spot.z);
    if (!near) return spot;
    const a = along(near); const normal = { x: -Math.sin(a), z: Math.cos(a) };
    const dx = center.x + spot.x - near.x; const dz = center.z + spot.z - near.z;
    const side = dx * normal.x + dz * normal.z < 0 ? -1 : 1;
    const base = near.edge.w / 2 + 2.1;
    const options = [side, -side].flatMap((sign) => [base, base + 2.5, base + 5, base + 8].map((offset) => ({
      x: near.x + normal.x * sign * offset - center.x,
      z: near.z + normal.z * sign * offset - center.z,
    })));
    return options.find((p) => !blocked(p.x, p.z, 0.5)) ?? options[0]!;
  };
  const doors: LiveDoor[] = plan.places.map((place) => {
    const target = { x: center.x + place.door.x, z: center.z + place.door.z };
    const candidates = local.flatMap((sq) => sq.buildings.map((building, index) => {
      const points = linePoints(sq, building.p); const middle = centreOf(points); const key = `${sq.x}_${sq.z}:${index}`;
      return { key, building, middle, score: distance(middle, target) + (preferred[place.kind].includes(building.k) ? 0 : 38) + (used.has(key) ? 240 : 0) };
    })).sort((a, b) => a.score - b.score);
    const chosen = candidates[0];
    let door = { x: 0, z: 0 };
    if (chosen) {
      used.add(chosen.key);
      const front = net.nearest(chosen.middle.x, chosen.middle.z);
      door = front ? { x: chosen.middle.x + (front.x - chosen.middle.x) * 0.72 - center.x, z: chosen.middle.z + (front.z - chosen.middle.z) * 0.72 - center.z } : { x: place.door.x, z: place.door.z };
    } else {
      const front = net.nearest(target.x, target.z);
      door = front ? { x: front.x - center.x, z: front.z - center.z } : { x: place.door.x, z: place.door.z };
    }
    // Place the interaction point on the pavement, outside the building, even where OSM has no recorded entrance.
    door = pavementDoor(door);
    if (blocked(door.x, door.z, 0.5)) {
      const front = net.nearest(center.x + door.x, center.z + door.z);
      if (front) door = pavementDoor({ x: front.x - center.x, z: front.z - center.z });
    }
    return { id: place.id, x: door.x, z: door.z, name: place.name, kind: place.kind };
  });
  const fuelStations: LiveFuelStation[] = fuelStationsFor('london', year).map((p) => ({ id: p.id, x: p.position.x - center.x, z: p.position.z - center.z, name: p.displayName, district: p.area, ...(p.openFromYear === undefined ? {} : { openFromYear: p.openFromYear }), ...(p.closedAfterYear === undefined ? {} : { closedAfterYear: p.closedAfterYear }) }));
  const nearRoad = (x: number, z: number): Near | undefined => net.nearest(center.x + x, center.z + z);
  return {
    center, start, car, roads, doors, fuelStations, nearRoad,
    edge: { x0: -340, x1: 340, z0: -340, z1: 340 },
    isOnRoad: (x, z) => { const near = nearRoad(x, z); return Boolean(near && near.off <= near.edge.w / 2 + 2.3); },
    roadName: (x, z) => nearRoad(x, z)?.edge.name || 'London road',
    blockedAt: blocked,
  };
}
