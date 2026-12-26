/**
 * The garage: everything in src/data/cars.ts, bought outright or on a five-year loan. Prices are quoted in weeks of local pay, and the
 * running cost (insurance, tax, servicing) is charged weekly alongside the loan payment.
 */
import { licenceReason } from './ordinary/driving';
import { creditStop } from './ordinary/money';
import { ageRuleReason, minimumAge } from '../engine/ageRules';
import { log } from '../engine/events';
import { formatMoney, multiply, sub, zero, type Money } from '../engine/money';
import { newId, playerAge, type Sim } from '../engine/sim';
import type { OwnedVehicle } from '../engine/state';
import { CARS, carModel, isMoped, type CarModel } from '../data/cars';
import { yearOfDay } from '../engine/calendar';
import { byRegion } from '../world/countries';
import { mortgageWeeklyPayment } from './finance';
import { isBanned } from './ordinary/driving';

export type VehicleKind = string;
/** In the middle of a sentence: a family car, but a Bellandi Saetta. */
export const inWords = (label: string): string => (/^(Used|Family|Sports) /.test(label) ? label.toLowerCase() : label);

const awe = (sim: Sim): Money => sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
const cash = (sim: Sim, value: Money): string => formatMoney(value, { date: sim.state.day });

export function vehiclePrice(sim: Sim, kind: VehicleKind): Money {
  return multiply(awe(sim), carModel(kind).weeks);
}

export interface VehicleQuote {
  kind: VehicleKind;
  label: string;
  price: Money;
  deposit: Money;
  loan: Money;
  weeklyPayment: Money;
  weeklyUpkeep: Money;
  monthlyCost: Money;
}

/** The same figures the buy screen shows, before anything is signed. */
export function vehicleQuote(sim: Sim, kind: VehicleKind, mode: 'cash' | 'finance' = 'finance'): VehicleQuote {
  const price = vehiclePrice(sim, kind);
  const deposit = mode === 'cash' ? price : multiply(price, 0.1);
  const loan = sub(price, deposit);
  const weeklyPayment = mode === 'cash' ? zero(price.currency) : mortgageWeeklyPayment(loan, 700, 5);
  const weeklyUpkeep = multiply(awe(sim), carModel(kind).upkeep);
  return {
    kind,
    label: carModel(kind).name,
    price,
    deposit,
    loan,
    weeklyPayment,
    weeklyUpkeep,
    monthlyCost: multiply({ currency: price.currency, units: weeklyPayment.units + weeklyUpkeep.units }, 52 / 12),
  };
}

export function ownedVehicle(sim: Sim): OwnedVehicle | undefined {
  return sim.state.player.assets?.vehicle;
}

/** What is in the showrooms this year. */
export const forSale = (sim: Sim): CarModel[] => { const y = yearOfDay(sim.state.day); return CARS.filter((c) => y >= c.from && y <= c.to); };

/** Why this person may not take this one on the road. A moped is allowed at sixteen, without the car test (a simplification). */
export function rideReason(sim: Sim, kind: string | undefined = sim.state.player.assets?.vehicle?.kind): string | undefined {
  if (!isMoped(kind)) return licenceReason(sim);
  const from = byRegion(sim.state.region, { uk: 16, us: 16, de: 16 });
  return isBanned(sim) ? 'You are banned from driving.' : playerAge(sim) < from ? `You can ride a moped at ${from}.` : undefined;
}

/** What they give you for the one you have: its price today, less what is still owed on it. */
export function partExchange(sim: Sim): Money | undefined {
  const v = sim.state.player.assets?.vehicle;
  if (!v) return undefined;
  return sub(multiply(v.value, 0.92), v.loanBalance);
}

/** Why this one cannot be bought, or nothing. */
export function buyBlocker(sim: Sim, kind: VehicleKind, mode: 'cash' | 'finance'): string | undefined {
  const p = sim.state.player;
  if (!p.assets) return 'Your household accounts are not ready for a car yet.';
  if (!forSale(sim).some((c) => c.id === kind)) return 'Nobody makes that this year.';
  if (!isMoped(kind)) { const ageGate = ageRuleReason(sim, 'car'); if (ageGate) return `Not old enough to drive yet. ${ageGate}`; }
  if (mode === 'finance' && creditStop(sim)) return creditStop(sim)!;
  if (mode === 'finance' && playerAge(sim) < minimumAge(sim, 'carFinance')) return `No car finance until you are ${minimumAge(sim, 'carFinance')}. Cash only for now.`;
  const why = rideReason(sim, kind);
  if (why) return `Nobody will hand you the keys. ${why}`;
  const quote = vehicleQuote(sim, kind, mode);
  const inHand = p.money.units + (partExchange(sim)?.units ?? 0n);
  if (inHand < quote.deposit.units) {
    return mode === 'cash' ? `${quote.label} costs ${cash(sim, quote.price)}. You do not have that in cash.` : `The ${cash(sim, quote.deposit)} deposit is out of reach this month.`;
  }
  return undefined;
}

export function buyVehicle(sim: Sim, kind: VehicleKind, mode: 'cash' | 'finance', paint?: string): string {
  const stop = buyBlocker(sim, kind, mode);
  if (stop) return stop;
  const p = sim.state.player;
  const assets = p.assets!;
  const quote = vehicleQuote(sim, kind, mode);
  const old = assets.vehicle;
  const back = partExchange(sim);
  if (back) p.money = { currency: p.money.currency, units: p.money.units + back.units };
  p.money = sub(p.money, quote.deposit);
  assets.vehicle = {
    id: newId(sim, 'car'),
    kind,
    ...(paint ? { paint } : {}),
    label: quote.label,
    value: quote.price,
    loanBalance: quote.loan,
    weeklyPayment: quote.weeklyPayment,
    weeklyUpkeep: quote.weeklyUpkeep,
    bought: sim.state.day,
  };
  log(sim, {
    kind: 'milestone',
    title: `Bought: ${quote.label}`,
    text: mode === 'cash'
      ? `${quote.label} paid in full. Insurance, tax and repairs are now a weekly line.`
      : `${quote.label} on a five-year loan. The deposit is gone and the payment comes out every week.`,
    significance: 2,
    eventId: 'vehicle_bought',
  });
  const swap = old ? `They take the ${inWords(old.label)} off you. ` : '';
  return swap + (mode === 'cash'
    ? `The ${inWords(quote.label)} is yours outright. Running costs are ${cash(sim, quote.weeklyUpkeep)} a week.`
    : `The ${inWords(quote.label)} is on the drive. The loan costs ${cash(sim, quote.weeklyPayment)} a week, plus ${cash(sim, quote.weeklyUpkeep)} to keep it running.`);
}

export function sellVehicle(sim: Sim): string {
  const assets = sim.state.player.assets;
  const vehicle = assets?.vehicle;
  if (!assets || !vehicle) return 'There is no car in the garage.';
  const equity = sub(vehicle.value, vehicle.loanBalance);
  if (equity.units > 0n) sim.state.player.money = { currency: equity.currency, units: sim.state.player.money.units + equity.units };
  assets.vehicle = undefined;
  log(sim, {
    kind: 'milestone',
    title: `Sold: ${vehicle.label}`,
    text: equity.units > 0n ? `The loan is settled and ${cash(sim, equity)} comes back.` : 'The loan is settled; there is nothing left over.',
    significance: 2,
    eventId: 'vehicle_sold',
  });
  return equity.units > 0n ? `Sold. ${cash(sim, equity)} comes back after the loan is settled.` : 'Sold. The loan takes the rest.';
}

/** Weekly cost shown on the household account, for the Desk and the observer. */
export function vehicleWeeklyCost(vehicle: OwnedVehicle): Money {
  return { currency: vehicle.weeklyPayment.currency, units: vehicle.weeklyPayment.units + vehicle.weeklyUpkeep.units };
}

/** Depreciation written once a year, so an old car is not worth the showroom price forever. */
export function depreciateVehicle(sim: Sim): void {
  const vehicle = sim.state.player.assets?.vehicle;
  if (!vehicle) return;
  vehicle.value = multiply(vehicle.value, 0.88);
  const principal = multiply(vehicle.loanBalance, 0.2);
  vehicle.loanBalance = sub(vehicle.loanBalance, principal);
  if (vehicle.loanBalance.units < 0n) vehicle.loanBalance = zero(vehicle.loanBalance.currency);
}
