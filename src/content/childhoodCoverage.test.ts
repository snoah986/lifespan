/**
 * C-PT-01 / C-S-01: childhood coverage.
 *
 * Every age from 0 to 18 must have cards, the four childhood bands (0-4, 5-10, 11-15, 16-18) must
 * each have at least 100 events, and the whole 0-18 deck must hold 250+ events. The first three
 * checks fail on the deck before early_years_4 (244 events, 63 in the 0-4 band).
 */
import { describe, expect, it } from 'vitest';
import { loadContentDir } from './loader';

const content = loadContentDir('content');
const CHILD_STAGES = new Set(['early_childhood', 'childhood', 'adolescence']);
const BANDS: [string, number, number][] = [
  ['0-4', 0, 4],
  ['5-10', 5, 10],
  ['11-15', 11, 15],
  ['16-18', 16, 18],
];

const childhoodEvents = [...content.events.values()].filter(
  (ev) => ev.stages.some((stage) => CHILD_STAGES.has(stage)) && (ev.age?.min ?? 0) <= 18,
);

describe('childhood coverage', () => {
  it('has 250+ events across ages 0-18', () => {
    expect(childhoodEvents.length).toBeGreaterThanOrEqual(250);
  });

  it('has at least 100 events in every childhood age band', () => {
    for (const [name, lo, hi] of BANDS) {
      const count = childhoodEvents.filter((ev) => {
        const min = ev.age?.min ?? 0;
        const max = ev.age?.max ?? 18;
        return min <= hi && max >= lo;
      }).length;
      expect(count, `${name} has ${count} events`).toBeGreaterThanOrEqual(100);
    }
  });

  it('has no empty year from age 0 to 18', () => {
    for (let age = 0; age <= 18; age++) {
      const count = childhoodEvents.filter((ev) => {
        const min = ev.age?.min ?? 0;
        const max = ev.age?.max ?? 18;
        return min <= age && max >= age;
      }).length;
      expect(count, `age ${age} has ${count} events`).toBeGreaterThanOrEqual(5);
    }
  });

  it('loads the early_years_4 pack with all 42 new early-childhood cards', () => {
    const pack = content.files.find((f) => f.pack.kind === 'events' && f.pack.id === 'early_years_4');
    expect(pack).toBeDefined();
    expect(pack && pack.pack.kind === 'events' ? pack.pack.events.length : 0).toBe(42);
  });
});
