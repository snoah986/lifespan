import { describe, expect, it } from 'vitest';
import profile from './walthamstow';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Walthamstow street profile', () => {
  it('is valid data and is the profile the renderer picks for Walthamstow', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Walthamstow");
    expect(profile.slug).toBe("walthamstow");
    expect(profileForDistrict("Walthamstow")).toBe(profile);
  });
});
