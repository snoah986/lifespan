/**
 * The things you steer by. Drawn beyond the haze from kilometres away, in the years they stood. Heights are published
 * figures; positions are the building's own, approximately.
 */
import type { City } from '../historyTypes';

export type LandmarkId = 'wembley_arch' | 'wembley_stadium' | 'wembley_towers' | 'big_ben' | 'london_eye' | 'tower_bridge' | 'st_pauls' | 'the_shard' | 'gherkin' | 'bt_tower' | 'battersea_power' | 'canary_wharf';
export interface Landmark { id: LandmarkId; name: string; city: City; at: readonly [number, number]; height: number; from: number; to?: number; source: string; /** Its walls on the ground, in metres from `at`: x, z, x, z … */ outline?: readonly number[] }
export const LANDMARKS: readonly Landmark[] = [
  { id: 'wembley_arch', name: 'Wembley Arch', city: 'london', at: [51.556, -0.2796], height: 133, from: 2004, source: 'https://en.wikipedia.org/wiki/Wembley_Stadium' },
  { id: 'wembley_stadium', name: 'Wembley Stadium', city: 'london', at: [51.556, -0.2796], height: 52, from: 2007, source: 'Outline © OpenStreetMap contributors', outline: [-24, -146, 0, -148, 25, -146, 55, -138, 77, -127, 102, -108, 123, -86, 132, -72, 138, -57, 146, -22, 147, -6, 145, 12, 139, 42, 133, 61, 124, 78, 114, 90, 99, 105, 84, 116, 68, 124, 49, 128, 25, 132, -17, 133, -36, 131, -66, 125, -78, 120, -101, 105, -126, 80, -136, 60, -141, 45, -145, 29, -147, 9, -147, -10, -145, -25, -136, -57, -122, -82, -96, -111, -84, -120, -53, -138] },
  { id: 'wembley_towers', name: 'The Twin Towers', city: 'london', at: [51.556, -0.2796], height: 38, from: 1923, to: 2002, source: 'https://en.wikipedia.org/wiki/Wembley_Stadium_(1923)' },
  { id: 'big_ben', name: 'Elizabeth Tower', city: 'london', at: [51.5007, -0.1246], height: 96, from: 1859, source: 'https://en.wikipedia.org/wiki/Big_Ben' },
  { id: 'london_eye', name: 'London Eye', city: 'london', at: [51.5033, -0.1196], height: 135, from: 2000, source: 'https://en.wikipedia.org/wiki/London_Eye' },
  { id: 'tower_bridge', name: 'Tower Bridge', city: 'london', at: [51.5055, -0.0754], height: 65, from: 1894, source: 'https://en.wikipedia.org/wiki/Tower_Bridge' },
  { id: 'st_pauls', name: "St Paul's Cathedral", city: 'london', at: [51.5138, -0.0984], height: 111, from: 1720, source: 'https://en.wikipedia.org/wiki/St_Paul%27s_Cathedral' },
  { id: 'the_shard', name: 'The Shard', city: 'london', at: [51.5045, -0.0865], height: 310, from: 2012, source: 'https://en.wikipedia.org/wiki/The_Shard' },
  { id: 'gherkin', name: '30 St Mary Axe', city: 'london', at: [51.5145, -0.0803], height: 180, from: 2004, source: 'https://en.wikipedia.org/wiki/30_St_Mary_Axe' },
  { id: 'bt_tower', name: 'BT Tower', city: 'london', at: [51.5215, -0.1389], height: 189, from: 1965, source: 'https://en.wikipedia.org/wiki/BT_Tower' },
  { id: 'battersea_power', name: 'Battersea Power Station', city: 'london', at: [51.4817, -0.1441], height: 103, from: 1955, source: 'https://en.wikipedia.org/wiki/Battersea_Power_Station' },
  { id: 'canary_wharf', name: 'One Canada Square', city: 'london', at: [51.5049, -0.0195], height: 235, from: 1991, source: 'https://en.wikipedia.org/wiki/One_Canada_Square' },
];
export const landmarksIn = (city: City, year: number): Landmark[] => LANDMARKS.filter((l) => l.city === city && year >= l.from && year <= (l.to ?? Infinity));
