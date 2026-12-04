import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { add, multiply } from '../engine/money';
import { buyHome, contribute, homePrice, mortgageWeeklyPayment, sellHome } from './finance';

const content = loadContentDir('content');

describe('household balance sheet', () => {
  it('buys a home with a deposit, records mortgage equity, and allows investments', () => {
    const game = Game.start(createLifeState('finance-buy', { year: 1980 }, content), content);
    const price = homePrice(game.sim);
    game.state.player.money = price;
    expect(buyHome(game.sim, 'fixed')).toBe(true);
    expect(game.state.player.assets!.housing.tenure).toBe('mortgaged');
    expect(game.state.player.assets!.housing.mortgageBalance.units).toBeGreaterThanOrEqual(price.units * 9n / 10n);
    expect(game.state.player.assets!.housing.mortgageBalance.units).toBeLessThanOrEqual(price.units * 9n / 10n + 1n);
    expect(mortgageWeeklyPayment(game.state.player.assets!.housing.mortgageBalance, 600, 25).units).toBeGreaterThan(0n);
    const contribution = multiply(game.sim.economy.averageWeeklyEarnings('UK', game.state.day), 2);
    expect(contribute(game.sim, 'indexFund', contribution)).toBe(true);
    expect(game.state.player.assets!.indexFund.units).toBe(contribution.units);
    expect(sellHome(game.sim)).toBe(true);
    expect(game.state.player.assets!.housing.tenure).toBe('renting');
    expect(game.state.player.money.units).toBeGreaterThan(0n);
  });

  it('rejects purchases and deposits the player cannot afford', () => {
    const game = Game.start(createLifeState('finance-poor', { year: 1980 }, content), content);
    expect(buyHome(game.sim, 'variable')).toBe(false);
    expect(contribute(game.sim, 'savings', add(game.state.player.money, multiply(homePrice(game.sim), 1)))).toBe(false);
  });
});
