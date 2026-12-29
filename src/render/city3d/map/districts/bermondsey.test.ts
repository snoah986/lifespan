import { describe, expect, it } from 'vitest';
import profile from './bermondsey';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Bermondsey street profile', () => {
  it('is valid data and is the profile the renderer picks for Bermondsey', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Bermondsey");
    expect(profile.slug).toBe("bermondsey");
    expect(profileForDistrict("Bermondsey")).toBe(profile);
  });
});
