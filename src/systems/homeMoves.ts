/**
 * Moving: rent a listing, buy one to live in, buy one to let, or go and live in a home you already own. One set of rules
 * for the money: a deposit by country and era, a loan inside the income multiple, a buy-to-let loan only where and when
 * lenders wrote them, fees on top, and one completion a month. Every quote carries the reasons it cannot go ahead, so the
 * page can put them beside the button.
 */
import { decorCharge } from './decor';
import { yearOfDay, type Day } from '../engine/calendar';
import { log } from '../engine/events';
import { add, formatMoney, min, multiply, scale, sub, zero, type Money } from '../engine/money';
import { newId, playerAge, type Sim } from '../engine/sim';
import type { OwnedProperty } from '../engine/state';
import { inPrison } from '../paths/paths';
import type { Country } from '../world/historyTypes';
import { countryOfCity } from '../world/countries';
import { policyRateBp } from '../world/cycles';
import { creditStop } from './ordinary/money';
import { monthlyPayment, mortgageRateFor, weeklyCostsWith, weeklyIncome } from './finance';
import { askingPrice, dwellingPrice, dwellingRent, inPurse, keepMarket, kindName, listings, monthOf, rentText } from './homeMarket';
import { DWELLING_PROPERTY, LET_COSTS, ensureLet, homeOf, setDwelling } from './homeState';
import type { Dwelling, HomeListing, LetRecord } from './homeTypes';
import { ONE_A_MONTH, boughtThisMonth, inArrears, incomeMultipleForYear, planWithSavings, purchasePlan } from './housing';

export type Finance = 'cash' | 'mortgage' | 'btl';
export type Leave = 'sell' | 'keep';
export interface Outcome { ok: boolean; message: string }

/** Solicitors, stamp duty, transfer tax and (in Berlin) the notary and the broker, as a share of the price. */
export const BUYING_FEES: Record<Country, number> = { UK: 0.02, US: 0.025, DE: 0.09 };
const SELLING_FEE = 0.03;

export interface LetLoanRule { from: number; depositBp: number; name: string; /** Said before that year. */ early: string }
/**
 * Loans written against the rent rather than the borrower's pay. British buy-to-let mortgages date from the letting
 * agents' and lenders' scheme of autumn 1996; before it a landlord paid cash or borrowed on their own income. American
 * and German banks lent to small landlords earlier, against a bigger stake. Deposits and the US and German years are modelled.
 */
export const LET_LOANS: Record<Country, LetLoanRule> = {
  UK: { from: 1997, depositBp: 2500, name: 'buy-to-let mortgage', early: 'Nobody writes buy-to-let mortgages yet. That starts in the late 1990s.' },
  US: { from: 1975, depositBp: 2500, name: 'investor mortgage', early: 'No bank lends against the rent yet.' },
  DE: { from: 1960, depositBp: 4000, name: 'landlord loan', early: 'No bank lends against the rent yet.' },
};
/** The rent has to cover the interest this many times over. */
export const RENT_COVER = 1.25;
export const LET_SPREAD_BP = 175;
export const letLoanRate = (sim: Sim): number => policyRateBp(sim) + LET_SPREAD_BP;

const show = (sim: Sim, m: Money): string => formatMoney(m, { date: sim.state.day });
const housingOf = (sim: Sim) => sim.state.player.assets?.housing;
const isOwner = (sim: Sim): boolean => (housingOf(sim)?.tenure ?? 'renting') !== 'renting';
export const placeWords = (d: Dwelling, day: Day): string => `${kindName(d, yearOfDay(day)).toLowerCase()} at ${d.address}, ${d.area}`;

/** Reasons nobody can sign anything today, whatever the home. */
export function signingBlock(sim: Sim): string | undefined {
  if (sim.state.ended) return 'This life is over.';
  if (inPrison(sim)) return 'Not from in here.';
  if (playerAge(sim) < 18) return 'You have to be 18 to sign.';
  if (!housingOf(sim)) return 'There is no household account yet.';
  return undefined;
}

/** What the present home gives back on the way out: its deposit, or its equity after fees when it is sold. */
export function leavingCash(sim: Sim, leave: Leave): Money {
  const h = housingOf(sim)!;
  if (h.tenure === 'renting') {
    if (!h.tenancy) return zero(sim.state.player.money.currency);
    // Walls and floors changed without a yes are put back out of the deposit.
    return sub(sub(h.tenancy.depositHeld, h.tenancy.arrearsOwed), decorCharge(sim, h.tenancy.depositHeld));
  }
  if (leave === 'keep') return zero(sim.state.player.money.currency);
  return sub(multiply(h.homeValue, 1 - SELLING_FEE), h.mortgageBalance);
}

export function leaveHome(sim: Sim, leave: Leave): string {
  const s = sim.state;
  const h = housingOf(sim)!;
  const home = homeOf(sim);
  const none = zero(s.player.money.currency);
  const back = leavingCash(sim, leave);
  let words = '';
  if (h.tenure === 'renting') {
    if (h.tenancy && back.units !== 0n) words = back.units > 0n ? ` ${show(sim, back)} of the old deposit comes back.` : ` ${show(sim, multiply(back, -1))} of old rent is settled first.`;
  } else if (leave === 'sell') {
    words = ` The old place is sold; ${show(sim, back)} is left after the loan and the fees.`;
  } else if (home.dwelling) {
    const property: OwnedProperty = {
      id: newId(sim, 'prop'),
      kind: DWELLING_PROPERTY[home.dwelling.kind],
      value: h.homeValue,
      mortgage: h.mortgageBalance,
      rateType: h.rateType,
      ...(h.rateType === 'fixed' ? { fixedRateBp: h.loan?.rateBp ?? h.fixedRateBp ?? 600 } : {}),
      rentWeekly: dwellingRent(sim, home.dwelling),
      costsWeekly: multiply(dwellingRent(sim, home.dwelling), LET_COSTS),
      bought: home.since ?? s.day,
    };
    (s.property ??= { owned: [], manager: false }).owned.push(property);
    home.lets[property.id] = {
      dwelling: home.dwelling,
      finance: h.mortgageBalance.units > 0n ? 'mortgage' : 'cash',
      ...(h.mortgageBalance.units > 0n ? { monthsLeft: Math.max(1, (h.loan?.termMonths ?? 300) - (h.loan?.monthsPaid ?? 0)) } : {}),
      tenants: 0,
      emptySince: s.day,
      notes: [{ day: s.day, text: 'You moved out and kept the keys.' }],
    };
    words = ' You keep the old place, to let.';
  }
  s.player.money = add(s.player.money, back);
  h.tenure = 'renting';
  h.homeValue = none;
  h.mortgageBalance = none;
  h.yearsLeft = 0;
  delete h.loan;
  delete h.tenancy;
  h.history ??= { repossessions: 0, evictions: 0, moves: 0 };
  h.history.moves += 1;
  return words;
}

// ---------------------------------------------------------------------------------------------------------------------
// Renting

export interface RentQuote {
  rentWeekly: Money;
  deposit: Money;
  /** What is left each week after rent and everything else. */
  left: Money;
  blockers: string[];
}

export function rentQuote(sim: Sim, listing: HomeListing, leave: Leave = 'sell'): RentQuote {
  const deposit = multiply(listing.rentWeekly, 4);
  const left = sub(weeklyIncome(sim), weeklyCostsWith(sim, listing.rentWeekly, true));
  const blockers: string[] = [];
  const sign = signingBlock(sim);
  if (sign) return { rentWeekly: listing.rentWeekly, deposit, left, blockers: [sign] };
  if (isOwner(sim) && inArrears(sim)) blockers.push('The lender wants the arrears cleared before you go anywhere.');
  const cash = add(sim.state.player.money, leavingCash(sim, leave));
  if (cash.units < deposit.units) blockers.push(`Four weeks’ rent up front is ${show(sim, deposit)}. You are ${show(sim, sub(deposit, cash))} short.`);
  // A landlord looks at the pay packet, or at a year's rent in the bank.
  if (multiply(weeklyIncome(sim), 0.55).units < listing.rentWeekly.units && cash.units < multiply(listing.rentWeekly, 52).units) {
    blockers.push('The rent is more than half of what comes in. The landlord wants somebody safer.');
  }
  return { rentWeekly: listing.rentWeekly, deposit, left, blockers };
}

const listed = (sim: Sim, id: string): HomeListing | undefined => listings(sim).find((l) => l.id === id);

export function rentListing(sim: Sim, id: string, leave: Leave = 'sell'): Outcome {
  const listing = listed(sim, id);
  if (!listing || listing.tenure !== 'rent') return { ok: false, message: 'It has gone.' };
  const quote = rentQuote(sim, listing, leave);
  if (quote.blockers.length) return { ok: false, message: quote.blockers[0]! };
  const s = sim.state;
  homeOf(sim);
  keepMarket(sim, id);
  const words = leaveHome(sim, leave);
  s.player.money = sub(s.player.money, quote.deposit);
  s.player.neighbourhood = listing.dwelling.area;
  housingOf(sim)!.tenancy = {
    kind: 'private', rentWeekly: listing.rentWeekly, depositHeld: quote.deposit, arrearsWeeks: 0, arrearsOwed: zero(quote.deposit.currency), startedDay: s.day, neighbourhood: listing.dwelling.area,
  };
  setDwelling(sim, listing.dwelling, 'private');
  const rent = rentText(listing.rentWeekly, listing.dwelling.city, s.day);
  log(sim, { kind: 'milestone', title: 'Moved house', text: `A ${placeWords(listing.dwelling, s.day)}, at ${rent}.`, significance: 3, eventId: 'home_rented' });
  return { ok: true, message: `You sign for the ${placeWords(listing.dwelling, s.day)}. Rent is ${rent}, with ${show(sim, quote.deposit)} held against the damage.${words}` };
}

// ---------------------------------------------------------------------------------------------------------------------
// Buying

export interface BuyQuote {
  price: Money;
  deposit: Money;
  fees: Money;
  loan: Money;
  rateBp: number;
  /** Loan payment by the month: interest and capital, or interest alone on a loan against the rent. */
  monthly: Money;
  /** To let: what is left of a month's rent after the loan and running costs. */
  monthlyLeft?: Money;
  blockers: string[];
}

const feesOn = (sim: Sim, price: Money): Money => askingPrice(multiply(price, BUYING_FEES[sim.state.country]), sim.state.day);

/** Buying to live in: cash, or a mortgage with as much down as the lender needs. */
export function liveQuote(sim: Sim, listing: HomeListing, finance: 'cash' | 'mortgage', leave: Leave = 'sell'): BuyQuote {
  const price = listing.price;
  const fees = feesOn(sim, price);
  const sign = signingBlock(sim);
  const rate = mortgageRateFor(sim, 'variable');
  if (sign) return { price, deposit: price, fees, loan: zero(price.currency), rateBp: rate, monthly: zero(price.currency), blockers: [sign] };
  const cash = add(sim.state.player.money, leavingCash(sim, leave));
  const base = { price, area: listing.dwelling.area, cash, movingOn: true, fees };
  const plan = finance === 'cash' ? purchasePlan(sim, { ...base, depositCash: price }) : planWithSavings(sim, base);
  const blockers = [...plan.reasons];
  if (isOwner(sim) && leave === 'keep' && finance === 'mortgage') {
    const more = add(plan.mortgage, housingOf(sim)!.mortgageBalance);
    if (more.units > plan.maxLoan.units) blockers.push(`With the present loan kept on, that is over ${incomeMultipleForYear(yearOfDay(sim.state.day))}× household income.`);
  }
  return { price, deposit: plan.deposit, fees, loan: plan.mortgage, rateBp: plan.rateBp, monthly: plan.monthly, blockers };
}

/** Buying to let: outright, on your own income, or against the rent. */
export function letQuote(sim: Sim, listing: Pick<HomeListing, 'price' | 'rentWeekly' | 'dwelling'>, finance: Finance): BuyQuote {
  const { price, rentWeekly } = listing;
  const s = sim.state;
  const country = countryOfCity(listing.dwelling.city);
  const year = yearOfDay(s.day);
  const fees = feesOn(sim, price);
  const none = zero(price.currency);
  const blockers: string[] = [];
  const sign = signingBlock(sim);
  if (sign) blockers.push(sign);
  // The same file every other lender looks up. Paying outright is nobody's business but the seller's.
  const credit = finance === 'cash' ? undefined : creditStop(sim);
  if (credit) blockers.push(credit);
  let loan = none;
  let rateBp = 0;
  let monthly = none;
  // An estate agent knows which lender to ring: a smaller stake, and a kinder view of the rent.
  const agent = s.player.job?.careerId === 'estate_agent' ? 200 * ((s.player.job.level ?? 0) + 1) : 0;
  if (finance === 'btl') {
    const rule = LET_LOANS[country];
    rateBp = letLoanRate(sim);
    if (year < rule.from) blockers.push(rule.early);
    const byDeposit = multiply(price, 1 - (rule.depositBp - agent) / 10_000);
    const byRent = multiply(rentWeekly, 52 / (RENT_COVER - agent / 4000) / (rateBp / 10_000));
    loan = askingDown(min(byDeposit, byRent), s.day, price);
    monthly = multiply(loan, rateBp / 10_000 / 12);
    if (inArrears(sim)) blockers.push('Arrears block new borrowing until they are cleared.');
  } else if (finance === 'mortgage') {
    rateBp = mortgageRateFor(sim, 'variable');
    const housing = housingOf(sim);
    const plan = sign ? undefined : purchasePlan(sim, { price, area: listing.dwelling.area, movingOn: true });
    const own = housing ? inPurse(sim, housing.mortgageBalance) : none;
    const room = plan ? sub(plan.maxLoan, own) : none;
    loan = min(multiply(price, 0.8), room.units > 0n ? room : none);
    // The lender counts half the rent towards the payment, and the payment has to fit what is left.
    const spare = plan ? add(multiply(sub(weeklyIncome(sim), weeklyCostsWith(sim, own.units > 0n || housing?.tenancy ? currentHousing(sim) : zero(none.currency))), 52 / 12), multiply(rentWeekly, 52 / 12 / 2)) : none;
    const full = monthlyPayment(loan, rateBp, 300);
    if (full.units > spare.units) loan = spare.units > 0n && full.units > 0n ? scale(loan, spare.units, full.units) : none;
    loan = askingDown(loan, s.day, price);
    monthly = monthlyPayment(loan, rateBp, 300);
    if (loan.units <= 0n && !sign) blockers.push('Your income is already spoken for. No lender will add to it.');
    if (inArrears(sim)) blockers.push('Arrears block new borrowing until they are cleared.');
  }
  const deposit = sub(price, loan);
  const needed = add(deposit, fees);
  if (s.player.money.units < needed.units) blockers.push(`You need ${show(sim, needed)}${finance === 'cash' ? '' : ' for the deposit and fees'}. You are ${show(sim, sub(needed, s.player.money))} short.`);
  const monthRent = multiply(rentWeekly, 52 / 12);
  return { price, deposit, fees, loan, rateBp, monthly, monthlyLeft: sub(multiply(monthRent, 1 - LET_COSTS), monthly), blockers };
}

/** A loan is written in round figures, never above what it was worked out at. */
function askingDown(loan: Money, day: Day, price: Money): Money {
  if (loan.units <= 0n) return zero(price.currency);
  const round = askingPrice(loan, day);
  return round.units <= loan.units ? round : askingPrice(multiply(loan, 0.988), day);
}

function currentHousing(sim: Sim): Money {
  const h = housingOf(sim)!;
  if (h.tenancy) return h.tenancy.rentWeekly;
  return h.loan ? multiply(monthlyPayment(h.mortgageBalance, h.loan.rateBp, Math.max(1, h.loan.termMonths - h.loan.monthsPaid)), 12 / 52) : zero(sim.state.player.money.currency);
}

export function buyToLive(sim: Sim, id: string, finance: 'cash' | 'mortgage', leave: Leave = 'sell'): Outcome {
  const listing = listed(sim, id);
  if (!listing || listing.tenure !== 'sale') return { ok: false, message: 'It has gone.' };
  if (listing.letOnly) return { ok: false, message: 'It is sold with its tenants in it. You could let it, not live in it.' };
  const quote = liveQuote(sim, listing, finance, leave);
  if (quote.blockers.length) return { ok: false, message: quote.blockers[0]! };
  const s = sim.state;
  const h = housingOf(sim)!;
  const termYears = Math.max(1, Math.min(25, 75 - playerAge(sim)));
  homeOf(sim).lastPurchaseMonth = monthOf(s.day);
  keepMarket(sim, id);
  const words = leaveHome(sim, leave);
  s.player.money = sub(s.player.money, add(quote.deposit, quote.fees));
  s.player.neighbourhood = listing.dwelling.area;
  h.tenure = quote.loan.units > 0n ? 'mortgaged' : 'owned';
  h.homeValue = quote.price;
  h.mortgageBalance = quote.loan;
  h.rateType = 'variable';
  delete h.fixedRateBp;
  if (quote.loan.units > 0n) {
    h.yearsLeft = termYears;
    h.loan = { rateBp: quote.rateBp, termMonths: termYears * 12, monthsPaid: 0, arrearsMonths: 0, arrearsOwed: zero(quote.price.currency), startedDay: s.day };
  }
  setDwelling(sim, listing.dwelling, 'own');
  log(sim, { kind: 'milestone', title: 'Bought a home', text: `A ${placeWords(listing.dwelling, s.day)}, for ${show(sim, quote.price)}${quote.loan.units > 0n ? `, ${show(sim, quote.loan)} of it borrowed over ${termYears} years` : ', paid in full'}.`, significance: 4, eventId: 'home_mortgaged' });
  return { ok: true, message: `The keys to the ${placeWords(listing.dwelling, s.day)} are yours.${quote.loan.units > 0n ? ` The first payment, ${show(sim, askingPrice(quote.monthly, s.day))}, is due next month.` : ' Nothing is owed on it.'}${words}` };
}

/** Put a home on the books as a let: shared by the listings and the older buy-by-kind call in world/property.ts. */
export function completeLet(sim: Sim, dwelling: Dwelling, finance: Finance, quote: BuyQuote, rateType: 'fixed' | 'variable' = 'variable'): OwnedProperty {
  const s = sim.state;
  const home = homeOf(sim);
  home.lastPurchaseMonth = monthOf(s.day);
  s.player.money = sub(s.player.money, add(quote.deposit, quote.fees));
  const rent = dwellingRent(sim, dwelling);
  const property: OwnedProperty = {
    id: newId(sim, 'prop'), kind: DWELLING_PROPERTY[dwelling.kind], value: quote.price, mortgage: quote.loan, rateType,
    ...(rateType === 'fixed' ? { fixedRateBp: mortgageRateFor(sim, 'fixed') } : {}),
    rentWeekly: rent, costsWeekly: multiply(rent, LET_COSTS), bought: s.day,
  };
  (s.property ??= { owned: [], manager: false }).owned.push(property);
  const record: LetRecord = {
    dwelling, finance: quote.loan.units > 0n ? finance : 'cash', ...(finance === 'mortgage' && quote.loan.units > 0n ? { monthsLeft: 300 } : {}),
    tenants: 0, emptySince: s.day, notes: [{ day: s.day, text: `Bought for ${show(sim, quote.price)}.` }],
  };
  home.lets[property.id] = record;
  log(sim, { kind: 'milestone', title: 'Property bought', text: `A ${placeWords(dwelling, s.day)}, to let, for ${show(sim, quote.price)}.`, significance: 3, eventId: 'property_bought' });
  return property;
}

export function buyToLet(sim: Sim, id: string, finance: Finance): Outcome {
  const listing = listed(sim, id);
  if (!listing || listing.tenure !== 'sale') return { ok: false, message: 'It has gone.' };
  const quote = letQuote(sim, listing, finance);
  if (quote.blockers.length) return { ok: false, message: quote.blockers[0]! };
  homeOf(sim);
  keepMarket(sim, id);
  completeLet(sim, listing.dwelling, finance, quote);
  return { ok: true, message: `You buy the ${placeWords(listing.dwelling, sim.state.day)}. It is empty: choose somebody to live in it.` };
}

// ---------------------------------------------------------------------------------------------------------------------
// Living in a home you already own

export function moveInBlocker(sim: Sim, property: OwnedProperty): string | undefined {
  const s = sim.state;
  const record = s.home?.lets[property.id];
  const sign = signingBlock(sim);
  if (sign) return sign;
  if (property.kind === 'hmo' || property.kind === 'commercial') return 'It is let by the room, not a home for one household.';
  if (record && record.dwelling.city !== s.city) return 'It is in another country.';
  if (isOwner(sim) && inArrears(sim)) return 'The lender wants the arrears cleared before you go anywhere.';
  return undefined;
}

/** Move into a home you own. A tenant in it is given notice first; you go in once the keys are back. */
export function moveIntoOwned(sim: Sim, propertyId: string, leave: Leave = 'keep'): Outcome {
  const s = sim.state;
  const index = s.property?.owned.findIndex((p) => p.id === propertyId) ?? -1;
  const property = s.property?.owned[index];
  if (!property) return { ok: false, message: 'You do not own that.' };
  const why = moveInBlocker(sim, property);
  if (why) return { ok: false, message: why };
  const record = ensureLet(sim, property);
  if (record.tenant) return { ok: false, message: 'Somebody lives there. Give notice first.' };
  const h = housingOf(sim)!;
  const home = homeOf(sim);
  const words = leaveHome(sim, leave);
  s.property!.owned.splice(s.property!.owned.indexOf(property), 1);
  delete home.lets[propertyId];
  const price = dwellingPrice(sim, record.dwelling);
  h.homeValue = price;
  h.mortgageBalance = property.mortgage;
  h.tenure = property.mortgage.units > 0n ? 'mortgaged' : 'owned';
  h.rateType = property.rateType;
  if (property.mortgage.units > 0n) {
    // A loan written against the rent becomes an ordinary one, paid down over what is left of a working life.
    const months = record.monthsLeft ?? Math.max(12, Math.min(300, (75 - playerAge(sim)) * 12));
    h.yearsLeft = months / 12;
    h.loan = { rateBp: property.rateType === 'fixed' ? property.fixedRateBp ?? 600 : mortgageRateFor(sim, 'variable'), termMonths: months, monthsPaid: 0, arrearsMonths: 0, arrearsOwed: zero(price.currency), startedDay: s.day };
  }
  s.player.neighbourhood = record.dwelling.area;
  setDwelling(sim, record.dwelling, 'own');
  log(sim, { kind: 'milestone', title: 'Moved house', text: `Into your own ${placeWords(record.dwelling, s.day)}.`, significance: 3, eventId: 'home_moved' });
  return { ok: true, message: `You move into your own ${placeWords(record.dwelling, s.day)}. You already know about the boiler.${words}` };
}

/** Sell the home you live in and go back to a room. */
export function sellPresentHome(sim: Sim): Outcome {
  if (!isOwner(sim)) return { ok: false, message: 'You do not own a home to sell.' };
  const why = signingBlock(sim);
  if (why) return { ok: false, message: why };
  const net = leavingCash(sim, 'sell');
  leaveHome(sim, 'sell');
  setDwelling(sim, undefined);
  log(sim, { kind: 'milestone', title: 'Home sold', text: 'The sale completes; the mortgage is settled first and the rest is yours.', significance: 3, eventId: 'home_sold' });
  return { ok: true, message: `Sold. ${show(sim, net)} reaches you after the loan and the fees, and you take a room until you find somewhere.` };
}
