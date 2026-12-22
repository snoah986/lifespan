import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { startJob } from '../systems/career';
import { careerMoveBlocker, careerPowerMove } from '../systems/careerOverview';
import { coachChild } from '../systems/parenting';
import { createLifeState } from './creation';
import { tagTone } from './earlyLife';
import { Game } from './game';
import { money } from './money';
import { pace, tooSoon } from './pace';
import { createNpc } from './sim';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  g.state.player.birthDay = g.state.day - Math.round(35 * 365.25);
  g.state.player.education = { ...g.state.player.education, stage: 'finished' };
  g.state.player.money = money(g.state.player.money.currency, 100_000_000n);
  g.state.queue = [];
  return g;
}

describe('things that take time', () => {
  it('lets the first through, holds the second, and frees it a month later', () => {
    const g = adult('pace-basic');
    expect(pace(g.sim, 'x')).toBeUndefined();
    expect(pace(g.sim, 'x')).toMatch(/this month/);
    expect(tooSoon(g.sim, 'y')).toBeUndefined();
    g.state.day += 28;
    expect(pace(g.sim, 'x')).toBeUndefined();
  });

  it('stops a year of coaching in one afternoon', () => {
    const g = adult('pace-coach');
    const child = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 10 * 365, relation: 'child', bond: 'family', context: 'family' });
    child.attributes.intelligence = 10;
    for (let i = 0; i < 8; i++) coachChild(g.sim, child.id, 'academic');
    expect(child.attributes.intelligence).toBe(11);
  });

  it('allows one move at work a month and one pay talk a year', () => {
    const g = adult('pace-work');
    startJob(g.sim, 'office_clerk');
    careerPowerMove(g.sim, 'raise');
    expect(careerMoveBlocker(g.sim, 'overtime')).toBeTruthy();
    g.state.day += 30;
    expect(careerMoveBlocker(g.sim, 'overtime')).toBeUndefined();
    expect(careerMoveBlocker(g.sim, 'raise')).toBeTruthy();
    g.state.day += 340;
    expect(careerMoveBlocker(g.sim, 'raise')).toBeUndefined();
  });

  it('reads friendship as a good thing', () => {
    expect(tagTone('+Friendship')).toBe('good');
    expect(tagTone('-Friendship')).toBe('bad');
    expect(tagTone('Ends it')).toBe('bad');
  });
});
