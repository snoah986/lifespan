import { describe, expect, it } from 'vitest';
import profile from './finchley';
import { profileForDistrict } from './index';
import { validateProfile } from './catalogue';

describe('Finchley street profile', () => {
  it('is valid data and is the profile the renderer picks for Finchley', () => {
    expect(validateProfile(profile)).toEqual([]);
    expect(profile.id).toBe("Finchley");
    expect(profile.slug).toBe("finchley");
    expect(profileForDistrict("Finchley")).toBe(profile);
  });
});
