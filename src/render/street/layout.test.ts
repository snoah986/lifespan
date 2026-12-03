import { describe, expect, it } from 'vitest';
import { buildStreet, parkedCars, type StreetParams } from './layout';
import { eraPalette } from './palette';

const base: StreetParams = { seed: 'test', neighbourhood: 'Bermondsey', socialClass: 'working', year: 1960, season: 'summer', wealth: 'getting_by' };
const at = (over: Partial<StreetParams>) => buildStreet({ ...base, ...over });

describe('street layout', () => {
  it('is deterministic', () => {
    expect(JSON.stringify(at({}))).toBe(JSON.stringify(at({})));
  });

  it('keeps each house (name, brick hue, bomb site) across seasons in a year', () => {
    const a = at({ season: 'summer' });
    const b = at({ season: 'winter' });
    expect(a.streetName).toBe(b.streetName);
    expect(a.houses.map((h) => h.bombSite)).toEqual(b.houses.map((h) => h.bombSite));
    expect(a.houses.map((h) => h.brick)).toEqual(b.houses.map((h) => h.brick));
  });

  it('dates its details correctly', () => {
    for (let year = 1945; year <= 2040; year++) {
      const s = at({ year, seed: `y${year}` });
      for (const h of s.houses) {
        if (year < 1990) expect(h.dish).toBe(false);
        if (year < 1953) expect(h.aerial).toBe(false);
        if (year >= 1963) expect(h.bombSite).toBe(false);
        if (year < 1995) expect(h.bins).toBe(0);
        if (year < 1980) expect(h.upvc).toBe(false);
      }
      if (year >= 2008) expect(s.phoneBox).toBeUndefined();
      if (year < 2012) expect(s.skyline.some((k) => k.kind === 'shard')).toBe(false);
    }
    expect(eraPalette(1950).lamp).toBe('gas');
    expect(eraPalette(2015).lamp).toBe('led');
  });

  it('fills up with cars over the decades', () => {
    expect(parkedCars(1950)).toBeLessThan(parkedCars(1970));
    expect(parkedCars(1970)).toBeLessThan(parkedCars(2000));
    expect(at({ year: 1950 }).cars).toHaveLength(parkedCars(1950));
  });

  it("shows the player's money in the state of their house", () => {
    const poor = at({ wealth: 'struggling' }).houses.find((h) => h.isPlayer)!;
    const rich = at({ wealth: 'well_off' }).houses.find((h) => h.isPlayer)!;
    expect(poor.condition).toBeLessThan(rich.condition);
    expect(poor.bombSite).toBe(false);
  });

  it('gentrifies the right neighbourhoods', () => {
    const painted = (hood: string) => at({ neighbourhood: hood, year: 2020, seed: 'g' }).houses.filter((h) => h.paint !== undefined).length;
    expect(painted('Hackney')).toBeGreaterThan(painted('Tottenham'));
  });

  it('only fogs with smog in the coal era', () => {
    const fogs = (year: number) => Array.from({ length: 200 }, (_, i) => at({ year, season: 'winter', seed: `f${i}` }).weather).filter((w) => w === 'fog').length;
    expect(fogs(1952)).toBeGreaterThan(fogs(1990));
  });
});
