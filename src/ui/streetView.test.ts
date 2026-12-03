import { describe, expect, it } from 'vitest';
import { dayFromYmd } from '../engine/calendar';
import { eraFromYear, WEATHER_STATES } from '../contracts/render';
import {
  homeCondition,
  neighbourCues,
  neighbourhoodDecay,
  neighbourhoodWealth,
  streetLocations,
  streetPropsFor,
  weatherFor,
  type StreetSnapshotInput,
} from './streetView';

const base: StreetSnapshotInput = {
  seed: 'test-seed',
  day: dayFromYmd(1955, 11, 5),
  socialClass: 'working',
  neighbourhood: 'Bermondsey',
  happiness: 60,
  health: 80,
};

describe('street view adapter — time and weather', () => {
  it('buckets the in-world year into the contract era', () => {
    expect(eraFromYear(1945)).toBe('1940s');
    expect(streetPropsFor({ ...base, day: dayFromYmd(1969, 3, 1) }).era).toBe('1960s');
    expect(streetPropsFor({ ...base, day: dayFromYmd(2026, 3, 1) }).era).toBe('2020s');
    expect(streetPropsFor({ ...base, day: dayFromYmd(2035, 3, 1) }).era).toBe('future');
  });

  it('uses the calendar season and year', () => {
    const january = streetPropsFor({ ...base, day: dayFromYmd(1970, 1, 15) });
    const july = streetPropsFor({ ...base, day: dayFromYmd(1970, 7, 15) });
    expect(january.season).toBe('winter');
    expect(july.season).toBe('summer');
    expect(january.year).toBe(1970);
    expect(streetPropsFor({ ...base, day: dayFromYmd(2035, 3, 1) }).year).toBe(2035);
  });

  it('gives one stable weather state per day, and only winter snow', () => {
    const day = dayFromYmd(1984, 2, 3);
    const first = weatherFor(base.seed, day);
    expect(weatherFor(base.seed, day)).toBe(first);
    expect(WEATHER_STATES).toContain(first);
    for (let d = 0; d < 120; d++) {
      expect(weatherFor(base.seed, dayFromYmd(1984, 6, 1) + d)).not.toBe('snow');
    }
    const states = new Set(Array.from({ length: 365 }, (_, d) => weatherFor(base.seed, dayFromYmd(1984, 1, 1) + d)));
    expect(states.size).toBeGreaterThan(1);
  });
});

describe('street view adapter — neighbourhood and home', () => {
  it('keeps wealth, decay and condition inside 0 … 1', () => {
    for (const day of [dayFromYmd(1945, 1, 1), dayFromYmd(1979, 6, 1), dayFromYmd(2026, 12, 31)]) {
      const input = { ...base, day };
      for (const value of [neighbourhoodWealth(input), neighbourhoodDecay(input), homeCondition(input)]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });

  it('makes an upper-class street wealthier and less decayed than a working-class one', () => {
    const working = { ...base, socialClass: 'working' as const };
    const upper = { ...base, socialClass: 'upper' as const };
    expect(neighbourhoodWealth(upper)).toBeGreaterThan(neighbourhoodWealth(working));
    expect(neighbourhoodDecay(upper)).toBeLessThan(neighbourhoodDecay(working));
    expect(homeCondition(upper)).toBeGreaterThan(homeCondition(working));
  });

  it('holds the home condition within a year and moves it with wellbeing', () => {
    const day = dayFromYmd(1991, 1, 5);
    expect(homeCondition({ ...base, day })).toBe(homeCondition({ ...base, day: day + 20 }));
    expect(homeCondition({ ...base, day, happiness: 10, health: 20 })).toBeLessThan(
      homeCondition({ ...base, day, happiness: 95, health: 95 }),
    );
  });
});

describe('street view adapter — households and locations', () => {
  it('draws curtains by opinion and waves at friends', () => {
    const cues = neighbourCues([
      { relationship: 50, alive: true },
      { relationship: -60, alive: true },
      { relationship: 90, alive: false },
    ]);
    expect(cues).toHaveLength(2);
    expect(cues[0]).toMatchObject({ locationId: 'neighbour_a', curtains: 'open', waving: true });
    expect(cues[1]).toMatchObject({ locationId: 'neighbour_b', curtains: 'closed', waving: false });
  });

  it('keeps neighbour ids matching the renderer’s location ids', () => {
    const props = streetPropsFor({ ...base, neighbours: [{ relationship: 0, alive: true }] });
    const neighbourIds = props.locations.filter((location) => location.kind === 'neighbour').map((location) => location.id);
    expect(neighbourIds).toEqual(props.neighbours.map((cue) => cue.locationId));
  });

  it('puts home, shop, school, bus stop and park on the street, in order', () => {
    const locations = streetLocations(1955);
    const kinds = locations.map((location) => location.kind);
    for (const kind of ['home', 'shop', 'school', 'bus_stop', 'park', 'neighbour'] as const) {
      expect(kinds).toContain(kind);
    }
    expect(new Set(locations.map((location) => location.id)).size).toBe(locations.length);
    const positions = locations.map((location) => location.position);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('keeps the shopfront up with the era', () => {
    const shopName = (year: number) => streetLocations(year).find((location) => location.kind === 'shop')!.name;
    expect(shopName(1955)).toBe('Adeyemi & Sons');
    expect(shopName(1995)).toBe('Costwise Express');
    expect(shopName(2040)).toBe('QuikMart 24');
  });

  it('is deterministic for the same save and day', () => {
    expect(streetPropsFor(base)).toEqual(streetPropsFor({ ...base }));
    expect(streetPropsFor({ ...base, happiness: 5 })).not.toEqual(streetPropsFor(base));
  });
});
