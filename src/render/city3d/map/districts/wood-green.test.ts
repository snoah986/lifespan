import { describe, expect, it } from 'vitest';
import profile from './wood-green';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Wood Green street profile', () => {
  it('is valid data and is the profile the renderer picks for Wood Green', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Wood Green");
    expect(profile.slug).toBe("wood-green");
    expect(profileForDistrict("Wood Green")).toBe(profile);
  });
});
