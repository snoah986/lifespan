import { describe, expect, it } from 'vitest';
import profile from './camberwell';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Camberwell street profile', () => {
  it('is valid data and is the profile the renderer picks for Camberwell', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Camberwell");
    expect(profile.slug).toBe("camberwell");
    expect(profileForDistrict("Camberwell")).toBe(profile);
  });
});
