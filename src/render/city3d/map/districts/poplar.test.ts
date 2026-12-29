import { describe, expect, it } from 'vitest';
import profile from './poplar';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Poplar street profile', () => {
  it('is valid data and is the profile the renderer picks for Poplar', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Poplar");
    expect(profile.slug).toBe("poplar");
    expect(profileForDistrict("Poplar")).toBe(profile);
  });
});
