import { describe, expect, it } from 'vitest';
import profile from './richmond';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Richmond street profile', () => {
  it('is valid data and is the profile the renderer picks for Richmond', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Richmond");
    expect(profile.slug).toBe("richmond");
    expect(profileForDistrict("Richmond")).toBe(profile);
  });
});
