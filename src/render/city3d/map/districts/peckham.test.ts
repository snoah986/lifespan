import { describe, expect, it } from 'vitest';
import profile from './peckham';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Peckham street profile', () => {
  it('is valid data and is the profile the renderer picks for Peckham', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Peckham");
    expect(profile.slug).toBe("peckham");
    expect(profileForDistrict("Peckham")).toBe(profile);
  });
});
