import { describe, expect, it } from 'vitest';
import profile from './walworth';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Walworth street profile', () => {
  it('is valid data and is the profile the renderer picks for Walworth', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Walworth");
    expect(profile.slug).toBe("walworth");
    expect(profileForDistrict("Walworth")).toBe(profile);
  });
});
