import { describe, expect, it } from 'vitest';
import profile from './croydon';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Croydon street profile', () => {
  it('is valid data and is the profile the renderer picks for Croydon', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Croydon");
    expect(profile.slug).toBe("croydon");
    expect(profileForDistrict("Croydon")).toBe(profile);
  });
});
