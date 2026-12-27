/**
 * The things you steer by. Drawn beyond the haze from kilometres away, in the years they stood. Heights are published
 * figures; positions are the building's own, approximately.
 */
import type { City } from '../historyTypes';

export interface Landmark { id: 'wembley_arch' | 'wembley_towers' | 'tower_bridge' | 'battersea_power_station' | 'bt_tower' | 'canary_wharf' | 'westway' | 'alexandra_palace' | 'crystal_palace_mast' | 'ealing_studios' | 'hammersmith_bridge' | 'kew_pagoda' | 'croydon_airport_house' | 'eltham_palace' | 'chiswick_house' | 'horniman_museum' | 'dulwich_gallery' | 'tooting_bec_lido'; name: string; city: City; at: readonly [number, number]; height: number; from: number; to?: number; source: string }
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
  // The studio buildings began here in 1902; their heights are visual estimates, not survey figures.
  { id: 'ealing_studios', name: 'Ealing film studios', city: 'london', at: [51.5107, -0.3013], height: 16, from: 1902, source: 'https://ealingstudios.com/about-ealing/history-3/' },
  // Historic England dates the present suspension bridge to its opening in 1887; height is a visual estimate.
  { id: 'hammersmith_bridge', name: 'Hammersmith Bridge', city: 'london', at: [51.4880, -0.2299], height: 27, from: 1887, source: 'https://historicengland.org.uk/listing/the-list/list-entry/1079819?section=official-list-entry' },
  // Kew gives the Pagoda's completion year and approximate height; displayed height follows that published figure.
  { id: 'kew_pagoda', name: 'The Great Pagoda at Kew', city: 'london', at: [51.4742, -0.2948], height: 50, from: 1762, source: 'https://www.kew.org/kew-gardens/visit-kew-gardens/trails/art-architecture-trail' },
  // Airport House opened as the integrated terminal and control tower in 1928 and remains standing.
  { id: 'croydon_airport_house', name: 'Croydon Airport House', city: 'london', at: [51.3576, -0.1157], height: 31, from: 1928, source: 'https://historicengland.org.uk/listing/the-list/list-entry/1188970?section=official-listing' },
  // The Courtaulds' modern house was completed in 1936 beside the medieval great hall.
  { id: 'eltham_palace', name: 'Eltham Palace', city: 'london', at: [51.4485, 0.0523], height: 25, from: 1936, source: 'https://www.english-heritage.org.uk/visit/places/eltham-palace-and-gardens/history-and-stories/building-of-eltham/' },
  // Approximate coordinates; English Heritage dates Burlington's villa to 1726–29.
  { id: 'chiswick_house', name: 'Chiswick House', city: 'london', at: [51.4817, -0.2675], height: 20, from: 1729, source: 'https://www.english-heritage.org.uk/visit/places/chiswick-house/history/' },
  // The museum's purpose-built Forest Hill building opened in 1901.
  { id: 'horniman_museum', name: 'Horniman Museum', city: 'london', at: [51.4419, -0.0627], height: 27, from: 1901, source: 'https://www.horniman.ac.uk/our-history/' },
  // Soane's gallery opened to the public in 1817; coordinates are approximate.
  { id: 'dulwich_gallery', name: 'Dulwich Picture Gallery', city: 'london', at: [51.4456, -0.0803], height: 12, from: 1817, source: 'https://www.dulwichpicturegallery.org.uk/explore/news-stories/our-architecture/' },
  // The public bathing lake opened in 1906; the model shows the pool and changing huts rather than later pump buildings.
  { id: 'tooting_bec_lido', name: 'Tooting Bec Lido', city: 'london', at: [51.4328, -0.1471], height: 5, from: 1906, source: 'https://www.wandsworth.gov.uk/media/7925/lido_pump_house_historic_building_record_level_3_record_with_measured_drawings.pdf' },
];
export const landmarksIn = (city: City, year: number): Landmark[] => LANDMARKS.filter((l) => l.city === city && year >= l.from && year <= (l.to ?? Infinity));
