import { describe, expect, it } from 'vitest';
import { freshOrdinary } from './ordinary/types';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { vehicleQuote, buyVehicle, sellVehicle, burnVehicleFuel, fuelFillCost, fuelPermille, refuelAtStation } from './vehicles';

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

  it('gives new cars a full tank, burns fuel for a drive and fills it at a reached station', () => {
    const { game } = driver('car-fuel');
    buyVehicle(game.sim, 'runabout', 'cash');
    const car = game.state.player.assets!.vehicle!;
    expect(fuelPermille(car)).toBe(1_000);
    const burn = burnVehicleFuel(game.sim, 108);
    expect(burn.usedPermille).toBe(200);
    expect(burn.cost.units).toBeGreaterThan(0n);
    expect(car.fuelPermille).toBe(800);
    const station = { id: `${game.state.city}:${game.state.player.neighbourhood}:fuel`, city: game.state.city, district: game.state.player.neighbourhood, name: 'Test Fuel Stop', kind: 'fuel_station' as const, openFromYear: 1990 };
    const before = game.state.player.money.units;
    expect(fuelFillCost(game.sim, car).units).toBeGreaterThan(0n);
    expect(refuelAtStation(game.sim, station)).toMatch(/tank filled/i);
    expect(car.fuelPermille).toBe(1_000);
    expect(game.state.player.money.units).toBeLessThan(before);
  });

  it('treats an old missing tank field as full and refuses to fill from another district', () => {
    const { game } = driver('old-car-fuel');
    buyVehicle(game.sim, 'family', 'cash');
    const car = game.state.player.assets!.vehicle!;
    delete car.fuelPermille;
    expect(fuelPermille(car)).toBe(1_000);
    const burn = burnVehicleFuel(game.sim, 62);
    expect(burn.usedPermille).toBe(100);
    const station = { id: `${game.state.city}:far-away:fuel`, city: game.state.city, district: 'far-away', name: 'Too Far Fuel', kind: 'fuel_station' as const };
    const before = game.state.player.money.units;
    expect(refuelAtStation(game.sim, station)).toMatch(/need to be at the station/i);
    expect(car.fuelPermille).toBe(900);
    expect(game.state.player.money.units).toBe(before);
  });
});
