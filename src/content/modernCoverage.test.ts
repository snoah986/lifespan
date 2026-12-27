import { describe, expect, it } from 'vitest';
import { loadContentDir } from './loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { isEligible } from '../engine/events';
import { dayFromYmd } from '../engine/calendar';

const content = loadContentDir('content');

/** Nominal ages for each stage, as used by the modern-coverage audit. */
const AGES: [string, number][] = [
  ['early_childhood', 3],
  ['childhood', 9],
  ['adolescence', 15],
  ['adulthood', 35],
  ['old_age', 70],
];
const YEARS = [1990, 2000, 2005, 2010, 2020, 2026] as const;
const CITIES = ['london', 'new_york'] as const;

const NEW_IDS = [
  'net_half_hour_on_the_shared_pc',
  'reading_points_on_the_wall',
  'car_boot_console',
  'eco_committee_litter_pick',
  'assembly_about_passwords',
  'primary_tests_letter',
  'cashless_canteen_shortfall',
  'a_parent_posts_your_photo',
  'screen_in_the_back_of_the_car',
  'school_messages_on_the_phone',
  'the_class_from_the_kitchen_table',
  'school_computer_blocks_a_game',
  'phone_repair_shop_quote',
  'the_group_project_in_one_document',
  'mock_exam_progress_wall',
  'test_prep_course_leaflet',
  'homework_bot_draft',
  'crypto_tip_in_the_queue',
  'vape_stick_behind_the_bikes',
  'delivery_rider_ad',
  'esports_tryout_on_the_register',
] as const;

const cache = new Map<string, Set<string>>();

/** Content events the picker could offer in one life at (year, age, city), with no history yet. */
function eligible(year: number, age: number, city: (typeof CITIES)[number]): Set<string> {
  const key = `${year}:${age}:${city}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const state = createLifeState(`coverage-${key}`, { year, city }, content);
  const game = Game.start(state, content);
  game.state.day = dayFromYmd(year, 6, 1);
  game.state.player.birthDay = dayFromYmd(year - age, 6, 1);
  game.state.queue = [];
  const ids = new Set<string>();
  for (const ev of content.events.values()) {
    if (ev.category === 'daily' || ev.category === 'karma' || ev.category === 'nemesis') continue;
    if (isEligible(game.sim, ev)) ids.add(ev.id);
  }
  cache.set(key, ids);
  return ids;
}

function count(year: number, city: (typeof CITIES)[number], stage: string): number {
  const age = AGES.find(([name]) => name === stage)![1];
  return eligible(year, age, city).size;
}

describe('modern school-years pack', () => {
  it('ships 21 new, untagged events set from 2000 on', () => {
    expect(new Set(NEW_IDS).size).toBe(NEW_IDS.length);
    for (const id of NEW_IDS) {
      const ev = content.events.get(id);
      expect(ev, id).toBeDefined();
      expect(ev!.years?.from, id).toBeGreaterThanOrEqual(2000);
      expect(ev!.stages.some((s) => s === 'childhood' || s === 'adolescence'), id).toBe(true);
      expect(ev!.age, id).toBeDefined();
      // Untagged, so the six-tag modern packs keep their own scope.
      expect(ev!.tags, id).toEqual([]);
      expect(ev!.choices.length, id).toBeGreaterThan(0);
    }
  });

  it('lifts modern childhood and adolescence coverage to the nearest earlier start', () => {
    for (const city of CITIES) {
      expect(count(2000, city, 'childhood'), `${city} childhood 2000 vs 1990`).toBeGreaterThanOrEqual(count(1990, city, 'childhood'));
      expect(count(2000, city, 'adolescence'), `${city} adolescence 2000 vs 1990`).toBeGreaterThanOrEqual(count(1990, city, 'adolescence'));
      expect(count(2010, city, 'childhood'), `${city} childhood 2010 vs 2005`).toBeGreaterThanOrEqual(count(2005, city, 'childhood'));
      expect(count(2010, city, 'adolescence'), `${city} adolescence 2010 vs 2005`).toBeGreaterThanOrEqual(count(2005, city, 'adolescence'));
    }
  });

  it('holds the city gates of the new events', () => {
    expect(eligible(2010, 10, 'london').has('primary_tests_letter')).toBe(true);
    expect(eligible(2010, 10, 'new_york').has('primary_tests_letter')).toBe(false);
    expect(eligible(2010, 15, 'london').has('mock_exam_progress_wall')).toBe(true);
    expect(eligible(2010, 15, 'new_york').has('mock_exam_progress_wall')).toBe(false);
    expect(eligible(2010, 15, 'new_york').has('test_prep_course_leaflet')).toBe(true);
    expect(eligible(2010, 15, 'london').has('test_prep_course_leaflet')).toBe(false);
    for (const city of CITIES) {
      expect(eligible(2010, 15, city).has('phone_repair_shop_quote'), city).toBe(true);
      expect(eligible(2000, 15, city).has('school_computer_blocks_a_game'), city).toBe(true);
    }
  });

  it('holds the year gates of the new events', () => {
    expect(eligible(2010, 9, 'london').has('the_class_from_the_kitchen_table')).toBe(false);
    expect(eligible(2020, 9, 'london').has('the_class_from_the_kitchen_table')).toBe(true);
    expect(eligible(2000, 9, 'new_york').has('screen_in_the_back_of_the_car')).toBe(false);
    expect(eligible(2010, 9, 'new_york').has('screen_in_the_back_of_the_car')).toBe(true);
    expect(eligible(2010, 15, 'london').has('homework_bot_draft')).toBe(false);
    expect(eligible(2022, 15, 'london').has('homework_bot_draft')).toBe(true);
    expect(eligible(2010, 16, 'london').has('crypto_tip_in_the_queue')).toBe(false);
    expect(eligible(2016, 16, 'london').has('crypto_tip_in_the_queue')).toBe(true);
    expect(eligible(2010, 15, 'london').has('vape_stick_behind_the_bikes')).toBe(false);
    expect(eligible(2016, 15, 'london').has('vape_stick_behind_the_bikes')).toBe(true);
  });

  it('gives every new event a place in modern lives, and none before 2000', () => {
    for (const id of NEW_IDS) {
      const ev = content.events.get(id)!;
      const age = ev.stages.includes('childhood') ? (id === 'primary_tests_letter' ? 10 : 9) : 15;
      const years = [2000, 2005, 2010, 2020, 2026];
      const reachable = CITIES.some((city) => years.some((year) => eligible(year, age, city).has(id)));
      expect(reachable, `${id} is not eligible in any modern start`).toBe(true);
      for (const city of CITIES) {
        for (const [, stageAge] of AGES) expect(eligible(1990, stageAge, city).has(id), `${id} in ${city} at age ${stageAge} in 1990`).toBe(false);
      }
    }
  });

  it('leaves the historical packs eligible in their own periods', () => {
    expect(eligible(1950, 3, 'london').has('ration_sweet_tangerine')).toBe(true);
    expect(eligible(1950, 9, 'london').has('bomb_site_adventure')).toBe(true);
    expect(eligible(1970, 9, 'london').has('classroom_milk_monitor')).toBe(true);
    expect(eligible(1970, 10, 'london').has('eleven_plus_morning')).toBe(true);
    expect(eligible(1977, 14, 'new_york').has('blackout_night_new_york')).toBe(true);
    expect(eligible(1990, 9, 'london').has('bedroom_computer_row')).toBe(true);
    expect(eligible(1990, 16, 'london').has('results_day_by_the_letterbox')).toBe(true);
    // Out of their period they stay closed.
    expect(eligible(1990, 9, 'london').has('bomb_site_adventure')).toBe(false);
    expect(eligible(2010, 14, 'new_york').has('blackout_night_new_york')).toBe(false);
  });
});
