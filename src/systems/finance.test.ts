import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { add, multiply } from '../engine/money';
import { buyHome, contribute, homePrice, homePurchase, mortgageWeeklyPayment, sellHome, tickFinance, weeklyCosts, weeklyIncome } from './finance';
import { startJob } from './career';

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

  it('buys a home outright, with no mortgage and no monthly payment', () => {
    const game = Game.start(createLifeState('finance-cash-home', { year: 1980 }, content), content);
    const deal = homePurchase(game.sim, 'cash');
    game.state.player.money = deal.price;
    expect(buyHome(game.sim, 'cash')).toBe(true);
    expect(game.state.player.assets!.housing.tenure).toBe('owned');
    expect(game.state.player.assets!.housing.mortgageBalance.units).toBe(0n);
    expect(deal.monthly.units).toBe(0n);
    expect(game.state.player.money.units).toBe(0n);
  });

  it('quotes the monthly payment as twelve weekly payments spread across the year', () => {
    const game = Game.start(createLifeState('finance-monthly', { year: 1980 }, content), content);
    game.state.player.money = homePrice(game.sim);
    const deal = homePurchase(game.sim, 'fixed');
    const weekly = mortgageWeeklyPayment(deal.mortgage, 600, 25);
    expect(deal.monthly.units).toBe(multiply(weekly, 52 / 12).units);
  });

  it('pays inherited family debt from a small share of positive income', () => {
    const game = Game.start(createLifeState('finance-family-debt', { year: 1980 }, content), content);
    game.state.player.birthDay = game.state.day - 25 * 365;
    game.state.player.education.stage = 'finished';
    startJob(game.sim, 'factory_worker', 1);
    const net = weeklyIncome(game.sim).units - weeklyCosts(game.sim).units;
    expect(net).toBeGreaterThan(0n);
    game.state.family = { reputation: 50, tags: [], debt: { currency: game.state.player.money.currency, units: net * 100n }, handovers: [] };
    const cashBefore = game.state.player.money.units;
    tickFinance(game.sim, 4);
    expect(game.state.family.debt.units).toBe(net * 100n - net * 4n / 10n);
    expect(game.state.player.money.units).toBeGreaterThan(cashBefore);
  });
});
