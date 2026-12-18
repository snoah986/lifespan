import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { LONDON_NEIGHBOURHOODS } from '../../data/london';
import { NEW_YORK_NEIGHBOURHOODS } from '../../data/locations';
import { cityMap, districtGrid } from './cityMap';

const content = loadContentDir('content');

describe('city map', () => {
  for (const city of ['london', 'new_york'] as const) {
    it(`places every ${city} neighbourhood on the map, home included`, () => {
      const game = Game.start(createLifeState(`map-${city}`, { year: 2026, city }, content), content);
      const map = cityMap(game);
      const all = Object.values(city === 'london' ? LONDON_NEIGHBOURHOODS : NEW_YORK_NEIGHBOURHOODS).flat();
      expect(map.districts.map((d) => d.name).sort()).toEqual([...all].sort());
      for (const d of map.districts) {
        expect(d.x).toBeGreaterThan(0);
        expect(d.x).toBeLessThan(1);
        expect(d.y).toBeGreaterThan(0);
        expect(d.y).toBeLessThan(1);
        for (const v of Object.values(d.values)) expect(v).toBeGreaterThanOrEqual(0);
      }
      expect(map.districts.filter((d) => d.home)).toHaveLength(1);
      const grid = districtGrid(map, 120, Math.round(120 / map.aspect));
      const owners = new Set(grid);
      for (let i = 0; i < map.districts.length; i++) expect(owners.has(i)).toBe(true);
    });
  }
});
