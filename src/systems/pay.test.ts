import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { CAREERS } from '../data/careers';
import { officeIsJob, payShare } from '../data/pay';
import { createLifeState } from '../engine/creation';
import { dayFromYmd } from '../engine/calendar';
import { Game } from '../engine/game';
import { toMajor } from '../engine/money';
import { weeklyWage } from '../engine/sim';
import { POLITICAL_OFFICES } from '../paths/politicsOffices';
import type { City } from '../world/historyTypes';
import { startJob } from './career';
import { homePrice, mortgageRateFor, officeWage } from './finance';
import { starCap, wageShare } from './footballPay';
import { jobMarket } from './jobMarket';
import { commitments, mainOffice, occupationLine } from './week';

const content = loadContentDir('content');
function at(city: City, year: number): Game {
  const g = Game.start(createLifeState(`pay-${city}-${year}`, { year: 1945, city }, content), content);
  g.state.day = dayFromYmd(year, 6, 1);
  g.state.player.birthDay = g.state.day - 35 * 366;
  g.state.player.education = { ...g.state.player.education, stage: 'finished', level: 3 };
  g.state.queue = [];
  return g;
}
const yearly = (g: Game, id: string, level: 0 | 1 | 2) => { startJob(g.sim, id, level); const w = weeklyWage(g.sim); g.state.player.job = undefined; return toMajor(w, g.state.day) * 52; };

describe('what work pays', () => {
  it('is close to the published figures today', () => {
    const uk = at('london', 2025), us = at('new_york', 2024);
    // National medians, lifted by about 14% for the capital.
    for (const [id, pay] of [['programmer', 56_914], ['nurse', 42_300], ['bus_driver', 36_340], ['electrician', 39_647], ['lawyer', 56_977]] as const) expect(Math.abs(yearly(uk, id, 1) / (pay * 1.14) - 1), id).toBeLessThan(0.15);
    for (const [id, pay] of [['programmer', 133_080], ['nurse', 93_600], ['bus_driver', 57_440], ['electrician', 62_350], ['lawyer', 151_160]] as const) expect(Math.abs(yearly(us, id, 1) / (pay * 1.15) - 1), id).toBeLessThan(0.15);
  });

  it('pays every job more at every step, in every country and year', () => {
    for (const c of CAREERS) for (const country of ['UK', 'US', 'DE'] as const) for (const year of [1950, 1977, 2000, 2026, 2060]) {
      const [a, b, d] = ([0, 1, 2] as const).map((l) => payShare(c.id, l, { country, year }));
      expect(a, `${c.id} ${country} ${year}`).toBeGreaterThan(0.2);
      expect(b!).toBeGreaterThan(a!);
      expect(d!).toBeGreaterThan(b!);
    }
  });

  it('puts the same money in the advert and in the pay packet', () => {
    for (const city of ['london', 'new_york', 'berlin'] as const) {
      const g = at(city, 2015);
      const ads = jobMarket(g.sim).vacancies;
      expect(ads.length).toBeGreaterThan(5);
      for (const ad of ads) {
        startJob(g.sim, ad.career.id, ad.level);
        expect(weeklyWage(g.sim).units, `${city} ${ad.career.id}`).toBe(ad.pay.units);
      }
    }
  });

  it('pays a top footballer hundreds of times an ordinary wage now, and hardly more than one in 1955', () => {
    expect(wageShare('UK', 'men', 1, 2025) * starCap(2025)).toBeGreaterThan(500);
    expect(wageShare('UK', 'men', 1, 1955)).toBeLessThan(2);
  });
});

describe('homes and borrowing', () => {
  it('moves the mortgage rate with the bank', () => {
    expect(mortgageRateFor(at('london', 1980).sim, 'variable')).toBeGreaterThan(1200);
    expect(mortgageRateFor(at('london', 2015).sim, 'variable')).toBeLessThan(350);
  });

  it('lets a crash cut future prices and a boom lift them', () => {
    const g = at('london', 2040);
    const plain = homePrice(g.sim).units;
    g.state.world = { ...g.state.world, economy: { cycle: 'crash', sinceDay: 0, confidence: 40, rateBp: 0, wageBp: 0, propertyBp: 0, homeBp: -1800, marketBp: 0, businessBp: 0, heatBp: 0 } };
    expect(Number(homePrice(g.sim).units) / Number(plain)).toBeCloseTo(0.82, 1);
  });
});

describe('a seat as the day job', () => {
  it('pays every office, and comes before anything else in the week', () => {
    const g = at('london', 2015);
    g.state.politics = { ...g.state.politics!, office: { officeId: 'uk_mp', party: 'Labour', from: g.state.day } } as typeof g.state.politics;
    expect(toMajor(officeWage(g.sim), g.state.day) * 52).toBeGreaterThan(50_000);
    expect(mainOffice(g.state)!.title).toBe(occupationLine(g.sim));
    expect(commitments(g.sim).find((c) => c.kind === 'politics')!.label).toBe(mainOffice(g.state)!.title);
    for (const o of POLITICAL_OFFICES) if (o.rank > 0) expect(officeIsJob(o.id), o.id).toBe(true);
  });
});
