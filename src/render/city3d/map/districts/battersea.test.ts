import { describe, expect, it } from 'vitest';
import profile from './battersea';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Battersea street profile', () => {
  it('is valid data and is the profile the renderer picks for Battersea', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Battersea");
    expect(profile.slug).toBe("battersea");
    expect(profileForDistrict("Battersea")).toBe(profile);
  });
});
