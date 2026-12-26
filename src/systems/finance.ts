/**
 * Household finance for Milestone 1: weekly income minus living costs, all in exact money.
 * Children live off their parents (no personal finance until 16 or leaving school).
 */
import { basicIncomeShare, ruling, taxCutShare } from './statutes';
import { add, compare, min, money, multiply, scale, sub, type Money } from '../engine/money';
import { dayFromYmd, yearOfDay } from '../engine/calendar';
import { addMoney, isAlive, netWorth, playerAge, weeklyWage, type Sim } from '../engine/sim';
import { inPrison, pathExtraIncome, serviceWage } from '../paths/paths';
import { neighbourhoodProfile } from '../world/neighbourhoods';
import { areaNow } from '../world/areas';
import { cityEconomyOf } from './economy';
import { RECORD_ENDS, macroState, policyRateBp } from '../world/cycles';
import { countryOfCity } from '../world/countries';
import type { City, Country } from '../world/historyTypes';
import { hubTaxReliefBp } from './travel';
import { statusUpkeep } from './lifestyle';
import { partnerWeeklyIncome } from './partnerWork';
import { officeIsJob, officeShare } from '../data/pay';
import { footballIsLiving, footballWage } from './footballPay';
import { offSick, sickPay } from './doctor';
import { streetInjuryStopsWork } from './injuries';
import { healthConditionStopsWork } from './healthConditions';
import { unsignedRent } from './homeState';
import { regionTownIn } from '../world/regionTowns';

export function weeklyIncome(sim: Sim): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  if (inPrison(sim)) return money(awe.currency, 0n);
  return lawLines(sim, awe).reduce((sum, line) => add(sum, line.weekly), add(earned(sim, awe), partnerWeeklyIncome(sim)));
}

const earned = (sim: Sim, awe: Money): Money => add(add(add(baseIncome(sim, awe), footballWage(sim.state)), officeWage(sim)), pathExtraIncome(sim));

/** What the seat you hold pays a week. A ruler is paid as the ruler instead. */
export function officeWage(sim: Sim): Money {
  const s = sim.state;
  const awe = sim.economy.averageWeeklyEarnings(s.country, s.day);
  const id = s.politics?.office?.officeId;
  return multiply(awe, id && !ruling(s) && !inPrison(sim) && playerAge(sim) >= 18 ? officeShare(id) : 0);
}

/** Money that is only there because of a law the player made, or because they are the law. */
function lawLines(sim: Sim, awe: Money): AccountLine[] {
  if (playerAge(sim) < 18) return [];
  const rulers = multiply(awe, ruling(sim.state) ? 6 : 0);
  return [
    { label: 'The money everyone gets', weekly: multiply(awe, basicIncomeShare(sim.state)) },
    { label: 'Tax you no longer pay', weekly: multiply(add(earned(sim, awe), rulers), taxCutShare(sim.state)) },
    { label: 'What the state pays its ruler', weekly: rulers },
  ];
}

/** Wages, service pay or benefits (path royalties and pensions come on top). */
function baseIncome(sim: Sim, awe: Money): Money {
  const p = sim.state.player;
  if (p.job) return offSick(sim) || streetInjuryStopsWork(sim) || healthConditionStopsWork(sim) ? multiply(weeklyWage(sim), sickPay(sim)) : weeklyWage(sim);
  const service = serviceWage(sim);
  if (service) return service;
  // Football pays its own wage; the state only tops up a part-timer who earns less than the dole.
  if (footballIsLiving(sim.state) || officeIsJob(sim.state.politics?.office?.officeId) || ruling(sim.state)) return money(awe.currency, 0n);
  if (p.retired) return multiply(awe, 0.25); // state pension (+ a little saved)
  if (p.education.stage === 'university') return multiply(awe, 0.3); // grant
  if (playerAge(sim) >= 16 && p.education.stage === 'finished') { // dole
    const dole = multiply(awe, 0.15), wage = footballWage(sim.state);
    return wage.units >= dole.units ? money(awe.currency, 0n) : wage.units > 0n ? sub(dole, wage) : dole;
  }
  return money(awe.currency, 0n);
}

export function weeklyCosts(sim: Sim): Money {
  return weeklyCostsWith(sim, housingWeeklyDue(sim));
}

/** The weekly account with a given housing bill: what the next home would leave, before anything is signed. */
export function weeklyCostsWith(sim: Sim, housing: Money, signed = Boolean(sim.state.home?.dwelling)): Money {
  return costLines(sim, housing, signed).reduce((sum, line) => add(sum, line.weekly), money(sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day).currency, 0n));
}

export interface AccountLine {
  label: string;
  weekly: Money;
}

/** Where the money goes each week, line by line. */
function costLines(sim: Sim, housing: Money, signed: boolean): AccountLine[] {
  const p = sim.state.player;
  const age = playerAge(sim);
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  if (age < 16 || (p.education.stage !== 'finished' && p.education.stage !== 'university')) return [];
  // The state houses and feeds prisoners; service accommodation is cheap.
  if (inPrison(sim)) return [];
  const service = serviceWage(sim) !== undefined;
  const income = weeklyIncome(sim);
  const children = Object.values(sim.state.npcs).filter((n) => n.relation === 'child' && isAlive(n) && n.birthDay > sim.state.day - 18 * 365).length;
  const assets = p.assets;
  // Everything else: most of what comes in goes out (a typical saving rate is under 10%), with a subsistence floor.
  const floor = multiply(awe, 0.15);
  // A household that has signed for a dear home cuts its cloth: most of what the housing takes beyond an ordinary share
  // of income comes out of everything else, down to 60% of what it would have spent.
  const usual = multiply(income, 0.72);
  const beyond = sub(housing, multiply(income, 0.18));
  const cut = signed && beyond.units > 0n ? min(multiply(beyond, 0.75), multiply(usual, 0.4)) : money(awe.currency, 0n);
  const lifestyle = sub(usual, cut);
  const childCost = multiply(awe, 0.08 * children);
  // A scooter or car bought in your teens or at university: insurance, tax and repairs every week.
  const vehicle = p.schooling?.vehicle === 'car' ? 0.07 : p.schooling?.vehicle === 'scooter' ? 0.03 : 0;
  const vehicleCost = multiply(awe, vehicle);
  const carCost = assets?.vehicle ? add(assets.vehicle.weeklyPayment, assets.vehicle.weeklyUpkeep) : money(awe.currency, 0n);
  const regionalHome = regionTownIn(sim.state.city, p.neighbourhood);
  const commute = p.job && regionalHome && p.job.workplace !== regionalHome.name
    ? sim.economy.convert(multiply(sim.economy.averageWeeklyEarnings('UK', sim.state.day), regionalHome.weeklyFareShareBp / 10_000), awe.currency, sim.state.day)
    : money(awe.currency, 0n);
  const taxBp = Math.max(0, sim.state.policyModifiers.incomeTaxBp + hubTaxReliefBp(sim));
  const tax = multiply(income, taxBp / 10_000);
  return [
    { label: p.assets?.housing.tenure === 'mortgaged' ? 'Mortgage' : 'Rent and board', weekly: housing },
    { label: 'Food, bills and everything else', weekly: compare(lifestyle, floor) > 0 ? lifestyle : floor },
    { label: children === 1 ? 'Your child' : 'Your children', weekly: childCost },
    { label: 'The car', weekly: add(vehicleCost, carCost) },
    { label: 'Train to work', weekly: commute },
    { label: 'Crew, guards and moorings', weekly: statusUpkeep(sim) },
    { label: 'Extra tax', weekly: tax },
  ];
}

const own = (sim: Sim): string => {
  const p = sim.state.player;
  return p.job ? (offSick(sim) ? 'Sick pay' : 'Your wage') : serviceWage(sim) ? 'Service pay' : p.retired ? 'State pension' : p.education.stage === 'university' ? 'Student money' : 'Out-of-work benefit';
};

/** The household's week on one page: what comes in, what goes out, what is left. Same sums as the account itself. */
export function householdAccount(sim: Sim): { in: AccountLine[]; out: AccountLine[]; left: Money } {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  const some = (l: AccountLine) => l.weekly.units !== 0n;
  const coming = inPrison(sim) ? [] : [
    { label: own(sim), weekly: baseIncome(sim, awe) },
    { label: 'Football wage', weekly: footballWage(sim.state) },
    { label: 'Pay for your seat', weekly: officeWage(sim) },
    { label: 'Royalties, fees and service pensions', weekly: pathExtraIncome(sim) },
    { label: 'Your partner’s wage', weekly: partnerWeeklyIncome(sim) },
    ...lawLines(sim, awe),
  ];
  return { in: coming.filter(some), out: costLines(sim, housingWeeklyDue(sim), Boolean(sim.state.home?.dwelling)).filter(some), left: sub(weeklyIncome(sim), weeklyCosts(sim)) };
}

/**
 * The housing line of the weekly account: the tenancy's rent, the mortgage payment spread across the weeks, or — for a
 * household that has not signed anything yet — the era's local rent.
 */
export function housingWeeklyDue(sim: Sim): Money {
  const p = sim.state.player;
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  const housing = p.assets?.housing;
  if (!housing) return money(awe.currency, 0n);
  if (housing.tenure === 'owned') return money(awe.currency, 0n);
  if (housing.tenure === 'mortgaged' && housing.mortgageBalance.units > 0n) {
    const monthly = housing.loan
      ? monthlyPayment(housing.mortgageBalance, housing.loan.rateBp, Math.max(1, housing.loan.termMonths - housing.loan.monthsPaid))
      : mortgageWeeklyPayment(housing.mortgageBalance, housing.rateType === 'fixed' ? housing.fixedRateBp ?? 600 : mortgageRateFor(sim, 'variable'), housing.yearsLeft);
    return housing.loan ? multiply(monthly, 12 / 52) : monthly;
  }
  if (housing.tenancy) return housing.tenancy.rentWeekly;
  // Nothing signed: board at home, a rented room or a council flat, at the same market's prices. The state pays part of
  // it for a pensioner, a student or somebody out of work.
  const housingShare = p.retired ? 0.05 : p.job ? 0.18 : p.education.stage === 'university' ? 0.1 : 0.08;
  return multiply(unsignedRent(sim), housingShare / 0.18);
}

/** A level monthly payment that clears `balance` over `months` at `rateBp`, in exact pennies. */
export function monthlyPayment(balance: Money, rateBp: number, months: number): Money {
  if (balance.units <= 0n || months <= 0) return money(balance.currency, 0n);
  const r = rateBp / 10_000 / 12;
  const factor = r <= 0 ? 1 / months : r / (1 - Math.pow(1 + r, -months));
  return money(balance.currency, BigInt(Math.max(1, Math.round(Number(balance.units) * factor))));
}

/** A level-payment estimate in exact pennies, with a transparent straight-line principal schedule. */
export function mortgageWeeklyPayment(balance: Money, rateBp: number, yearsLeft: number): Money {
  if (balance.units <= 0n || yearsLeft <= 0) return money(balance.currency, 0n);
  const weeks = BigInt(Math.max(1, Math.round(yearsLeft * 52)));
  return add(scale(balance, 1n, weeks), scale(balance, BigInt(Math.max(0, rateBp)), 520_000n));
}

/**
 * The mortgage rate on offer today. Lenders follow the bank rate, but not all the way down: money that costs the bank
 * nearly nothing still costs a borrower two and a half per cent, and at 15% there is little left to add.
 */
export function mortgageRateFor(sim: Sim, rateType: 'fixed' | 'variable'): number {
  // American loans run for thirty years at one price, so they sit higher when rates are low and move less when they climb.
  const us = sim.state.country === 'US';
  const rate = Math.round((us ? 320 : 210) + policyRateBp(sim) * (us ? 0.75 : 0.86));
  return rateType === 'fixed' ? rate + 50 : rate;
}

export function homePrice(sim: Sim, city: City = sim.state.city): Money {
  const country = countryOfCity(city);
  // A typical home is updated once a year (1 January), not every month the page is opened.
  const priceDay = dayFromYmd(yearOfDay(sim.state.day), 1, 1);
  // Prefer local historical prices; retain the earnings-based fallback for saves without city series.
  const base =
    sim.economy.averageHousePrice(country, priceDay, city) ??
    multiply(sim.economy.averageWeeklyEarnings(country, priceDay), 4.2 * 52);
  // Past the record, homes follow what people earn, and then whatever this world's booms and crashes have done to them.
  const lastDay = dayFromYmd(RECORD_ENDS + 1, 1, 1);
  const earned = priceDay <= lastDay ? base : (() => {
    const then = sim.economy.averageHousePrice(country, lastDay, city);
    return then ? scale(then, sim.economy.averageWeeklyEarnings(country, priceDay).units, sim.economy.averageWeeklyEarnings(country, lastDay).units) : base;
  })();
  const macro = macroState(sim.state);
  const local = country === sim.state.country;
  const moved = macro.propertyBp + (macro.homeBp ?? 0) + (local ? Math.round(sim.state.policyModifiers.wageBp / 2) : 0);
  return moved === 0 ? earned : scale(earned, BigInt(Math.max(4_000, 10_000 + moved)), 10_000n);
}

/**
 * The smallest deposit a lender would look at, in basis points of the price. Modelled on each country's habit: British
 * building societies wanted a fifth until the 1960s, then a tenth, a twentieth in the 2000s and a tenth again after
 * 2008; American lenders much the same; German banks have always wanted a real stake.
 */
export function minDepositBp(country: Country, year: number): number {
  if (country === 'DE') return year < 1990 ? 3000 : 2000;
  if (year < 1960) return 2000;
  return year >= 2000 && year <= 2008 ? 500 : 1000;
}

export interface HomePurchase {
  price: Money;
  deposit: Money;
  mortgage: Money;
  monthly: Money;
}

/** The numbers shown before buying: full price, cash needed, loan and monthly payment. */
export function homePurchase(sim: Sim, rateType: 'fixed' | 'variable' | 'cash' = 'variable', price = homePrice(sim), area = sim.state.player.neighbourhood): HomePurchase {
  const localAccessBp = neighbourhoodProfile(sim.state.city, area, yearOfDay(sim.state.day), sim.state.activeLaws, cityEconomyOf(sim), areaNow(sim, area)).housingAccessBp;
  const depositRateBp = rateType === 'cash' ? 10_000 : Math.max(500, minDepositBp(sim.state.country, yearOfDay(sim.state.day)) - Math.round((sim.state.policyModifiers.housingAccessBp + localAccessBp) / 10));
  const deposit = rateType === 'cash' ? price : scale(price, BigInt(depositRateBp), 10_000n);
  const mortgage = sub(price, deposit);
  const monthly = monthlyPayment(mortgage, mortgageRateFor(sim, rateType === 'fixed' ? 'fixed' : 'variable'), 300);
  return { price, deposit, mortgage, monthly };
}

export function contribute(sim: Sim, pot: 'savings' | 'indexFund' | 'pensionPot', amount: Money): boolean {
  const assets = sim.state.player.assets;
  if (!assets || amount.units <= 0n || sim.state.player.money.units < amount.units) return false;
  sim.state.player.money = sub(sim.state.player.money, amount);
  assets[pot] = add(assets[pot], amount);
  return true;
}

/** The age a private pension can be opened. */
export const PENSION_AGE = 55;

export function withdrawBlocker(sim: Sim, pot: 'savings' | 'indexFund' | 'pensionPot'): string | undefined {
  const assets = sim.state.player.assets;
  if (!assets || assets[pot].units <= 0n) return 'There is nothing in it.';
  return pot === 'pensionPot' && playerAge(sim) < PENSION_AGE ? `Locked until you are ${PENSION_AGE}.` : undefined;
}

/** Take money back out; whatever is there if that is less. */
export function withdraw(sim: Sim, pot: 'savings' | 'indexFund' | 'pensionPot', amount: Money): boolean {
  if (withdrawBlocker(sim, pot) || amount.units <= 0n) return false;
  const assets = sim.state.player.assets!;
  const out = min(amount, assets[pot]);
  assets[pot] = sub(assets[pot], out);
  sim.state.player.money = add(sim.state.player.money, out);
  return true;
}

/** Apply `weeks` of income and costs. */
export function tickFinance(sim: Sim, weeks: number): void {
  if (weeks <= 0) return;
  const net = sub(weeklyIncome(sim), weeklyCosts(sim));
  addMoney(sim, multiply(net, weeks));
  const assets = sim.state.player.assets;
  if (assets) {
    const oldCpi = sim.economy.priceIndex(sim.state.country, assets.lastValuationDay);
    const newCpi = sim.economy.priceIndex(sim.state.country, sim.state.day);
    const houseBefore = sim.economy.averageHousePrice(sim.state.country, assets.lastValuationDay, sim.state.city)
      ?? sim.economy.averageWeeklyEarnings(sim.state.country, assets.lastValuationDay);
    const houseNow = sim.economy.averageHousePrice(sim.state.country, sim.state.day, sim.state.city)
      ?? sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
    const inflate = (value: Money, numerator: bigint, denominator: bigint) => scale(value, numerator, denominator);
    if (oldCpi && newCpi) {
      const n = BigInt(Math.max(1, Math.round(newCpi * 1_000_000)));
      const d = BigInt(Math.max(1, Math.round(oldCpi * 1_000_000)));
      assets.savings = inflate(assets.savings, n, d);
      assets.pensionPot = inflate(assets.pensionPot, n, d);
      // Broad equity growth tracks inflation plus a modest real return (4% nominal annualized).
      const growth = (newCpi / oldCpi) * Math.pow(1.04, weeks / 52);
      assets.indexFund = multiply(assets.indexFund, growth);
    }
    if (assets.housing.tenure !== 'renting' && houseBefore.units > 0n) {
      assets.housing.homeValue = scale(assets.housing.homeValue, houseNow.units, houseBefore.units);
    }
    // The mortgage itself is settled month by month in systems/housing.ts, which owns arrears and repossession.
    assets.lastValuationDay = sim.state.day;
    const worth = netWorth(sim.state.player);
    if (compare(worth, sim.state.player.peakMoney) > 0) sim.state.player.peakMoney = worth;
  }
  const p = sim.state.player;
  if (p.money.units < 0n) p.stress = Math.min(100, p.stress + Math.round(weeks / 4));
}
