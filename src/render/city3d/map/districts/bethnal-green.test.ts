import { describe, expect, it } from 'vitest';
import profile from './bethnal-green';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Bethnal Green street profile', () => {
  it('is valid data and is the profile the renderer picks for Bethnal Green', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Bethnal Green");
    expect(profile.slug).toBe("bethnal-green");
    expect(profileForDistrict("Bethnal Green")).toBe(profile);
  });
});
