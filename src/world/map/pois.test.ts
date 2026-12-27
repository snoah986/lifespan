import { describe, expect, it } from 'vitest';
import { fuelStationsFor, MAP_POIS, poiById, poisFor } from './pois';

describe('fuel station map POIs', () => {
  it('uses stable unique ids, finite positions and the vehicle-system shape', () => {
    expect(new Set(MAP_POIS.map((poi) => poi.id)).size).toBe(MAP_POIS.length);
    for (const station of fuelStationsFor('london', 2026)) {
      expect(station.kind).toBe('fuel_station');
      expect(station.name).toBe(station.displayName);
      expect(station.id).toMatch(/^london:/);
      expect(Number.isFinite(station.position.x)).toBe(true);
      expect(Number.isFinite(station.position.z)).toBe(true);
    }
  });

  it('only exposes supported places in their supported years', () => {
    expect(fuelStationsFor('london', 2025)).toHaveLength(0);
    expect(fuelStationsFor('london', 2026).map((p) => p.area)).toEqual(['Wembley', 'Neasden', 'Finchley']);
    expect(poisFor('new_york', 2026)).toEqual([]);
    expect(poiById('london:neasden:north-circular-fuel')?.displayName).toBe('North Circular Fuel Stop');
  });
});
