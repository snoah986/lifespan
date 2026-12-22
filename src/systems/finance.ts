/**
 * Household finance for Milestone 1: weekly income minus living costs, all in exact money.
 * Children live off their parents (no personal finance until 16 or leaving school).
 */
import { add, compare, money, multiply, scale, sub, type Money } from '../engine/money';
import { dayFromYmd, yearOfDay } from '../engine/calendar';
import { addMoney, isAlive, netWorth, playerAge, weeklyWage, type Sim } from '../engine/sim';
import { inPrison, pathExtraIncome, serviceWage } from '../paths/paths';
import { neighbourhoodProfile } from '../world/neighbourhoods';
import { cityEconomyOf } from './economy';
import { macroState, policyRateBp } from '../world/cycles';
import { hubTaxReliefBp } from './travel';
import { partnerWeeklyIncome } from './partner';

export function weeklyIncome(sim: Sim): Money {
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  if (inPrison(sim)) return money(awe.currency, 0n);
  return add(add(baseIncome(sim, awe), pathExtraIncome(sim)), partnerWeeklyIncome(sim));
}

/** Wages, service pay or benefits (path royalties and pensions come on top). */
function baseIncome(sim: Sim, awe: Money): Money {
  const p = sim.state.player;
  if (p.job) return weeklyWage(sim);
  const service = serviceWage(sim);
  if (service) return service;
  if (p.retired) return multiply(awe, 0.25); // state pension (+ a little saved)
  if (p.education.stage === 'university') return multiply(awe, 0.3); // grant
  if (playerAge(sim) >= 16 && p.education.stage === 'finished') return multiply(awe, 0.15); // dole
  return money(awe.currency, 0n);
}

export function weeklyCosts(sim: Sim): Money {
  const p = sim.state.player;
  const age = playerAge(sim);
  const awe = sim.economy.averageWeeklyEarnings(sim.state.country, sim.state.day);
  if (age < 16 || (p.education.stage !== 'finished' && p.education.stage !== 'university')) return money(awe.currency, 0n);
  // The state houses and feeds prisoners; service accommodation is cheap.
  if (inPrison(sim)) return money(awe.currency, 0n);
  const service = serviceWage(sim) !== undefined;
  const income = weeklyIncome(sim);
  const children = Object.values(sim.state.npcs).filter((n) => n.relation === 'child' && isAlive(n) && n.birthDay > sim.state.day - 18 * 365).length;
  // Housing: the tenancy's own rent, a mortgage on its real term, or the era's rent while nothing is signed yet.
  const assets = p.assets;
  const housing = housingWeeklyDue(sim);
  // Everything else: most of what comes in goes out (a typical saving rate is under 10%), with a subsistence floor.
  const floor = multiply(awe, 0.15);
  const lifestyle = multiply(income, 0.72);
  const childCost = multiply(awe, 0.08 * children);
  // A scooter or car bought in your teens or at university: insurance, tax and repairs every week.
  const vehicle = p.schooling?.vehicle === 'car' ? 0.07 : p.schooling?.vehicle === 'scooter' ? 0.03 : 0;
  const vehicleCost = multiply(awe, vehicle);
  const carCost = assets?.vehicle ? add(assets.vehicle.weeklyPayment, assets.vehicle.weeklyUpkeep) : money(awe.currency, 0n);
  const taxBp = Math.max(0, sim.state.policyModifiers.incomeTaxBp + hubTaxReliefBp(sim));
  const tax = multiply(income, taxBp / 10_000);
  return add(add(add(add(add(housing, compare(lifestyle, floor) > 0 ? lifestyle : floor), childCost), vehicleCost), carCost), tax);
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
      : mortgageWeeklyPayment(housing.mortgageBalance, housing.rateType === 'fixed' ? housing.fixedRateBp ?? 600 : policyRateBp(sim), housing.yearsLeft);
    return housing.loan ? multiply(monthly, 12 / 52) : monthly;
  }
  if (housing.tenancy) return housing.tenancy.rentWeekly;
  const housingShare = p.retired ? 0.05 : p.job ? 0.18 : p.education.stage === 'university' ? 0.1 : 0.08;
  const local = sim.economy.weeklyRent(sim.state.country, sim.state.day, sim.state.city);
  const profile = neighbourhoodProfile(sim.state.city, p.neighbourhood, yearOfDay(sim.state.day), sim.state.activeLaws, cityEconomyOf(sim));
  // Historical rent packs describe a whole occupied dwelling; the player simulation shares a household's rent burden.
  const localRentShare = local === undefined ? undefined : multiply(local, (housingShare / 0.18) * 0.23);
  return multiply(localRentShare ?? multiply(awe, housingShare), Math.max(0.1, 1 + (sim.state.policyModifiers.housingCostBp + profile.rentBp) / 10_000));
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

export function homePrice(sim: Sim): Money {
  // A typical home is updated once a year (1 January), not every month the page is opened.
  const priceDay = dayFromYmd(yearOfDay(sim.state.day), 1, 1);
  // Prefer local historical prices; retain the earnings-based fallback for saves without city series.
  const base =
    sim.economy.averageHousePrice(sim.state.country, priceDay, sim.state.city) ??
    multiply(sim.economy.averageWeeklyEarnings(sim.state.country, priceDay), 4.2 * 52);
  const cycle = macroState(sim.state).propertyBp;
  return cycle === 0 ? base : scale(base, BigInt(10_000 + cycle), 10_000n);
}

export interface HomePurchase {
  price: Money;
  deposit: Money;
  mortgage: Money;
  monthly: Money;
}

/** The numbers shown before buying: full price, cash needed, loan and monthly payment. */
export function homePurchase(sim: Sim, rateType: 'fixed' | 'variable' | 'cash' = 'variable'): HomePurchase {
  const p = sim.state.player;
  const price = homePrice(sim);
  const localAccessBp = neighbourhoodProfile(sim.state.city, p.neighbourhood, yearOfDay(sim.state.day), sim.state.activeLaws, cityEconomyOf(sim)).housingAccessBp;
  const depositRateBp = rateType === 'cash' ? 10_000 : Math.max(500, 1000 - Math.round((sim.state.policyModifiers.housingAccessBp + localAccessBp) / 10));
  const deposit = rateType === 'cash' ? price : scale(price, BigInt(depositRateBp), 10_000n);
  const mortgage = sub(price, deposit);
  const rateBp = rateType === 'fixed' ? 600 : policyRateBp(sim);
  const monthly = multiply(mortgageWeeklyPayment(mortgage, rateBp, 25), 52 / 12);
  return { price, deposit, mortgage, monthly };
}

export function buyHome(sim: Sim, rateType: 'fixed' | 'variable' | 'cash'): boolean {
  const p = sim.state.player, a = p.assets;
  if (!a || a.housing.tenure !== 'renting') return false;
  const purchase = homePurchase(sim, rateType);
  if (p.money.units < purchase.deposit.units) return false;
  p.money = sub(p.money, purchase.deposit);
  a.housing = rateType === 'cash'
    ? { tenure: 'owned', homeValue: purchase.price, mortgageBalance: purchase.mortgage, rateType: 'variable', yearsLeft: 0 }
    : {
      tenure: 'mortgaged',
      homeValue: purchase.price,
      mortgageBalance: purchase.mortgage,
      rateType,
      ...(rateType === 'fixed' ? { fixedRateBp: 600 } : {}),
      yearsLeft: 25,
      // The loan record is what systems/housing.ts amortises, ages into arrears and repossesses.
      loan: {
        rateBp: rateType === 'fixed' ? 600 : policyRateBp(sim),
        termMonths: 25 * 12,
        monthsPaid: 0,
        arrearsMonths: 0,
        arrearsOwed: money(purchase.price.currency, 0n),
        startedDay: sim.state.day,
        ...(rateType === 'fixed' ? { fixedUntilDay: sim.state.day + 5 * 365 } : {}),
      },
      history: a.housing.history ?? { repossessions: 0, evictions: 0, moves: 0 },
    };
  return true;
}

export function sellHome(sim: Sim): boolean {
  const a = sim.state.player.assets;
  if (!a || a.housing.tenure === 'renting') return false;
  sim.state.player.money = add(sim.state.player.money, sub(a.housing.homeValue, a.housing.mortgageBalance));
  const zero = money(sim.state.player.money.currency, 0n);
  a.housing = { tenure: 'renting', homeValue: zero, mortgageBalance: zero, rateType: 'variable', yearsLeft: 0 };
  return true;
}

export function contribute(sim: Sim, pot: 'savings' | 'indexFund' | 'pensionPot', amount: Money): boolean {
  const assets = sim.state.player.assets;
  if (!assets || amount.units <= 0n || sim.state.player.money.units < amount.units) return false;
  sim.state.player.money = sub(sim.state.player.money, amount);
  assets[pot] = add(assets[pot], amount);
  return true;
}

/** Apply `weeks` of income and costs. */
export function tickFinance(sim: Sim, weeks: number): void {
  if (weeks <= 0) return;
  const net = sub(weeklyIncome(sim), weeklyCosts(sim));
  addMoney(sim, multiply(net, weeks));
  // Unpaid family debt is a real household obligation: use a modest share of surplus income,
  // while never taking cash below zero or charging interest behind the player's back.
  const family = sim.state.family;
  if (family && family.debt.units > 0n && net.units > 0n && family.debt.currency === sim.state.player.money.currency) {
    const available = sim.state.player.money.units > 0n ? sim.state.player.money.units : 0n;
    const scheduled = multiply(net, Math.min(weeks, 52) * 0.1).units;
    const paid = [family.debt.units, available, scheduled].reduce((smallest, value) => value < smallest ? value : smallest);
    if (paid > 0n) {
      family.debt = { currency: family.debt.currency, units: family.debt.units - paid };
      addMoney(sim, { currency: family.debt.currency, units: -paid });
      const legacy = sim.state.legacy.find((member) => member.id === sim.state.player.id);
      if (legacy) legacy.familyDebt = family.debt;
    }
  }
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
