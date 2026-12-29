import { describe, expect, it } from 'vitest';
import profile from './tottenham';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Tottenham street profile', () => {
  it('is valid data and is the profile the renderer picks for Tottenham', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Tottenham");
    expect(profile.slug).toBe("tottenham");
    expect(profileForDistrict("Tottenham")).toBe(profile);
  });
});
