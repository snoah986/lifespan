import { describe, expect, it } from 'vitest';
import profile from './ealing';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Ealing street profile', () => {
  it('is valid data and is the profile the renderer picks for Ealing', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Ealing");
    expect(profile.slug).toBe("ealing");
    expect(profileForDistrict("Ealing")).toBe(profile);
  });
});
