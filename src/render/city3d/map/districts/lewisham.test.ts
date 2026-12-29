import { describe, expect, it } from 'vitest';
import profile from './lewisham';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Lewisham street profile', () => {
  it('is valid data and is the profile the renderer picks for Lewisham', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Lewisham");
    expect(profile.slug).toBe("lewisham");
    expect(profileForDistrict("Lewisham")).toBe(profile);
  });
});
