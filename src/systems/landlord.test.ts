import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { compare, multiply } from '../engine/money';
import { listings } from './homeMarket';
import { homeOf } from './homeState';
import { auctionNow, bid, buySeveral, basketQuote, makeOffer, openLot, stopBidding } from './landlord';

const content = loadContentDir('content');
function rich(seed: string, weeks = 20_000): Game {
  const g = Game.start(createLifeState(seed, { year: 2015, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), weeks);
  s.queue = [];
  homeOf(g.sim);
  return g;
}
const sales = (g: Game) => listings(g.sim).filter((l) => l.tenure === 'sale');

describe('buying to let', () => {
  it('buys several at once for exactly what was quoted, or none at all', () => {
    const g = rich('lets-many');
    const ids = sales(g).slice(0, 4).map((l) => l.id);
    const q = basketQuote(g.sim, ids, 'btl');
    const before = g.state.player.money.units;
    expect(buySeveral(g.sim, ids, 'btl').ok).toBe(true);
    expect(g.state.property!.owned).toHaveLength(4);
    expect(before - g.state.player.money.units).toBe(q.cashNeeded.units);
    const poor = rich('lets-poor', 300);
    expect(buySeveral(poor.sim, sales(poor).map((l) => l.id), 'cash').ok).toBe(false);
    expect(poor.state.property?.owned ?? []).toHaveLength(0);
  });

  it('gives one try at an offer, and holds the seller to it', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const g = rich(`offer-${i}`);
      const l = sales(g)[2]!;
      const asked = l.price.units;
      makeOffer(g.sim, l.id, 10);
      const after = sales(g).find((x) => x.id === l.id)!;
      seen.add(after.offered!);
      expect(after.price.units < asked).toBe(after.offered !== 'refused');
      expect(makeOffer(g.sim, l.id, 5).ok).toBe(false);
    }
    expect(seen.size).toBe(3);
  });

  it('runs an auction to a hammer, near what the lot is worth', () => {
    let won = 0;
    for (let i = 0; i < 10; i++) {
      const g = rich(`auction-${i}`);
      const lot = auctionNow(g.sim).lots[2]!;
      expect(lot.homes.length).toBeGreaterThan(2);
      expect(openLot(g.sim, lot.id, 'cash').ok).toBe(true);
      let turns = 0;
      while (g.state.home!.auction!.live && turns++ < 40) expect(bid(g.sim, turns % 3 === 0).ok).toBe(true);
      const sold = g.state.home!.auction!.sold[0]!;
      expect(sold.to).toBe('you');
      expect(g.state.property!.owned).toHaveLength(lot.homes.length);
      expect(compare(sold.price, multiply(lot.worth, 0.68))).toBeGreaterThan(0);
      expect(compare(sold.price, multiply(lot.worth, 1.2))).toBeLessThan(0);
      if (compare(sold.price, lot.worth) < 0) won++;
      const back = Game.load(g.save(), content);
      expect(auctionNow(back.sim).sold).toHaveLength(1);
      expect(openLot(back.sim, lot.id, 'cash').ok).toBe(false);
    }
    expect(won).toBeGreaterThan(2);
    const g = rich('auction-walk');
    const lot = auctionNow(g.sim).lots[0]!;
    openLot(g.sim, lot.id, 'cash');
    expect(stopBidding(g.sim).ok).toBe(true);
    expect(g.state.property?.owned ?? []).toHaveLength(0);
  });
});
