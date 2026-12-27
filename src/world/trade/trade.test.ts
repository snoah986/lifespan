import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { money } from '../../engine/money';
import { addMonths, dayFromYmd } from '../../engine/calendar';
import { currentMonthForEconomy } from '../cityEconomy';
import { openTrade, tickBusinesses, tradeOpenBlocker, tradePlace, unitCost, workTrade, scaleBusiness } from '../business';
import type { BusinessCompany } from '../../engine/state';
import { advice, month, optionsFor, shareOf } from './sums';
import { firmOf, rivalWeeks, tradesOpen, troubleOf, weeksOf } from './firm';
import { ADS, SUPPLIERS, TRADES } from './trades';
import { TRADE_IDS, type TradeId } from './types';

const content = loadContentDir('content');
function rich(seed: string, year = 2005) {
  const game = Game.start(createLifeState(seed, { year: 1980 }, content), content);
  game.state.day = dayFromYmd(year, 3, 1);
  game.state.player.money = money('GBP', 4_800n * 500_000_000n);
  return game;
}
/** Somebody who reads the board. */
function careful(game: Game, c: BusinessCompany): void {
  const sim = game.sim;
  const t = c.trade!;
  const trade = TRADES[t.id];
  const wrong = troubleOf(t);
  if (wrong) workTrade(sim, c.id, 'answer', { answer: wrong.answers[0]!.id });
  const at = tradePlace(sim, c);
  if (t.months === 0 || t.stale * trade.tires > 14) {
    const design: Record<string, string> = {};
    // What people here want, unless it is a poor one.
    trade.slots.forEach((s, i) => { design[s.id] = [...optionsFor(trade, i, at.year)].sort((a, b) => (b.good - b.cost * 0.7 + (b.taste === at.taste ? 4 : 0)) - (a.good - a.cost * 0.7 + (a.taste === at.taste ? 4 : 0)))[0]!.id; });
    try { workTrade(sim, c.id, 'redesign', { design }); } catch { /* not this month */ }
  }
  const says = month(firmOf(c), at);
  if (says.full > 1.12) { if (t.price < 140) workTrade(sim, c.id, 'set', { change: { price: t.price + 10 } }); else if (c.staff < trade.hands * c.units * 1.4) workTrade(sim, c.id, 'staff', { staff: c.staff + 1 }); else if (c.treasury.units > unitCost(sim, c, 1.3).units) scaleBusiness(sim, c.id, 1); }
  else if (says.full < 0.72 && c.staff > 1) workTrade(sim, c.id, 'staff', { staff: c.staff - Math.max(1, Math.round(c.staff * 0.12)) });
}
const run = (id: TradeId, months: number, each: (g: Game, c: BusinessCompany) => void, seed = `trade-${id}`) => {
  const game = rich(seed);
  const c = openTrade(game.sim, id, 'The Test');
  const start = Number(c.treasury.units);
  for (let i = 0; i < months && !c.folded; i++) { each(game, c); game.state.day = addMonths(game.state.day, 1); tickBusinesses(game.sim, currentMonthForEconomy(game.state.day)); }
  const week = Number(weeksOf(game.sim, c, 1).units);
  return { game, c, made: (Number(c.treasury.units) - Number(c.debt.units) - start) / week / TRADES[id].open + (c.folded ? 0 : (c.units - 1) * 0.85) };
};

describe('businesses you run yourself', () => {
  it('has ten that are nothing like each other, with choices in every year', () => {
    expect(TRADE_IDS).toHaveLength(10);
    const names = TRADE_IDS.flatMap((id) => TRADES[id].slots.flatMap((s) => s.options.map((o) => o.label)));
    expect(new Set(names).size).toBeGreaterThan(names.length * 0.93);
    for (const id of TRADE_IDS) {
      expect(TRADES[id].rivals.length, id).toBeGreaterThan(3);
      for (let year = TRADES[id].from ?? 1945; year < 2060; year += 5) TRADES[id].slots.forEach((s, i) => expect(optionsFor(TRADES[id], i, year).length, `${id} ${s.id} ${year}`).toBeGreaterThan(1));
    }
    expect(tradesOpen(1950)).not.toContain('software');
    expect(ADS.length + SUPPLIERS.length).toBe(8);
  });

  it('needs people, and a price nobody laughs at', () => {
    const { game, c } = run('fast_food', 1, () => {});
    const at = tradePlace(game.sim, c);
    const f = firmOf(c);
    expect(month({ ...f, staff: 0 }, at).takings).toBe(0);
    expect(month({ ...f, staff: 0 }, at).profit).toBeLessThan(0);
    const wanted = (price: number) => month({ ...f, trade: { ...f.trade, price } }, at).report.wanted;
    expect(wanted(60)).toBeGreaterThan(wanted(100));
    expect(wanted(100)).toBeGreaterThan(wanted(160) * 1.8);
    expect(advice(f, at)).toBeTruthy();
  });

  it('rewards somebody who reads the board, in every trade, and does not print money', () => {
    const rows = TRADE_IDS.map((id) => {
      const mean = (each: (g: Game, c: BusinessCompany) => void) => [1, 2, 3].reduce((n, k) => n + run(id, 48, each, `${id}-${k}`).made, 0) / 3;
      return { id, careful: mean(careful), careless: mean(() => {}) };
    });
    for (const r of rows) {
      expect(r.careful, r.id).toBeGreaterThan(r.careless + 0.4);
      expect(r.careful, r.id).toBeGreaterThan(0);
      expect(r.careful, r.id).toBeLessThan(8);
    }
  }, 60_000);

  it('hires real people, who are saved and who help', () => {
    const { game, c } = run('pub', 1, () => {});
    workTrade(game.sim, c.id, 'interview', { post: 'bar' });
    const best = [...c.trade!.applicants!.people].sort((a, b) => b.skill - a.skill)[0]!;
    expect(game.state.npcs[best.npcId]).toBeDefined();
    workTrade(game.sim, c.id, 'hire', { npcId: best.npcId });
    expect(c.trade!.team.bar?.npcId).toBe(best.npcId);
    expect(c.trade!.applicants).toBeUndefined();
    workTrade(game.sim, c.id, 'let_go', { post: 'bar' });
    expect(c.trade!.team.bar).toBeUndefined();
  });

  it('gives trouble an answer, and answers for you if you say nothing', () => {
    const { game, c } = run('airline', 3, () => {});
    c.trade!.trouble = { id: 'wheel', month: currentMonthForEconomy(game.state.day) };
    const name = c.reputation;
    game.state.day = addMonths(game.state.day, 1);
    tickBusinesses(game.sim, currentMonthForEconomy(game.state.day));
    expect(c.trade!.trouble?.id).not.toBe('wheel');
    expect(c.reputation).toBeLessThan(name - 15);
  });

  it('can take a rival over, once, and not until nobody is left', () => {
    const { game, c } = run('shop', 13, careful);
    c.treasury = weeksOf(game.sim, c, 5000);
    const r = c.trade!.rivals[0]!;
    const price = rivalWeeks(c, r);
    workTrade(game.sim, c.id, 'look', { name: r.name });
    expect(rivalWeeks(c, r)).toBeLessThanOrEqual(price);
    const share = shareOf(firmOf(c), 'plain');
    const sites = c.units;
    workTrade(game.sim, c.id, 'merge', { terms: { name: r.name, pay: 'cash', called: 'both', people: 'all' } });
    expect(c.units).toBeGreaterThan(sites);
    expect(c.name).toContain(r.name);
    expect(shareOf(firmOf(c), 'plain')).toBeGreaterThan(share);
    expect(() => workTrade(game.sim, c.id, 'merge', { terms: { name: c.trade!.rivals[0]!.name, pay: 'cash', called: 'yours', people: 'all' } })).toThrow(/still joining/);
    delete c.trade!.merging; c.trade!.rivals.length = 1;
    expect(() => workTrade(game.sim, c.id, 'merge', { terms: { name: c.trade!.rivals[0]!.name, pay: 'cash', called: 'yours', people: 'all' } })).toThrow(/nobody else/);
  });

  it('opens another site with people in it, and will not open what does not exist yet', () => {
    const { game, c } = run('gym', 1, () => {});
    c.treasury = unitCost(game.sim, c, 2);
    const staff = c.staff;
    scaleBusiness(game.sim, c.id, 1);
    expect(c.units).toBe(2);
    expect(c.staff).toBeGreaterThan(staff);
    expect(tradeOpenBlocker(rich('early', 1950).sim, 'software', false)).toMatch(/yet/);
  });
});
