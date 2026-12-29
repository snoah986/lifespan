import { describe, expect, it } from 'vitest';
import profile from './deptford';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Deptford street profile', () => {
  it('is valid data and is the profile the renderer picks for Deptford', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Deptford");
    expect(profile.slug).toBe("deptford");
    expect(profileForDistrict("Deptford")).toBe(profile);
  });
});
