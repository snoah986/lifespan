import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { startJob } from '../systems/career';
import { settleHome } from '../systems/homeState';
import { buyProperty, depositFor, estimateProperty, portfolioView, propertyNews, propertyPrice, sellProperty, setPropertyManager, tickProperties } from './property';

const content = loadContentDir('content');

function investor(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2005, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), 900);
  s.queue = [];
  return game;
}

describe('property: net cashflow math', () => {
  it('prices from the city home market and targets a realistic annual rent yield', () => {
    const g = investor('prop-yield');
    const estimate = estimateProperty(g.sim, 'flat', 'fixed', 'cash');
    expect(estimate.value.units).toBe(multiply(g.sim.economy.averageHousePrice('UK', g.state.day, g.state.city)!, 0.55).units);
    const yieldPct = Number(estimate.rent.units * 52n) / Number(estimate.value.units);
    expect(yieldPct).toBeCloseTo(0.05, 2);
  });

  it('shows rent − mortgage and costs = net for a bought flat', () => {
    const g = investor('prop-buy');
    const before = g.state.player.money.units;
    const text = buyProperty(g.sim, 'flat', 'variable');
    expect(text).toMatch(/buy/i);
    expect(g.state.player.money.units).toBeLessThan(before);
    const view = portfolioView(g.sim);
    expect(view.rows).toHaveLength(1);
    const row = view.rows[0]!;
    expect(row.net.units).toBe(row.rent.units - row.mortgage.units - row.costs.units);
    expect(view.totals.net.units).toBe(row.net.units);
  });

  it('charges the manager fee and keeps the net honest', () => {
    const g = investor('prop-manager');
    buyProperty(g.sim, 'house', 'fixed');
    const without = portfolioView(g.sim).rows[0]!;
    setPropertyManager(g.sim, true);
    const withManager = portfolioView(g.sim).rows[0]!;
    expect(withManager.managerFee.units).toBeGreaterThan(0n);
    expect(withManager.net.units).toBe(without.net.units - withManager.managerFee.units);
    expect(withManager.net.units).toBe(withManager.rent.units - withManager.mortgage.units - withManager.costs.units - withManager.managerFee.units);
  });

  it('prices the mortgage from the live bank rate for variable deals', () => {
    const g = investor('prop-rate');
    buyProperty(g.sim, 'flat', 'variable');
    const low = portfolioView(g.sim).rows[0]!;
    vi.spyOn(g.sim.economy, 'rateBp').mockReturnValue(1200);
    const high = portfolioView(g.sim).rows[0]!;
    expect(high.rateBp).toBeGreaterThan(low.rateBp);
    expect(high.mortgage.units).toBeGreaterThan(low.mortgage.units);
    expect(high.net.units).toBeLessThan(low.net.units);
    vi.restoreAllMocks();
  });

  it('lets a fixed deal ignore the bank rate', () => {
    const g = investor('prop-fixed');
    buyProperty(g.sim, 'house', 'fixed');
    const fixed = portfolioView(g.sim).rows[0]!;
    vi.spyOn(g.sim.economy, 'rateBp').mockReturnValue(1500);
    const later = portfolioView(g.sim).rows[0]!;
    expect(later.mortgage.units).toBe(fixed.mortgage.units);
    vi.restoreAllMocks();
  });
});

describe('property: news, manager and sales', () => {
  it('reads rate news and rent news differently', () => {
    const g = investor('prop-news');
    g.state.headlines = [{ day: g.state.day, kind: 'divergence', title: 'Interest rates rise again', text: 'The bank lifts the base rate.' }];
    expect(propertyNews(g.sim).rateBp).toBe(75);
    g.state.headlines = [{ day: g.state.day, kind: 'divergence', title: 'Rents soar in the capital', text: 'Landlords report record demand.' }];
    expect(propertyNews(g.sim).rentBp).toBe(100);
  });

  it('pays the portfolio monthly once, and a manager prevents void months', () => {
    const g = investor('prop-tick');
    buyProperty(g.sim, 'house', 'fixed');
    setPropertyManager(g.sim, true);
    const before = g.state.player.money.units;
    expect(tickProperties(g.sim)).toHaveLength(0);
    // The manager finds somebody the same month, and a month pays a month's money, not a week's.
    expect(portfolioView(g.sim).rows[0]!.empty).toBe(false);
    const received = g.state.player.money.units - before;
    const weekly = portfolioView(g.sim).totals.net.units;
    expect(Number(received) / Number(weekly)).toBeCloseTo(52 / 12, 1);
    // Twice in a month pays once.
    tickProperties(g.sim);
    expect(g.state.player.money.units).toBe(before + received);
  });

  it('sells the equity back to the player and removes the row', () => {
    const g = investor('prop-sell');
    buyProperty(g.sim, 'flat', 'variable');
    const equity = portfolioView(g.sim).totals.equity.units;
    const before = g.state.player.money.units;
    sellProperty(g.sim, portfolioView(g.sim).rows[0]!.property.id);
    expect(portfolioView(g.sim).rows).toHaveLength(0);
    expect(g.state.player.money.units).toBe(before + equity);
  });

  it('gives an estate agent a cheaper deposit and shows a purchase estimate', () => {
    const g = investor('prop-agent');
    const before = depositFor(g.sim, 'flat');
    startJob(g.sim, 'estate_agent', 2);
    const after = depositFor(g.sim, 'flat');
    expect(after.units).toBeLessThan(before.units);
    const estimate = estimateProperty(g.sim, 'flat');
    expect(estimate.net.units).toBe(estimate.rent.units - estimate.mortgage.units - estimate.costs.units);
    expect(estimate.property.id).toBe('estimate');
  });

  it('buys outright with no mortgage and shows the cash cashflow', () => {
    const g = investor('prop-cash');
    const price = propertyPrice(g.sim, 'flat');
    const before = g.state.player.money.units;
    expect(buyProperty(g.sim, 'flat', 'variable', 'cash')).toMatch(/outright/i);
    expect(g.state.player.money.units).toBeLessThan(before - price.units);
    // Solicitors and duty come on top, and not much of them.
    expect(g.state.player.money.units).toBeGreaterThan(before - (price.units * 104n) / 100n);
    const row = portfolioView(g.sim).rows[0]!;
    expect(row.property.mortgage.units).toBe(0n);
    expect(row.mortgage.units).toBe(0n);
    expect(row.net.units).toBe(row.rent.units - row.costs.units);
    const estimate = estimateProperty(g.sim, 'flat', 'variable', 'cash');
    expect(estimate.mortgage.units).toBe(0n);
  });

  // The next three follow the behaviour tests on codex/lane-a-completion (3cab8b9).
  it('prices from the city home market and lets for 4 to 6% a year', () => {
    const g = investor('prop-yield');
    const average = g.sim.economy.averageHousePrice('UK', g.state.day, g.state.city)!;
    for (const kind of ['flat', 'house', 'hmo', 'commercial'] as const) {
      const row = estimateProperty(g.sim, kind, 'fixed', 'cash');
      const share = Number(row.value.units) / Number(average.units);
      expect(share).toBeGreaterThan(0.25);
      expect(share).toBeLessThan(4.5);
      const gross = (Number(row.rent.units) * 52) / Number(row.value.units);
      expect(gross).toBeGreaterThanOrEqual(0.0395);
      expect(gross).toBeLessThanOrEqual(0.0605);
    }
  });

  it('allows one property purchase in a calendar month', () => {
    const g = investor('prop-month-limit');
    g.state.player.money = multiply(g.state.player.money, 10);
    expect(buyProperty(g.sim, 'flat', 'fixed', 'cash')).toMatch(/you buy/i);
    expect(buyProperty(g.sim, 'flat', 'fixed', 'cash')).toMatch(/already bought one place this month/i);
    g.state.day += 31;
    expect(buyProperty(g.sim, 'flat', 'fixed', 'cash')).toMatch(/you buy/i);
  });

  it('counts loans on other homes against the income multiple', () => {
    const g = investor('prop-loan-cap');
    g.state.day -= 365 * 12;
    g.state.player.birthDay -= 365 * 12;
    startJob(g.sim, 'office_clerk', 2);
    const first = depositFor(g.sim, 'flat');
    const debt = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 52 * 4.5);
    g.state.property = {
      owned: [{ id: 'existing', kind: 'house', value: debt, mortgage: debt, rateType: 'variable', rentWeekly: debt, costsWeekly: debt, bought: g.state.day }],
      manager: false,
    };
    portfolioView(g.sim);
    settleHome(g.sim);
    expect(depositFor(g.sim, 'flat').units).toBeGreaterThan(first.units);
    expect(buyProperty(g.sim, 'flat')).toMatch(/spoken for|short/i);
    expect(g.state.property.owned).toHaveLength(1);
  });
});
