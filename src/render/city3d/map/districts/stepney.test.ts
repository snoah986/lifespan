import { describe, expect, it } from 'vitest';
import profile from './stepney';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Stepney street profile', () => {
  it('is valid data and is the profile the renderer picks for Stepney', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Stepney");
    expect(profile.slug).toBe("stepney");
    expect(profileForDistrict("Stepney")).toBe(profile);
  });
});
