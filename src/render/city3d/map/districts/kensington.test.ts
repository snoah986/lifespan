import { describe, expect, it } from 'vitest';
import profile from './kensington';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Kensington street profile', () => {
  it('is valid data and is the profile the renderer picks for Kensington', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Kensington");
    expect(profile.slug).toBe("kensington");
    expect(profileForDistrict("Kensington")).toBe(profile);
  });
});
