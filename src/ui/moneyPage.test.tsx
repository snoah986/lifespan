import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { createNpc } from '../engine/sim';
import { startJob } from '../systems/career';
import { contribute, householdAccount, weeklyCosts, weeklyIncome, withdraw } from '../systems/finance';
import { partnerState } from '../systems/partner';
import { MoneyPage } from './MoneyPage';
import { inboxCount, needsAnswer } from './inboxModel';

const content = loadContentDir('content');

function worker(seed: string, age = 35): Game {
  const g = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round((age + 0.4) * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished' };
  s.queue = [];
  startJob(g.sim, 'office_clerk');
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), 20);
  return g;
}

describe('Money', () => {
  it('adds up: the lines are the account', () => {
    const g = worker('money-sum');
    createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.player.birthDay, bond: 'spouse', relationship: 70 });
    createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 2000, relation: 'child', bond: 'family' });
    partnerState(g.sim)!.work = { title: 'nurse', pay: 1, status: 'full' };
    const a = householdAccount(g.sim);
    const total = (ls: typeof a.in) => ls.reduce((t, l) => t + l.weekly.units, 0n);
    expect(total(a.in)).toBe(weeklyIncome(g.sim).units);
    expect(total(a.out)).toBe(weeklyCosts(g.sim).units);
    const html = renderToStaticMarkup(createElement(MoneyPage, { game: g, onChange: () => {}, onPage: () => {} }));
    expect(html).toContain('Your partner’s wage');
    expect(html).toContain('Your child');
  });

  it('gives savings back, and a pension only when it is time', () => {
    const g = worker('money-out');
    const cash = g.state.player.money.units;
    const lump = multiply(g.state.player.money, 0.25);
    contribute(g.sim, 'savings', lump);
    contribute(g.sim, 'pensionPot', lump);
    expect(withdraw(g.sim, 'savings', lump)).toBe(true);
    expect(withdraw(g.sim, 'pensionPot', lump)).toBe(false);
    g.state.player.birthDay -= 25 * 365;
    expect(withdraw(g.sim, 'pensionPot', lump)).toBe(true);
    expect(g.state.player.money.units).toBe(cash);
  });

  it('writes about the household account only when something changed', () => {
    const g = worker('money-bills');
    for (let i = 0; i < 36; i++) {
      while (g.currentCard) { const c = g.currentCard; if (c.choices.length && !c.outcome) g.choose(c.choices.find((x) => !x.disabled)!.id); g.acknowledge(); }
      g.advance('month');
    }
    const bills = g.state.inbox.filter((i) => /^Household account/.test(i.sender)).length;
    expect(bills).toBeGreaterThanOrEqual(1);
    expect(bills).toBeLessThan(8);
  });

  it('counts what is waiting for an answer', () => {
    const g = worker('money-wait');
    createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.player.birthDay, bond: 'spouse', relationship: 70 });
    const before = inboxCount(g.sim);
    partnerState(g.sim)!.wishes = [{ kind: 'away', asked: g.state.day, by: g.state.day + 100 }];
    expect(needsAnswer(g.sim).map((w) => w.page)).toContain('family');
    expect(inboxCount(g.sim)).toBe(before + 1);
  });
});
