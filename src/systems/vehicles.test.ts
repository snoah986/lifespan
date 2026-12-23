import { describe, expect, it } from 'vitest';
import { freshOrdinary } from './ordinary/types';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { vehicleQuote, buyVehicle, sellVehicle } from './vehicles';

const content = loadContentDir('content');

function driver(seed: string, weeks = 100) {
  const game = Game.start(createLifeState(seed, { year: 1995 }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.queue = [];
  s.ordinary = { ...freshOrdinary(s.day), driving: { lessons: 20, theory: true, fails: 1, passed: s.day, points: [] } };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), weeks);
  return { game, cash: s.player.money };
}

describe('garage', () => {
  it('buys a car outright and sells the equity back', () => {
    const { game, cash } = driver('car-cash');
    const quote = vehicleQuote(game.sim, 'family', 'cash');
    expect(quote.monthlyCost.units).toBeGreaterThan(0n);
    expect(buyVehicle(game.sim, 'family', 'cash')).toMatch(/outright/i);
    expect(game.state.player.assets?.vehicle?.kind).toBe('family');
    expect(game.state.player.money.units).toBe(cash.units - quote.price.units);
    expect(sellVehicle(game.sim)).toMatch(/comes back/i);
    expect(game.state.player.assets?.vehicle).toBeUndefined();
  });

  it('finances a car with a deposit and a weekly payment', () => {
    const { game, cash } = driver('car-finance');
    const quote = vehicleQuote(game.sim, 'runabout', 'finance');
    expect(quote.loan.units).toBeGreaterThan(0n);
    expect(quote.weeklyPayment.units).toBeGreaterThan(0n);
    expect(quote.monthlyCost.units).toBe(multiply({ currency: quote.price.currency, units: quote.weeklyPayment.units + quote.weeklyUpkeep.units }, 52 / 12).units);
    expect(buyVehicle(game.sim, 'runabout', 'finance')).toMatch(/loan/i);
    expect(game.state.player.money.units).toBe(cash.units - quote.deposit.units);
    expect(game.state.player.assets?.vehicle?.loanBalance.units).toBe(quote.loan.units);
  });
});
