import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { startVenture } from '../systems/venture';
import { buyMarketAsset, buyPosition, foundBusiness, ipo, openOption } from '../world/business';
import { buyProperty, portfolioNetWorth } from '../world/property';
import { recordAnnal } from './annals';
import { buildChronicle } from './chronicle';
import { createLifeState } from './creation';
import { Game } from './game';
import { formatMoney, multiply } from './money';
import { netWorth } from './sim';
import { estateValue, worthOf } from './worth';

const content = loadContentDir('content');

function rich(seed: string, city: 'london' | 'new_york' | 'berlin' = 'london'): Game {
  const g = Game.start(createLifeState(seed, { year: 1995, city }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - 35 * 365;
  s.player.education = { ...s.player.education, stage: 'finished' };
  s.queue = [];
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings(s.country, s.day), 3000);
  return g;
}

describe('one net worth (playtest bug 7)', () => {
  it('buying things moves money between the parts and leaves the total where it was', () => {
    for (const city of ['london', 'new_york', 'berlin'] as const) {
      const g = rich(`worth-${city}`, city);
      const awe = g.sim.economy.averageWeeklyEarnings(g.state.country, g.state.day);
      const near = (a: bigint, b: bigint, weeks: number) => expect(Math.abs(Number(a - b))).toBeLessThan(Number(awe.units) * weeks);
      let before = estateValue(g.sim).units;
      // Shares priced in somebody else's money count too.
      buyMarketAsset(g.sim, 'us_technology', multiply(awe, 100));
      buyMarketAsset(g.sim, 'uk_property', multiply(awe, 100));
      near(estateValue(g.sim).units, before, 0.1);
      expect(Number(worthOf(g.sim).shares.units)).toBeGreaterThan(Number(awe.units) * 199);
      before = estateValue(g.sim).units;
      buyProperty(g.sim, 'flat', 'variable', 'cash');
      expect(portfolioNetWorth(g.sim).units).toBeGreaterThan(0n);
      expect(estateValue(g.sim).units).toBeLessThanOrEqual(before);
      expect(Number(estateValue(g.sim).units)).toBeGreaterThan(Number(before) * 0.9); // fees only
      before = estateValue(g.sim).units;
      openOption(g.sim, 'us_broad_market', 'call', 1);
      near(estateValue(g.sim).units, before, 0.1);
      startVenture(g.sim, 'Tiny Tools', 'a calendar', false);
      g.state.venture!.valuationWeeks = 5000;
      near(worthOf(g.sim).startup.units, multiply(awe, 50 * g.state.venture!.equityPct).units, 0.1);
    }
  });

  it('counts listed shares in your own company once', () => {
    const g = rich('worth-own-shares');
    const awe = g.sim.economy.averageWeeklyEarnings(g.state.country, g.state.day);
    const c = foundBusiness(g.sim, 'Corner Shop', 'retail', multiply(awe, 500));
    ipo(g.sim, c.id, 20);
    const before = estateValue(g.sim).units;
    buyPosition(g.sim, c.id, 'public_stock', multiply(awe, 20));
    expect(Math.abs(Number(estateValue(g.sim).units - before))).toBeLessThan(Number(awe.units) / 10);
  });

  it('is the figure in the yearly record and in the Chronicle', () => {
    const g = rich('worth-pages');
    buyProperty(g.sim, 'flat', 'variable', 'cash');
    const s = g.state;
    const total = estateValue(g.sim);
    expect(total.units).toBeGreaterThan(netWorth(s.player).units);
    recordAnnal(g.sim, 35);
    expect(s.annals!.at(-1)!.estate).toEqual(total);
    s.player.deathDay = s.day;
    const box = buildChronicle(s).infobox.find((row) => row.label === 'Net worth at death')!;
    expect(box.value).toBe(formatMoney(total, { date: s.day }));
  });
});
