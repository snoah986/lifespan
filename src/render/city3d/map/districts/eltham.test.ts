import { describe, expect, it } from 'vitest';
import profile from './eltham';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Eltham street profile', () => {
  it('is valid data and is the profile the renderer picks for Eltham', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Eltham");
    expect(profile.slug).toBe("eltham");
    expect(profileForDistrict("Eltham")).toBe(profile);
  });
});
