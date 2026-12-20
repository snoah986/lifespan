import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { dayFromYmd } from '../engine/calendar';
import { dollars, money, pounds } from '../engine/money';
import { roundForDisplay } from '../engine/moneyHelpers';
import { netWorth, weeklyWage } from '../engine/sim';
import { startJob } from './career';
import { jobMarket } from './jobMarket';
import { homePrice } from './finance';

const content = loadContentDir('content');

function worker(seed: string, age: number, year = 2000): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'new_york' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(age * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 1 };
  s.player.health = 90;
  s.queue = [];
  startJob(g.sim, 'factory_worker', 0);
  return g;
}

describe('money, wages and prices (A-PT-06)', () => {
  it('a young worker earns less than an adult for the same job', () => {
    const teen = worker('wage-teen', 17);
    const adult = worker('wage-adult', 25);
    expect(weeklyWage(teen.sim).units).toBeGreaterThan(0n);
    expect(weeklyWage(teen.sim).units).toBeLessThan(weeklyWage(adult.sim).units);
    const teenPay = jobMarket(teen.sim).vacancies.find((v) => v.career.id === 'factory_worker')!.pay;
    const adultPay = jobMarket(adult.sim).vacancies.find((v) => v.career.id === 'factory_worker')!.pay;
    expect(teenPay.units).toBeLessThan(adultPay.units);
    expect(teenPay.units * 10n).toBeLessThan(adultPay.units * 7n); // clearly a youth rate, not a token difference
  });

  it('one net-worth function counts cash, savings, investments, pension, home equity and the car', () => {
    const g = worker('networth', 30);
    const s = g.state;
    const p = s.player;
    p.money = pounds(1000);
    p.assets!.savings = pounds(2000);
    p.assets!.indexFund = pounds(3000);
    p.assets!.pensionPot = pounds(4000);
    p.assets!.housing.homeValue = pounds(100_000);
    p.assets!.housing.mortgageBalance = pounds(40_000);
    (p.assets as { vehicle?: unknown }).vehicle = { value: pounds(6000), loanBalance: pounds(2000) };
    expect(netWorth(p)).toEqual(pounds(74_000));
    // The car is included: dropping its equity changes net worth by exactly that amount.
    (p.assets as { vehicle?: unknown }).vehicle = { value: pounds(3000), loanBalance: pounds(2000) };
    expect(netWorth(p)).toEqual(pounds(71_000));
    expect(() => netWorth(p)).not.toThrow();
  });

  it('large prices round to sensible display units, small ones stay exact', () => {
    const day = dayFromYmd(2005, 6, 1);
    expect(roundForDisplay(pounds(841_653), day)).toEqual(pounds(841_700)); // nearest £100
    expect(roundForDisplay(pounds(9_395), day)).toEqual(pounds(9_400)); // nearest £10
    expect(roundForDisplay(pounds(149), day)).toEqual(pounds(149)); // nearest £1, unchanged
    expect(roundForDisplay(money('GBP', 1234n), day)).toEqual(money('GBP', 1234n)); // small sums exact
    expect(roundForDisplay(dollars(6_001), day)).toEqual(dollars(6_000));
  });

  it('the typical home price changes by the year, not by the month', () => {
    const g = worker('home-price', 30, 2000);
    g.state.day = dayFromYmd(2000, 1, 15);
    const jan = homePrice(g.sim);
    g.state.day = dayFromYmd(2000, 12, 20);
    const dec = homePrice(g.sim);
    expect(dec).toEqual(jan);
    g.state.day = dayFromYmd(2001, 1, 15);
    expect(homePrice(g.sim).units).toBeGreaterThanOrEqual(jan.units);
  });
});
