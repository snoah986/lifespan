import { describe, expect, it } from 'vitest';
import profile from './hampstead';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Hampstead street profile', () => {
  it('is valid data and is the profile the renderer picks for Hampstead', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Hampstead");
    expect(profile.slug).toBe("hampstead");
    expect(profileForDistrict("Hampstead")).toBe(profile);
  });
});
