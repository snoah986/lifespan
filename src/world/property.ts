/**
 * Property portfolio: buy-to-let flats, houses, HMOs and a shop with a flat above. Each row is a real balance sheet —
 * rent, mortgage, running costs and net weekly cashflow — priced in weeks of average earnings so it works in any era.
 *
 * Live interest rates come from the economy series; recent headlines can move the rent or the mortgage stress. A
 * property manager is one switch: it takes a fee, handles voids and maintenance, and keeps ten houses fast to run.
 */
import { ymdFromDay } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { add, multiply, money, neg, sub, zero, type Money } from '../engine/money';
import { newId, type Sim } from '../engine/sim';
import type { Card, OwnedProperty } from '../engine/state';
import { mortgageWeeklyPayment, weeklyIncome } from '../systems/finance';
import { policyRateBp } from './cycles';

export const PROPERTY_KINDS = {
  flat: { label: 'One-bed flat', hint: 'Small, easy to let, slow to grow.', priceWeeks: 60, houseShare: 0.55, annualYield: 0.05, costShare: 0.2 },
  house: { label: 'Three-bed house', hint: 'The family let. Steady rent, steady repairs.', priceWeeks: 110, houseShare: 1, annualYield: 0.05, costShare: 0.2 },
  hmo: { label: 'Three-flat HMO', hint: 'More rooms, more rent, more headaches.', priceWeeks: 200, houseShare: 1.5, annualYield: 0.06, costShare: 0.28 },
  commercial: { label: 'Shop with a flat above', hint: 'A business tenant and a lease. Good years and empty ones.', priceWeeks: 160, houseShare: 1.25, annualYield: 0.06, costShare: 0.25 },
} as const;

export type PropertyKind = keyof typeof PROPERTY_KINDS;

const MANAGER_FEE = 0.08;
const DEPOSIT_PCT = 0.25;

const awe = (sim: Sim): Money => sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);

/** Prices are quoted in weeks of local earnings, then held in the same currency as the player's purse. */
const inPurse = (sim: Sim, value: Money): Money =>
  value.currency === sim.state.player.money.currency ? value : sim.economy.convert(value, sim.state.player.money.currency, sim.state.day);

export function propertyLedger(sim: Sim): NonNullable<Sim['state']['property']> {
  return (sim.state.property ??= { owned: [], manager: false });
}

function monthOrdinal(day: number): number {
  const { year, month } = ymdFromDay(day);
  return year * 12 + month - 1;
}

/** Investment-mortgage rate: the bank rate plus a landlord spread, or the fixed deal taken at purchase. */
export function mortgageRateBp(sim: Sim, property?: OwnedProperty): number {
  if (property?.rateType === 'fixed') return property.fixedRateBp ?? 600;
  const bank = policyRateBp(sim);
  return bank + 100;
}

/** News that moves the numbers this month, taken from the world headlines. */
export function propertyNews(sim: Sim): { label: string; rentBp: number; rateBp: number } {
  const headlines = (sim.state.headlines ?? []).slice(-14).reverse();
  const hit = headlines.find((headline) => /rate|interest|rent|housing|mortgage|property|landlord/i.test(`${headline.title} ${headline.text}`));
  if (!hit) return { label: 'Quiet market: no property news this month.', rentBp: 0, rateBp: 0 };
  const text = `${hit.title} ${hit.text}`;
  if (/rate|interest|mortgage|borrowing/i.test(text)) return { label: hit.title, rentBp: 0, rateBp: 75 };
  return { label: hit.title, rentBp: 100, rateBp: 0 };
}

export interface PropertyRow {
  property: OwnedProperty;
  rent: Money;
  mortgage: Money;
  costs: Money;
  managerFee: Money;
  net: Money;
  value: Money;
  equity: Money;
  rateBp: number;
}

export interface PropertyPortfolioView {
  rows: PropertyRow[];
  totals: { rent: Money; mortgage: Money; costs: Money; net: Money; value: Money; equity: Money };
  bankRateBp: number;
  news: ReturnType<typeof propertyNews>;
  manager: boolean;
}

/** One property's weekly balance sheet. Manager fee is a cost; without a manager, voids are handled in the monthly tick. */
export function propertyCashflow(sim: Sim, property: OwnedProperty): PropertyRow {
  const ledger = propertyLedger(sim);
  const news = propertyNews(sim);
  const rent = multiply(property.rentWeekly, 1 + news.rentBp / 10_000);
  const rateBp = mortgageRateBp(sim, property) + news.rateBp;
  const mortgage = property.mortgage.units > 0n ? mortgageWeeklyPayment(property.mortgage, rateBp, 25) : zero(property.value.currency);
  const costs = property.costsWeekly;
  const managerFee = ledger.manager ? multiply(rent, MANAGER_FEE) : zero(rent.currency);
  const net = sub(rent, add(mortgage, add(costs, managerFee)));
  const equity = sub(property.value, property.mortgage);
  return { property, rent, mortgage, costs, managerFee, net, value: property.value, equity, rateBp };
}

export function portfolioView(sim: Sim): PropertyPortfolioView {
  const ledger = propertyLedger(sim);
  const rows = ledger.owned.map((property) => propertyCashflow(sim, property));
  // The portfolio is priced in the country it sits in; older saves can hold a player purse in another currency.
  const currency = rows[0]?.rent.currency ?? sim.state.player.money.currency;
  const totals = rows.reduce(
    (sum, row) => ({
      rent: add(sum.rent, row.rent),
      mortgage: add(sum.mortgage, row.mortgage),
      costs: add(sum.costs, add(row.costs, row.managerFee)),
      net: add(sum.net, row.net),
      value: add(sum.value, row.value),
      equity: add(sum.equity, row.equity),
    }),
    { rent: zero(currency), mortgage: zero(currency), costs: zero(currency), net: zero(currency), value: zero(currency), equity: zero(currency) },
  );
  return { rows, totals, bankRateBp: policyRateBp(sim), news: propertyNews(sim), manager: ledger.manager };
}

/** Deposit needed to buy one of these (clean money, after a small discount for estate agents). */
export function depositFor(sim: Sim, kind: PropertyKind): Money {
  const price = propertyPrice(sim, kind);
  const agent = sim.state.player.job?.careerId === 'estate_agent' ? 0.02 * ((sim.state.player.job?.level ?? 0) + 1) : 0;
  const standardDeposit = multiply(price, DEPOSIT_PCT - agent);
  const availableLoan = mortgageCapacity(sim);
  const standardLoan = sub(price, standardDeposit);
  return availableLoan.units < standardLoan.units ? sub(price, availableLoan) : standardDeposit;
}

function mortgageCapacity(sim: Sim): Money {
  const currency = sim.state.player.money.currency;
  const average = inPurse(sim, awe(sim));
  const income = weeklyIncome(sim);
  const annual = multiply(income.units > average.units ? income : average, 52);
  const limit = multiply(annual, 4.5);
  const borrowed = (sim.state.property?.owned ?? []).reduce((sum, property) => add(sum, inPurse(sim, property.mortgage)), zero(currency));
  return limit.units > borrowed.units ? sub(limit, borrowed) : zero(currency);
}

export function propertyPrice(sim: Sim, kind: PropertyKind): Money {
  const definition = PROPERTY_KINDS[kind];
  const cityHome = sim.economy.averageHousePrice(sim.state.country, sim.state.day, sim.state.city);
  return inPurse(sim, cityHome ? multiply(cityHome, definition.houseShare) : multiply(awe(sim), definition.priceWeeks));
}

function rentAndCosts(sim: Sim, kind: PropertyKind, price: Money): { rent: Money; costs: Money } {
  const definition = PROPERTY_KINDS[kind];
  const rent = multiply(price, definition.annualYield / 52);
  return { rent: inPurse(sim, rent), costs: multiply(rent, definition.costShare) };
}

/** What a purchase would look like on the balance sheet before you commit (same math as an owned row). */
export function estimateProperty(sim: Sim, kind: PropertyKind, rateType: 'fixed' | 'variable' = 'variable', mode: 'mortgage' | 'cash' = 'mortgage'): PropertyRow {
  const price = propertyPrice(sim, kind);
  const definition = PROPERTY_KINDS[kind];
  const flow = rentAndCosts(sim, kind, price);
  const standardDeposit = mode === 'cash' ? price : depositFor(sim, kind);
  return propertyCashflow(sim, {
    id: 'estimate',
    kind,
    value: price,
    mortgage: mode === 'cash' ? zero(price.currency) : sub(price, standardDeposit),
    rateType,
    ...(rateType === 'fixed' ? { fixedRateBp: 600 } : {}),
    rentWeekly: flow.rent,
    costsWeekly: flow.costs,
    bought: sim.state.day,
  });
}

export function buyProperty(sim: Sim, kind: PropertyKind, rateType: 'fixed' | 'variable' = 'variable', mode: 'mortgage' | 'cash' = 'mortgage'): string {
  const p = sim.state.player;
  const price = propertyPrice(sim, kind);
  const deposit = mode === 'cash' ? price : depositFor(sim, kind);
  const month = monthOrdinal(sim.state.day);
  const ledger = propertyLedger(sim);
  if (ledger.lastPurchaseMonth === month) return 'One property deal per month. Come back next month.';
  if (p.money.units < deposit.units) return mode === 'cash' ? 'Not enough cash to buy it outright.' : 'Not enough for the deposit.';
  if (mode === 'mortgage') {
    const mortgage = sub(price, deposit);
    if (mortgage.units > mortgageCapacity(sim).units) return 'The bank will not lend that much against your income. Try a smaller place or a bigger deposit.';
  }
  const definition = PROPERTY_KINDS[kind];
  const flow = rentAndCosts(sim, kind, price);
  const property: OwnedProperty = {
    id: newId(sim, 'prop'),
    kind,
    value: price,
    mortgage: mode === 'cash' ? zero(price.currency) : sub(price, deposit),
    rateType,
    ...(rateType === 'fixed' ? { fixedRateBp: 600 } : {}),
    rentWeekly: flow.rent,
    costsWeekly: flow.costs,
    bought: sim.state.day,
  };
  ledger.owned.push(property);
  ledger.lastPurchaseMonth = month;
  sim.state.player.money = sub(p.money, deposit);
  log(sim, { kind: 'milestone', title: 'Property bought', text: `A ${definition.label.toLowerCase()} for ${definition.priceWeeks} weeks of earnings, ${mode === 'cash' ? 'paid in full' : `${Math.round(DEPOSIT_PCT * 100)}% down`}.`, significance: 3, eventId: 'property_bought' });
  return mode === 'cash'
    ? `You buy the ${definition.label.toLowerCase()} outright. The rent starts next month and every penny of it is yours after costs.`
    : `You buy the ${definition.label.toLowerCase()}. The mortgage is ${rateType === 'fixed' ? 'fixed for now' : 'variable'}, the keys are yours and the rent starts next month.`;
}

export function sellProperty(sim: Sim, id: string): string {
  const ledger = propertyLedger(sim);
  const index = ledger.owned.findIndex((property) => property.id === id);
  if (index < 0) return 'That property is not in the portfolio.';
  const property = ledger.owned[index]!;
  const equity = sub(property.value, property.mortgage);
  ledger.owned.splice(index, 1);
  sim.state.player.money = add(sim.state.player.money, equity);
  log(sim, { kind: 'milestone', title: 'Property sold', text: `Sold for the equity left in it: ${property.value.units > 0n ? 'the mortgage was settled first' : 'no mortgage'}.`, significance: 2, eventId: 'property_sold' });
  return 'The sale completes. The mortgage is settled and the equity lands in your account.';
}

/** One switch for the whole portfolio: the manager takes a cut, voids and repairs stop being your problem. */
export function setPropertyManager(sim: Sim, on: boolean): string {
  const ledger = propertyLedger(sim);
  ledger.manager = on;
  return on
    ? `A manager takes over all ${ledger.owned.length} propert${ledger.owned.length === 1 ? 'y' : 'ies'} for 8% of the rent. Voids and repairs become a line in their report, not your weekend.`
    : 'You take the portfolio back. More of the rent, and every blocked drain is yours again.';
}

/** Monthly collection, voids, maintenance and a little capital growth. Returns a card only for something worth reading. */
export function tickProperties(sim: Sim): Card[] {
  const ledger = sim.state.property;
  if (!ledger || ledger.owned.length === 0) return [];
  const month = monthOrdinal(sim.state.day);
  if (ledger.lastMonth === month) return [];
  ledger.lastMonth = month;
  const cards: Card[] = [];
  let paid: Money | undefined;
  for (const property of ledger.owned) {
    property.value = multiply(property.value, 1.002);
    const view = propertyCashflow(sim, property);
    let net = view.net;
    if (!ledger.manager && sim.rng.events.chance(0.035)) {
      // A void month: no rent, costs still due, and a Saturday lost to a plumber.
      net = neg(add(view.mortgage, view.costs));
      cards.push(
        systemCard(sim, 'property_void', {
          title: 'A tenant leaves in the night',
          body: `The ${PROPERTY_KINDS[property.kind].label.toLowerCase()} is empty this month. The mortgage does not care, and the boiler has chosen now to fail.`,
          category: 'money',
          significance: 2,
        }),
      );
    }
    paid = paid === undefined ? net : add(paid, net);
  }
  if (paid !== undefined) {
    const inPurse = paid.currency === sim.state.player.money.currency ? paid : sim.economy.convert(paid, sim.state.player.money.currency, sim.state.day);
    sim.state.player.money = add(sim.state.player.money, inPurse);
  }
  return cards;
}

export function portfolioNetWorth(sim: Sim): Money {
  const equity = portfolioView(sim).totals.equity;
  return equity.currency === sim.state.player.money.currency ? equity : sim.economy.convert(equity, sim.state.player.money.currency, sim.state.day);
}
