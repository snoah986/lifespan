import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { crewTitle, liveCrews } from '../../world/crews';
import { ensureStreets } from '../../world/streets';
import { cityMap } from './cityMap';

const content = loadContentDir('content');

describe('Turf & heat on the map', () => {
  it('names the crew that holds each district, from the simulation, and nobody where nobody does', () => {
    for (const city of ['london', 'new_york', 'berlin'] as const) {
      const g = Game.start(createLifeState(`map-${city}`, { year: 1995, city }, content), content);
      ensureStreets(g.sim);
      const map = cityMap(g);
      const cells = content.turfCells.find((p) => p.city === city)!.cells;
      let pins = 0;
      for (const d of map.districts) {
        const holders = liveCrews(g.sim).filter((c) => c.homeCellIds.some((id) => cells.find((x) => x.id === id)?.district === d.name));
        if (d.crewPin) { pins++; expect(holders.map(crewTitle)).toContain(d.crewPin); } else expect(holders).toEqual([]);
        expect(d.turf).toBe(false); // none of it is the player's
      }
      expect(pins).toBeGreaterThan(0);
    }
  });
});
