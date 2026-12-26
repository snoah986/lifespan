import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOCIAL_CLASSES } from '../data/london';
import { CITY_PROFILES, COUNTRY_PROFILES, PLAYABLE_CITIES, PLAYABLE_COUNTRIES, cityOfHub, countryOfCity, currencyOfEventHub, homeCityOf, lawAppliesIn } from './countries';
import { CITIES, COUNTRIES, JURISDICTIONS } from './historyTypes';

describe('country registry', () => {
  it('has a profile for every country and city, and they point at each other', () => {
    for (const code of PLAYABLE_COUNTRIES) {
      const c = COUNTRY_PROFILES[code];
      expect(c.code).toBe(code);
      expect(countryOfCity(c.homeCity)).toBe(code);
    }
    for (const id of PLAYABLE_CITIES) {
      const city = CITY_PROFILES[id];
      expect(city.id).toBe(id);
      expect(COUNTRIES).toContain(city.country);
      expect(cityOfHub(city.hub)).toBe(id);
      expect(currencyOfEventHub(city.eventHub)).toBe(COUNTRY_PROFILES[city.country].currency);
    }
  });

  it('recognises planned country codes without exposing an incomplete world to play', () => {
    expect(COUNTRIES).toContain('FR');
    expect(CITIES).toContain('paris');
    expect(COUNTRY_PROFILES).not.toHaveProperty('FR');
    expect(CITY_PROFILES).not.toHaveProperty('paris');
  });

  it('gives every city real neighbourhoods for every class, with no duplicates', () => {
    for (const city of Object.values(CITY_PROFILES)) {
      const all = SOCIAL_CLASSES.flatMap((cls) => city.neighbourhoods[cls]);
      for (const cls of SOCIAL_CLASSES) expect(city.neighbourhoods[cls].length).toBeGreaterThanOrEqual(8);
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it('only lists law jurisdictions the law schema knows, and each belongs to one country', () => {
    const owner = new Map<string, string>();
    for (const c of Object.values(COUNTRY_PROFILES)) {
      for (const j of c.lawJurisdictions) {
        expect(JURISDICTIONS).toContain(j);
        expect(owner.get(j) ?? c.code).toBe(c.code);
        owner.set(j, c.code);
      }
    }
    expect(lawAppliesIn('UK', { country: 'UK', jurisdiction: 'uk' })).toBe(true);
    expect(lawAppliesIn('UK', { country: 'US', jurisdiction: 'us_federal' })).toBe(false);
    expect(homeCityOf('US')).toBe('new_york');
  });
});

/**
 * Ratchet: country-specific branches belong in the registry (or, for wording, in per-country text), not in code.
 * The count may only go down. When you remove some, lower BASELINE to the new count. See
 * docs/COUNTRY_DEPTH_BENCHMARK.md §1.
 */
const BASELINE = 32;
const PATTERN = /'UK' *\| *'US'|'uk' *\| *'us'|[!=]== *'(UK|US|uk|us|london|new_york)'/g;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !name.includes('.test.') && !path.endsWith(join('world', 'countries.ts')) ? [path] : [];
  });
}

describe('hard-coded country checks', () => {
  it(`stay at or below ${BASELINE}`, () => {
    const count = sources(join(__dirname, '..')).reduce((n, file) => n + (readFileSync(file, 'utf8').match(PATTERN)?.length ?? 0), 0);
    expect(count, 'New UK/US/London/New York comparisons were added. Use src/world/countries.ts instead.').toBeLessThanOrEqual(BASELINE);
  });
});
