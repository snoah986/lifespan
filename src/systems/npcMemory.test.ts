import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { arcOf, snitchRiskOf } from './npcMemory';

const content = loadContentDir('content');

describe('inner circle drift', () => {
  it('never turns a devoted parent into an informant just because years pass', () => {
    const game = Game.start(createLifeState('loyal-mum', { year: 1990 }, content), content);
    for (let i = 0; i < 12 * 35; i++) {
      while (game.currentCard) {
        const c = game.currentCard;
        if (c.choices.length && !c.outcome) game.choose(c.choices.find((x) => !x.disabled)!.id);
        game.acknowledge();
      }
      if (game.state.ended) break;
      game.advance('month');
    }
    const devoted = Object.values(game.state.npcs).filter((n) => n.relation && n.deathDay === undefined && n.relationship >= 70 && n.grudge < 10);
    expect(devoted.length).toBeGreaterThan(0);
    for (const n of devoted) {
      expect(snitchRiskOf(game.sim, n)).toBeLessThan(40);
      expect(arcOf(n)).not.toBe('informant');
    }
  });
});
