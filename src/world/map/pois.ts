import type { City } from '../historyTypes';
import { toMetres } from './chunk';

/** A named map stop. The scene may show it and offer navigation; simulation actions stay outside the renderer. */
export interface MapPoi {
  id: string;
  city: City;
  area: string;
  position: { x: number; z: number };
  kind: 'fuel_station';
  displayName: string;
  /** Inclusive years. Dates here describe the supported in-game appearance, not a claim the site existed throughout. */
  openFromYear?: number;
  closedAfterYear?: number;
}

const at = (lat: number, lon: number) => toMetres('london', lat, lon);

/**
 * Current forecourts on the Wembley–Finchley corridor. Coordinates are approximate postcode/address positions;
 * all names are fictional. The locations are enabled only for 2026 because older opening dates are not verified.
 */
export const MAP_POIS: readonly MapPoi[] = [
  { id: 'london:wembley:empire-way-fuel', city: 'london', area: 'Wembley', position: at(51.555696, -0.285176), kind: 'fuel_station', displayName: 'Empire Way Motors', openFromYear: 2026 },
  { id: 'london:neasden:north-circular-fuel', city: 'london', area: 'Neasden', position: at(51.5503, -0.262714), kind: 'fuel_station', displayName: 'North Circular Fuel Stop', openFromYear: 2026 },
  { id: 'london:finchley:high-road-fuel', city: 'london', area: 'Finchley', position: at(51.601936, -0.174353), kind: 'fuel_station', displayName: 'High Road Forecourt', openFromYear: 2026 },
];

export const poisFor = (city: City, year: number): MapPoi[] => MAP_POIS.filter((poi) => poi.city === city && (poi.openFromYear === undefined || year >= poi.openFromYear) && (poi.closedAfterYear === undefined || year <= poi.closedAfterYear)).map((poi) => ({ ...poi, position: { ...poi.position } }));
export const poiById = (id: string): MapPoi | undefined => MAP_POIS.find((poi) => poi.id === id);

/** Candidate markers for a map viewport or nearby-place prompt. The caller still checks that a player reached it. */
export const poisNear = (city: City, year: number, position: { x: number; z: number }, radius: number): MapPoi[] => poisFor(city, year)
  .filter((poi) => Math.hypot(poi.position.x - position.x, poi.position.z - position.z) <= radius)
  .sort((a, b) => Math.hypot(a.position.x - position.x, a.position.z - position.z) - Math.hypot(b.position.x - position.x, b.position.z - position.z) || a.id.localeCompare(b.id));

/** The station shape expected by the vehicle system. No fuel, cash, or simulation state is kept in map data. */
export interface FuelStationPoi extends MapPoi { kind: 'fuel_station'; name: string }
export const fuelStationsFor = (city: City, year: number): FuelStationPoi[] => poisFor(city, year).filter((poi): poi is FuelStationPoi => poi.kind === 'fuel_station').map((poi) => ({ ...poi, name: poi.displayName }));
