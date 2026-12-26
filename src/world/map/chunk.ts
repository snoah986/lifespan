/**
 * The real map, in squares. A city's streets are baked once from OpenStreetMap (tools/map/bake.ts) into squares of
 * CHUNK metres, one small file each, and only the squares near you are ever in memory (`squaresNear`).
 *
 * All squares of a city share one frame: metres east (x) and south (z) of its origin. Numbers in a file are decimetres
 * from the square's own north-west corner, so they stay small and exact. Pure: no DOM, no state.
 */
import type { City } from '../historyTypes';

export const CHUNK = 250;
/** Where each city's frame starts, [lat, lon]. Never change one: every baked square is measured from it. */
export const ORIGIN: Record<City, readonly [number, number]> = { london: [51.5074, -0.1278], new_york: [40.7128, -74.006], berlin: [52.52, 13.405] };

/** Flat list: x, z, x, z … in decimetres. */
export type Line = number[];
/** motorway or trunk, main road, ordinary street, back lane, footpath */
export type RoadClass = 'trunk' | 'main' | 'street' | 'lane' | 'path';
/** `w` is the carriageway in decimetres; `ref` is the road's number (A406). `one` is set where traffic runs one way, along the line. */
export interface MapRoad { c: RoadClass; w: number; p: Line; n?: string; ref?: string; one?: 1; bridge?: 1 }
/** `h` is the height to the eaves in decimetres. `from` is the year it was built, where anybody has written it down. */
export interface MapBuilding { p: Line; h: number; k: 'home' | 'shop' | 'big' | 'stadium'; from?: number }
export interface MapGround { k: 'garden' | 'grass' | 'water' | 'rail' | 'paved'; p: Line }
export interface MapSquare { v: 1; x: number; z: number; roads: MapRoad[]; buildings: MapBuilding[]; ground: MapGround[] }

const RAD = Math.PI / 180;
export function toMetres(city: City, lat: number, lon: number): { x: number; z: number } {
  const [la, lo] = ORIGIN[city];
  return { x: (lon - lo) * 111_320 * Math.cos(la * RAD), z: (la - lat) * 110_574 + 0 };
}
export function toLatLon(city: City, x: number, z: number): [number, number] {
  const [la, lo] = ORIGIN[city];
  return [la - z / 110_574, lo + x / (111_320 * Math.cos(la * RAD))];
}
export const squareAt = (x: number, z: number): [number, number] => [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];
export const squareKey = (i: number, j: number): string => `${i}_${j}`;

/** How far a spot is from the nearest edge of a square; 0 inside it. */
export function awayFrom(i: number, j: number, x: number, z: number): number {
  return Math.hypot(Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), Math.max(j * CHUNK - z, 0, z - (j + 1) * CHUNK));
}
/** Every square within `reach` metres, nearest first, so what is in front of you is always built before what is not. */
export function squaresNear(x: number, z: number, reach: number): { i: number; j: number; away: number }[] {
  const [a, b] = [squareAt(x - reach, z - reach), squareAt(x + reach, z + reach)];
  const out: { i: number; j: number; away: number }[] = [];
  for (let i = a[0]; i <= b[0]; i++) for (let j = a[1]; j <= b[1]; j++) { const away = awayFrom(i, j, x, z); if (away <= reach) out.push({ i, j, away }); }
  return out.sort((p, q) => p.away - q.away || p.i - q.i || p.j - q.j);
}
