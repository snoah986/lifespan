/** Commuter towns round a city. Its own file, because the city registry itself reads the lists in data/london.ts. */
import { LONDON_REGION_TOWNS, type LondonRegionTown } from '../data/london';
import { byCity } from './countries';
import type { City } from './historyTypes';

export const regionTownsOf = (city: City): readonly LondonRegionTown[] => byCity(city, { london: LONDON_REGION_TOWNS, new_york: [], berlin: [] });
/** The commuter town a home is in, for a life lived in that city. */
export const regionTownIn = (city: City, name: string): LondonRegionTown | undefined => regionTownsOf(city).find((town) => town.name === name);
