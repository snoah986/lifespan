import { describe, expect, it } from 'vitest';
import {
  CITY_CUES,
  cityCueOf,
  faceTraits,
  portraitEra,
  portraitSvg,
  type PortraitInput,
} from './index';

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

/** Clip ids include the year, so strip them before comparing era drawings. */
const stripIds = (svg: string): string => svg.replace(/pc[0-9a-z]+/g, 'PC');

 describe('portrait variety by age, era and city', () => {
  it('uses seven age bands from baby to elder', () => {
    const cases: Array<[number, string]> = [
      [0, 'baby'],
      [2, 'baby'],
      [3, 'child'],
      [12, 'child'],
      [13, 'teen'],
      [18, 'teen'],
      [19, 'adult'],
      [44, 'adult'],
      [45, 'middle'],
      [64, 'middle'],
      [65, 'senior'],
      [79, 'senior'],
      [80, 'elder'],
      [96, 'elder'],
    ];
    for (const [age, stage] of cases) expect(faceTraits({ ...base, age }).stage).toBe(stage);
    expect(new Set(cases.map(([, stage]) => stage)).size).toBe(7);
  });

  it('draws visibly different faces at each stage of life and adds age detail', () => {
    const ages = [1, 8, 15, 30, 50, 70, 90];
    const svgs = ages.map((age) => stripIds(portraitSvg({ ...base, age, year: 1949 + age })));
    expect(new Set(svgs).size).toBe(ages.length);
    expect(faceTraits({ ...base, age: 90 }).greyness).toBeGreaterThan(faceTraits({ ...base, age: 60 }).greyness);
    const paths = (svg: string): number => (svg.match(/<path /g) ?? []).length;
    expect(paths(svgs[svgs.length - 1]!)).toBeGreaterThan(paths(svgs[3]!));
  });

  it('varies face, eye and chin shapes across people but keeps one person steady', () => {
    const faces = Array.from({ length: 160 }, (_, i) =>
      faceTraits({ ...base, id: `shape-${i}`, familyKey: `fam-${i}`, age: 30 }),
    );
    expect(new Set(faces.map((f) => f.faceShape)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(faces.map((f) => f.eyeShape)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(faces.map((f) => f.chin)).size).toBeGreaterThanOrEqual(2);
    expect(new Set(faces.map((f) => f.browWeight.toFixed(2))).size).toBeGreaterThan(5);
    expect(faces.some((f) => f.freckles)).toBe(true);
    expect(faceTraits(base)).toEqual(faceTraits({ ...base }));
    expect(portraitSvg(base)).toBe(portraitSvg({ ...base }));
    expect(faceTraits({ ...base, id: 'same-id' })).toEqual(faceTraits({ ...base, id: 'same-id' }));
  });

  it('changes clothes, hair and backdrop with the era while the person stays the same', () => {
    const years = [1955, 1965, 1975, 1985, 1995, 2007, 2025];
    expect(years.map(portraitEra)).toEqual([
      'fifties',
      'sixties',
      'seventies',
      'eighties',
      'nineties',
      'noughties',
      'now',
    ]);
    const svgs = years.map((year) => stripIds(portraitSvg({ ...base, age: 34, year })));
    expect(new Set(svgs).size).toBe(years.length);
    const first = faceTraits({ ...base, age: 34, year: 1955 });
    const last = faceTraits({ ...base, age: 34, year: 2025 });
    expect(first.skin).toBe(last.skin);
    expect(first.hairColour).toBe(last.hairColour);
    expect(first.eyeColour).toBe(last.eyeColour);
  });

  it('adds a city backdrop and scarf accent without changing the face', () => {
    expect(cityCueOf(undefined)).toBeNull();
    expect(cityCueOf('London')).toBe('london');
    expect(cityCueOf('new_york')).toBe('new_york');
    expect(cityCueOf('New York')).toBe('new_york');
    expect(cityCueOf('berlin')).toBe('berlin');
    expect(cityCueOf('Leeds')).toBe('other');
    expect(CITY_CUES.london.accent).not.toBe(CITY_CUES.new_york.accent);

    const plain = faceTraits({ ...base, age: 34, year: 2025 });
    for (const city of ['london', 'new_york', 'berlin', 'Leeds']) {
      expect(faceTraits({ ...base, age: 34, year: 2025, city })).toEqual(plain);
    }
    const london = stripIds(portraitSvg({ ...base, age: 34, year: 2025, city: 'london' }));
    const newYork = stripIds(portraitSvg({ ...base, age: 34, year: 2025, city: 'new_york' }));
    const berlin = stripIds(portraitSvg({ ...base, age: 34, year: 2025, city: 'berlin' }));
    const leeds = stripIds(portraitSvg({ ...base, age: 34, year: 2025, city: 'Leeds' }));
    expect(new Set([london, newYork, berlin, leeds]).size).toBe(4);
    expect(london).toContain(CITY_CUES.london.accent);
    expect(newYork).toContain(CITY_CUES.new_york.accent);
    expect(berlin).toContain(CITY_CUES.berlin.accent);
    expect(portraitSvg({ ...base, age: 34, year: 2025, city: 'berlin' })).toBe(
      portraitSvg({ ...base, age: 34, year: 2025, city: 'berlin' }),
    );
  });
});
