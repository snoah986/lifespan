import { describe, expect, it } from 'vitest';
import profile from './blackheath';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Blackheath street profile', () => {
  it('is valid data and is the profile the renderer picks for Blackheath', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Blackheath");
    expect(profile.slug).toBe("blackheath");
    expect(profileForDistrict("Blackheath")).toBe(profile);
  });
});
