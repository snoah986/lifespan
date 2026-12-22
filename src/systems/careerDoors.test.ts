import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { createNpc } from '../engine/sim';
import { careerDoorsMonthly, declineDoor, offeredDoors, takeDoor } from './careerDoors';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(25 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.queue = [];
  createNpc(g.sim, g.sim.rng.npc, { birthDay: s.day - 40 * 365, context: 'work', bond: 'friend', relationship: 60 });
  return g;
}

function untilOffer(g: Game, from = 0): number {
  for (let m = from; m < from + 400; m++) {
    careerDoorsMonthly(g.sim, m);
    if (offeredDoors(g.sim).length) return m;
  }
  throw new Error('no door opened');
}

describe('doors other people open', () => {
  it('comes from someone who likes you, and gives the job without an interview', () => {
    const g = adult('door-taken');
    untilOffer(g);
    const [door] = offeredDoors(g.sim);
    const opener = g.state.npcs[door!.openerId]!;
    expect(opener.relationship).toBeGreaterThanOrEqual(30);
    expect(door!.text).not.toMatch(/[{}]/);
    expect(door).not.toHaveProperty('fitHidden');
    const liked = opener.relationship;
    expect(door!.blocked).toBeUndefined();
    takeDoor(g.sim, door!.id);
    expect(g.state.player.job).toBeDefined();
    expect(opener.relationship).toBeGreaterThan(liked);
    expect(offeredDoors(g.sim)).toEqual([]);
  });

  it('closes by itself, and a refused one stays away for years', () => {
    const g = adult('door-closed');
    const month = untilOffer(g);
    g.state.day += 91;
    expect(offeredDoors(g.sim)).toEqual([]);
    untilOffer(g, month + 1);
    const door = g.state.doors!.at(-1)!;
    declineDoor(g.sim, door.id);
    for (let m = month + 500; m < month + 700; m++) careerDoorsMonthly(g.sim, m);
    expect(g.state.doors!.filter((d) => d.careerId === door.careerId && d.openedDay >= door.openedDay && d.id !== door.id)).toEqual([]);
  });

  it('never opens for a child', () => {
    const g = adult('door-child');
    g.state.player.birthDay = g.state.day - 12 * 365;
    for (let m = 0; m < 400; m++) careerDoorsMonthly(g.sim, m);
    expect(g.state.doors ?? []).toEqual([]);
  });
});
