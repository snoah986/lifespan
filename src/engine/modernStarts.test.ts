import { describe, expect, it } from 'vitest';
import { createLifeState, MAX_BIRTH_YEAR } from './creation';
import { loadContentDir } from '../content/loader';
import { yearOfDay } from './calendar';

describe('modern New Life starts', () => {
  const content = loadContentDir('content');

  it.each([2020, 2026])('creates a valid life in %i', (year) => {
    const state = createLifeState(`modern-${year}`, { year, city: 'london' }, content);
    expect(yearOfDay(state.day)).toBe(year);
  });

  it('accepts Present 2026 as the newest supported start year', () => {
    expect(MAX_BIRTH_YEAR).toBe(2026);
    expect(() => createLifeState('present-start', { year: 2026, city: 'new_york' }, content)).not.toThrow();
  });

  it('makes the Royal origin a real London royal birth', () => {
    const state = createLifeState('royal-origin', { year: 2026, city: 'london', background: 'royal' }, content);
    expect(state.player.socialClass).toBe('upper');
    expect(state.royalty?.active).toBe(true);
    expect(state.royalty?.line?.length).toBeGreaterThan(0);
  });

  it('maps Street and Affluent backgrounds to distinct family starts', () => {
    const street = createLifeState('street-origin', { year: 2020, city: 'new_york', background: 'street' }, content);
    const affluent = createLifeState('affluent-origin', { year: 2020, city: 'new_york', background: 'affluent' }, content);
    expect(street.player.socialClass).toBe('working');
    expect(affluent.player.socialClass).toBe('upper');
  });
});
