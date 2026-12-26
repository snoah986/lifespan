import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { foundBusiness } from '../world/business';
import { buyProperty, portfolioView, tickProperties } from '../world/property';
import { startJob } from './career';
import { abroadOffers, moveAbroad, seekWorkAbroad, tiesHere, tiesList } from './emigration';
import { homeOf } from './homeState';

const content = loadContentDir('content');
function adult(seed: string, weeks: number): Game {
  const g = Game.start(createLifeState(seed, { year: 2005, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings('UK', s.day), weeks);
  s.queue = [];
  homeOf(g.sim);
  return g;
}

describe('leaving the country', () => {
  it('lists every tie with its way out, keeps managed lets, and the rent still comes', () => {
    const g = adult('abroad-ties', 3000);
    buyProperty(g.sim, 'flat', 'variable', 'cash');
    const firm = foundBusiness(g.sim, 'Corner Shop', 'retail', multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 100));
    const ties = tiesList(g.sim);
    expect(ties).toHaveLength(2);
    for (const t of ties) t.fix!.run();
    expect(tiesHere(g.sim)).toBeUndefined();
    expect(g.state.business!.companies.find((c) => c.id === firm.id)!.status).toBe('exited');
    expect(moveAbroad(g.sim, 'new_york').ok).toBe(true);
    expect(g.state.country).toBe('US');
    expect(g.state.property!.owned).toHaveLength(1);
    for (let i = 0; i < 12; i++) { g.state.day += 31; tickProperties(g.sim); }
    expect(portfolioView(g.sim).totals.value.currency).toBe('USD');
    expect(g.state.property!.owned[0]!.value.currency).toBe('GBP');
  });

  it('lets somebody without work or money find a job there first, and starts them in it', () => {
    const g = adult('abroad-job', 60);
    g.state.player.job = undefined;
    expect(abroadOffers(g.sim).find((o) => o.city === 'berlin')!.blocker).toBeTruthy();
    for (let i = 0; i < 36 && !abroadOffers(g.sim).find((o) => o.city === 'berlin')!.job; i++) {
      seekWorkAbroad(g.sim, 'berlin');
      expect(seekWorkAbroad(g.sim, 'berlin').ok).toBe(false); // once a month
      g.state.day += 31;
    }
    expect(moveAbroad(g.sim, 'berlin').ok).toBe(true);
    expect(g.state.player.job).toBeTruthy();
  });

  it('takes somebody with a trade straight there', () => {
    const g = adult('abroad-work', 100);
    startJob(g.sim, 'nurse');
    expect(moveAbroad(g.sim, 'new_york').message).toMatch(/find work/);
  });
});
