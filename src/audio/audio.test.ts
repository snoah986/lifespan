import { describe, expect, it } from 'vitest';
import { SFX_NOTES, clampVolume, eraMusicNotes } from './audio';

describe('sound (B-S-01)', () => {
  it('defines a cue for every sound event', () => {
    for (const name of ['card', 'choice', 'moneyIn', 'moneyOut', 'death'] as const) {
      expect(SFX_NOTES[name].notes.length).toBeGreaterThan(0);
      expect(SFX_NOTES[name].ms).toBeGreaterThan(0);
    }
  });

  it('gives each era its own music bed', () => {
    expect(eraMusicNotes(1955)).not.toEqual(eraMusicNotes(1985));
    expect(eraMusicNotes(1985)).not.toEqual(eraMusicNotes(2020));
    expect(eraMusicNotes(2020).length).toBeGreaterThan(2);
  });

  it('clamps volume to 0..1', () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(0.5);
  });
});
