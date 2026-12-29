import { describe, expect, it } from 'vitest';
import profile from './hackney';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Hackney street profile', () => {
  it('is valid data and is the profile the renderer picks for Hackney', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Hackney");
    expect(profile.slug).toBe("hackney");
    expect(profileForDistrict("Hackney")).toBe(profile);
  });
});
