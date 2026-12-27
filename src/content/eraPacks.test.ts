/**
 * The 2026-12 event pass: five new packs for the thin end of the deck (ages 0-18).
 *
 * The pass exists because the deck had 7 early-childhood, 16 childhood and 55 adolescence cards against 659 for
 * adulthood, so the first eighteen years of a life repeated themselves. These tests pin the coverage floor, the era and
 * stage gates that keep a 1948 card out of a 2015 childhood, and the template hygiene of every new card.
 */
import { describe, expect, it } from 'vitest';
import { loadContentDir } from './loader';
import { DATA_ROOTS } from '../engine/conditionTypes';
import { createLifeState } from '../engine/creation';
import { castRoles, isEligible } from '../engine/events';
import { Game } from '../engine/game';
import { write } from '../engine/sim';
import type { EventDef, LifeStage } from '../engine/eventTypes';
import { parseTemplate } from '../writing/types';
import type { City } from '../world/historyTypes';
import { isPlayableCityCode } from '../world/countries';

const content = loadContentDir('content');

const NEW_PACKS = ['early_years_1', 'early_years_2', 'early_years_3', 'adolescence_1', 'adolescence_2'] as const;

/** Every new event, in pack order. */
const newEvents: EventDef[] = NEW_PACKS.flatMap((packId) => {
  const file = content.files.find((f) => f.pack.kind === 'events' && f.pack.id === packId);
  return file && file.pack.kind === 'events' ? file.pack.events : [];
});

/** A game whose player is `age` years old in the January of `year`, in `city`. */
function gameAt(year: number, age: number, city: City = 'london', seed = 'packs'): Game {
  const game = Game.start(createLifeState(seed, { year, city }, content), content);
  // A day or two past the birthday, so floor(age) is exactly `age` rather than a turning point below it.
  game.state.player.birthDay = game.state.day - Math.round(age * 365.25) - 2;
  return game;
}

function eligible(eventId: string, year: number, age: number, city: City = 'london'): boolean {
  const ev = content.events.get(eventId);
  expect(ev, `event ${eventId} is missing from content`).toBeDefined();
  return isEligible(gameAt(year, age, city).sim, ev!);
}

/** Every text template on an event, with a label for the failure message. */
function templatesOf(ev: EventDef): { where: string; text: string }[] {
  const out = [{ where: 'title', text: ev.title }, { where: 'body', text: ev.body }];
  ev.choices.forEach((choice, ci) => {
    out.push({ where: `choices[${ci}].label`, text: choice.label });
    if (choice.hint) out.push({ where: `choices[${ci}].hint`, text: choice.hint });
    choice.outcomes.forEach((outcome, oi) => {
      out.push({ where: `choices[${ci}].outcomes[${oi}].text`, text: outcome.text });
      outcome.effects.forEach((effect, ei) => {
        if (effect.type === 'memory_card') {
          out.push({ where: `choices[${ci}].outcomes[${oi}].effects[${ei}].title`, text: effect.title });
          out.push({ where: `choices[${ci}].outcomes[${oi}].effects[${ei}].text`, text: effect.text });
        }
      });
    });
  });
  return out;
}

describe('the 2026-12 event pass', () => {
  it('ships all five packs and they are still in the merged deck', () => {
    for (const packId of NEW_PACKS) {
      expect(content.files.some((f) => f.pack.kind === 'events' && f.pack.id === packId)).toBe(true);
    }
    expect(newEvents.length).toBe(138);
    for (const id of ['first_steps_across_the_rug', 'results_day_by_the_letterbox', 'call_up_papers_on_the_mat']) {
      expect(content.events.has(id)).toBe(true);
    }
  });

  it('leaves no life stage with fewer than 60 eligible cards', () => {
    const stages: LifeStage[] = ['early_childhood', 'childhood', 'adolescence', 'adulthood', 'old_age'];
    const counts = Object.fromEntries(
      stages.map((stage) => [stage, [...content.events.values()].filter((ev) => ev.stages.includes(stage)).length]),
    ) as Record<LifeStage, number>;
    for (const stage of stages) expect(counts[stage], `${stage} has ${counts[stage]} cards`).toBeGreaterThanOrEqual(60);
    expect(counts.adolescence).toBeGreaterThanOrEqual(100);
    expect(counts.early_childhood + counts.childhood).toBeGreaterThanOrEqual(60);
  });

  it('keeps era-locked cards inside their era', () => {
    // Rationing sweets end in 1970; the new coins only exist from Decimal Day.
    expect(eligible('penny_tray_before_decimal', 1960, 4)).toBe(true);
    expect(eligible('penny_tray_before_decimal', 1980, 4)).toBe(false);
    expect(eligible('new_coins_in_the_corner_shop', 1955, 4)).toBe(false);
    expect(eligible('new_coins_in_the_corner_shop', 1974, 4)).toBe(true);
    // The Great Smog and the polio scare are both over before the 1970s.
    expect(eligible('smog_through_the_keyhole', 1952, 4)).toBe(true);
    expect(eligible('smog_through_the_keyhole', 1990, 4)).toBe(false);
    expect(eligible('polio_scare_baths_closed', 1963, 5)).toBe(true);
    expect(eligible('polio_scare_baths_closed', 1990, 5)).toBe(false);
    // National Service ran from 1949 to 1963.
    expect(eligible('call_up_papers_on_the_mat', 1955, 17)).toBe(true);
    expect(eligible('call_up_papers_on_the_mat', 1970, 17)).toBe(false);
    // A tablet at the kitchen table, and a school computer club, belong to their own decades.
    expect(eligible('tablet_at_the_kitchen_table', 1995, 3)).toBe(false);
    expect(eligible('tablet_at_the_kitchen_table', 2020, 3)).toBe(true);
    expect(eligible('after_school_computer_club', 1975, 10)).toBe(false);
    expect(eligible('after_school_computer_club', 1990, 10)).toBe(true);
  });

  it('keeps every new card in its own life stage', () => {
    for (const ev of newEvents) {
      const stage: LifeStage = ev.stages[0]!;
      const outOfStage = stage === 'adolescence' ? 8 : 20;
      // Age outside the card's stages: never eligible, whatever the year.
      expect(isEligible(gameAt(2000, outOfStage).sim, ev), `${ev.id} at age ${outOfStage}`).toBe(false);
      // Class- and sex-gated cards are checked by the next test Instead.
      if (ev.when) continue;
      // The middle of the card's own age window, inside its own era and city, must be eligible.
      const age = Math.floor(((ev.age?.min ?? 0) + (ev.age?.max ?? 0)) / 2);
      const year = ev.years?.from ?? ev.years?.to ?? 2000;
      const cityCode = ev.cities?.[0] ?? 'london';
      if (!isPlayableCityCode(cityCode)) continue;
      const city = cityCode;
      expect(isEligible(gameAt(year, age, city).sim, ev), `${ev.id} at age ${age} in ${year} (${city})`).toBe(true);
    }
  });

  it('gates the class and sex cards', () => {
    const upper = (year: number, age: number, socialClass: 'working' | 'middle' | 'upper') => {
      const game = gameAt(year, age);
      game.state.player.socialClass = socialClass;
      return isEligible(game.sim, content.events.get('nurse_and_the_tradesmens_entrance')!);
    };
    expect(upper(1960, 2, 'upper')).toBe(true);
    expect(upper(1960, 2, 'working')).toBe(false);

    const rent = gameAt(1960, 4);
    rent.state.player.socialClass = 'working';
    expect(isEligible(rent.sim, content.events.get('rent_man_on_the_step')!)).toBe(true);
    rent.state.player.socialClass = 'upper';
    expect(isEligible(rent.sim, content.events.get('rent_man_on_the_step')!)).toBe(false);

    const service = gameAt(1955, 17);
    service.state.player.sex = 'female';
    expect(isEligible(service.sim, content.events.get('call_up_papers_on_the_mat')!)).toBe(false);
    service.state.player.sex = 'male';
    expect(isEligible(service.sim, content.events.get('call_up_papers_on_the_mat')!)).toBe(true);
  });

  it('keeps city-locked cards in their city', () => {
    expect(eligible('fire_escape_on_the_fourth_floor', 1980, 4, 'new_york')).toBe(true);
    expect(eligible('fire_escape_on_the_fourth_floor', 1980, 4, 'london')).toBe(false);
    expect(eligible('coronation_trestle_tables', 1953, 4, 'london')).toBe(true);
    expect(eligible('coronation_trestle_tables', 1953, 4, 'new_york')).toBe(false);
  });

  it('states a source and a confidence on every card that claims a historical fact', () => {
    // Universal rule: a citation without a confidence is half a citation.
    for (const ev of newEvents) {
      if (ev.sources) expect(ev.confidence, `${ev.id} is sourced but has no confidence`).toBeDefined();
    }
    // A narrow era window means a specific moment in history, and those must be cited.
    for (const ev of newEvents) {
      if (ev.years?.from === undefined || ev.years.to === undefined) continue;
      if (ev.years.to - ev.years.from > 3) continue;
      expect(ev.sources, `${ev.id} dates itself to a specific year but is unsourced`).toBeDefined();
    }
    // Cards that state a law, a price, a policy or a technology must be cited.
    for (const id of [
      'smog_through_the_keyhole',
      'polio_scare_baths_closed',
      'coronation_trestle_tables',
      'new_coins_in_the_corner_shop',
      'after_school_computer_club',
      'house_computer_with_a_modem',
      'results_day_by_the_letterbox',
      'o_level_envelope_1962',
      'sixth_form_and_the_free_periods',
      'call_up_papers_on_the_mat',
      'application_form_five_choices',
      'blackout_night_new_york',
      'summer_the_taps_ran_dry',
    ]) {
      const ev = content.events.get(id)!;
      expect(ev.sources, `${id} makes a historical claim with no source`).toBeDefined();
      expect(ev.confidence, `${id} has no confidence`).toBeDefined();
    }
  });

  it('leaves no unresolved placeholder in any new card', () => {
    for (const ev of newEvents) {
      const roleIds = new Set(ev.roles.map((role) => role.id));
      for (const { where, text } of templatesOf(ev)) {
        const parsed = parseTemplate(text);
        expect(parsed.errors, `${ev.id} ${where}: ${parsed.errors.join('; ')}`).toEqual([]);
        for (const segment of parsed.segments) {
          if (segment.type === 'data') {
            const root = segment.path.split('.')[0]!;
            expect(DATA_ROOTS as readonly string[], `${ev.id} ${where} uses unknown root ${root}`).toContain(root);
            if (root === 'role') {
              const id = segment.path.split('.')[1];
              expect(roleIds.has(id!), `${ev.id} ${where} refers to undeclared role ${id}`).toBe(true);
            }
          }
          if (segment.type === 'rule') {
            expect(content.grammarRules.has(segment.name), `${ev.id} ${where} uses missing rule ${segment.name}`).toBe(true);
          }
        }
      }
    }
  });

  it('renders new cards to text with no braces left in them', () => {
    for (const [eventId, year, age] of [
      ['first_steps_across_the_rug', 1990, 1],
      ['the_neighbour_who_minds_you', 1960, 4],
      ['party_at_the_house_while_they_are_away', 1995, 17],
    ] as [string, number, number][]) {
      const game = gameAt(year, age, 'london', `render-${eventId}`);
      const ev = content.events.get(eventId)!;
      const roles = castRoles(game.sim, ev);
      expect(roles, `${eventId} could not cast its roles`).toBeDefined();
      for (const { where, text } of templatesOf(ev)) {
        const rendered = write(game.sim, text, roles);
        expect(rendered, `${eventId} ${where}`).not.toContain('{{');
        expect(rendered, `${eventId} ${where}`).not.toContain('}}');
      }
    }
    expect(gameAt(1990, 1).state.stats.missingText).toBe(0);
  });
});
