/**
 * The garage: three cars, bought outright or on a five-year loan. Prices are quoted in weeks of local pay, and the
 * running cost (insurance, tax, servicing) is charged weekly alongside the loan payment.
 */
import { licenceReason } from './ordinary/driving';
import { creditStop } from './ordinary/money';
import { ageRuleReason, minimumAge } from '../engine/ageRules';
import { log } from '../engine/events';
import { formatMoney, multiply, sub, zero, type Money } from '../engine/money';
import { newId, playerAge, type Sim } from '../engine/sim';
import type { OwnedVehicle } from '../engine/state';
import { mortgageWeeklyPayment } from './finance';

export const VEHICLE_KINDS = {
  runabout: { label: 'Used runabout', hint: 'Cheap to buy, cheap to insure. The rust is part of the deal.', priceWeeks: 8, upkeepWeeks: 0.015 },
  family: { label: 'Family car', hint: 'Room for everyone and a boot that actually closes.', priceWeeks: 22, upkeepWeeks: 0.025 },
  sports: { label: 'Sports car', hint: 'Fast, loud and expensive to keep on the road.', priceWeeks: 45, upkeepWeeks: 0.05 },
} as const;

export type VehicleKind = keyof typeof VEHICLE_KINDS;

const awe = (sim: Sim): Money => sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
const cash = (sim: Sim, value: Money): string => formatMoney(value, { date: sim.state.day });

export function vehiclePrice(sim: Sim, kind: VehicleKind): Money {
  return multiply(awe(sim), VEHICLE_KINDS[kind].priceWeeks);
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
  const weeklyUpkeep = multiply(awe(sim), VEHICLE_KINDS[kind].upkeepWeeks);
  return {
    kind,
    label: VEHICLE_KINDS[kind].label,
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

export function buyVehicle(sim: Sim, kind: VehicleKind, mode: 'cash' | 'finance'): string {
  const p = sim.state.player;
  const assets = p.assets;
  if (!assets) return 'Your household accounts are not ready for a car yet.';
  const ageGate = ageRuleReason(sim, 'car');
  if (ageGate) return `Not old enough to drive yet. ${ageGate}`;
  if (mode === 'finance' && creditStop(sim)) return creditStop(sim)!;
  if (mode === 'finance' && playerAge(sim) < minimumAge(sim, 'carFinance')) {
    return `No car finance until you are ${minimumAge(sim, 'carFinance')}. Cash only for now.`;
  }
  const licence = licenceReason(sim);
  if (licence) return `Nobody will hand you the keys. ${licence}`;
  if (assets.vehicle) return `You already run the ${assets.vehicle.label.toLowerCase()}. Sell it before buying another.`;
  const quote = vehicleQuote(sim, kind, mode);
  if (p.money.units < quote.deposit.units) {
    return mode === 'cash'
      ? `${quote.label} costs ${cash(sim, quote.price)}. You do not have that in cash.`
      : `The ${cash(sim, quote.deposit)} deposit is out of reach this month.`;
  }
  p.money = sub(p.money, quote.deposit);
  assets.vehicle = {
    id: newId(sim, 'car'),
    kind,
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
  return mode === 'cash'
    ? `The ${quote.label.toLowerCase()} is yours outright. Running costs are ${cash(sim, quote.weeklyUpkeep)} a week.`
    : `The ${quote.label.toLowerCase()} is on the drive. The loan costs ${cash(sim, quote.weeklyPayment)} a week, plus ${cash(sim, quote.weeklyUpkeep)} to keep it running.`;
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
