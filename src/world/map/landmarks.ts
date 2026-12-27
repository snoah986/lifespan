/**
 * The things you steer by. Drawn beyond the haze from kilometres away, in the years they stood. Heights are published
 * figures; positions are the building's own, approximately.
 */
import type { City } from '../historyTypes';

export interface Landmark { id: 'wembley_arch' | 'wembley_towers' | 'tower_bridge' | 'battersea_power_station' | 'bt_tower' | 'canary_wharf' | 'westway' | 'alexandra_palace' | 'crystal_palace_mast'; name: string; city: City; at: readonly [number, number]; height: number; from: number; to?: number; source: string }
export const LANDMARKS: readonly Landmark[] = [
  { id: 'wembley_arch', name: 'Wembley Arch', city: 'london', at: [51.556, -0.2796], height: 133, from: 2004, source: 'https://en.wikipedia.org/wiki/Wembley_Stadium' },
  { id: 'wembley_towers', name: 'The Twin Towers', city: 'london', at: [51.556, -0.2796], height: 38, from: 1923, to: 2002, source: 'https://en.wikipedia.org/wiki/Wembley_Stadium_(1923)' },
  { id: 'tower_bridge', name: 'Tower Bridge', city: 'london', at: [51.5055, -0.0754], height: 65, from: 1894, source: 'https://www.towerbridge.org.uk/about-us' },
  { id: 'battersea_power_station', name: 'Battersea Power Station', city: 'london', at: [51.4819, -0.1445], height: 101, from: 1933, source: 'https://batterseapowerstation.co.uk/news/creation-of-long-term-asset-ownership/' },
  { id: 'bt_tower', name: 'BT Tower', city: 'london', at: [51.5215, -0.1389], height: 177, from: 1965, source: 'https://historicengland.org.uk/listing/the-list/list-entry/1350342' },
  { id: 'canary_wharf', name: 'One Canada Square', city: 'london', at: [51.5054, -0.0235], height: 235, from: 1991, source: 'https://offices.canarywharf.com/wp-content/uploads/2023/08/canary-wharf-office-one-canada-square-brochure.pdf' },
  { id: 'westway', name: 'The Westway', city: 'london', at: [51.5207, -0.205], height: 12, from: 1970, source: 'https://historicengland.org.uk/images-books/photos/item/JLP01/08/085067A' },
  { id: 'alexandra_palace', name: 'Alexandra Palace', city: 'london', at: [51.5942, -0.1303], height: 35, from: 1875, source: 'https://www.alexandrapalace.com/our-history/timeline/' },
  { id: 'crystal_palace_mast', name: 'Crystal Palace mast', city: 'london', at: [51.4241, -0.0733], height: 219, from: 1956, source: 'https://bbceng.info/Eng_Inf/eng-inf-files/EngInf4.pdf' },
];
export const landmarksIn = (city: City, year: number): Landmark[] => LANDMARKS.filter((l) => l.city === city && year >= l.from && year <= (l.to ?? Infinity));
