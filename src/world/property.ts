/**
 * The let portfolio's books: each home is a real balance sheet of rent, loan and running costs by the week. Prices and
 * rents come from the one housing market (systems/homeMarket.ts); tenants, repairs and loans from systems/lettings.ts.
 *
 * Live interest rates come from the economy series; recent headlines can move the rent or the mortgage stress. A manager
 * takes a fee, chooses tenants, mends what breaks and reviews the rents.
 */
import { yearOfDay } from '../engine/calendar';
import { log } from '../engine/events';
import { add, multiply, sub, zero, type Money } from '../engine/money';
import { addMoney, type Sim } from '../engine/sim';
import type { Card, OwnedProperty } from '../engine/state';
import { dealDwelling, dwellingPrice, dwellingRent, inPurse, monthOf } from '../systems/homeMarket';
import { completeLet, letQuote, LET_LOANS, type BuyQuote, type Finance } from '../systems/homeMoves';
import { ensureLet, homeOf, settleHome } from '../systems/homeState';
import type { Dwelling, DwellingKind } from '../systems/homeTypes';
import { mortgageRateFor } from '../systems/finance';
import { MANAGER_FEE, letLoanMonth, letMonth, letRateBp } from '../systems/lettings';
import { policyRateBp } from './cycles';

export const PROPERTY_KINDS = {
  flat: { label: 'One-bedroom flat', home: 'one_bed' },
  house: { label: 'Three-bedroom house', home: 'house' },
  hmo: { label: 'House let by the room', home: 'shared_house' },
  commercial: { label: 'Shop with a flat above', home: 'shop_flat' },
} as const satisfies Record<OwnedProperty['kind'], { label: string; home: DwellingKind }>;

export type PropertyKind = keyof typeof PROPERTY_KINDS;

export function propertyLedger(sim: Sim): NonNullable<Sim['state']['property']> {
  return (sim.state.property ??= { owned: [], manager: false });
}

/** The rate on a let's loan today. */
export const mortgageRateBp = (sim: Sim, property?: OwnedProperty): number =>
  property ? letRateBp(sim, property, sim.state.home?.lets[property.id]) : policyRateBp(sim) + 100;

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
  /** Nobody lives there: the rent shown is what it would let for, and is not counted. */
  empty: boolean;
}

export interface PropertyPortfolioView {
  rows: PropertyRow[];
  totals: { rent: Money; mortgage: Money; costs: Money; net: Money; value: Money; equity: Money };
  bankRateBp: number;
  news: ReturnType<typeof propertyNews>;
  manager: boolean;
}

/** One property's weekly balance sheet. An empty home shows its asking rent; the monthly tick only collects real rent. */
export function propertyCashflow(sim: Sim, property: OwnedProperty): PropertyRow {
  const news = propertyNews(sim);
  const record = sim.state.home?.lets[property.id];
  const rent = multiply(property.rentWeekly, 1 + news.rentBp / 10_000);
  const rateBp = letRateBp(sim, property, record) + news.rateBp;
  const mortgage = multiply(letLoanMonth(property, record, rateBp).payment, 12 / 52);
  const costs = property.costsWeekly;
  const managerFee = propertyLedger(sim).manager ? multiply(rent, MANAGER_FEE) : zero(rent.currency);
  const net = sub(rent, add(mortgage, add(costs, managerFee)));
  return { property, rent, mortgage, costs, managerFee, net, value: property.value, equity: sub(property.value, property.mortgage), rateBp, empty: Boolean(record && !record.tenant) };
}

export function portfolioView(sim: Sim): PropertyPortfolioView {
  const ledger = propertyLedger(sim);
  const rows = ledger.owned.map((property) => propertyCashflow(sim, property));
  // A home is priced in the money of the country it stands in; the totals are in the player's own.
  const currency = sim.state.player.money.currency;
  const own = (m: Money): Money => inPurse(sim, m);
  const totals = rows.reduce(
    (sum, row) => ({
      rent: add(sum.rent, own(row.rent)),
      mortgage: add(sum.mortgage, own(row.mortgage)),
      costs: add(sum.costs, own(add(row.costs, row.managerFee))),
      net: add(sum.net, own(row.net)),
      value: add(sum.value, own(row.value)),
      equity: add(sum.equity, own(row.equity)),
    }),
    { rent: zero(currency), mortgage: zero(currency), costs: zero(currency), net: zero(currency), value: zero(currency), equity: zero(currency) },
  );
  return { rows, totals, bankRateBp: policyRateBp(sim), news: propertyNews(sim), manager: ledger.manager };
}

/** An ordinary home of a kind in the player's own area, as the next one to come up there. */
function nextHome(sim: Sim, kind: PropertyKind): Dwelling {
  const s = sim.state;
  return dealDwelling(s.seed, `next:${kind}:${s.player.neighbourhood}:${s.property?.owned.length ?? 0}`, {
    city: s.city, area: s.player.neighbourhood, kind: PROPERTY_KINDS[kind].home, year: yearOfDay(s.day), tenure: 'sale', plain: true,
  });
}

/** Against the rent where a bank will, on the player's own income where it will not. */
const letFinance = (sim: Sim, mode: 'mortgage' | 'cash'): Finance => (mode === 'cash' ? 'cash' : yearOfDay(sim.state.day) >= LET_LOANS[sim.state.country].from ? 'btl' : 'mortgage');

function quoteFor(sim: Sim, kind: PropertyKind, mode: 'mortgage' | 'cash'): { dwelling: Dwelling; finance: Finance; quote: BuyQuote } {
  const dwelling = nextHome(sim, kind);
  const finance = letFinance(sim, mode);
  return { dwelling, finance, quote: letQuote(sim, { dwelling, price: dwellingPrice(sim, dwelling), rentWeekly: dwellingRent(sim, dwelling) }, finance) };
}

/** Deposit needed to buy one of these on a loan. */
export const depositFor = (sim: Sim, kind: PropertyKind): Money => quoteFor(sim, kind, 'mortgage').quote.deposit;
export const propertyPrice = (sim: Sim, kind: PropertyKind): Money => dwellingPrice(sim, nextHome(sim, kind));

/** What a purchase would look like on the balance sheet before you commit (same math as an owned row). */
export function estimateProperty(sim: Sim, kind: PropertyKind, rateType: 'fixed' | 'variable' = 'variable', mode: 'mortgage' | 'cash' = 'mortgage'): PropertyRow {
  const { quote, dwelling } = quoteFor(sim, kind, mode);
  const rent = dwellingRent(sim, dwelling);
  return propertyCashflow(sim, {
    id: 'estimate', kind, value: quote.price, mortgage: quote.loan, rateType, ...(rateType === 'fixed' ? { fixedRateBp: mortgageRateFor(sim, 'fixed') } : {}),
    rentWeekly: rent, costsWeekly: multiply(rent, 0.18), bought: sim.state.day,
  });
}

/** Buy the next home of a kind to come up in the player's own area, to let. The Home page buys from the listings instead. */
export function buyProperty(sim: Sim, kind: PropertyKind, rateType: 'fixed' | 'variable' = 'variable', mode: 'mortgage' | 'cash' = 'mortgage'): string {
  const { dwelling, finance, quote } = quoteFor(sim, kind, mode);
  if (quote.blockers.length) return quote.blockers[0]!;
  completeLet(sim, dwelling, finance, quote, rateType);
  const where = `${dwelling.address}, ${dwelling.area}`;
  return quote.loan.units <= 0n
    ? `You buy ${where} outright. Once somebody lives there, every penny of rent is yours after costs.`
    : `You buy ${where}. The loan is ${rateType === 'fixed' ? 'fixed for now' : 'variable'}, and the keys are yours.`;
}

export function sellProperty(sim: Sim, id: string): string {
  const ledger = propertyLedger(sim);
  const index = ledger.owned.findIndex((property) => property.id === id);
  if (index < 0) return 'That property is not in the portfolio.';
  const property = ledger.owned[index]!;
  const equity = sub(property.value, property.mortgage);
  const { dwelling } = ensureLet(sim, property);
  ledger.owned.splice(index, 1);
  delete homeOf(sim).lets[id];
  sim.state.player.money = add(sim.state.player.money, inPurse(sim, equity));
  log(sim, { kind: 'milestone', title: 'Property sold', text: `${dwelling.address}, ${dwelling.area}, is sold.${property.mortgage.units > 0n ? ' The loan was settled first.' : ''}`, significance: 2, eventId: 'property_sold' });
  return `${dwelling.address} is sold. ${property.mortgage.units > 0n ? 'The loan is settled and the rest' : 'The money'} lands in your account.`;
}

/** One switch for the whole portfolio: the manager takes a cut, voids and repairs stop being your problem. */
export function setPropertyManager(sim: Sim, on: boolean): string {
  const ledger = propertyLedger(sim);
  ledger.manager = on;
  return on
    ? `A manager takes over all ${ledger.owned.length} propert${ledger.owned.length === 1 ? 'y' : 'ies'} for 8% of the rent. Tenants, repairs and rent rises become a line in their report, not your weekend.`
    : 'You take the portfolio back. More of the rent, and every blocked drain is yours again.';
}

/** A month's rent, repairs, tenants and loans for every let. Returns a card only for something worth reading. */
export function tickProperties(sim: Sim): Card[] {
  const ledger = sim.state.property;
  if (!ledger || ledger.owned.length === 0) return [];
  const month = monthOf(sim.state.day);
  if (ledger.lastMonth === month) return [];
  settleHome(sim);
  const news = propertyNews(sim);
  const cards: Card[] = [];
  const from = Math.max(month - 11, (ledger.lastMonth ?? month - 1) + 1);
  for (let m = from; m <= month; m++) {
    for (const property of ledger.owned) addMoney(sim, inPurse(sim, letMonth(sim, property, m, ledger.manager, news.rentBp, news.rateBp, cards)));
  }
  ledger.lastMonth = month;
  return cards;
}

export function portfolioNetWorth(sim: Sim): Money {
  return portfolioView(sim).totals.equity;
}
