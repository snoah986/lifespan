import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { eraFromYear } from '../contracts/render';
import { dayFromYmd, yearOfDay } from './calendar';
import { START_ORIGINS, START_YEARS, createLifeState, rollBabies } from './creation';
import { Game, hashPolicy, playToEnd } from './game';
import { formatMoney, pounds } from './money';
import { examName } from './schooling';
import { schemeName } from './university';

const content = loadContentDir('content');

const lifecycle = (seed: string, year: number): Game =>
  playToEnd(Game.start(createLifeState(seed, { year }, content), content), hashPolicy(seed));

describe('selectable start years', () => {
  it('offers the fifties, seventies, nineties, millennium, noughties, tens, pandemic and present, in order', () => {
    expect([...START_YEARS]).toEqual([1950, 1970, 1990, 2000, 2005, 2010, 2020, 2026]);
    expect(START_ORIGINS.map((o) => o.year)).toEqual([...START_YEARS]);
    expect(START_ORIGINS.every((o) => o.label.length > 0 && o.tagline.length > 0 && o.tags.length > 0)).toBe(true);
  });

  it('refuses a year it cannot start in', () => {
    expect(() => rollBabies('old', { year: 1935 }, content)).toThrow(/a new life starts in/);
    expect(() => rollBabies('old', { year: 2035 }, content)).toThrow(/a new life starts in/);
  });

  it('keeps every earlier start year and adds 2000 and 2010 with unique ids', () => {
    for (const year of [1950, 1970, 1990, 2005, 2020, 2026]) expect(START_YEARS).toContain(year);
    expect(START_YEARS).toContain(2000);
    expect(START_YEARS).toContain(2010);
    expect(new Set(START_ORIGINS.map((o) => o.id)).size).toBe(START_ORIGINS.length);
    expect(new Set(START_ORIGINS.map((o) => o.year)).size).toBe(START_ORIGINS.length);
  });

  it('labels Present clearly as a birth in 2026', () => {
    const present = START_ORIGINS.find((o) => o.year === 2026);
    expect(present?.label).toBe('Present');
    expect(present?.tagline).toContain('born today');
    expect(present?.blurb).not.toMatch(/adult|continue from today|fast-forward/i);
  });

  it.each([2000, 2010])('creates a deterministic newborn in %i', (year) => {
    const first = createLifeState(`modern-${year}`, { year, city: 'london' }, content);
    const second = createLifeState(`modern-${year}`, { year, city: 'london' }, content);
    expect(yearOfDay(first.day)).toBe(year);
    expect(yearOfDay(first.player.birthDay)).toBe(year);
    expect(first.day - first.player.birthDay).toBeLessThan(366);
    expect(second.day).toBe(first.day);
    expect(second.player).toEqual(first.player);
    expect(second.rng).toEqual(first.rng);
    const babies = rollBabies(`modern-${year}`, { year, city: 'new_york' }, content, 2);
    expect(babies).toHaveLength(2);
    expect(babies.every((b) => yearOfDay(b.birthDay) === year)).toBe(true);
  });

  it('shows money in pounds, shillings and pence before Decimal Day and decimal pounds after', () => {
    const before = dayFromYmd(1971, 2, 14);
    const after = dayFromYmd(1971, 2, 15);
    const guinea = pounds(1);
    expect(formatMoney(guinea, { date: before })).not.toMatch(/\.\d\d$/);
    expect(formatMoney(guinea, { date: after })).toBe('£1');
    // A 1950 and a 1970 life are born into the old money; their first pound reads in shillings and pence.
    for (const year of [1950, 1970]) {
      const state = createLifeState(`money-${year}`, { year }, content);
      expect(formatMoney(guinea, { date: state.day })).not.toMatch(/\.\d\d$/);
    }
    // A 1990 life never sees it.
    const late = createLifeState('money-1990', { year: 1990 }, content);
    expect(formatMoney(guinea, { date: late.day })).toBe('£1');
  });
});

for (const year of START_YEARS) {
  describe(`${year} start`, () => {
    it('sets the era, the exam name, the university scheme and the street palette for its year', () => {
      const state = createLifeState(`era-${year}`, { year, city: 'london' }, content);
      const game = Game.start(state, content);
      expect(yearOfDay(state.day)).toBe(year);
      expect(eraFromYear(year)).toBe(`${year - (year % 10)}s`);
      // Eleven-plus to 1976 in London; O-levels until the GCSE replaced them in 1988; UCCA became UCAS in 1993.
      expect(examName(game.sim)).toBe(year < 1988 ? 'O-levels' : 'GCSEs');
      expect(schemeName(game.sim)).toBe(year < 1993 ? 'UCCA' : 'UCAS');
      expect(state.player.money.currency).toBe('GBP');
    });

    it('plays from birth to death twice, identically, and fires no event outside its own years', () => {
      const seed = `life-${year}`;
      const first = lifecycle(seed, year);
      const second = lifecycle(seed, year);
      expect(first.state.ended).toBe(true);
      expect(first.save()).toBe(second.save());

      const anachronisms: string[] = [];
      for (const entry of first.state.log) {
        const event = entry.eventId ? content.events.get(entry.eventId) : undefined;
        if (!event?.years) continue;
        const at = yearOfDay(entry.day);
        const from = event.years.from ?? -Infinity;
        const to = event.years.to ?? Infinity;
        if (at < from || at > to) anachronisms.push(`${entry.eventId} fired in ${at}, window ${from}–${to}`);
      }
      expect(anachronisms).toEqual([]);
    }, 120_000);
  });
}
