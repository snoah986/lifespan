import { describe, expect, it } from 'vitest';
import profile from './chelsea';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Chelsea street profile', () => {
  it('is valid data and is the profile the renderer picks for Chelsea', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Chelsea");
    expect(profile.slug).toBe("chelsea");
    expect(profileForDistrict("Chelsea")).toBe(profile);
  });
});
