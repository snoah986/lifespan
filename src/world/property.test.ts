import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { startJob } from '../systems/career';
import { buyProperty, depositFor, estimateProperty, portfolioView, propertyNews, propertyPrice, sellProperty, setPropertyManager, tickProperties } from './property';

const content = loadContentDir('content');

function investor(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), 600);
  s.queue = [];
  return game;
}

describe('property: net cashflow math', () => {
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
    expect(g.state.player.money.units).toBeGreaterThan(before);
    const again = tickProperties(g.sim);
    expect(again).toHaveLength(0);
    expect(g.state.player.money.units).toBe(before + portfolioView(g.sim).totals.net.units);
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
    expect(g.state.player.money.units).toBe(before - price.units);
    const row = portfolioView(g.sim).rows[0]!;
    expect(row.property.mortgage.units).toBe(0n);
    expect(row.mortgage.units).toBe(0n);
    expect(row.net.units).toBe(row.rent.units - row.costs.units);
    const estimate = estimateProperty(g.sim, 'flat', 'variable', 'cash');
    expect(estimate.mortgage.units).toBe(0n);
  });
});
