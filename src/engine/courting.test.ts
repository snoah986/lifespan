import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { castRoles } from './events';
import { Game } from './game';
import { ageOf } from './sim';

const content = loadContentDir('content');

describe('who an event lets you fall for', () => {
  it('introduces people near your own age, and adults once you are one', () => {
    const ev = content.events.get('romance_first_meeting')!;
    for (const age of [18, 25, 60]) {
      for (let i = 0; i < 25; i++) {
        const g = Game.start(createLifeState(`court-${age}-${i}`, { year: 1970, city: 'london' }, content), content);
        g.state.player.birthDay = g.state.day - Math.round((age + 0.5) * 365.25);
        const id = castRoles(g.sim, ev)!['stranger']!;
        const theirs = ageOf(g.state.npcs[id]!, g.state.day);
        expect(theirs).toBeGreaterThanOrEqual(18);
        expect(Math.abs(theirs - age)).toBeLessThanOrEqual(8);
      }
    }
  });
});
