import { describe, expect, it } from 'vitest';
import profile from './finchley';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';
import { characterFromProfile } from '../character';

describe('Finchley street profile', () => {
  it('is valid data and is the profile the renderer picks for Finchley', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Finchley");
    expect(profile.slug).toBe("finchley");
    expect(profileForDistrict("Finchley")).toBe(profile);
  });

  it('has its own street finish: hedge-lined avenues, grass verges and grey paving', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.street).toMatchObject({ paving: '#b6b2a8', kerb: '#9e9a90', bay: 'wall' });
    expect(profile.street!.hedges).toBeGreaterThanOrEqual(0.6);
    expect(profile.street!.verge).toBeGreaterThan(0.5);
    const town = characterFromProfile(profile);
    expect(town.hedges).toBe(profile.street!.hedges);
    expect(town.verge).toBe(profile.street!.verge);
    expect(town.paving).toBe('#b6b2a8');
  });
});
