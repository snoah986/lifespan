/**
 * The player's own home, as a lifecycle rather than a switch: rent a place, save a deposit, buy with a mortgage that
 * runs a full term, remortgage when the rate moves, sell, or move. Rent and mortgage payments are already part of the
 * weekly household account (`weeklyCosts`); this module decides what happens when the money does not cover them.
 *
 * Prices, rents and rates come from the economy series for the country, city and day — nothing here is hard-coded
 * except the shape of the market: the income multiples lenders used, the deposit they asked for, and how long they wait
 * before they act. Arrears lead somewhere: a mortgage three months behind is repossessed, a tenancy eight weeks behind
 * is ended, and both are logged as consequences the player reads.
 */
import { creditStop } from './ordinary/money';
import { ymdFromDay, yearOfDay, type Day } from '../engine/calendar';
import { log, systemCard } from '../engine/events';
import { add, formatMoney, multiply, scale, sub, zero, type Money } from '../engine/money';
import { playerAge, type Sim } from '../engine/sim';
import type { Card, HouseholdAssets, Tenancy } from '../engine/state';
import { policyRateBp } from '../world/cycles';
import { homePurchase, housingWeeklyDue, monthlyPayment, mortgageWeeklyPayment, weeklyCosts, weeklyIncome } from './finance';
import { askingPrice, dwellingRent, inPurse, rentText, roomRent, socialRent, typicalDwelling } from './homeMarket';
import { councilHome, homeOf, placeOf } from './homeState';
import { tickHomeLife } from './homeLife';

type Housing = HouseholdAssets['housing'];

/** Lenders moved from roughly three times income to four and a half between the 1970s and the 2000s. */
export function incomeMultipleForYear(year: number): number {
  if (year < 1980) return 3;
  if (year < 2000) return 3.5;
  return 4.5;
}

/** A mortgage must be paid off by this age; lenders still write it into the offer. */
const LAST_PAYMENT_AGE = 75;
/** Months behind before the lender repossesses. */
const REPOSSESSION_MONTHS = 3;
/** Weeks behind before the landlord goes to court. */
const EVICTION_WEEKS = 8;
/** A forced sale does not get the asking price. */
const FORCED_SALE = 0.85;
/** Selling costs: estate agent, solicitor, and the removal van. */
const SALE_COSTS = 0.03;

const monthOrdinal = (day: Day): number => {
  const { year, month } = ymdFromDay(day);
  return year * 12 + month - 1;
};

const weeksInMonth = 52 / 12;

function housingOf(sim: Sim): Housing | undefined {
  return sim.state.player.assets?.housing;
}

/** The day is the only thing money is shown against: £sd before Decimal Day, decimal after. */
function show(sim: Sim, value: Money): string {
  return formatMoney(value, { date: sim.state.day });
}

/** Annual household income as the lender counts it: wages, benefits, a partner's wage, all of it. */
function annualIncome(sim: Sim): Money {
  return multiply(weeklyIncome(sim), 52);
}

/** The mortgage rate on offer today: bank rate plus the spread of the period. */
export function mortgageRateFor(sim: Sim, rateType: 'fixed' | 'variable'): number {
  const bank = policyRateBp(sim);
  return rateType === 'fixed' ? bank + 150 : bank + 75;
}

/** The rent on a plain room in a neighbourhood, or on a council flat there: read off the one housing market. */
export function rentFor(sim: Sim, neighbourhood = sim.state.player.neighbourhood, kind: 'private' | 'council' = 'private'): Money {
  return kind === 'council' ? socialRent(sim, typicalDwelling('one_bed', neighbourhood, sim.state.city)) : roomRent(sim, neighbourhood);
}

/** Loans on homes that are let, where the lender counted the player's own income rather than the rent. */
export function incomeLoans(sim: Sim): Money {
  const currency = sim.state.player.money.currency;
  return (sim.state.property?.owned ?? []).reduce(
    (total, p) => (sim.state.home?.lets[p.id]?.finance === 'mortgage' ? add(total, inPurse(sim, p.mortgage)) : total),
    zero(currency),
  );
}

/** One completion a month: solicitors, surveyors and banks do not go any faster. */
export const ONE_A_MONTH = 'You have already bought one place this month. The lawyers can only go so fast.';
export const boughtThisMonth = (sim: Sim): boolean =>
  [sim.state.home?.lastPurchaseMonth, sim.state.property?.lastPurchaseMonth].includes(monthOrdinal(sim.state.day));

export interface HomePlan {
  price: Money;
  deposit: Money;
  mortgage: Money;
  rateBp: number;
  termYears: number;
  monthly: Money;
  income: Money;
  maxLoan: Money;
  canBuy: boolean;
  reasons: string[];
}

export interface PlanOptions {
  termYears?: number;
  rateType?: 'fixed' | 'variable';
  /** Cash put down beyond the lender's minimum; the loan is what is left of the price. */
  depositCash?: Money;
  /** The home in question; the city's average home when absent. */
  price?: Money;
  area?: string;
  /** Cash there will be on the day, when a home is being sold to pay for this one; includes nothing else owed. */
  cash?: Money;
  /** The present home is being sold or let as part of the same move. */
  movingOn?: boolean;
  /** Fees and duty due on top of the deposit. */
  fees?: Money;
}

/** What a purchase would look like, and whether the lender and the deposit will allow it. */
export function purchasePlan(sim: Sim, opts: PlanOptions = {}): HomePlan {
  const rateType = opts.rateType ?? 'variable';
  const quote = homePurchase(sim, rateType, opts.price, opts.area);
  const housing = housingOf(sim);
  // The lender asks for a minimum; a household with savings can put more down and borrow less.
  const minDeposit = quote.deposit;
  const wanted = opts.depositCash ?? minDeposit;
  const deposit = wanted.units < minDeposit.units ? minDeposit : wanted.units > quote.price.units ? quote.price : wanted;
  const mortgage = sub(quote.price, deposit);
  const year = yearOfDay(sim.state.day);
  const multiple = incomeMultipleForYear(year);
  const income = annualIncome(sim);
  // What is already borrowed against the same income comes off what can be borrowed again.
  const room = sub(multiply(income, multiple), incomeLoans(sim));
  const maxLoan = room.units > 0n ? room : zero(income.currency);
  const maxTermByAge = Math.max(1, LAST_PAYMENT_AGE - Math.max(0, playerAge(sim)));
  const termYears = Math.max(1, Math.min(opts.termYears ?? 25, maxTermByAge));
  const rateBp = mortgageRateFor(sim, rateType);
  const monthly = monthlyPayment(mortgage, rateBp, termYears * 12);
  const reasons: string[] = [];
  if (housing && housing.tenure !== 'renting' && !opts.movingOn) reasons.push('You already own a home. Sell it or remortgage instead.');
  if (boughtThisMonth(sim)) reasons.push(ONE_A_MONTH);
  const credit = mortgage.units > 0n ? creditStop(sim) : undefined;
  if (credit) reasons.push(credit);
  if (inArrears(sim)) reasons.push('Arrears block new borrowing until they are cleared.');
  const cash = opts.cash ?? sim.state.player.money;
  const needed = opts.fees ? add(deposit, opts.fees) : deposit;
  if (cash.units < needed.units) {
    reasons.push(opts.price ? `You need ${show(sim, needed)} for the deposit${opts.fees ? ' and fees' : ''}. You are ${show(sim, sub(needed, cash))} short.` : 'The deposit is more than you have in cash.');
  }
  if (mortgage.units > maxLoan.units) {
    reasons.push(opts.price ? `The loan is over ${multiple}× household income: ${show(sim, askingPrice(maxLoan, sim.state.day))} is the most a lender will write.` : `The loan is over ${multiple}× household income.`);
  }
  // Affordability: the lender checks that the repayment fits what the household has left after its other outgoings.
  // Without this, a loan inside the income multiple could still cost more each month than the household can pay,
  // and the purchase would end in arrears and repossession within months.
  if (mortgage.units > 0n && (!housing || housing.tenure === 'renting' || opts.movingOn)) {
    const otherWeekly = sub(weeklyCosts(sim), housingWeeklyDue(sim));
    const spareMonthly = multiply(sub(weeklyIncome(sim), otherWeekly), 52 / 12);
    if (monthly.units > spareMonthly.units) reasons.push('The repayments would be more than you have left each month.');
  }
  if (mortgage.units > 0n && playerAge(sim) >= LAST_PAYMENT_AGE) reasons.push('No lender writes a mortgage past 75.');
  return {
    price: quote.price,
    deposit,
    mortgage,
    rateBp,
    termYears,
    monthly,
    income,
    maxLoan,
    canBuy: reasons.length === 0,
    reasons,
  };
}

export function inArrears(sim: Sim): boolean {
  const housing = housingOf(sim);
  if (!housing) return false;
  return (housing.loan?.arrearsMonths ?? 0) > 0 || (housing.tenancy?.arrearsWeeks ?? 0) > 0;
}

/** Buy with a mortgage over a real term. Returns the sentence the player reads, or the reason it did not happen. */
export function takeMortgage(sim: Sim, opts: PlanOptions = {}): { ok: boolean; message: string; plan: HomePlan } {
  const plan = purchasePlan(sim, opts);
  if (!plan.canBuy) return { ok: false, message: plan.reasons[0] ?? 'The lender says no.', plan };
  const housing = housingOf(sim)!;
  const rateType = opts.rateType ?? 'variable';
  homeOf(sim).lastPurchaseMonth = monthOrdinal(sim.state.day);
  sim.state.player.money = sub(sim.state.player.money, plan.deposit);
  if (plan.mortgage.units <= 0n) {
    housing.tenure = 'owned';
    housing.homeValue = plan.price;
    housing.mortgageBalance = zero(plan.price.currency);
    housing.loan = undefined;
    housing.tenancy = undefined;
    housing.yearsLeft = 0;
    log(sim, { kind: 'milestone', title: 'Bought a home', text: 'Paid in full, with no mortgage on it.', significance: 4, eventId: 'home_mortgaged' });
    return { ok: true, message: 'The house is bought outright. Nothing is owed on it, and no lender sends a letter.', plan };
  }
  housing.tenure = 'mortgaged';
  housing.homeValue = plan.price;
  housing.mortgageBalance = plan.mortgage;
  housing.rateType = rateType;
  if (rateType === 'fixed') housing.fixedRateBp = plan.rateBp;
  housing.yearsLeft = plan.termYears;
  housing.tenancy = undefined;
  housing.loan = {
    rateBp: plan.rateBp,
    termMonths: plan.termYears * 12,
    monthsPaid: 0,
    arrearsMonths: 0,
    arrearsOwed: zero(plan.price.currency),
    startedDay: sim.state.day,
    ...(rateType === 'fixed' ? { fixedUntilDay: sim.state.day + 5 * 365 } : {}),
  };
  housing.history ??= { repossessions: 0, evictions: 0, moves: 0 };
  log(sim, {
    kind: 'milestone',
    title: 'Bought a home',
    text: `A mortgage over ${plan.termYears} years at ${(plan.rateBp / 100).toFixed(2)}%, ${plan.deposit.units * 100n / plan.price.units}% down.`,
    significance: 4,
    eventId: 'home_mortgaged',
  });
  return {
    ok: true,
    message: `The keys are yours. The mortgage runs ${plan.termYears} years at ${(plan.rateBp / 100).toFixed(2)}%, and the first payment is due next month.`,
    plan,
  };
}

/**
 * The offer with the lender's sum worked as a lender works it: inside the income multiple and what is left each month,
 * with savings covering the rest where there are enough of them.
 */
export function planWithSavings(sim: Sim, opts: PlanOptions = {}): HomePlan {
  const plan = purchasePlan(sim, opts);
  if (opts.depositCash || plan.canBuy) return plan;
  const spare = multiply(sub(weeklyIncome(sim), sub(weeklyCosts(sim), housingWeeklyDue(sim))), 52 / 12);
  const none = zero(plan.price.currency);
  const serviceable = plan.monthly.units > 0n && spare.units > 0n ? multiply(scale(plan.mortgage, spare.units, plan.monthly.units), 0.97) : none;
  const loan = [plan.mortgage, plan.maxLoan, serviceable].reduce((least, m) => (m.units < least.units ? m : least));
  const down = sub(plan.price, loan);
  const cash = opts.cash ?? sim.state.player.money;
  if (down.units <= plan.deposit.units || cash.units < (opts.fees ? add(down, opts.fees) : down).units) return plan;
  return purchasePlan(sim, { ...opts, depositCash: down });
}

export function takeMortgageWithSavings(sim: Sim, rateType: 'fixed' | 'variable') {
  return takeMortgage(sim, { rateType, depositCash: planWithSavings(sim, { rateType }).deposit });
}

/** Rent a home in a neighbourhood. Four weeks' rent is held as the deposit. */
export function rentHome(sim: Sim, neighbourhood = sim.state.player.neighbourhood): { ok: boolean; message: string } {
  const housing = housingOf(sim);
  if (!housing) return { ok: false, message: 'No household account to put a tenancy in.' };
  if (playerAge(sim) < 18) return { ok: false, message: 'A tenancy needs a signature, and you are not old enough to give one.' };
  if (housing.tenure !== 'renting') return { ok: false, message: 'Sell the home you own before you rent another.' };
  const rentWeekly = rentFor(sim, neighbourhood);
  const deposit = multiply(rentWeekly, 4);
  if (sim.state.player.money.units < deposit.units) return { ok: false, message: `The landlord wants four weeks' rent up front: ${show(sim, deposit)}. You are short.` };
  sim.state.player.money = sub(sim.state.player.money, deposit);
  housing.tenancy = {
    kind: 'private',
    rentWeekly,
    depositHeld: deposit,
    arrearsWeeks: 0,
    arrearsOwed: zero(deposit.currency),
    startedDay: sim.state.day,
    neighbourhood,
  };
  housing.homeValue = zero(deposit.currency);
  housing.mortgageBalance = zero(deposit.currency);
  housing.loan = undefined;
  sim.state.player.neighbourhood = neighbourhood;
  log(sim, {
    kind: 'milestone',
    title: 'Tenancy signed',
    text: `A private let at ${show(sim, rentWeekly)} a week, with ${show(sim, deposit)} held against the damage.`,
    significance: 3,
    eventId: 'home_rented',
  });
  return { ok: true, message: `You sign a six-month tenancy. Rent is ${show(sim, rentWeekly)} a week, the deposit is held, and the flat is yours as long as you pay.` };
}

/** Remortgage onto today's rate. A fix costs a fee; a variable rate is free to switch. */
export function remortgage(sim: Sim, rateType: 'fixed' | 'variable'): { ok: boolean; message: string } {
  const housing = housingOf(sim);
  if (!housing || housing.tenure !== 'mortgaged' || housing.mortgageBalance.units <= 0n) {
    return { ok: false, message: 'There is no mortgage to move.' };
  }
  if ((housing.loan?.arrearsMonths ?? 0) > 0) return { ok: false, message: 'No lender will remortgage you while you are behind.' };
  const rateBp = mortgageRateFor(sim, rateType);
  const fee = rateType === 'fixed' ? sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day) : zero(housing.mortgageBalance.currency);
  if (sim.state.player.money.units < fee.units) return { ok: false, message: `The arrangement fee is ${show(sim, fee)}. You do not have it.` };
  sim.state.player.money = sub(sim.state.player.money, fee);
  housing.rateType = rateType;
  housing.loan = {
    rateBp,
    termMonths: Math.max(12, Math.round(housing.yearsLeft * 12)),
    monthsPaid: 0,
    arrearsMonths: housing.loan?.arrearsMonths ?? 0,
    arrearsOwed: housing.loan?.arrearsOwed ?? zero(housing.mortgageBalance.currency),
    startedDay: sim.state.day,
    ...(rateType === 'fixed' ? { fixedUntilDay: sim.state.day + 5 * 365 } : {}),
  };
  if (rateType === 'fixed') housing.fixedRateBp = rateBp;
  log(sim, { kind: 'milestone', title: 'Remortgaged', text: `Onto a ${rateType} rate of ${(rateBp / 100).toFixed(2)}%.`, significance: 3, eventId: 'home_remortgaged' });
  return {
    ok: true,
    message: `The paperwork is done. You are on a ${rateType} rate of ${(rateBp / 100).toFixed(2)}%${rateType === 'fixed' ? ' for five years' : ''}, and the payment changes next month.`,
  };
}

/** Sell the home. The mortgage is settled out of the price, the rest is yours, and you become a tenant again. */
export function sellHomeNow(sim: Sim): { ok: boolean; message: string } {
  const housing = housingOf(sim);
  if (!housing || housing.tenure === 'renting') return { ok: false, message: 'You do not own a home to sell.' };
  const price = multiply(housing.homeValue, 1 - SALE_COSTS);
  const equity = sub(price, housing.mortgageBalance);
  const currency = housing.homeValue.currency;
  sim.state.player.money = add(sim.state.player.money, equity);
  const rentWeekly = rentFor(sim);
  housing.tenure = 'renting';
  housing.homeValue = zero(currency);
  housing.mortgageBalance = zero(currency);
  housing.loan = undefined;
  housing.yearsLeft = 0;
  housing.tenancy = {
    kind: 'private',
    rentWeekly,
    depositHeld: multiply(rentWeekly, 4),
    arrearsWeeks: 0,
    arrearsOwed: zero(currency),
    startedDay: sim.state.day,
    neighbourhood: sim.state.player.neighbourhood,
  };
  housing.history ??= { repossessions: 0, evictions: 0, moves: 0 };
  housing.history.moves += 1;
  log(sim, { kind: 'milestone', title: 'Home sold', text: 'The sale completes; the mortgage is settled first and the rest is yours.', significance: 3, eventId: 'home_sold' });
  return { ok: true, message: `The sale completes. The lender takes what is left of the mortgage, the fees take their cut, and ${show(sim, equity.units > 0n ? equity : zero(currency))} reaches your account.` };
}

/** Move to another neighbourhood. A tenant moves; an owner must sell first. */
export function moveHome(sim: Sim, neighbourhood: string): { ok: boolean; message: string } {
  const housing = housingOf(sim);
  if (!housing) return { ok: false, message: 'No home to move from.' };
  if (housing.tenure !== 'renting') return { ok: false, message: 'Sell this home first: a move is a sale and a purchase, two sets of signatures.' };
  // The same kind of home, somewhere else, at that street's rent.
  const kind = sim.state.home?.basis === 'private' ? sim.state.home.dwelling?.kind ?? 'room' : 'room';
  const rentWeekly = dwellingRent(sim, typicalDwelling(kind, neighbourhood, sim.state.city));
  const tenancy = housing.tenancy;
  const extra = tenancy ? sub(multiply(rentWeekly, 4), tenancy.depositHeld) : multiply(rentWeekly, 4);
  if (extra.units > 0n && sim.state.player.money.units < extra.units) {
    return { ok: false, message: `The new deposit is ${show(sim, extra)} more than the old one. You are short.` };
  }
  if (extra.units > 0n) sim.state.player.money = sub(sim.state.player.money, extra);
  sim.state.player.neighbourhood = neighbourhood;
  housing.tenancy = {
    kind: 'private',
    rentWeekly,
    depositHeld: multiply(rentWeekly, 4),
    arrearsWeeks: tenancy?.arrearsWeeks ?? 0,
    arrearsOwed: tenancy?.arrearsOwed ?? zero(rentWeekly.currency),
    startedDay: sim.state.day,
    neighbourhood,
  };
  housing.history ??= { repossessions: 0, evictions: 0, moves: 0 };
  housing.history.moves += 1;
  log(sim, { kind: 'milestone', title: 'Moved house', text: `A new address, and the rent is now ${show(sim, rentWeekly)} a week.`, significance: 3, eventId: 'home_moved' });
  return { ok: true, message: `The van is loaded by noon. The new place is in ${neighbourhood}, the rent is ${rentText(rentWeekly, sim.state.city, sim.state.day)}, and the commute starts from here.` };
}

export interface HousingView {
  tenure: Housing['tenure'];
  homeValue: Money;
  mortgageBalance: Money;
  equity: Money;
  rateBp?: number;
  monthly?: Money;
  monthsLeft?: number;
  arrearsMonths: number;
  arrearsOwed: Money;
  rentWeekly?: Money;
  tenantKind?: Tenancy['kind'];
  arrearsWeeks: number;
  history: { repossessions: number; evictions: number; moves: number };
  plan: HomePlan;
}

/** One read for the Property tab: what the home is, what it costs, and what the market offers today. */
export function housingView(sim: Sim): HousingView {
  const housing = housingOf(sim)!;
  const loan = housing.loan;
  const tenancy = housing.tenancy;
  const monthsLeft = loan ? Math.max(0, loan.termMonths - loan.monthsPaid) : undefined;
  const equity = housing.tenure === 'renting' ? zero(housing.homeValue.currency) : sub(housing.homeValue, housing.mortgageBalance);
  return {
    tenure: housing.tenure,
    homeValue: housing.homeValue,
    mortgageBalance: housing.mortgageBalance,
    equity,
    ...(loan ? { rateBp: loan.rateBp } : {}),
    ...(loan ? { monthly: monthlyPayment(housing.mortgageBalance, loan.rateBp, Math.max(1, monthsLeft!)) } : {}),
    ...(monthsLeft !== undefined ? { monthsLeft } : {}),
    arrearsMonths: loan?.arrearsMonths ?? 0,
    arrearsOwed: loan?.arrearsOwed ?? zero(housing.homeValue.currency),
    ...(tenancy ? { rentWeekly: tenancy.rentWeekly, tenantKind: tenancy.kind } : {}),
    arrearsWeeks: tenancy?.arrearsWeeks ?? 0,
    history: housing.history ?? { repossessions: 0, evictions: 0, moves: 0 },
    plan: purchasePlan(sim),
  };
}

/**
 * What is left unpaid after the purse has done what it can. The cost was already taken by `weeklyCosts`, so the unpaid
 * part is credited back — the household did not spend what it could not find — and carried as arrears.
 */
function shortfallLeft(sim: Sim, short: Money): Money {
  const cash = sim.state.player.money.units > 0n ? sim.state.player.money : zero(short.currency);
  const paid = cash.units >= short.units ? short : cash;
  if (paid.units > 0n) sim.state.player.money = sub(sim.state.player.money, paid);
  return sub(short, paid);
}

/**
 * One month of rent or mortgage: what the income and the purse can cover, and what becomes arrears.
 */
function settleMonth(sim: Sim): Card[] {
  const housing = housingOf(sim);
  if (!housing || playerAge(sim) < 16) return [];
  const cards: Card[] = [];
  const currency = sim.state.player.money.currency;
  const income = weeklyIncome(sim);
  const dueWeekly = housing.tenure === 'mortgaged'
    ? mortgageWeeklyPayment(housing.mortgageBalance, housing.loan?.rateBp ?? housing.fixedRateBp ?? policyRateBp(sim), housing.yearsLeft)
    : housing.tenure === 'renting'
      ? housing.tenancy?.rentWeekly ?? zero(currency)
      : zero(currency);
  const other = sub(weeklyCosts(sim), dueWeekly);
  const spareWeekly = sub(income, other);
  const spareMonth = spareWeekly.units > 0n ? multiply(spareWeekly, weeksInMonth) : zero(currency);
  // Housing benefit covers a council tenant's rent beyond what the household has left each week: the state's part.
  const capped = housing.tenancy?.kind === 'council'
    ? multiply(spareWeekly.units > 0n ? spareWeekly : zero(currency), 0.9)
    : dueWeekly;
  const dueMonth = multiply(capped.units < dueWeekly.units ? capped : dueWeekly, weeksInMonth);

  if (housing.tenure === 'mortgaged' && housing.loan) {
    const loan = housing.loan;
    const short = sub(dueMonth, spareMonth);
    const unpaid = short.units > 0n ? shortfallLeft(sim, short) : zero(currency);
    if (unpaid.units > 0n) {
      loan.arrearsOwed = add(loan.arrearsOwed, unpaid);
      loan.arrearsMonths += 1;
    } else if (loan.arrearsOwed.units > 0n) {
      // A good month pays the arrears down before anything else.
      const surplus = sub(spareMonth, dueMonth);
      const cleared = surplus.units >= loan.arrearsOwed.units ? loan.arrearsOwed : surplus.units > 0n ? surplus : zero(currency);
      if (cleared.units > 0n) {
        sim.state.player.money = sub(sim.state.player.money, cleared);
        loan.arrearsOwed = sub(loan.arrearsOwed, cleared);
      }
      if (loan.arrearsOwed.units === 0n && loan.arrearsMonths > 0) {
        loan.arrearsMonths = 0;
        cards.push(systemCard(sim, 'mortgage_caught_up', {
          title: 'The mortgage is up to date',
          body: 'The arrears are cleared. The lender’s letters stop, and the payment is just a payment again.',
          category: 'money',
          significance: 2,
        }));
      }
    }
    // Interest first, then the rest of the month's payment against the principal. A level payment clears the term.
    const monthsLeft = Math.max(1, loan.termMonths - loan.monthsPaid);
    const payment = monthlyPayment(housing.mortgageBalance, loan.rateBp, monthsLeft);
    const interest = scale(housing.mortgageBalance, BigInt(Math.max(0, loan.rateBp)), 10_000n * 12n);
    const principal = sub(payment, interest);
    const paid = principal.units > 0n ? (principal.units >= housing.mortgageBalance.units ? housing.mortgageBalance : principal) : zero(currency);
    housing.mortgageBalance = sub(housing.mortgageBalance, paid);
    loan.monthsPaid += 1;
    housing.yearsLeft = Math.max(0, (loan.termMonths - loan.monthsPaid) / 12);
    if (housing.mortgageBalance.units <= 0n || loan.monthsPaid >= loan.termMonths) {
      housing.mortgageBalance = zero(currency);
      housing.tenure = 'owned';
      housing.loan = undefined;
      housing.yearsLeft = 0;
      cards.push(systemCard(sim, 'mortgage_paid_off', {
        title: 'The last mortgage payment',
        body: 'The final payment goes out and the lender writes to say the loan is closed. The house is yours, with nothing owed on it.',
        category: 'money',
        significance: 4,
      }));
      log(sim, { kind: 'milestone', title: 'Mortgage paid off', text: 'The house is owned outright.', significance: 4, eventId: 'mortgage_paid_off' });
    } else if ((housing.loan?.arrearsMonths ?? 0) >= REPOSSESSION_MONTHS) {
      cards.push(...repossess(sim));
    }
  } else if (housing.tenure === 'renting' && housing.tenancy) {
    const tenancy = housing.tenancy;
    const short = sub(dueMonth, spareMonth);
    const unpaid = short.units > 0n ? shortfallLeft(sim, short) : zero(currency);
    if (unpaid.units > 0n) {
      tenancy.arrearsOwed = add(tenancy.arrearsOwed, unpaid);
      tenancy.arrearsWeeks += 4;
      if (tenancy.arrearsWeeks >= EVICTION_WEEKS) cards.push(...evict(sim));
    } else if (tenancy.arrearsOwed.units > 0n) {
      const surplus = sub(spareMonth, dueMonth);
      const cleared = surplus.units >= tenancy.arrearsOwed.units ? tenancy.arrearsOwed : surplus.units > 0n ? surplus : zero(currency);
      if (cleared.units > 0n) {
        sim.state.player.money = sub(sim.state.player.money, cleared);
        tenancy.arrearsOwed = sub(tenancy.arrearsOwed, cleared);
      }
      if (tenancy.arrearsOwed.units === 0n) tenancy.arrearsWeeks = 0;
    }
  }
  return cards;
}

const HOUSING_OFFICE = { UK: 'The council', US: 'The housing authority', DE: 'The housing office' } as const;
const found = (sim: Sim): string => {
  const place = placeOf(sim.state);
  return `a ${place.title.toLowerCase()} at ${place.dwelling.address}`;
};

/** The lender sells the house over the household's head, at whatever it fetches. */
function repossess(sim: Sim): Card[] {
  const housing = housingOf(sim)!;
  const currency = housing.homeValue.currency;
  const proceeds = multiply(housing.homeValue, FORCED_SALE);
  const shortfall = sub(housing.mortgageBalance, proceeds);
  if (shortfall.units > 0n) sim.state.player.money = sub(sim.state.player.money, shortfall);
  else sim.state.player.money = add(sim.state.player.money, sub(proceeds, housing.mortgageBalance));
  const lost = housing.homeValue;
  const owed = housing.mortgageBalance;
  housing.tenure = 'renting';
  housing.homeValue = zero(currency);
  housing.mortgageBalance = zero(currency);
  housing.loan = undefined;
  housing.yearsLeft = 0;
  housing.tenancy = councilHome(sim);
  housing.history ??= { repossessions: 0, evictions: 0, moves: 0 };
  housing.history.repossessions += 1;
  sim.state.player.stress = Math.min(100, sim.state.player.stress + 15);
  sim.state.player.happiness = Math.max(0, sim.state.player.happiness - 8);
  const card = systemCard(sim, 'home_repossessed', {
    title: 'The lender takes the house',
    body: `Three payments behind, and the court order arrives. The house is sold for ${show(sim, lost)} to clear ${show(sim, owed)}; ` +
      (shortfall.units > 0n
        ? `the difference of ${show(sim, shortfall)} is a debt in your name that does not go away.`
        : 'the sale leaves a little over, which the lender sends on.') +
      ` ${HOUSING_OFFICE[sim.state.country]} finds you ${found(sim)}, and the mortgage book is closed.`,
    category: 'money',
    interrupt: 'money',
    significance: 5,
  });
  log(sim, { kind: 'milestone', title: 'Repossessed', text: 'Arrears became a repossession; the home is gone and the shortfall is a debt.', significance: 5, eventId: 'home_repossessed' });
  return [card];
}

/** The landlord ends the tenancy. The deposit is the landlord's, and the council takes the household in. */
function evict(sim: Sim): Card[] {
  const housing = housingOf(sim)!;
  const tenancy = housing.tenancy!;
  const owed = tenancy.arrearsOwed;
  const lostDeposit = tenancy.depositHeld;
  housing.tenancy = councilHome(sim);
  housing.history ??= { repossessions: 0, evictions: 0, moves: 0 };
  housing.history.evictions += 1;
  sim.state.player.stress = Math.min(100, sim.state.player.stress + 12);
  sim.state.player.happiness = Math.max(0, sim.state.player.happiness - 7);
  const card = systemCard(sim, 'home_evicted', {
    title: 'Evicted',
    body: `Eight weeks behind on ${show(sim, owed)}, and the bailiffs come on a Tuesday morning. ` +
      `The deposit of ${show(sim, lostDeposit)} stays with the landlord against what you owe. ` +
      `${HOUSING_OFFICE[sim.state.country]} finds you ${found(sim)} at ${rentText(housing.tenancy.rentWeekly, sim.state.city, sim.state.day)}, and your name is on the list.`,
    category: 'money',
    interrupt: 'money',
    significance: 5,
  });
  log(sim, { kind: 'milestone', title: 'Evicted', text: 'Rent arrears ended the tenancy; the council rehoused the household.', significance: 5, eventId: 'home_evicted' });
  return [card];
}

/**
 * Settle every month the step covers: the payment, the arrears, and what happens when they are not paid. Rent and
 * mortgage money is already inside `weeklyCosts`, so this never charges a second time — it decides what the shortfall
 * means.
 */
export function tickHousing(sim: Sim, weeks: number): Card[] {
  if (weeks <= 0) return [];
  const housing = housingOf(sim);
  if (!housing) return [];
  const month = monthOrdinal(sim.state.day);
  const from = (housing.lastMonth ?? month - 1) + 1;
  const cards: Card[] = [];
  let settled = 0;
  for (let m = from; m <= month && settled < 600; m++, settled++) cards.push(...settleMonth(sim));
  housing.lastMonth = month;
  tickHomeLife(sim);
  return cards;
}
