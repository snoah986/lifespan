import { describe, expect, it } from 'vitest';
import profile from './streatham';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Streatham street profile', () => {
  it('is valid data and is the profile the renderer picks for Streatham', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Streatham");
    expect(profile.slug).toBe("streatham");
    expect(profileForDistrict("Streatham")).toBe(profile);
  });
});
