import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { dayFromYmd } from '../engine/calendar';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { BUYOUT_BOARD, VENTURE_BOARD, buyoutListing, investPrivateVenture, sellPosition, tickBusinesses } from './business';

const content = loadContentDir('content');

function investor(city: 'london' | 'new_york' | 'berlin', year = 2015): Game {
  const game = Game.start(createLifeState(`stake-${city}`, { year: 1980, city }, content), content);
  game.state.day = dayFromYmd(year, 3, 1);
  game.state.queue = [];
  game.state.player.money = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 400);
  return game;
}
const book = (game: Game) => game.state.business!;

describe('buying a share of a company', () => {
  it('is worth that share of the company, now and every month after', () => {
    for (const city of ['london', 'new_york', 'berlin'] as const) for (const listing of VENTURE_BOARD) for (const year of [1965, 2015]) {
      const game = investor(city, year);
      const p = investPrivateVenture(game.sim, listing.id, 10);
      const paid = Number(p.currentValue.units);
      const company = book(game).companies.find((c) => c.id === p.companyId)!;
      expect(p.shares).toBeCloseTo(100, 0);
      for (let month = 0; month < 24; month++) {
        game.state.day += 30;
        tickBusinesses(game.sim);
        const share = Number(company.valuation.units) * 0.1;
        expect(Math.abs(Number(p.currentValue.units) - share)).toBeLessThanOrEqual(share * 0.02 + 100);
        // It may do well. It may not turn a week's wages into a fortune.
        expect(Number(p.currentValue.units)).toBeLessThan(paid * 6);
      }
    }
  });

  it('prices a bought business from what it is worth, not from its till', () => {
    const game = investor('london');
    const c = buyoutListing(game.sim, BUYOUT_BOARD[0]!.id);
    expect(Number(c.sharePrice.units)).toBe(Math.floor(Number(c.valuation.units) / 1000));
  });

  it('puts right a stake an older save had blown up', () => {
    const game = investor('london');
    const p = investPrivateVenture(game.sim, 'green_buildings', 10);
    const real = Number(p.currentValue.units);
    p.shares = 27_000_000;
    p.currentValue = multiply(p.currentValue, 280_000);
    const loaded = Game.load(game.save(), content);
    const fixed = loaded.state.business!.positions.find((x) => x.id === p.id)!;
    expect(fixed.shares).toBe(100);
    expect(Math.abs(Number(fixed.currentValue.units) - real)).toBeLessThan(real * 0.01);
  });

  it('leaves half a stake after selling half', () => {
    const game = investor('london');
    const p = investPrivateVenture(game.sim, 'green_buildings', 10);
    sellPosition(game.sim, p.id, 0.5);
    expect(p.equityPct).toBe(5);
    expect(p.shares).toBeCloseTo(50, 0);
  });
});
