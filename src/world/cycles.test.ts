import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { dayFromYmd } from '../engine/calendar';
import { macroState, tickMacro } from './cycles';

const content = loadContentDir(fileURLToPath(new URL('../../content', import.meta.url)));
const at = (seed: string, year: number) => {
  const game = Game.start(createLifeState(seed, { year: 1950, city: 'london' }, content), content);
  game.state.day = dayFromYmd(year, 6, 1);
  tickMacro(game.sim);
  return macroState(game.state);
};

it('reads recorded years from the record, whatever the seed', () => {
  for (const seed of ['a', 'b', 'c']) {
    expect(at(seed, 1975).cycle).toBe('inflation');
    expect(at(seed, 2011).cycle).toBe('recession');
    expect(at(seed, 1975).wageBp).toBe(0);
  }
});

it('rolls the future, and never sticks in one mood for a lifetime', () => {
  const game = Game.start(createLifeState('future', { year: 2000, city: 'london' }, content), content);
  const seen = new Set<string>();
  for (let y = 2027; y < 2090; y++) { game.state.day = dayFromYmd(y, 1, 1); tickMacro(game.sim); seen.add(macroState(game.state).cycle); }
  expect(seen.size).toBeGreaterThanOrEqual(3);
});
