import { describe, expect, it } from 'vitest';
import { eraLabel, resolveEraSkin } from './skins';

describe('era skins', () => {
  it('labels the sign with the era band of the selected decade', () => {
    expect(eraLabel('1950s')).toBe('1950s–60s');
    expect(eraLabel('1960s')).toBe('1950s–60s');
    expect(eraLabel('1970s')).toBe('1970s–80s');
    expect(eraLabel('1990s')).toBe('1990s–2000s');
    expect(eraLabel('2000s')).toBe('1990s–2000s');
    expect(eraLabel('2010s')).toBe('2010s–20s');
    expect(eraLabel('2020s')).toBe('2010s–20s');
  });

  it('never shows the scanner theme range for a 2010s shift', () => {
    expect(eraLabel('2010s')).not.toContain('1990s');
  });

  it('falls back to the theme range for unknown palettes', () => {
    expect(eraLabel(undefined)).toBe(resolveEraSkin(undefined).decadeLabel);
    expect(eraLabel('enamel')).toBe('1950s–60s');
  });

  it('still maps decades onto the three era looks', () => {
    expect(resolveEraSkin('1950s').id).toBe('enamel');
    expect(resolveEraSkin('1960s').id).toBe('enamel');
    expect(resolveEraSkin('1970s').id).toBe('strip');
    expect(resolveEraSkin('1980s').id).toBe('strip');
    expect(resolveEraSkin('1990s').id).toBe('scanner');
    expect(resolveEraSkin('2010s').id).toBe('scanner');
  });
});
