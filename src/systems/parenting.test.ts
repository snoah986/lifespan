import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { createNpc } from '../engine/sim';
import type { Npc } from '../engine/state';
import { PARENTING_FOCUS, childAge, childLegacy, childrenOf, coachChild } from './parenting';

const content = loadContentDir('content');

function parent(seed: string, age: number): { game: Game; child: Npc } {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(40 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), 40);
  s.queue = [];
  const child = createNpc(game.sim, game.sim.rng.npc, { birthDay: s.day - Math.round(age * 365.25), relation: 'child', bond: 'family', context: 'family' });
  return { game, child };
}

describe('parenting: hands-on paths', () => {
  it('coaches football and carries it into the legacy', () => {
    const { game, child } = parent('parent-football', 10);
    const fitness = child.attributes.fitness;
    const before = game.state.player.money.units;
    const text = coachChild(game.sim, child.id, 'football');
    expect(text).toMatch(/football/i);
    expect(child.attributes.fitness).toBe(fitness + 1);
    expect(child.lifePath).toBe('football');
    expect(game.state.player.money.units).toBeLessThan(before);
    expect(game.state.log.some((line) => line.title.includes('Football'))).toBe(true);
    expect(childLegacy(game.sim, child)).toMatchObject({ lifePath: 'football' });
    expect(childrenOf(game.sim)).toContain(child);
  });

  it('teaches school work, MMA and music through their own attributes', () => {
    for (const path of ['academic', 'mma', 'music'] as const) {
      const { game, child } = parent(`parent-${path}`, 12);
      const raising = PARENTING_FOCUS[path].raises[0]!;
      const before = child.attributes[raising];
      coachChild(game.sim, child.id, path);
      expect(child.attributes[raising]).toBe(before + 1);
      expect(child.lifePath).toBe(path);
    }
  });

  it('refuses babies, adults, strangers and a player with no money', () => {
    const baby = parent('parent-baby', 3);
    expect(coachChild(baby.game.sim, baby.child.id, 'mma')).toMatch(/too young/i);
    const grown = parent('parent-grown', 22);
    expect(coachChild(grown.game.sim, grown.child.id, 'academic')).toMatch(/grown/i);
    expect(coachChild(grown.game.sim, 'nobody', 'academic')).toMatch(/not here/i);
    const broke = parent('parent-broke', 10);
    broke.game.state.player.money = multiply(broke.game.sim.economy.averageWeeklyEarnings('UK', broke.game.state.day), 0);
    expect(coachChild(broke.game.sim, broke.child.id, 'music')).toMatch(/more than you have/i);
    expect(childAge(broke.game.sim, broke.child)).toBe(10);
  });
});
