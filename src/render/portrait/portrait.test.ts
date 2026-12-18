import { describe, expect, it } from 'vitest';
import { faceTraits, portraitSvg, type PortraitInput } from './index';

const base: PortraitInput = { id: 'p1', firstName: 'Ada', surname: 'Hale', sex: 'female', age: 30, year: 1985, familyKey: 'Hale' };

describe('procedural portraits', () => {
  it('draws the same face every time for the same person, age and year', () => {
    expect(portraitSvg(base)).toBe(portraitSvg({ ...base }));
    expect(portraitSvg(base)).not.toBe(portraitSvg({ ...base, id: 'p2' }));
    expect(portraitSvg(base)).toMatch(/^<svg [^>]*viewBox="0 0 100 100"/);
  });

  it('ages: baby, child, adult, then grey', () => {
    expect(faceTraits({ ...base, age: 0 }).stage).toBe('baby');
    expect(faceTraits({ ...base, age: 0 }).hair).toBe('wisps');
    expect(faceTraits({ ...base, age: 8 }).stage).toBe('child');
    expect(faceTraits({ ...base, age: 40 }).stage).toBe('adult');
    expect(faceTraits({ ...base, age: 30 }).greyness).toBe(0);
    expect(faceTraits({ ...base, age: 80 }).greyness).toBeGreaterThan(faceTraits({ ...base, age: 55 }).greyness);
  });

  it('makes relatives resemble each other more than strangers', () => {
    const SKINS = ['#f6d7c3', '#efc3a4', '#e2a882', '#d0956c', '#b97a52', '#9a5f3c', '#7a4529', '#5c321d'];
    let kinGap = 0;
    let strangerGap = 0;
    for (let i = 0; i < 200; i++) {
      const a = faceTraits({ ...base, id: `a${i}`, familyKey: `fam${i}`, age: 20 });
      const b = faceTraits({ ...base, id: `b${i}`, familyKey: `fam${i}`, age: 20 });
      const c = faceTraits({ ...base, id: `c${i}`, familyKey: `other${i}`, age: 20 });
      kinGap += Math.abs(SKINS.indexOf(a.skin) - SKINS.indexOf(b.skin));
      strangerGap += Math.abs(SKINS.indexOf(a.skin) - SKINS.indexOf(c.skin));
    }
    expect(kinGap).toBeLessThan(strangerGap / 3);
  });

  it('greys a death in the portrait background and escapes names', () => {
    expect(portraitSvg({ ...base, dead: true })).toContain('#2a2a2a');
    expect(portraitSvg({ ...base, firstName: '<b>' })).not.toContain('<b>');
  });
});
