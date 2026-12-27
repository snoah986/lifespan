/**
 * The garage: everything in src/data/cars.ts, bought outright or on a five-year loan. Prices are quoted in weeks of local pay, and the
 * running cost (insurance, tax, servicing) is charged weekly alongside the loan payment.
 */
import { licenceReason } from './ordinary/driving';
import { creditStop } from './ordinary/money';
import { ageRuleReason, minimumAge } from '../engine/ageRules';
import { registerActionHandler, resolveAction } from '../engine/actions';
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { formatMoney, multiply, neg, sub, zero, type Money } from '../engine/money';
import { addMoney, newId, playerAge, type Sim } from '../engine/sim';
import type { OwnedVehicle } from '../engine/state';
import { CARS, carModel, isMoped, type CarClass, type CarModel } from '../data/cars';
import { byRegion } from '../world/countries';
import { mortgageWeeklyPayment } from './finance';
import { isBanned } from './ordinary/driving';

export type VehicleKind = string;
/** In the middle of a sentence: a family car, but a Bellandi Saetta. */
export const inWords = (label: string): string => (/^(Used|Family|Sports) /.test(label) ? label.toLowerCase() : label);

/** A usable petrol/gas station supplied by the active city map. */
export interface FuelStationVisit {
  id: string;
  city: Sim['state']['city'];
  district: string;
  position?: { x: number; z: number };
  name: string;
  kind: 'fuel_station';
  openFromYear?: number;
  closedAfterYear?: number;
}

export const FULL_TANK_PERMILLE = 1_000;
/** How far a full tank goes, and what one costs in weeks of local pay. Modelled on ordinary vehicles of each sort. */
const TANKS: Readonly<Record<CarClass, { km: number; weeks: number }>> = {
  everyday: { km: 540, weeks: 0.1 }, family: { km: 620, weeks: 0.13 }, luxury: { km: 560, weeks: 0.2 }, sport: { km: 430, weeks: 0.18 },
  moped: { km: 130, weeks: 0.012 }, motorbike: { km: 270, weeks: 0.035 },
};
/** A charge costs less than a tank and takes you less far. */
const tankOf = (kind: VehicleKind): { km: number; weeks: number } => {
  const model = carModel(kind); const tank = TANKS[model.class];
  return model.electric ? { km: tank.km * 0.65, weeks: tank.weeks * 0.35 } : tank;
};

/** Missing fuel on an old save means the car has not yet been made subject to fuel use. Start it full. */
export function fuelPermille(vehicle: OwnedVehicle): number {
  return Math.max(0, Math.min(FULL_TANK_PERMILLE, Math.trunc(vehicle.fuelPermille ?? FULL_TANK_PERMILLE)));
}

export function fuelRangeKm(vehicle: OwnedVehicle): number {
  return tankOf(vehicle.kind).km * fuelPermille(vehicle) / FULL_TANK_PERMILLE;
}

/** A commute needs enough to get to work and back before the car is offered as a route. */
export function driveFuelReason(sim: Sim, roundTripKm: number): string | undefined {
  const vehicle = ownedVehicle(sim);
  if (!vehicle) return 'You do not have a car.';
  if (fuelRangeKm(vehicle) + 1e-6 < roundTripKm) return 'Not enough fuel for there and back. Fill up or choose another way.';
  return undefined;
}

export function fuelTankCost(sim: Sim, kind: VehicleKind): Money {
  return multiply(awe(sim), tankOf(kind).weeks);
}

export function fuelFillCost(sim: Sim, vehicle: OwnedVehicle): Money {
  const missing = FULL_TANK_PERMILLE - fuelPermille(vehicle);
  const full = fuelTankCost(sim, vehicle.kind);
  return { currency: full.currency, units: full.units * BigInt(missing) / BigInt(FULL_TANK_PERMILLE) };
}

export interface FuelBurn {
  /** Fuel actually used. */
  usedPermille: number;
  /** Distance covered before the tank ran dry, if it ran dry. */
  coveredKm: number;
  cost: Money;
  ranDry: boolean;
}

/** Burn fuel for a journey. Money is returned so the caller can settle it with the trip's other costs. */
export function burnVehicleFuel(sim: Sim, kilometres: number): FuelBurn {
  const vehicle = ownedVehicle(sim);
  const currency = sim.state.player.money.currency;
  if (!vehicle || !Number.isFinite(kilometres) || kilometres <= 0) return { usedPermille: 0, coveredKm: 0, cost: zero(currency), ranDry: false };
  const start = fuelPermille(vehicle);
  const requested = Math.max(1, Math.ceil(kilometres / tankOf(vehicle.kind).km * FULL_TANK_PERMILLE));
  const usedPermille = Math.min(start, requested);
  const full = fuelTankCost(sim, vehicle.kind);
  const cost = { currency: full.currency, units: full.units * BigInt(usedPermille) / BigInt(FULL_TANK_PERMILLE) };
  vehicle.fuelPermille = start - usedPermille;
  return {
    usedPermille,
    coveredKm: Math.min(kilometres, tankOf(vehicle.kind).km * usedPermille / FULL_TANK_PERMILLE),
    cost,
    ranDry: usedPermille < requested,
  };
}

export function fuelStationReason(sim: Sim, station: FuelStationVisit, playerPosition?: { x: number; z: number }): string | undefined {
  if (station.kind !== 'fuel_station' || !station.id || !station.name) return 'That is not a petrol station.';
  if (station.city !== sim.state.city) return 'You need to be at the station to fill up.';
  const near = (at: { x: number; z: number }): boolean => Math.hypot(at.x - station.position!.x, at.z - station.position!.z) <= 24;
  const street = (sim.state.citylife as unknown as { realStreet?: { district: string; x: number; z: number } } | undefined)?.realStreet;
  const currentDistrict = street?.district ?? sim.state.player.neighbourhood;
  // Standing at the pump settles it, whichever district the drive ended in: both spots come from the same map.
  if (playerPosition && station.position) { if (!near(playerPosition)) return 'Drive up to the pumps before filling up.'; }
  else {
    if (station.district !== currentDistrict) return 'You need to be at the station to fill up.';
    if (station.position && !street) return 'Go outside and reach the pumps before filling up.';
    if (station.position && street && !near(street)) return 'Drive up to the pumps before filling up.';
  }
  const year = yearOfDay(sim.state.day);
  if (station.openFromYear !== undefined && year < station.openFromYear) return 'That station is not open yet.';
  if (station.closedAfterYear !== undefined && year > station.closedAfterYear) return 'That station has closed.';
  return undefined;
}

/** Why the car cannot be filled at the nearest garage (undefined = go ahead). */
export function fillUpReason(sim: Sim): string | undefined {
  const vehicle = ownedVehicle(sim);
  if (!vehicle) return 'You do not have a car.';
  if (fuelPermille(vehicle) >= FULL_TANK_PERMILLE) return carModel(vehicle.kind).electric ? 'It is fully charged.' : 'The tank is full.';
  return sim.state.player.money.units < fuelFillCost(sim, vehicle).units ? 'You cannot afford a full one.' : undefined;
}
/** The garage round the corner, for anybody not driving to a pump themselves. A car can never be stuck empty for good. */
export const fillUp = (sim: Sim): string => resolveAction(sim, { system: 'life', kind: 'fuel_nearest', actor: { type: 'player' }, origin: 'player_choice', stream: 'world', inputs: {} }).outcome?.text ?? '';
registerActionHandler('life', 'fuel_nearest', (sim) => {
  const why = fillUpReason(sim); if (why) return { ok: false, outcome: 'refused', text: why };
  const vehicle = ownedVehicle(sim)!; const cost = fuelFillCost(sim, vehicle); const electric = carModel(vehicle.kind).electric;
  addMoney(sim, { ...cost, units: -cost.units }); vehicle.fuelPermille = FULL_TANK_PERMILLE;
  return { ok: true, outcome: 'filled', text: `${electric ? 'Charged' : 'Filled'} for ${formatMoney(cost, { date: sim.state.day })}.` };
});

/** One-tap fill at the map's current fuel-station POI. The map only calls this after the player reaches its pump. */
export function refuelAtStation(sim: Sim, station: FuelStationVisit, playerPosition?: { x: number; z: number }): string {
  return resolveAction(sim, {
    system: 'life', kind: 'fuel_station_refill', actor: { type: 'player' }, origin: 'player_choice', stream: 'world',
    inputs: {
      stationId: station.id, stationCity: station.city, stationDistrict: station.district,
      stationName: station.name, stationKind: station.kind,
      ...(station.position ? { stationX: station.position.x, stationZ: station.position.z } : {}),
      ...(playerPosition ? { playerX: playerPosition.x, playerZ: playerPosition.z } : {}),
      ...(station.openFromYear === undefined ? {} : { openFromYear: station.openFromYear }),
      ...(station.closedAfterYear === undefined ? {} : { closedAfterYear: station.closedAfterYear }),
    },
  }).outcome?.text ?? 'The pump did not take the payment.';
}

registerActionHandler('life', 'fuel_station_refill', (sim, request) => {
  const i = request.inputs;
  const station: FuelStationVisit = {
    id: String(i.stationId ?? ''), city: i.stationCity as FuelStationVisit['city'],
    district: String(i.stationDistrict ?? ''), name: String(i.stationName ?? ''),
    ...(typeof i.stationX === 'number' && typeof i.stationZ === 'number' ? { position: { x: i.stationX, z: i.stationZ } } : {}),
    kind: i.stationKind === 'fuel_station' ? 'fuel_station' : ('' as FuelStationVisit['kind']),
    ...(typeof i.openFromYear === 'number' ? { openFromYear: i.openFromYear } : {}),
    ...(typeof i.closedAfterYear === 'number' ? { closedAfterYear: i.closedAfterYear } : {}),
  };
  const playerPosition = typeof i.playerX === 'number' && typeof i.playerZ === 'number' ? { x: i.playerX, z: i.playerZ } : undefined;
  if (!station.id) return { ok: false, outcome: 'station_missing', text: 'There is no pump here.' };
  const why = fuelStationReason(sim, station, playerPosition);
  if (why) return { ok: false, outcome: 'not_at_station', text: why };
  const vehicle = ownedVehicle(sim);
  if (!vehicle) return { ok: false, outcome: 'no_vehicle', text: 'There is nothing in the garage to fill.' };
  const missing = FULL_TANK_PERMILLE - fuelPermille(vehicle);
  if (missing <= 0) return { ok: false, outcome: 'already_full', text: 'The tank is already full.' };
  const cost = fuelFillCost(sim, vehicle);
  if (sim.state.player.money.units < cost.units) {
    return { ok: false, outcome: 'cannot_afford', text: `Filling the tank costs ${formatMoney(cost, { date: sim.state.day })}. You do not have enough on you.` };
  }
  addMoney(sim, neg(cost));
  vehicle.fuelPermille = FULL_TANK_PERMILLE;
  const paid = formatMoney(cost, { date: sim.state.day });
  log(sim, { kind: 'milestone', title: 'Filled the tank', text: `${station.name}: ${paid}. The tank is full.`, significance: 1, eventId: 'vehicle_refuelled' });
  return { ok: true, outcome: 'refuelled', text: `${station.name}: tank filled for ${paid}.` };
});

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
    fuelPermille: FULL_TANK_PERMILLE,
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
