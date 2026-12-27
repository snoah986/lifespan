/**
 * The things you steer by. Drawn beyond the haze from kilometres away, in the years they stood. Heights are published
 * figures; positions are the building's own, approximately.
 */
import type { City } from '../historyTypes';

export interface Landmark { id: 'wembley_arch' | 'wembley_stadium' | 'wembley_towers'; name: string; city: City; at: readonly [number, number]; height: number; from: number; to?: number; source: string; /** Its walls on the ground, in metres from `at`: x, z, x, z … */ outline?: readonly number[] }
export const LANDMARKS: readonly Landmark[] = [
  { id: 'wembley_arch', name: 'Wembley Arch', city: 'london', at: [51.556, -0.2796], height: 133, from: 2004, source: 'https://en.wikipedia.org/wiki/Wembley_Stadium' },
  { id: 'wembley_stadium', name: 'Wembley Stadium', city: 'london', at: [51.556, -0.2796], height: 52, from: 2007, source: 'Outline © OpenStreetMap contributors', outline: [-24, -146, 0, -148, 25, -146, 55, -138, 77, -127, 102, -108, 123, -86, 132, -72, 138, -57, 146, -22, 147, -6, 145, 12, 139, 42, 133, 61, 124, 78, 114, 90, 99, 105, 84, 116, 68, 124, 49, 128, 25, 132, -17, 133, -36, 131, -66, 125, -78, 120, -101, 105, -126, 80, -136, 60, -141, 45, -145, 29, -147, 9, -147, -10, -145, -25, -136, -57, -122, -82, -96, -111, -84, -120, -53, -138] },
  { id: 'wembley_towers', name: 'The Twin Towers', city: 'london', at: [51.556, -0.2796], height: 38, from: 1923, to: 2002, source: 'https://en.wikipedia.org/wiki/Wembley_Stadium_(1923)' },
];
export const landmarksIn = (city: City, year: number): Landmark[] => LANDMARKS.filter((l) => l.city === city && year >= l.from && year <= (l.to ?? Infinity));
