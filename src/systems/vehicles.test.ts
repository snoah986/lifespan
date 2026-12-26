import { describe, expect, it } from 'vitest';
import { freshOrdinary } from './ordinary/types';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { buyBlocker, forSale, partExchange, vehicleQuote, buyVehicle, sellVehicle } from './vehicles';
import { finishTestDrive } from './city/testDrive';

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

  it('only sells what is made that year', () => {
    const { game } = driver('car-year', 2_000);
    expect(forSale(game.sim).some((c) => c.id === 'volta')).toBe(false);
    const cash = game.state.player.money.units;
    expect(buyVehicle(game.sim, 'volta', 'cash')).toMatch(/Nobody makes that/);
    expect(game.state.player.money.units).toBe(cash);
  });

  it('takes the old one in part exchange, and keeps the colour', () => {
    const { game } = driver('car-swap', 300);
    buyVehicle(game.sim, 'family', 'cash', 'green');
    expect(game.state.player.assets?.vehicle?.paint).toBe('green');
    const before = game.state.player.money.units; const back = partExchange(game.sim)!.units; const price = vehicleQuote(game.sim, 'estate', 'cash').price.units;
    expect(back).toBeGreaterThan(0n);
    buyVehicle(game.sim, 'estate', 'cash');
    expect(game.state.player.money.units).toBe(before + back - price);
  });

  it('lets a sixteen-year-old have a moped but not a car', () => {
    const { game } = driver('moped');
    game.state.player.birthDay = game.state.day - Math.round(16.5 * 365.25);
    game.state.ordinary!.driving = undefined;
    expect(buyBlocker(game.sim, 'moped', 'cash')).toBeUndefined();
    expect(buyBlocker(game.sim, 'pip', 'cash')).toBeDefined();
  });

  it('charges for paint left on a lamp post during a test drive, and nothing for a clean one', () => {
    const { game, cash } = driver('try');
    finishTestDrive(game.sim, 'sports', 0);
    expect(game.state.player.money.units).toBe(cash.units);
    finishTestDrive(game.sim, 'sports', 2);
    expect(game.state.player.money.units).toBeLessThan(cash.units);
  });
});
