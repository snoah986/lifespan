import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { yearOfDay } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { formatMoney, money, multiply, sub } from '../engine/money';
import type { Card } from '../engine/state';
import { homePrice, weeklyIncome } from './finance';
import { housingView, moveHome, purchasePlan, remortgage, rentFor, rentHome, sellHomeNow, takeMortgage, tickHousing } from './housing';

const content = loadContentDir('content');

/** An adult with a clerk's wage, thirty years old, in work and out of school. */
function adult(seed: string, year: number): Game {
  const game = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished' };
  s.player.job = {
    careerId: 'office_clerk',
    level: 0,
    startDay: s.day,
    levelSince: s.day,
    performance: 0.5,
    mastery: 0,
    intensity: 'standard',
    monthsPoor: 0,
  };
  s.queue = [];
  return game;
}

/** Advance a month at a time, optionally keeping the purse full so cashflow never runs dry. */
function months(game: Game, count: number, topUp = false): Card[] {
  const cards: Card[] = [];
  for (let i = 0; i < count; i++) {
    game.state.day += 31;
    if (topUp) {
      const comfort = money(game.state.player.money.currency, 5_000_000_000n);
      if (game.state.player.money.units < comfort.units) game.state.player.money = comfort;
    }
    cards.push(...tickHousing(game.sim, 31 / 7));
  }
  return cards;
}

const ids = (cards: Card[]): string[] => cards.map((c) => c.eventId);

describe('housing affordability', () => {
  it('refuses a deposit the household does not have', () => {
    const game = adult('home-no-deposit', 2020);
    game.state.player.money = money('GBP', 0n);
    const plan = purchasePlan(game.sim);
    expect(plan.canBuy).toBe(false);
    expect(plan.reasons.join(' ')).toMatch(/deposit/i);
  });

  it('refuses a loan beyond the era income multiple, and allows it when more cash goes down', () => {
    const game = adult('home-multiple', 2020);
    const first = purchasePlan(game.sim);
    game.state.player.money = first.price;
    // A clerk's pay does not carry a 4.5× mortgage on a London price in 2020 with only the minimum deposit.
    const refused = purchasePlan(game.sim);
    expect(refused.mortgage.units).toBeGreaterThan(refused.maxLoan.units);
    expect(refused.canBuy).toBe(false);
    expect(refused.reasons.join(' ')).toMatch(/income/);
    // At the ceiling, the bank rate decides: a sum that fits at 2020's rates is more than the household has left at 1990's.
    const atCap = purchasePlan(game.sim, { depositCash: sub(first.price, first.maxLoan) });
    expect(atCap.mortgage.units).toBe(atCap.maxLoan.units);
    expect(atCap.canBuy).toBe(true);
    const dear = adult('home-dear', 1990);
    dear.state.player.money = purchasePlan(dear.sim).price;
    const then = purchasePlan(dear.sim);
    const refusedThen = purchasePlan(dear.sim, { depositCash: sub(then.price, then.maxLoan) });
    expect(refusedThen.canBuy).toBe(false);
    expect(refusedThen.reasons.join(' ')).toMatch(/left each month/);
    // The same household, same pay, borrows a loan it can service by putting more of its savings down.
    const allowed = purchasePlan(game.sim, { depositCash: sub(first.price, multiply(first.maxLoan, 0.25)) });
    expect(allowed.mortgage.units).toBeLessThan(allowed.maxLoan.units);
    expect(allowed.canBuy).toBe(true);
  });

  it('blocks new borrowing while there are arrears', () => {
    const game = adult('home-arrears', 1970);
    game.state.player.money = homePrice(game.sim);
    expect(rentHome(game.sim).ok).toBe(true);
    game.state.player.assets!.housing.tenancy!.arrearsWeeks = 2;
    const plan = purchasePlan(game.sim);
    expect(plan.canBuy).toBe(false);
    expect(plan.reasons.join(' ')).toMatch(/arrears/i);
  });

  it('rents with four weeks held as a deposit, and moves the rent with the street', () => {
    const game = adult('home-rent', 1990);
    game.state.player.money = money('GBP', 40_000_000n);
    const before = rentHome(game.sim);
    expect(before.ok).toBe(true);
    const firstRent = game.state.player.assets!.housing.tenancy!.rentWeekly;
    expect(firstRent.units).toBeGreaterThan(0n);
    const moved = moveHome(game.sim, 'hackney');
    expect(moved.ok).toBe(true);
    expect(game.state.player.neighbourhood).toBe('hackney');
    expect(game.state.player.assets!.housing.tenancy!.neighbourhood).toBe('hackney');
    // The cost line follows the new street: the rent the household pays is that street's rent.
    expect(game.state.player.assets!.housing.tenancy!.rentWeekly.units).toBe(rentFor(game.sim, 'hackney').units);
    expect(housingView(game.sim).rentWeekly!.units).toBe(rentFor(game.sim, 'hackney').units);
  });
});

describe('a mortgage through to the end', () => {
  it('runs a 25-year term and leaves the house owned outright', () => {
    const game = adult('home-term', 1970);
    game.state.player.money = homePrice(game.sim);
    const first = purchasePlan(game.sim, { termYears: 25 });
    const deal = takeMortgage(game.sim, { termYears: 25, rateType: 'variable', depositCash: sub(first.price, first.maxLoan) });
    expect(deal.ok).toBe(true);
    expect(game.state.player.assets!.housing.loan!.termMonths).toBe(300);
    let paid = 0;
    for (let i = 0; i < 320 && game.state.player.assets!.housing.tenure === 'mortgaged'; i++) {
      game.state.day += 31;
      game.state.player.money = money('GBP', 5_000_000_000n);
      tickHousing(game.sim, 31 / 7);
      paid += 1;
    }
    const housing = game.state.player.assets!.housing;
    expect(housing.tenure).toBe('owned');
    expect(housing.mortgageBalance.units).toBe(0n);
    expect(housing.loan).toBeUndefined();
    // A level payment rounds to the penny, so the term can close a few months either side of its 300.
    expect(paid).toBeGreaterThanOrEqual(290);
    expect(paid).toBeLessThanOrEqual(301);
  });

  it('remortgages onto the rate of the day, and refuses while behind', () => {
    const game = adult('home-remortgage', 2015);
    game.state.player.money = money('GBP', 5_000_000_000n);
    const first = purchasePlan(game.sim, { termYears: 25 });
    expect(takeMortgage(game.sim, { termYears: 25, rateType: 'variable', depositCash: sub(first.price, first.maxLoan) }).ok).toBe(true);
    const moved = remortgage(game.sim, 'fixed');
    expect(moved.ok).toBe(true);
    expect(game.state.player.assets!.housing.rateType).toBe('fixed');
    game.state.player.assets!.housing.loan!.arrearsMonths = 1;
    expect(remortgage(game.sim, 'variable').ok).toBe(false);
  });
});

describe('when the money stops', () => {
  it('repossesses after three unpaid months and shows the shortfall', () => {
    const game = adult('home-repossess', 2015);
    game.state.player.money = money('GBP', 5_000_000_000n);
    const first = purchasePlan(game.sim, { termYears: 25 });
    expect(takeMortgage(game.sim, { termYears: 25, rateType: 'variable', depositCash: sub(first.price, first.maxLoan) }).ok).toBe(true);
    // Work ends and the account empties.
    game.state.player.job = undefined;
    game.state.player.money = money('GBP', 0n);
    const cards = months(game, 6);
    const housing = game.state.player.assets!.housing;
    expect(housing.history!.repossessions).toBe(1);
    expect(housing.tenure).toBe('renting');
    expect(housing.tenancy!.kind).toBe('council');
    expect(housing.mortgageBalance.units).toBe(0n);
    expect(ids(cards)).toContain('home_repossessed');
  });

  it('ends a tenancy after eight weeks of arrears and rehouses the household', () => {
    const game = adult('home-evict', 1990);
    game.state.player.money = money('GBP', 40_000_000n);
    expect(rentHome(game.sim).ok).toBe(true);
    game.state.player.job = undefined;
    game.state.player.money = money('GBP', 0n);
    const cards = months(game, 4);
    const housing = game.state.player.assets!.housing;
    expect(housing.history!.evictions).toBe(1);
    expect(housing.tenancy!.kind).toBe('council');
    expect(housing.tenancy!.arrearsWeeks).toBe(0);
    expect(ids(cards)).toContain('home_evicted');
  });
});

describe('the money is the era’s money', () => {
  it('quotes a 1970 home and a 2020 home in their own prices and rates', () => {
    const old = adult('home-1970', 1970);
    const now = adult('home-2020', 2020);
    old.state.player.money = homePrice(old.sim);
    now.state.player.money = homePrice(now.sim);
    const a = purchasePlan(old.sim, { termYears: 25 });
    const b = purchasePlan(now.sim, { termYears: 25 });
    expect(yearOfDay(old.state.day)).toBe(1970);
    expect(yearOfDay(now.state.day)).toBe(2020);
    // Earnings and price levels differ by an order of magnitude across fifty years.
    expect(b.price.units).toBeGreaterThan(a.price.units * 10n);
    expect(b.monthly.units).toBeGreaterThan(a.monthly.units);
    // Before Decimal Day money is written in pounds, shillings and pence; after it, in decimal pounds.
    const oldText = formatMoney(a.price, { date: old.state.day });
    const nowText = formatMoney(b.price, { date: now.state.day });
    expect(oldText).toMatch(/£/);
    expect(nowText.startsWith('£')).toBe(true);
    expect(nowText).toMatch(/\.\d\d$/);
    expect(oldText).not.toMatch(/\.\d\d$/);
    // The same flow completes in both eras.
    const buy = purchasePlan(old.sim, { termYears: 25 });
    expect(takeMortgage(old.sim, { termYears: 25, rateType: 'variable', depositCash: sub(buy.price, buy.maxLoan) }).ok).toBe(true);
    expect(sellHomeNow(old.sim).ok).toBe(true);
    expect(housingView(old.sim).history.moves).toBe(1);
  });

  it('shows the deposit and payment through formatMoney, never a raw number', () => {
    const game = adult('home-view', 1970);
    const view = housingView(game.sim);
    expect(formatMoney(view.plan.deposit, { date: game.state.day })).toMatch(/£/);
    expect(weeklyIncome(game.sim).units).toBeGreaterThan(0n);
  });
});
