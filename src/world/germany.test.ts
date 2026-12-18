import { describe, expect, it } from 'vitest';
import { PLAYABLE_CITIES, cityProfile, countryProfile, isNationalLeaderOffice, textVariantOf } from './countries';
import { officeLadder } from '../paths/politicsOffices';
import { givenName, surname } from '../data/names';
import { createRngSet } from '../engine/rng';

describe('Germany (registry stage)', () => {
  it('exists but stays out of the city picker until its economics packs land', () => {
    expect(countryProfile('DE').homeCity).toBe('berlin');
    expect(cityProfile('berlin').playable).toBe(false);
    expect(PLAYABLE_CITIES).not.toContain('berlin');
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
});
