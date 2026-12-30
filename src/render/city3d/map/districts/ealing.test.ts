import { describe, expect, it } from 'vitest';
import profile from './ealing';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';
import { characterFromProfile } from '../character';

describe('Ealing street profile', () => {
  it('is valid data and is the profile the renderer picks for Ealing', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Ealing");
    expect(profile.slug).toBe("ealing");
    expect(profileForDistrict("Ealing")).toBe(profile);
  });

  it('has its own street finish: pale stucco bays, buff paving and mature trees', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.street).toMatchObject({ paving: '#c2b59b', kerb: '#a99c84', bay: 'stucco', verge: 0 });
    expect(profile.street!.trees).toBeGreaterThan(1);
    const town = characterFromProfile(profile);
    expect(town.bay).toBe('stucco');
    expect(town.paving).toBe('#c2b59b');
    expect(town.kerb).toBe('#a99c84');
    expect(town.trees).toBe(profile.street!.trees);
  });
});
