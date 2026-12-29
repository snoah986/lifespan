import { describe, expect, it } from 'vitest';
import profile from './dulwich';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Dulwich street profile', () => {
  it('is valid data and is the profile the renderer picks for Dulwich', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Dulwich");
    expect(profile.slug).toBe("dulwich");
    expect(profileForDistrict("Dulwich")).toBe(profile);
  });
});
