import { describe, expect, it } from 'vitest';
import profile from './catford';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Catford street profile', () => {
  it('is valid data and is the profile the renderer picks for Catford', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Catford");
    expect(profile.slug).toBe("catford");
    expect(profileForDistrict("Catford")).toBe(profile);
  });
});
