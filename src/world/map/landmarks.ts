/**
 * The things you steer by. Drawn beyond the haze from kilometres away, in the years they stood. Heights are published
 * figures; positions are the building's own, approximately.
 */
import type { City } from '../historyTypes';

export interface Landmark { id: 'wembley_arch' | 'wembley_towers'; name: string; city: City; at: readonly [number, number]; height: number; from: number; to?: number; source: string }
export const LANDMARKS: readonly Landmark[] = [
  { id: 'wembley_arch', name: 'Wembley Arch', city: 'london', at: [51.556, -0.2796], height: 133, from: 2004, source: 'https://en.wikipedia.org/wiki/Wembley_Stadium' },
  { id: 'wembley_towers', name: 'The Twin Towers', city: 'london', at: [51.556, -0.2796], height: 38, from: 1923, to: 2002, source: 'https://en.wikipedia.org/wiki/Wembley_Stadium_(1923)' },
];
export const landmarksIn = (city: City, year: number): Landmark[] => LANDMARKS.filter((l) => l.city === city && year >= l.from && year <= (l.to ?? Infinity));
