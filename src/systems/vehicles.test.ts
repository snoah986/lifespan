import { describe, expect, it } from 'vitest';
import { freshOrdinary } from './ordinary/types';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { buyBlocker, forSale, partExchange, vehicleQuote, buyVehicle, sellVehicle, burnVehicleFuel, fuelFillCost, fuelPermille, fuelRangeKm, refuelAtStation } from './vehicles';
import { finishTestDrive } from './city/testDrive';
import { fresh as freshCityLife } from './city/state';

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

  it('gives every vehicle in the shop a tank that empties and a price to fill it', () => {
    const { game } = driver('all-fuel', 20_000);
    for (const model of forSale(game.sim)) {
      buyVehicle(game.sim, model.id, 'cash');
      const car = game.state.player.assets!.vehicle!;
      expect(car.kind, model.id).toBe(model.id);
      expect(fuelRangeKm(car), model.id).toBeGreaterThan(50);
      burnVehicleFuel(game.sim, 20);
      expect(fuelPermille(car), model.id).toBeLessThan(1_000);
      expect(fuelFillCost(game.sim, car).units, model.id).toBeGreaterThan(0n);
    }
  });

  it('requires the saved street position to be at a positioned pump', () => {
    const { game } = driver('fuel-location');
    buyVehicle(game.sim, 'family', 'cash');
    const car = game.state.player.assets!.vehicle!;
    burnVehicleFuel(game.sim, 62);
    const station = { id: 'london:Wembley:test-fuel', city: 'london' as const, district: game.state.player.neighbourhood, name: 'Test Fuel Stop', kind: 'fuel_station' as const, position: { x: 18, z: -4 }, openFromYear: 1990 };
    expect(refuelAtStation(game.sim, station)).toMatch(/go outside/i);
    const street = Object.assign(game.state.citylife ??= freshCityLife(), { realStreet: { district: station.district, x: 45, z: -4 } });
    expect(refuelAtStation(game.sim, station)).toMatch(/drive up to the pumps/i);
    street.realStreet = { district: station.district, ...station.position };
    expect(refuelAtStation(game.sim, station)).toMatch(/tank filled/i);
    expect(car.fuelPermille).toBe(1_000);
  });

  it('goes by where the pump is, not which district you set out from, when the street says where you are', () => {
    const { game } = driver('fuel-far');
    buyVehicle(game.sim, 'family', 'cash'); const car = game.state.player.assets!.vehicle!; burnVehicleFuel(game.sim, 62);
    const station = { id: 'london:finchley:x', city: 'london' as const, district: 'Finchley', name: 'Far Fuel', kind: 'fuel_station' as const, position: { x: 7000, z: -4200 } };
    expect(refuelAtStation(game.sim, station, { x: 7030, z: -4200 })).toMatch(/drive up to the pumps/i); expect(car.fuelPermille).toBe(900);
    expect(refuelAtStation(game.sim, station, { x: 7006, z: -4204 })).toMatch(/tank filled/i); expect(car.fuelPermille).toBe(1_000);
  });
});
