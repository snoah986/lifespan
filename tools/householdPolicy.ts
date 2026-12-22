/**
 * How a sensible household moves, for headless lives: rent a place of its own from about twenty, buy the best one the
 * lender allows from twenty-five, furnish it a little, and buy a home to let once there is money to spare. Used by the
 * observer and the balance runs; the game itself never calls it.
 */
import { add, multiply } from '../src/engine/money';
import { playerAge, type Sim } from '../src/engine/sim';
import { buyFurniture, furnitureBlocker, furnitureFor, furniturePrice } from '../src/systems/furniture';
import { listings } from '../src/systems/homeMarket';
import { buyToLet, buyToLive, letQuote, liveQuote, rentListing, rentQuote } from '../src/systems/homeMoves';
import { bedroomsNeeded, bedroomsOf, placeOf, roomsOf } from '../src/systems/homeState';
import { weeklyIncome } from '../src/systems/finance';

export function headlessHousehold(sim: Sim, lets = false): void {
  const s = sim.state;
  const housing = s.player.assets?.housing;
  if (!housing || s.ended) return;
  const age = playerAge(sim);
  const market = listings(sim);
  const need = bedroomsNeeded(s);
  if (age >= 25 && housing.tenure === 'renting') {
    const homes = market.filter((l) => l.tenure === 'sale' && !l.letOnly && bedroomsOf(l.dwelling) >= need).sort((a, b) => Number(b.price.units - a.price.units));
    for (const l of homes) for (const how of ['cash', 'mortgage'] as const) if (!liveQuote(sim, l, how).blockers.length && buyToLive(sim, l.id, how).ok) return;
  }
  if (age >= 20 && housing.tenure === 'renting' && !housing.tenancy) {
    const homes = market.filter((l) => l.tenure === 'rent' && bedroomsOf(l.dwelling) >= need).sort((a, b) => Number(a.rentWeekly.units - b.rentWeekly.units));
    const fits = homes.filter((l) => { const q = rentQuote(sim, l); return !q.blockers.length && q.left.units > 0n && l.rentWeekly.units * 3n < weeklyIncome(sim).units; });
    const pick = fits.at(-1);
    if (pick) rentListing(sim, pick.id);
  }
  const awe = sim.economy.averageWeeklyEarnings(s.country, s.day);
  // One thing for the house a year, when there is a month's money behind it.
  if (age >= 20 && s.player.money.units > multiply(weeklyIncome(sim), 6).units) {
    outer: for (const room of roomsOf(placeOf(s), s)) for (const m of furnitureFor(sim, room)) {
      if (furniturePrice(sim, m).units * 6n < s.player.money.units && !furnitureBlocker(sim, room, m)) { buyFurniture(sim, room.id, m.id); break outer; }
    }
  }
  if (lets && age >= 30 && housing.tenure !== 'renting' && (s.property?.owned.length ?? 0) < 3) {
    for (const l of market.filter((x) => x.tenure === 'sale')) for (const how of ['btl', 'cash'] as const) {
      const q = letQuote(sim, l, how);
      if (!q.blockers.length && add(add(q.deposit, q.fees), multiply(awe, 26)).units < s.player.money.units && buyToLet(sim, l.id, how).ok) return;
    }
  }
}
