import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game, stepInfo } from './game';
import { addMonths, dayFromYmd, ymdFromDay, yearsBetween } from './calendar';
import { STEP_DAYS, inSeasonalWindow, isPickable, nextStepDay, stageForAge } from './events';
import { resolvePath } from './sim';

const content = loadContentDir('content');

describe('calendar and clock (A-PT-04)', () => {
  it('20 years of steps keep the birthday on the same date and no step exceeds its stated length', () => {
    const birthDay = dayFromYmd(2000, 2, 8);
    let day = birthDay;
    const birthdays: string[] = [];
    let steps = 0;
    while (day < dayFromYmd(2020, 2, 8)) {
      const age = yearsBetween(birthDay, day);
      const stage = stageForAge(age);
      const next = nextStepDay(day, birthDay, age, stage);
      const days = next - day;
      expect(days).toBeGreaterThan(0);
      expect(days, `step at ${day} (${stage})`).toBeLessThanOrEqual(STEP_DAYS[stage]);
      const beforeAge = yearsBetween(birthDay, day);
      const afterAge = yearsBetween(birthDay, next);
      if (afterAge > beforeAge) {
        const ymd = ymdFromDay(next);
        expect([ymd.month, ymd.day]).toEqual([2, 8]);
        birthdays.push(String(ymd.year));
      }
      day = next;
      steps++;
      expect(steps).toBeLessThan(500);
    }
    // Every year from 2001 to 2020, the birthday fell on 8 February.
    expect(birthdays).toEqual(Array.from({ length: 20 }, (_, i) => String(2001 + i)));
  });

  it('monthly steps keep the day of the month and never drift (15 Dec stays the 15th)', () => {
    const birthDay = dayFromYmd(2024, 12, 15);
    let day = dayFromYmd(2040, 12, 15);
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      const next = nextStepDay(day, birthDay, 16, 'adolescence');
      const ymd = ymdFromDay(next);
      expect(ymd.day).toBe(15);
      seen.push(`${ymd.year}-${ymd.month}-${ymd.day}`);
      day = next;
    }
    expect(seen).toEqual(['2041-1-15', '2041-2-15', '2041-3-15', '2041-4-15', '2041-5-15', '2041-6-15', '2041-7-15', '2041-8-15', '2041-9-15', '2041-10-15', '2041-11-15', '2041-12-15']);
    expect(ymdFromDay(addMonths(dayFromYmd(2001, 1, 31), 1))).toEqual({ year: 2001, month: 2, day: 28 });
    expect(ymdFromDay(addMonths(dayFromYmd(2001, 1, 31), 2))).toEqual({ year: 2001, month: 3, day: 31 });
  });

  it('the step says what it is and reports the real number of days', () => {
    const g = Game.start(createLifeState('clock-info', { year: 2000, city: 'london' }, content), content);
    const s = g.state;
    s.player.birthDay = dayFromYmd(2000, 12, 15);
    s.day = dayFromYmd(2016, 12, 15); // 16 years old: one calendar month
    const info = stepInfo(g.sim);
    expect(info.label).toBe('1 month');
    expect(info.days).toBe(31); // 15 Dec to 15 Jan
  });

  it('seasonal events only fire in their season, and date conditions read month and day', () => {
    expect(ymdFromDay(dayFromYmd(2042, 2, 6))).toEqual({ year: 2042, month: 2, day: 6 });
    const g = Game.start(createLifeState('clock-season', { year: 1945, city: 'london' }, content), content);
    const s = g.state;
    s.day = dayFromYmd(2045, 2, 6);
    s.player.birthDay = dayFromYmd(2039, 2, 8); // 6 years old
    expect(resolvePath(g.sim, {}, 'date.month')).toBe(2);
    expect(resolvePath(g.sim, {}, 'date.day')).toBe(6);
    const ev = content.events.get('christmas_eve_by_the_fire')!;
    expect(ev).toBeDefined();
    expect(isPickable(g.sim, ev)).toBe(false); // 6 February is not Christmas Eve
    expect(inSeasonalWindow(ev.id, ev.title, dayFromYmd(2045, 2, 6))).toBe(false);
    s.day = dayFromYmd(2045, 12, 24);
    expect(isPickable(g.sim, ev)).toBe(true); // 24 December is
    expect(inSeasonalWindow('bomb_site_adventure', 'Behind the corrugated tin', dayFromYmd(1955, 6, 1))).toBe(true);
    expect(inSeasonalWindow('advent_candles', 'A quiet Advent', dayFromYmd(2045, 12, 1))).toBe(true);
  });
});
