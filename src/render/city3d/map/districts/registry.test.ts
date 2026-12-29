import { describe, expect, it } from 'vitest';
import { COORDS } from '../../../../world/places';
import { toMetres, squareAt } from '../../../../world/map/chunk';
import { characterOf } from '../character';
import { DISTRICT_PROFILES, DISTRICT_PROFILE_LIST, profileForDistrict } from './index';
import { validateProfile, WALL_SHADES } from './catalogue';

const districts = Object.keys(COORDS.london).sort();

describe('the district visual profile registry', () => {
  it('has one valid, data-only profile for every London district, and nothing for other places', () => {
    expect(districts).toHaveLength(30);
    expect(Object.keys(DISTRICT_PROFILES).sort()).toEqual(districts);
    expect(DISTRICT_PROFILE_LIST).toHaveLength(30);
    expect(new Set(DISTRICT_PROFILE_LIST.map((p) => p.slug)).size).toBe(30);
    for (const district of districts) {
      const profile = profileForDistrict(district)!;
      expect(profile, district).toBeDefined();
      expect(profile.id, district).toBe(district);
      expect(validateProfile(profile), district).toEqual([]);
    }
    expect(profileForDistrict('Not A District')).toBeUndefined();
    expect(profileForDistrict(undefined)).toBeUndefined();
    expect(profileForDistrict('Berlin')).toBeUndefined();
  });

  it('returns the same profile on every lookup, so repeat runs and old saves see the same streets', () => {
    for (let round = 0; round < 3; round++) {
      for (const district of districts) expect(profileForDistrict(district)).toBe(DISTRICT_PROFILES[district]);
    }
  });

  it('gives each district its own wall mix rather than one street style for all thirty', () => {
    const mixes = new Set(DISTRICT_PROFILE_LIST.map((p) => JSON.stringify(p.walls)));
    expect(mixes.size).toBeGreaterThanOrEqual(6);
    const looks = new Set(DISTRICT_PROFILE_LIST.map((p) => [p.walls.map((w) => `${w.surface}:${w.shade}:${w.weight}`).join(','), p.palette, p.facade, p.roof, p.shops, p.terrace, p.bays, p.green, p.props].join('|')));
    expect(looks.size).toBe(30);
    for (const profile of DISTRICT_PROFILE_LIST) {
      const [lat, lon] = COORDS.london[profile.id]!; const at = toMetres('london', lat, lon); const [i, j] = squareAt(at.x, at.z);
      const built = characterOf(i, j);
      expect(built.walls[0]![1], profile.id).toBe(WALL_SHADES[profile.walls[0]!.shade]);
      expect(built.terrace, profile.id).toBe(profile.terrace);
      expect(built.bays, profile.id).toBe(profile.bays);
      expect(built.green, profile.id).toBe(profile.green);
    }
  });
});
