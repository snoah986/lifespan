import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { dayFromIso } from './calendar';
import { cardFromEvent, isEligible, resolveContentChoice } from './events';
import { Game } from './game';

const content = loadContentDir('content');

function adult(seed: string, city: 'london' | 'new_york', year: number, age = 30): Game {
  const game = Game.start(createLifeState(seed, { year, city }, content), content);
  const s = game.state;
  s.day = dayFromIso(`${year}-06-01`);
  s.player.birthDay = s.day - Math.round(age * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.queue = [];
  return game;
}

describe('late-firing path collision events', () => {
  it('makes Private Armour reachable for a London veteran in the criminal life', () => {
    const game = adult('gate-armour', 'london', 1988);
    game.state.player.paths.military.veteran = true;
    game.state.player.paths.crime.active = true;
    const armour = content.events.get('lon_veteran_private_armour')!;
    expect(isEligible(game.sim, armour)).toBe(true);
    expect(resolveContentChoice(game.sim, cardFromEvent(game.sim, armour, {}), 'take')).toMatch(/pay is good/i);
    game.state.player.paths.military.veteran = false;
    expect(isEligible(game.sim, content.events.get('lon_veteran_private_armour')!)).toBe(false);
  });

  it('makes the Wall Street favour reachable for a graduate with a criminal life in New York', () => {
    const game = adult('gate-wall-street', 'new_york', 1998);
    game.state.player.paths.crime.active = true;
    const favour = content.events.get('nyc_wall_street_past_favor')!;
    expect(isEligible(game.sim, favour)).toBe(true);
    expect(resolveContentChoice(game.sim, cardFromEvent(game.sim, favour, {}), 'deliver')).toMatch(/hand-off/i);
    game.state.player.education.level = 1;
    expect(isEligible(game.sim, content.events.get('nyc_wall_street_past_favor')!)).toBe(false);
  });

  it('makes the 1975 fiscal rescue reachable in its New York year window', () => {
    const game = adult('gate-fiscal', 'new_york', 1975);
    const rescue = content.events.get('nyc_fiscal_rescue_1975')!;
    expect(isEligible(game.sim, rescue)).toBe(true);
    expect(resolveContentChoice(game.sim, cardFromEvent(game.sim, rescue, {}), 'build_recovery_coalition')).toMatch(/bridge funding/i);
    game.state.day = dayFromIso('1977-06-01');
    expect(isEligible(game.sim, content.events.get('nyc_fiscal_rescue_1975')!)).toBe(false);
  });
});
