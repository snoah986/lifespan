import { describe, expect, it } from 'vitest';
import profile from './brixton';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Brixton street profile', () => {
  it('is valid data and is the profile the renderer picks for Brixton', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Brixton");
    expect(profile.slug).toBe("brixton");
    expect(profileForDistrict("Brixton")).toBe(profile);
  });
});
