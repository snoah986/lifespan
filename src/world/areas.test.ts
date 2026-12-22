import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game, firstChoicePolicy } from '../engine/game';
import { dayFromYmd } from '../engine/calendar';
import { neighbourhoodsOf } from './countries';
import { areaNow, areasFor, historicalArea, lastSourcedYear } from './areas';
import { districtsNextTo, pushArea, tickStreets } from './streets';
import type { City } from './historyTypes';

const content = loadContentDir('content');
const CITIES: City[] = ['london', 'new_york', 'berlin'];

describe('district economies (A-CR-02)', () => {
  it('covers every playable district of all three cities, 1945 to 2026, with sources', () => {
    for (const city of CITIES) {
      expect(lastSourcedYear(content, city)).toBe(2026);
      for (const year of [1950, 1975, 1995, 2015, 2026]) {
        const lists = neighbourhoodsOf(city, year);
        for (const d of [...lists.working, ...lists.middle, ...lists.upper]) {
          expect(historicalArea(content, city, d, year), `${city} ${d} ${year}`).toBeDefined();
        }
      }
    }
    expect(content.crimeAreas.every((p) => p.areas.every((a) => a.sources.length > 0 && a.confidence === 'low'))).toBe(true);
    expect(historicalArea(content, 'berlin', 'Friedrichshain', 1980)).toBeUndefined();
  });

  it('follows the history the research supports', () => {
    const v = (city: City, d: string, y: number) => historicalArea(content, city, d, y)!;
    // New York: abandonment in the 1970s, a peak in 1990, a long fall.
    expect(v('new_york', 'South Bronx', 1990).violenceBp).toBeGreaterThan(v('new_york', 'South Bronx', 1955).violenceBp * 2);
    expect(v('new_york', 'South Bronx', 2010).violenceBp).toBeLessThan(v('new_york', 'South Bronx', 1990).violenceBp / 1.5);
    // London: unemployment peaks in the 1980s; Hackney gentrifies after it.
    expect(v('london', 'Hackney', 1985).deprivationBp).toBeGreaterThan(v('london', 'Hackney', 1960).deprivationBp);
    expect(v('london', 'Hackney', 2020).gentrificationBp).toBeGreaterThan(v('london', 'Hackney', 1990).gentrificationBp + 3000);
    // Berlin: Prenzlauer Berg changes hands first.
    expect(v('berlin', 'Prenzlauer Berg', 2010).gentrificationBp).toBeGreaterThan(v('berlin', 'Wedding', 2010).gentrificationBp);
    // Rich and poor streets differ in every city.
    expect(v('london', 'Kensington', 2015).violenceBp).toBeLessThan(v('london', 'Tottenham', 2015).violenceBp / 2);
  });

  it('simulates after the last sourced year: moves, stays in range, same seed same city', () => {
    const run = (seed: string, to: number, unemploymentBp = 500, welfareBp = 0) => areasFor({
      content, seed, city: 'london', welfareBp, policeBp: 0, neighbours: (d) => districtsNextTo(content, 'london', d), contested: () => 0,
      economy: { city: 'london', year: 2026, sectors: {}, unemploymentBp, seededFrom: [] } as never,
    }, to);
    const a = run('one', 2070);
    expect(a).toEqual(run('one', 2070));
    expect(a).not.toEqual(run('two', 2070));
    expect(a.every((x) => x.simulated && x.year === 2070)).toBe(true);
    for (const x of a) for (const k of ['deprivationBp', 'violenceBp', 'policingBp', 'youthServicesBp', 'gentrificationBp'] as const) {
      expect(x[k]).toBeGreaterThanOrEqual(0);
      expect(x[k]).toBeLessThanOrEqual(10_000);
    }
    const mean = (xs: typeof a, k: 'deprivationBp' | 'violenceBp' | 'youthServicesBp') => xs.reduce((n, x) => n + x[k], 0) / xs.length;
    // A slump makes the city poorer and rougher; paying for youth work does the reverse.
    expect(mean(run('one', 2045, 1500), 'deprivationBp')).toBeGreaterThan(mean(run('one', 2045), 'deprivationBp') + 500);
    expect(mean(run('one', 2045, 1500), 'violenceBp')).toBeGreaterThan(mean(run('one', 2045), 'violenceBp'));
    expect(mean(run('one', 2045, 500, 4000), 'youthServicesBp')).toBeGreaterThan(mean(run('one', 2045), 'youthServicesBp'));
  });

  it('runs inside a life, survives a save, and a save without it loads and picks it up', () => {
    const g = Game.start(createLifeState('areas-life', { year: 2005, city: 'london' }, content), content);
    for (let i = 0; i < 12; i++) {
      while (g.currentCard) {
        if (g.currentCard.choices.length && !g.currentCard.outcome) g.choose(firstChoicePolicy(g.currentCard, g));
        g.acknowledge();
      }
      g.step();
    }
    expect(g.state.crimeWorld!.areas.length).toBe(30);
    const home = g.state.player.neighbourhood;
    expect(Object.values(g.state.streets!.lived).reduce((a, b) => a + b, 0)).toBeGreaterThan(700);
    const again = Game.load(g.save(), content);
    expect(again.state.crimeWorld).toEqual(g.state.crimeWorld);
    expect(again.state.streets).toEqual(g.state.streets);

    const old = JSON.parse(g.save()) as { crimeWorld?: unknown; streets?: unknown };
    delete old.crimeWorld;
    delete old.streets;
    const legacy = Game.load(JSON.stringify(old), content);
    expect(areaNow(legacy.sim, home)).toBeDefined();
    legacy.step();
    expect(legacy.state.crimeWorld!.areas.length).toBe(30);
    expect(legacy.state.streets!.grewUp.length).toBeGreaterThan(0);
  });

  it('keeps the city on history until its last year, while the player’s own streets carry their mark', () => {
    const g = Game.start(createLifeState('areas-push', { year: 1990, city: 'berlin' }, content), content);
    tickStreets(g.sim, 30);
    const before = areaNow(g.sim, 'Neukölln')!;
    pushArea(g.sim, 'Neukölln', { violence: 600 });
    expect(areaNow(g.sim, 'Neukölln')!.violenceBp).toBe(before.violenceBp + 600);
    expect(areaNow(g.sim, 'Wedding')).toEqual(g.state.crimeWorld!.areas.find((a) => a.district === 'Wedding'));
    g.state.day = dayFromYmd(1998, 1, 5);
    tickStreets(g.sim, 7);
    const later = areaNow(g.sim, 'Neukölln')!;
    expect(later.violenceBp).toBeLessThan(historicalArea(content, 'berlin', 'Neukölln', 1998)!.violenceBp + 600);
    expect(g.state.crimeWorld!.areas.every((a) => !a.simulated)).toBe(true);
  });
});
