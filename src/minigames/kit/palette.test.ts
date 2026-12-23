import { describe, expect, it } from 'vitest';
import { CITY_KEYS, DECADES, cityKey, decadeOf, decadePalette, luminance, mixColor, pickPalette, readableInk, shadeColor, withAlpha } from './palette';

describe('kit palette', () => {
  it('maps years to decade bands', () => {
    expect(decadeOf(1945)).toBe('1950s');
    expect(decadeOf(1959)).toBe('1950s');
    expect(decadeOf(1960)).toBe('1960s');
    expect(decadeOf(1979)).toBe('1970s');
    expect(decadeOf(1980)).toBe('1980s');
    expect(decadeOf(1989)).toBe('1980s');
    expect(decadeOf(1990)).toBe('1990s');
    expect(decadeOf(2000)).toBe('2000s');
    expect(decadeOf(2010)).toBe('2010s');
    expect(decadeOf(2020)).toBe('2020s');
    expect(decadeOf(2099)).toBe('2020s');
    expect(decadeOf(Number.NaN)).toBe('1960s');
    expect(DECADES).toHaveLength(8);
  });

  it('normalises city names', () => {
    expect(cityKey('london')).toBe('london');
    expect(cityKey('New York')).toBe('new_york');
    expect(cityKey('new_york')).toBe('new_york');
    expect(cityKey('NYC')).toBe('new_york');
    expect(cityKey('berlin')).toBe('berlin');
    expect(cityKey('Berlin')).toBe('berlin');
    expect(cityKey('Paris')).toBe('london');
    expect(cityKey(undefined)).toBe('london');
    expect(CITY_KEYS).toEqual(['london', 'new_york', 'berlin']);
  });

  it('is deterministic and gives each decade its own colours', () => {
    const a = pickPalette(1962, 'london');
    const b = pickPalette(1962, 'london');
    expect(a).toEqual(b);
    const eighties = pickPalette(1985, 'london');
    expect(eighties.skyTop).not.toBe(a.skyTop);
    expect(pickPalette(1985, 'london').accent).not.toBe(pickPalette(1995, 'london').accent);
  });

  it('gives each city its own flavour', () => {
    const london = decadePalette(1975, 'london');
    const ny = decadePalette(1975, 'new york');
    const berlin = decadePalette(1975, 'berlin');
    expect(london.wall).not.toBe(ny.wall);
    expect(berlin.accentAlt).not.toBe(ny.accentAlt);
    expect(london.city).toBe('london');
    expect(ny.city).toBe('new_york');
  });

  it('darkens for night and cools for rain', () => {
    const day = pickPalette(1965, 'london');
    const night = pickPalette(1965, 'london', { night: true });
    const rain = pickPalette(1965, 'london', { rain: true });
    const both = pickPalette(1965, 'london', { night: true, rain: true });
    expect(luminance(night.skyTop)).toBeLessThan(luminance(day.skyTop));
    expect(luminance(night.ground)).toBeLessThan(luminance(day.ground));
    expect(night.night).toBe(true);
    expect(rain.rain).toBe(true);
    expect(both.night && both.rain).toBe(true);
    expect(rain.ground).not.toBe(day.ground);
  });

  it('mixes, shades and converts colours', () => {
    expect(mixColor('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixColor('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(shadeColor('#808080', 0.5)).toBe('#404040');
    expect(withAlpha('#ff0000', 0.5)).toBe('rgba(255,0,0,0.500)');
    expect(readableInk('#ffffff')).toBe('#17130d');
    expect(readableInk('#000000')).toBe('#f4eedf');
  });

  it('keeps every palette readable: text contrasts with its panel', () => {
    for (const year of [1955, 1965, 1975, 1985, 1995, 2005, 2015, 2025]) {
      for (const city of CITY_KEYS) {
        for (const weather of [{}, { night: true }, { rain: true }, { night: true, rain: true }]) {
          const p = pickPalette(year, city, weather);
          const diff = Math.abs(luminance(p.text) - luminance(p.panel));
          expect(diff, `${year} ${city} ${JSON.stringify(weather)}`).toBeGreaterThan(0.2);
          expect(p.skins.length).toBeGreaterThan(3);
          expect(p.tops.length).toBeGreaterThan(2);
        }
      }
    }
  });
});
