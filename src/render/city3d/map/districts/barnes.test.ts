import { describe, expect, it } from 'vitest';
import profile from './barnes';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Barnes street profile', () => {
  it('is valid data and is the profile the renderer picks for Barnes', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Barnes");
    expect(profile.slug).toBe("barnes");
    expect(profileForDistrict("Barnes")).toBe(profile);
  });
});
