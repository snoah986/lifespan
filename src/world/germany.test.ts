import { describe, expect, it } from 'vitest';
import { PLAYABLE_CITIES, cityProfile, countryProfile, isNationalLeaderOffice, neighbourhoodsOf, textVariantOf } from './countries';
import { neighbourhoodProfile as profile } from './neighbourhoods';
import { historicalArea } from './areas';
import { officeLadder } from '../paths/politicsOffices';
import { givenName, surname } from '../data/names';
import { createRngSet } from '../engine/rng';
import { dayFromIso } from '../engine/calendar';
import { DEM, formatMoney, money } from '../engine/money';
import { loadContentDir } from '../content/loader';
import { Economy } from './economy';
import { Game } from '../engine/game';
import { createLifeState } from '../engine/creation';

describe('Germany', () => {
  it('is playable from Berlin', () => {
    expect(countryProfile('DE').homeCity).toBe('berlin');
    expect(cityProfile('berlin').playable).toBe(true);
    expect(PLAYABLE_CITIES).toContain('berlin');
  });

  it('narrates in British English and pays in the mark lineage', () => {
    expect(textVariantOf('de')).toBe('uk');
    expect(countryProfile('DE').currency).toBe('DEM');
  });

  it('has a full political ladder ending at the chancellorship', () => {
    const ladder = officeLadder('DE');
    expect(ladder[0]!.rank).toBe(0);
    const top = ladder.at(-1)!;
    expect(top.id).toBe('de_chancellor');
    expect(top.historyOffice && isNationalLeaderOffice(top.historyOffice)).toBe(true);
  });

  it('names Germans with German names', () => {
    const rng = createRngSet('de-names').npc;
    expect(['Peter', 'Klaus', 'Hans', 'Jürgen', 'Dieter', 'Günther', 'Horst', 'Manfred', 'Uwe', 'Wolfgang', 'Werner', 'Rolf', 'Michael', 'Bernd', 'Helmut', 'Rainer']).toContain(givenName('de', 'male', 1948, rng));
    expect(surname('de', rng)).toMatch(/^[A-ZÄÖÜ]/);
  });

  it('prices German lives in Reichsmark, Deutsche Mark and euro from sourced packs', () => {
    const economy = new Economy(loadContentDir('content').economics);
    const fmt = (iso: string) => formatMoney(economy.averageWeeklyEarnings('DE', dayFromIso(iso)), { date: dayFromIso(iso) });
    expect(fmt('1946-07-01')).toMatch(/^RM /);
    expect(fmt('1975-07-01')).toMatch(/^DM /);
    expect(fmt('2010-07-01')).toMatch(/^€/);
    // SGB VI Anlage 1: DM 6,101 a year in 1960, about DM 116.90 a week.
    const w1960 = economy.averageWeeklyEarnings('DE', dayFromIso('1960-07-01'));
    expect(Number(w1960.units / DEM.PFENNIG)).toBeCloseTo(11690, -1);
    // A hundred 1960 marks buy what roughly €270 bought in 2023 (Destatis CPI, spliced series).
    const real = economy.inflate(money('DEM', 100n * DEM.MARK), dayFromIso('1960-07-01'), dayFromIso('2023-07-01'));
    expect(Number(real.units / DEM.EURO_CENT) / 100).toBeGreaterThan(250);
    expect(Number(real.units / DEM.EURO_CENT) / 100).toBeLessThan(300);
    // Bretton Woods: DM 4.20 to the dollar in 1955.
    expect(economy.rateBp('DE', 'dem_per_usd', dayFromIso('1955-07-01'))).toBeCloseTo(42107, -1);
  });

  it('opens East Berlin districts only after reunification and gentrifies Kreuzberg from 1990', () => {
    expect(neighbourhoodsOf('berlin', 1975).working).not.toContain('Prenzlauer Berg');
    expect(neighbourhoodsOf('berlin', 1991).working).toContain('Prenzlauer Berg');
    expect(neighbourhoodsOf('berlin').working).toContain('Friedrichshain');
    const content = loadContentDir('content');
    const neighbourhoodProfile = (city: 'berlin', name: string, year: number, laws: string[] = []) => profile(city, name, year, laws, undefined, historicalArea(content, city, name, year));
    expect(neighbourhoodProfile('berlin', 'Kreuzberg', 1980).rentBp).toBeLessThan(0);
    expect(neighbourhoodProfile('berlin', 'Kreuzberg', 2015).rentBp).toBeGreaterThan(neighbourhoodProfile('berlin', 'Kreuzberg', 1980).rentBp);
    const capped = neighbourhoodProfile('berlin', 'Kreuzberg', 2020, ['de_berlin_rent_cap_2020']);
    expect(capped.rentBp).toBeLessThan(neighbourhoodProfile('berlin', 'Kreuzberg', 2020).rentBp);
  });

  it('puts conditional laws without an extra break condition into force', () => {
    const content = loadContentDir('content');
    const game = Game.start(createLifeState('de-laws', { year: 1990, city: 'berlin' }, content), content);
    expect(game.state.activeLaws).toContain('de_bafoeg_1971');
    expect(game.state.activeLaws).toContain('de_marriage_reform_1977');
  });
});
