import { describe, expect, it } from 'vitest';
import { LONDON_REGION_TOWNS, londonRegionTown } from '../data/london';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { dwellingPrice, listings, typicalDwelling } from './homeMarket';
import { weeklyCosts } from './finance';
import { weekView } from './week';

const content = loadContentDir('content');

function workingLondonLife(): Game {
  const game = Game.start(createLifeState('outer-london-test', { year: 2020, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - 30 * 365;
  game.state.player.education = { ...game.state.player.education, stage: 'finished' };
  game.state.player.job = { careerId: 'office_clerk', level: 0, startDay: game.state.day, levelSince: game.state.day, performance: 0.6, mastery: 0, intensity: 'standard', monthsPoor: 0 };
  game.state.player.neighbourhood = 'Watford';
  return game;
}

describe('London region towns', () => {
  it('offers the four nearby areas with cheaper housing, house listings, and plain travel notes', () => {
    expect(LONDON_REGION_TOWNS.map((town) => town.name)).toEqual(['Dartford', 'Basildon', 'Watford', 'Luton']);
    for (const town of LONDON_REGION_TOWNS) {
      expect(town.housingDiscountBp).toBeGreaterThan(0);
      expect(town.centralMinutes).toBeGreaterThan(20);
      expect(town.weeklyFareShareBp).toBeGreaterThan(0);
      expect(londonRegionTown(town.name)?.county).toBe(town.county);
    }
    const game = workingLondonLife();
    game.state.player.neighbourhood = 'Ealing';
    const outer = listings(game.sim).filter((listing) => londonRegionTown(listing.dwelling.area));
    expect(outer).toHaveLength(8);
    expect(outer.every((listing) => listing.dwelling.kind === 'house')).toBe(true);
    expect(outer.filter((listing) => listing.tenure === 'sale')).toHaveLength(4);
    expect(outer.filter((listing) => listing.tenure === 'rent')).toHaveLength(4);
    expect(dwellingPrice(game.sim, typicalDwelling('house', 'Watford', 'london')).units)
      .toBeLessThan(dwellingPrice(game.sim, typicalDwelling('house', 'Ealing', 'london')).units);
  });

  it('counts a commuter-town train ride with the job in the working week', () => {
    const game = workingLondonLife();
    const job = weekView(game.sim).items.find((item) => item.kind === 'job');
    expect(job).toMatchObject({ label: 'Junior clerk · train from Watford', hours: 46 });
  });

  it('does not charge a London rail fare for work in the town where the character lives', () => {
    const game = workingLondonLife();
    const townJobCost = weeklyCosts(game.sim);
    game.state.player.job!.workplace = 'Watford';
    expect(weeklyCosts(game.sim).units).toBeLessThan(townJobCost.units);
  });
});
