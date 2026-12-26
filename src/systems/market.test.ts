import { beforeAll, describe, expect, it } from 'vitest';
import { loadContentDir, type LoadedContent } from '../content/loader';
import { addYears, dayFromIso } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { TURNS } from '../data/market';
import { asking, belongings, buyGood, goodById, sellGood, shopsNow } from './goods';
import { cupboard, doCupboard, marketMonthly, marketNews, outOf, shelf } from './market';

let content: LoadedContent;
beforeAll(() => { content = loadContentDir('content'); });
function life(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1960, city: 'london', sex: 'male' }, content), content);
  g.state.queue = [];
  g.state.day = dayFromIso('1995-03-01');
  g.state.player.birthDay = addYears(g.state.day, -35);
  g.state.player.money = { ...g.state.player.money, units: 900_000_000n };
  delete g.state.market;
  return g;
}
const on = (g: Game, id: string): void => { g.state.market = { now: [{ id, until: g.state.day + 60 }], said: [], had: {} }; };

describe('what goes on in the shops', () => {
  it('comes and goes, is said first, and is not always so', () => {
    const g = life('market-run');
    let said = 0; let so = 0; let most = 0;
    for (let i = 0; i < 480; i++) {
      g.state.day += 30;
      marketMonthly(g.sim);
      const m = g.state.market!;
      most = Math.max(most, m.now.length + m.said.length);
      expect(new Set(m.now.map((n) => shelf(g.state, TURNS.find((t) => t.id === n.id)!.shelf)!.id)).size).toBe(m.now.length);
    }
    for (const l of g.state.log.filter((x) => x.eventId === 'market')) if (l.title !== 'Back to normal') so++;
    said = Object.keys(g.state.market!.had).length;
    expect(most).toBeLessThanOrEqual(2);
    expect(said).toBeGreaterThan(8);
    expect(so).toBeGreaterThan(8);
  });
  it('moves the price, empties the proper shops and leaves the market open', () => {
    const g = life('market-short');
    const roast = goodById(g.sim, 'sunday_roast')!;
    const before = asking(g.sim, roast).units;
    on(g, 'meat');
    expect(asking(g.sim, roast).units).toBeGreaterThan(before);
    expect(outOf(g.state, 'food', 'department')).toMatch(/Sold out/);
    expect(outOf(g.state, 'food', 'market')).toBeUndefined();
    expect(marketNews(g.state)).toHaveLength(1);
  });
  it('pays you more than you gave only while everybody wants one', () => {
    const g = life('market-craze');
    expect(buyGood(g.sim, 'strut_trainers').ok).toBe(true);
    const item = belongings(g.sim)[0]!;
    on(g, 'trainers');
    const had = g.state.player.money.units;
    expect(sellGood(g.sim, item.id).ok).toBe(true);
    expect(g.state.player.money.units - had).toBeGreaterThan(item.paid.units);
    // Buying at the craze's price and selling straight back loses.
    buyGood(g.sim, 'strut_trainers');
    const next = belongings(g.sim)[0]!;
    const then = g.state.player.money.units;
    sellGood(g.sim, next.id);
    expect(g.state.player.money.units - then).toBeLessThan(next.paid.units);
  });
  it('cannot be milked at a cheap shop, craze or not', () => {
    const g = life('market-loop');
    for (const id of [undefined, 'trainers', 'coats']) {
      if (id) on(g, id);
      for (const shop of shopsNow(g.sim)) for (const kind of ['good_coat', 'strut_trainers']) {
        const good = goodById(g.sim, kind)!;
        if (!shop.itemKinds.includes(good.kind)) continue;
        const had = g.state.player.money.units;
        if (!buyGood(g.sim, kind, shop.id).ok) continue;
        sellGood(g.sim, belongings(g.sim).at(-1)!.id);
        expect(g.state.player.money.units, `${shop.id} ${kind}`).toBeLessThan(had);
      }
    }
  });
  it('lets a full cupboard be shared or sold, once', () => {
    const g = life('market-tins');
    expect(doCupboard(g.sim, 'fill').ok).toBe(true);
    expect(cupboard(g.sim)).toHaveLength(0);
    on(g, 'meat');
    g.state.market!.tins = 1;
    expect(cupboard(g.sim).map((d) => d.id)).toEqual(['share', 'sell']);
    expect(doCupboard(g.sim, 'sell').ok).toBe(true);
    expect(doCupboard(g.sim, 'sell').ok).toBe(false);
  });
});
