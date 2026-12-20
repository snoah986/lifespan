import { describe, expect, it } from 'vitest';
import { eraLabel, eraPalette, resolveEraSkin } from './skins';

describe('factory shift era skin for future decades (A-PT-10)', () => {
  it('keeps the latest skin for a date in the 2040s', () => {
    expect(resolveEraSkin(eraPalette(2042)).id).toBe('scanner');
    expect(resolveEraSkin('2040s').id).toBe('scanner');
  });

  it('labels a future date by its real decade, not 2010s-20s', () => {
    expect(eraLabel('2040s')).toBe('2040s');
    expect(eraLabel('2042')).toBe('2040s');
    expect(eraLabel('2035')).toBe('2030s');
    expect(eraLabel('2018')).toBe('2010s–20s');
  });

  it('past decades keep their own labels', () => {
    expect(eraLabel('1980s')).toBe('1970s–80s');
    expect(eraLabel('1960s')).toBe('1950s–60s');
  });
});
