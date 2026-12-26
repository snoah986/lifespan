import { toMetres, type MapSquare } from './chunk';
import { netOf, route } from './net';

/** The five real-map areas in order. Coordinates are the map centres already used by the London street-sector data. */
export const NORTH_LONDON_STOPS = [
  { area: 'Wembley', lat: 51.5545, lon: -0.283 },
  { area: 'Neasden', lat: 51.561, lon: -0.254 },
  { area: 'Staples Corner', lat: 51.575, lon: -0.226 },
  { area: 'Henlys Corner', lat: 51.587, lon: -0.201 },
  { area: 'Finchley', lat: 51.6, lon: -0.19 },
] as const;

export interface DriveStop { area: string; position: { x: number; z: number } }
export interface NorthLondonDrive { stops: DriveStop[]; route: { x: number; z: number }[]; metres: number }

/** Route over the baked OpenStreetMap road network, preserving each named district stop in sequence. */
export function northLondonDrive(squares: readonly MapSquare[]): NorthLondonDrive {
  const net = netOf(squares);
  const stops = NORTH_LONDON_STOPS.map(({ area, lat, lon }) => ({ area, position: toMetres('london', lat, lon) }));
  const points: { x: number; z: number }[] = [];
  for (let i = 1; i < stops.length; i++) {
    const leg = route(net, stops[i - 1]!.position, stops[i]!.position);
    if (!leg.length) return { stops, route: [], metres: 0 };
    points.push(...(points.length ? leg.slice(1) : leg));
  }
  const metres = points.reduce((sum, point, i) => i ? sum + Math.hypot(point.x - points[i - 1]!.x, point.z - points[i - 1]!.z) : 0, 0);
  return { stops, route: points, metres };
}
