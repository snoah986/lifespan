import { describe, expect, it } from 'vitest';
import { ERA_IDS, eraFromYear, type Era } from '../../contracts/render';
import {
  CITY_TINTS,
  ERAS,
  ERA_PALETTES,
  SEASONS,
  STREET_CITIES,
  WEATHERS,
  luminance,
  resolvePalette,
} from './palette';

describe('era palettes', () => {
  it('has a palette for every era, and none invented', () => {
    expect([...ERAS].sort()).toEqual([...ERA_IDS].sort());
    for (const era of ERAS) {
      const palette = ERA_PALETTES[era];
      expect(palette.id).toBe(era);
      expect(palette.label.length).toBeGreaterThan(0);
      expect(Number.isInteger(palette.ink)).toBe(true);
      expect(palette.carColors.length).toBeGreaterThan(0);
    }
  });

  it('buckets years into decades and the future', () => {
    const cases: Array<[number, Era]> = [
      [1945, '1940s'],
      [1949, '1940s'],
      [1958, '1950s'],
      [1969, '1960s'],
      [1977, '1970s'],
      [1989, '1980s'],
      [1994, '1990s'],
      [2003, '2000s'],
      [2012, '2010s'],
      [2026, '2020s'],
      [2030, 'future'],
      [2099, 'future'],
    ];
    for (const [year, era] of cases) expect(eraFromYear(year)).toBe(era);
  });

  it('keeps era ink dark against the sign colour so labels stay legible', () => {
    for (const era of ERAS) {
      const palette = ERA_PALETTES[era];
      expect(luminance(palette.ink)).toBeLessThan(luminance(palette.sign) + 0.001);
    }
  });

  it('gives each era distinct building colours', () => {
    const walls = new Set(ERAS.map((era) => ERA_PALETTES[era].wall));
    expect(walls.size).toBeGreaterThan(5);
  });
});

describe('season and weather', () => {
  it('turns the foliage for every season', () => {
    const foliage = new Set(SEASONS.map((season) => resolvePalette('1950s', season, 'clear').foliage));
    expect(foliage.size).toBe(SEASONS.length);
  });

  it('mixes the sky away from clear for every non-clear weather', () => {
    for (const weather of WEATHERS) {
      const look = resolvePalette('1970s', 'summer', weather);
      expect(look.weather).toBe(weather);
      if (weather !== 'clear') {
        expect(look.sky).not.toBe(resolvePalette('1970s', 'summer', 'clear').sky);
      }
    }
  });

  it('carries the weather through to the resolved palette', () => {
    for (const weather of WEATHERS) {
      expect(resolvePalette('1990s', 'winter', weather).weather).toBe(weather);
    }
    expect(resolvePalette('1990s', 'winter', 'snow').snow).toBeGreaterThan(0);
  });

  it('is deterministic for the same era, season and weather', () => {
    expect(resolvePalette('2020s', 'spring', 'overcast')).toEqual(
      resolvePalette('2020s', 'spring', 'overcast'),
    );
  });
});

describe('city looks', () => {
  it('defaults to London and matches the three-argument call', () => {
    expect(STREET_CITIES).toEqual(['london', 'new_york', 'berlin']);
    expect(resolvePalette('1970s', 'summer', 'clear')).toEqual(
      resolvePalette('1970s', 'summer', 'clear', 'london'),
    );
    expect(resolvePalette('1970s', 'summer', 'clear').city).toBe('london');
    expect(CITY_TINTS.london).toBeNull();
  });

  it('gives each city its own walls, paving and accent in every era', () => {
    for (const era of ERAS) {
      const looks = STREET_CITIES.map((city) => resolvePalette(era, 'autumn', 'overcast', city));
      expect(looks.map((p) => p.city)).toEqual([...STREET_CITIES]);
      expect(new Set(looks.map((p) => p.wall)).size).toBe(3);
      expect(new Set(looks.map((p) => p.pavement)).size).toBe(3);
      expect(new Set(looks.map((p) => p.accent)).size).toBeGreaterThanOrEqual(2);
      expect(looks[0]!.id).toBe(era);
      expect(looks[0]!.wall).toBe(ERA_PALETTES[era].wall);
      expect(looks[1]!.carColors.length).toBeGreaterThan(looks[0]!.carColors.length);
    }
  });

  it('keeps every city palette legible and deterministic', () => {
    for (const era of ERAS) {
      for (const city of STREET_CITIES) {
        for (const weather of WEATHERS) {
          const palette = resolvePalette(era, 'winter', weather, city);
          expect(luminance(palette.ink)).toBeLessThan(luminance(palette.sign) + 0.001);
          expect(resolvePalette(era, 'winter', weather, city)).toEqual(palette);
        }
      }
    }
  });
});
