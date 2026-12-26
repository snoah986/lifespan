import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { dayFromIso } from './calendar';
import { castRoles, isPickable } from './events';
import { Game } from './game';
import { zero } from './money';
import { createNpc } from './sim';

const content = loadContentDir('content');

type Fixture = { id: string; date: string; age: number; city: 'london' | 'new_york' | 'berlin'; setup?: (game: Game) => void; sex?: 'male' | 'female' };

function life(fixture: Fixture): Game {
  const [year, month, day] = fixture.date.split('-').map(Number);
  const state = createLifeState(`reach-${fixture.id}`, { year: year! - fixture.age, city: fixture.city, sex: fixture.sex ?? 'female' }, content);
  state.day = dayFromIso(fixture.date);
  state.player.birthDay = dayFromIso(`${year! - fixture.age}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  state.queue = [];
  const game = Game.start(state, content);
  fixture.setup?.(game);
  return game;
}

function mortgage(game: Game, rateType: 'fixed' | 'variable' = 'fixed') {
  const assets = game.state.player.assets ??= {
    housing: { tenure: 'mortgaged', homeValue: zero(game.state.player.money.currency), mortgageBalance: zero(game.state.player.money.currency), rateType, yearsLeft: 25 },
    savings: zero(game.state.player.money.currency), indexFund: zero(game.state.player.money.currency), pensionPot: zero(game.state.player.money.currency), lastValuationDay: game.state.day,
  };
  assets.housing.tenure = 'mortgaged';
  assets.housing.rateType = rateType;
}

function spouseAndChild(game: Game) {
  createNpc(game.sim, game.sim.rng.npc, { birthDay: game.state.day - 30 * 365, bond: 'spouse', context: 'romance', relationship: 55 });
  createNpc(game.sim, game.sim.rng.npc, { birthDay: game.state.day - 3 * 365, relation: 'child', bond: 'family', context: 'family', relationship: 60 });
}

const fixtures: Fixture[] = [
  { id: 'ber_raisin_bombers', date: '1948-07-01', age: 3, city: 'berlin' },
  { id: 'ber_new_money_1948', date: '1948-08-01', age: 3, city: 'berlin' },
  { id: 'ber_june_1953', date: '1953-06-17', age: 8, city: 'berlin' },
  { id: 'ber_breitscheidplatz', date: '2016-12-19', age: 20, city: 'berlin' },
  { id: 'bomb_site_adventure', date: '1955-06-01', age: 10, city: 'london' },
  { id: 'bonfire_night_from_the_back_step', date: '2020-11-05', age: 3, city: 'london' },
  { id: 'call_up_papers_on_the_mat', date: '1962-06-01', age: 17, city: 'london', sex: 'male' },
  { id: 'candles_because_the_power_is_off', date: '1972-01-15', age: 3, city: 'london' },
  { id: 'daily_mortgage_letter', date: '2024-06-15', age: 30, city: 'london', setup: mortgage },
  { id: 'fin_judge_retires', date: '2024-06-15', age: 30, city: 'london', setup: (game) => { game.state.ventures = { bribed: { officials: 0, judges: 1 }, last: {}, seq: 0 }; } },
  { id: 'life_catchment_move', date: '2024-06-15', age: 30, city: 'london', setup: (game) => { spouseAndChild(game); mortgage(game); } },
  { id: 'life_counselling', date: '2024-06-15', age: 30, city: 'london', setup: (game) => { createNpc(game.sim, game.sim.rng.npc, { birthDay: game.state.day - 30 * 365, bond: 'spouse', context: 'romance', relationship: 55 }); game.state.player.happiness = 45; } },
  { id: 'life_fixed_rate_ending', date: '2024-06-15', age: 30, city: 'london', setup: mortgage },
  { id: 'life_second_child', date: '2024-06-15', age: 30, city: 'london', setup: spouseAndChild },
  { id: 'life_therapy_waitlist', date: '2024-06-15', age: 30, city: 'london', setup: (game) => { game.state.player.happiness = 40; game.state.player.stress = 50; } },
  { id: 'life_variable_rate_squeeze', date: '2024-06-15', age: 30, city: 'london', setup: (game) => mortgage(game, 'variable') },
  { id: 'nemesis_poisoned_reference', date: '2024-06-15', age: 30, city: 'london', setup: (game) => { const known = Object.values(game.state.npcs)[0]; if (known) known.nemesis = true; } },
  { id: 'nyc_blackout_neighbourhood_1977', date: '1977-07-13', age: 30, city: 'new_york' },
  { id: 'nyc_sandy_preparedness_2012', date: '2012-10-29', age: 30, city: 'new_york' },
  { id: 'polio_scare_baths_closed', date: '1956-06-01', age: 4, city: 'london' },
];

describe('events in the A-S-01 first audit list', () => {
  it.each(fixtures)('$id is eligible and can cast every required role in a matching life', (fixture) => {
    const game = life(fixture);
    const event = content.events.get(fixture.id);
    expect(event, `missing event ${fixture.id}`).toBeDefined();
    expect(isPickable(game.sim, event!)).toBe(true);
    expect(castRoles(game.sim, event!)).toBeDefined();
  });
});
