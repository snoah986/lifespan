import { describe, expect, it } from 'vitest';
import profile from './wembley';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Wembley street profile', () => {
  it('is valid data and is the profile the renderer picks for Wembley', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Wembley");
    expect(profile.slug).toBe("wembley");
    expect(profileForDistrict("Wembley")).toBe(profile);
  });
});
