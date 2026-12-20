import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { ECONOMY_SECTORS, type CityEconomy } from '../contracts/economy';
import { actionFlow, actionInbox } from '../engine/actions';
import { createLifeState } from '../engine/creation';
import { Game, hashPolicy, playToEnd } from '../engine/game';
import { multiply } from '../engine/money';
import { neighbourhoodEconomyEffects, neighbourhoodProfile } from '../world/neighbourhoods';
import { currentMonthForEconomy, recordBusinessEconomyShock, tickCityEconomy } from '../world/cityEconomy';
import { applyEconomyShock, cityEconomyOf, economyTick, seedCityEconomy, seedWorldEconomy } from './economy';

const content = loadContentDir('content');

function game(seed: string, year = 1995, city: 'london' | 'new_york' | 'berlin' = 'london'): Game {
  const g = Game.start(createLifeState(seed, { year, city }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(35 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 3 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings(s.country, s.day), 1000);
  s.queue = [];
  return g;
}

describe('city × sector economy (A-WS-11)', () => {
  it('seeds every city and all fifteen sectors from the sourced economics packs', () => {
    const g = game('economy-seed', 1995, 'london');
    const world = g.state.worldEconomy!;
    expect(world.cities.map((city) => city.city)).toEqual(['london', 'new_york', 'berlin']);
    for (const city of world.cities) {
      expect(city.year).toBe(1995);
      expect(city.seededFrom.length).toBeGreaterThan(0);
      expect(Object.keys(city.sectors).sort()).toEqual([...ECONOMY_SECTORS].sort());
      for (const sector of ECONOMY_SECTORS) {
        const entry = city.sectors[sector];
        expect(entry.outputBp).toBeGreaterThanOrEqual(100);
        expect(entry.jobsBp).toBeGreaterThanOrEqual(100);
        expect(entry.wageBp).toBeGreaterThanOrEqual(100);
        expect(entry.confidence).toBeGreaterThanOrEqual(-100);
        expect(entry.confidence).toBeLessThanOrEqual(100);
      }
      expect(city.unemploymentBp).toBeGreaterThanOrEqual(0);
      expect(city.unemploymentBp).toBeLessThanOrEqual(10_000);
      expect(Number.isInteger(city.year)).toBe(true);
    }
    const london = world.cities.find((city) => city.city === 'london')!;
    expect(london.seededFrom).toEqual(expect.arrayContaining(['uk_average_weekly_earnings', 'uk_cpi', 'london_weekly_rent', 'london_house_price']));
    expect(london.sectors.manufacturing.wageBp).toBeGreaterThan(10_000);
    expect(london.sectors.tech.outputBp).toBeGreaterThan(london.sectors.manufacturing.outputBp);
    expect(london.sectors.property.outputBp).toBeGreaterThan(10_000);

    const berlin = world.cities.find((city) => city.city === 'berlin')!;
    expect(berlin.seededFrom).toEqual(expect.arrayContaining(['de_average_weekly_earnings', 'de_cpi', 'berlin_weekly_rent', 'berlin_house_price']));

    // At the first modelled year the indices sit at their base level.
    const base = seedCityEconomy(g.sim, 'london', 1945);
    for (const sector of ECONOMY_SECTORS) {
      expect(base.sectors[sector].outputBp).toBe(10_000);
      expect(base.sectors[sector].jobsBp).toBe(10_000);
      expect(base.sectors[sector].wageBp).toBe(10_000);
    }
    expect(base.year).toBe(1945);
  });

  it('ticks every month through the shared action flow and spreads shocks over their months', () => {
    const g = game('economy-tick', 2000, 'london');
    const before = cityEconomyOf(g.sim);
    const beforeOutput = before.sectors.manufacturing.outputBp;
    const tick = economyTick(g.sim);
    expect(tick.outcome?.ok).toBe(true);
    expect(tick.outcome?.outcome).toBe('economy_ticked');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'business', kind: 'economy_tick', ok: true, origin: 'monthly_tick' });
    expect(tick.inbox).toBeUndefined();
    expect(before.sectors.manufacturing.outputBp).not.toBe(beforeOutput);

    const applied = applyEconomyShock(g.sim, {
      scope: 'london',
      sector: 'manufacturing',
      outputBp: -1200,
      jobsBp: -400,
      wageBp: -90,
      confidence: -18,
      months: 3,
      label: 'The docks close',
    });
    expect(applied.outcome?.ok).toBe(true);
    expect(applied.outcome?.outcome).toBe('shock_applied');
    expect(applied.inbox?.title).toBe('Economic shock: manufacturing');
    expect(applied.outcome?.text).toContain('The docks close');
    expect(actionFlow(g.sim).history.at(-1)).toMatchObject({ system: 'business', kind: 'apply_shock', ok: true });
    expect(actionInbox(g.sim).at(-1)?.system).toBe('business');
    const world = g.state.worldEconomy!;
    const shock = world.shocks.at(-1)!;
    expect(shock.actionId).toBe(actionFlow(g.sim).history.at(-1)!.id);
    expect(shock.months).toBe(3);
    expect(shock.startDay).toBe(g.state.day);

    const target = cityEconomyOf(g.sim);
    const beforeShock = target.sectors.manufacturing.outputBp;
    const otherBefore = target.sectors.retail.outputBp;
    economyTick(g.sim);
    expect(target.sectors.manufacturing.outputBp).toBeLessThan(beforeShock);
    expect(target.sectors.retail.outputBp).toBeGreaterThan(otherBefore);

    g.state.day += 31;
    economyTick(g.sim);
    g.state.day += 31;
    economyTick(g.sim);
    expect(target.sectors.manufacturing.outputBp).toBeLessThan(beforeShock);

    g.state.day += 31;
    economyTick(g.sim);
    expect(world.shocks.some((entry) => entry.id === shock.id)).toBe(false);
    const settled = target.sectors.manufacturing.outputBp;
    g.state.day += 31;
    economyTick(g.sim);
    // Once the shock has run its course, its effect on the level stays.
    expect(target.sectors.manufacturing.outputBp).toBeGreaterThan(settled);
  });

  it('applies a business shock exactly once (business ticker owns it, the economy tick skips it)', () => {
    const run = (withShock: boolean) => {
      const g = game('economy-business-shock', 2000, 'london');
      cityEconomyOf(g.sim, 'london');
      if (withShock) recordBusinessEconomyShock(g.sim, 'act_test', { city: 'london', sector: 'retail', outputBp: 600, months: 2 });
      const start = currentMonthForEconomy(g.state.day);
      for (let m = 1; m <= 3; m++) {
        tickCityEconomy(g.sim, start + m);
        economyTick(g.sim);
      }
      return { output: cityEconomyOf(g.sim, 'london').sectors.retail.outputBp, shocks: g.state.worldEconomy!.shocks.length };
    };
    const plain = run(false);
    const shocked = run(true);
    expect(shocked.output - plain.output).toBe(600);
    expect(shocked.shocks).toBe(plain.shocks);
  });

  it('applies a national shock only to the country the player lives in', () => {
    const g = game('economy-national', 2000, 'london');
    const london = cityEconomyOf(g.sim, 'london');
    const newYork = cityEconomyOf(g.sim, 'new_york');
    const londonBefore = london.sectors.defence.outputBp;
    const newYorkBefore = newYork.sectors.defence.outputBp;
    expect(
      applyEconomyShock(g.sim, { scope: 'national', sector: 'defence', outputBp: -900, jobsBp: -300, months: 4 }, { actor: { type: 'system', name: 'war ministry' }, origin: 'npc_decision', announce: false }).outcome?.ok,
    ).toBe(true);
    economyTick(g.sim);
    expect(london.sectors.defence.outputBp).toBeLessThan(londonBefore);
    expect(newYork.sectors.defence.outputBp).toBeGreaterThan(newYorkBefore);
  });

  it('feeds the neighbourhood economy from the city figures', () => {
    const base = seedCityEconomy(game('economy-neigh').sim, 'london', 2000);
    expect(neighbourhoodEconomyEffects()).toEqual({ rentBp: 0, transitBp: 0, opportunityBp: 0, crimeExposureBp: 0, housingAccessBp: 0 });

    const downturn: CityEconomy = {
      ...base,
      unemploymentBp: 1800,
      sectors: Object.fromEntries(
        ECONOMY_SECTORS.map((sector) => [
          sector,
          { ...base.sectors[sector], jobsBp: 7000, outputBp: sector === 'property' ? 5000 : 7000, confidence: -60 },
        ]),
      ) as CityEconomy['sectors'],
    };
    const boom: CityEconomy = {
      ...base,
      unemploymentBp: 200,
      sectors: Object.fromEntries(
        ECONOMY_SECTORS.map((sector) => [
          sector,
          { ...base.sectors[sector], jobsBp: 13_000, outputBp: sector === 'property' ? 20_000 : 13_000, confidence: 50 },
        ]),
      ) as CityEconomy['sectors'],
    };
    const low = neighbourhoodProfile('london', 'Hackney', 2000, [], downturn);
    const high = neighbourhoodProfile('london', 'Hackney', 2000, [], boom);
    const neutral = neighbourhoodProfile('london', 'Hackney', 2000, []);
    expect(low.opportunityBp).toBeLessThan(neutral.opportunityBp);
    expect(low.rentBp).toBeLessThan(neutral.rentBp);
    expect(low.crimeExposureBp).toBeGreaterThan(neutral.crimeExposureBp);
    expect(high.opportunityBp).toBeGreaterThan(low.opportunityBp);
    expect(high.rentBp).toBeGreaterThan(low.rentBp);
    expect(high.crimeExposureBp).toBeLessThan(low.crimeExposureBp);

    // The game passes the live city economy into the profile its systems read.
    const g = game('economy-live-neigh', 2000, 'london');
    const economy = cityEconomyOf(g.sim);
    expect(neighbourhoodEconomyEffects(economy)).not.toEqual({ rentBp: 0, transitBp: 0, opportunityBp: 0, crimeExposureBp: 0, housingAccessBp: 0 });
    expect(g.state.worldEconomy?.cities.find((city) => city.city === 'london')).toBe(economy);
  });

  it('runs a whole life while the economy ticks every month', () => {
    const g = game('economy-life');
    seedWorldEconomy(g.sim);
    applyEconomyShock(g.sim, { scope: 'national', sector: 'finance', outputBp: -800, jobsBp: -200, confidence: -12, months: 8 });
    const done = playToEnd(g, hashPolicy('economy-life'));
    expect(done.state.ended).toBe(true);
    expect(done.state.worldEconomy?.cities).toHaveLength(3);
    expect(done.state.worldEconomy?.shocks).toEqual([]);
    expect(actionFlow(done.sim).history.some((record) => record.system === 'business' && record.kind === 'economy_tick')).toBe(true);
  }, 120_000);
});
