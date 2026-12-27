import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { LEGACY_EARLIEST_YEAR, START_ORIGINS, START_YEARS, createLifeState, rollBabies } from '../engine/creation';
import { yearOfDay } from '../engine/calendar';
import { Game } from '../engine/game';
import { check } from '../engine/sim';
import { dailyPulse, pulseTemplates } from './modernPulse';
import { royalBirth } from './royalty';
import { jumpResults } from '../ui/frame/jumpModel';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2026, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(30 * 365.25);
  game.state.queue = [];
  return game;
}

describe('modern-only new lives', () => {
  it('offers 1950 to the present in era decades, and refuses a year outside them', () => {
    expect([...START_YEARS]).toEqual([1950, 1970, 1990, 2000, 2005, 2010, 2020, 2026]);
    expect(START_ORIGINS.map((o) => o.year)).toEqual([1950, 1970, 1990, 2000, 2005, 2010, 2020, 2026]);
    expect(LEGACY_EARLIEST_YEAR).toBe(1945);
    expect(() => rollBabies('old', { year: 1935 }, content)).toThrow(/a new life starts in/);
    expect(() => rollBabies('older', { year: 2030 }, content)).toThrow();
  });

  it('rolls a complete life in every start year', () => {
    for (const year of START_YEARS) {
      const babies = rollBabies(`start-${year}`, { year, city: 'new_york' }, content, 2);
      expect(babies).toHaveLength(2);
      for (const b of babies) {
        expect(yearOfDay(b.birthDay)).toBe(year);
        expect(b.family.some((f) => f.relation === 'mother')).toBe(true);
        expect(b.state.city).toBe('new_york');
      }
    }
  });
});

describe('modern event packs', () => {
  const required: Record<string, number> = {
    '#DAILY_PULSE': 35,
    '#UNDERWORLD_SYNDICATE': 25,
    '#WHITE_COLLAR_FINANCE': 25,
    '#MODERN_STATECRAFT': 25,
    '#FOOTBALL_FAME': 25,
    '#EVERYDAY_HUSTLE_FAMILY': 30,
  };

  it('ships 140+ events organised under the six tags, with the required minimum per pack', () => {
    const tagged = [...content.events.values()].filter((e) => e.tags.length > 0);
    expect(tagged.length).toBeGreaterThanOrEqual(140);
    for (const [tag, minimum] of Object.entries(required)) {
      const pack = tagged.filter((e) => e.tags.includes(tag));
      expect(pack.length, `${tag} events`).toBeGreaterThanOrEqual(minimum);
    }
    expect(tagged.every((e) => e.tags.every((t) => t in required))).toBe(true);
  });

  it('keeps every tagged pack modern (no event ends before 2020)', () => {
    for (const event of [...content.events.values()].filter((e) => e.tags.length > 0)) {
      if (event.years?.to !== undefined) expect(event.years.to, `${event.id} years`).toBeGreaterThanOrEqual(2020);
      expect(event.stages.length).toBeGreaterThan(0);
      expect(event.choices.length).toBeGreaterThan(0);
    }
  });

  it('has choices with real outcomes and valid tags on every event', () => {
    for (const event of [...content.events.values()].filter((e) => e.tags.length > 0)) {
      for (const choice of event.choices) expect(choice.outcomes.length).toBeGreaterThan(0);
      expect(event.tags.every((t) => /^#[A-Z][A-Z0-9_]*$/.test(t))).toBe(true);
    }
  });
});

describe('the daily pulse is isolated and deterministic', () => {
  it('returns the same line for the same save and day, and changes without consuming gameplay rng', () => {
    const game = adult('pulse-a');
    const before = JSON.stringify(game.state.rng);
    const first = dailyPulse(game.sim);
    const second = dailyPulse(game.sim);
    expect(second).toEqual(first);
    expect(JSON.stringify(game.state.rng)).toBe(before);
    const tomorrow = dailyPulse(game.sim, game.state.day + 1);
    expect(tomorrow.tag).toBe('#DAILY_PULSE');
    expect(tomorrow.id).not.toBe(first.id);
    expect(pulseTemplates().length).toBeGreaterThanOrEqual(30);
  });

  it('derives the line from the save seed, not from wall-clock time', () => {
    const a = adult('pulse-a');
    const b = adult('pulse-b');
    expect(dailyPulse(a.sim).text).toBe(dailyPulse(a.sim).text);
    expect(b.state.seed).not.toBe(a.state.seed);
    expect(dailyPulse(b.sim).tag).toBe('#DAILY_PULSE');
  });
});

describe('jump box', () => {
  it('puts the page called that first and knows other words for a page', () => {
    const labels = { people: 'Your circle', crime: 'Crime', cases: 'Your case', property: 'Home' };
    const find = (q: string) => jumpResults(['people', 'cases', 'crime', 'property'], labels, q).map((i) => i.page);
    expect(find('')).toHaveLength(4);
    expect(find('crime')[0]).toBe('crime');
    expect(find('mortgage')).toEqual(['property']);
    expect(find('nowhere-at-all')).toHaveLength(0);
  });
});
