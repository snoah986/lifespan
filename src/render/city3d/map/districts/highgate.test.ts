import { describe, expect, it } from 'vitest';
import profile from './highgate';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Highgate street profile', () => {
  it('is valid data and is the profile the renderer picks for Highgate', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Highgate");
    expect(profile.slug).toBe("highgate");
    expect(profileForDistrict("Highgate")).toBe(profile);
  });
});
