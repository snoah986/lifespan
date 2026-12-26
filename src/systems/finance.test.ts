import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { add, multiply } from '../engine/money';
import { contribute, homePrice, homePurchase, monthlyPayment, mortgageRateFor, mortgageWeeklyPayment } from './finance';
import { planWithSavings, sellHomeNow, takeMortgage, takeMortgageWithSavings } from './housing';

const content = loadContentDir('content');

describe('household balance sheet', () => {
  it('buys a home with a deposit, records mortgage equity, and allows investments', () => {
    const game = Game.start(createLifeState('finance-buy', { year: 1980 }, content), content);
    const price = homePrice(game.sim);
    game.state.player.birthDay = game.state.day - Math.round(30 * 365.25);
    game.state.player.money = price;
    // The deposit alone leaves a loan no income here would carry, so savings cover what the lender will not.
    game.state.player.job = { careerId: 'office_clerk', level: 1, startDay: game.state.day, levelSince: game.state.day, performance: 0.5, mastery: 0, intensity: 'standard', monthsPoor: 0 };
    const plan = planWithSavings(game.sim, { rateType: 'fixed' });
    expect(plan.mortgage.units).toBeGreaterThan(0n);
    expect(takeMortgageWithSavings(game.sim, 'fixed').ok).toBe(true);
    expect(game.state.player.assets!.housing.tenure).toBe('mortgaged');
    expect(game.state.player.assets!.housing.mortgageBalance.units).toBe(price.units - plan.deposit.units);
    expect(mortgageWeeklyPayment(game.state.player.assets!.housing.mortgageBalance, 600, 25).units).toBeGreaterThan(0n);
    const contribution = multiply(game.sim.economy.averageWeeklyEarnings('UK', game.state.day), 2);
    expect(contribute(game.sim, 'indexFund', contribution)).toBe(true);
    expect(game.state.player.assets!.indexFund.units).toBe(contribution.units);
    expect(sellHomeNow(game.sim).ok).toBe(true);
    expect(game.state.player.assets!.housing.tenure).toBe('renting');
    expect(game.state.player.money.units).toBeGreaterThan(0n);
  });

  it('rejects purchases and deposits the player cannot afford', () => {
    const game = Game.start(createLifeState('finance-poor', { year: 1980 }, content), content);
    expect(takeMortgage(game.sim, { rateType: 'variable' }).ok).toBe(false);
    expect(contribute(game.sim, 'savings', add(game.state.player.money, multiply(homePrice(game.sim), 1)))).toBe(false);
  });

  it('buys a home outright, with no mortgage and no monthly payment', () => {
    const game = Game.start(createLifeState('finance-cash-home', { year: 1980 }, content), content);
    const deal = homePurchase(game.sim, 'cash');
    game.state.player.money = deal.price;
    expect(takeMortgage(game.sim, { depositCash: deal.price }).ok).toBe(true);
    expect(game.state.player.assets!.housing.tenure).toBe('owned');
    expect(game.state.player.assets!.housing.mortgageBalance.units).toBe(0n);
    expect(deal.monthly.units).toBe(0n);
    expect(game.state.player.money.units).toBe(0n);
  });

  it('quotes the same monthly payment the loan will really charge, at the rate of the day', () => {
    const game = Game.start(createLifeState('finance-monthly', { year: 1980 }, content), content);
    game.state.player.money = homePrice(game.sim);
    const deal = homePurchase(game.sim, 'fixed');
    expect(deal.monthly.units).toBe(monthlyPayment(deal.mortgage, mortgageRateFor(game.sim, 'fixed'), 300).units);
  });
});
