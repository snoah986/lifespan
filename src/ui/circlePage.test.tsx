import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { createNpc } from '../engine/sim';
import { paths } from '../paths/paths';
import { CirclePage } from './CirclePage';

const content = loadContentDir('content');

describe('Your circle', () => {
  it('lists people in groups with when you last saw them, and mentions the police only to those who know', () => {
    const g = Game.start(createLifeState('circle', { year: 1990, city: 'london' }, content), content);
    const s = g.state;
    s.player.birthDay = s.day - 40 * 366;
    s.queue = [];
    const friend = createNpc(g.sim, g.sim.rng.npc, { birthDay: s.day - 14000, bond: 'friend', context: 'other', relationship: 55 });
    friend.metDay = s.day - 6 * 366;
    const enemy = createNpc(g.sim, g.sim.rng.npc, { birthDay: s.day - 14000, context: 'other', relationship: -60 });
    const partner = createNpc(g.sim, g.sim.rng.npc, { birthDay: s.day - 14000, bond: 'spouse', context: 'romance', relationship: 70 });
    const page = () => renderToStaticMarkup(createElement(CirclePage, { game: g, onChange: () => {} }));
    const html = page();
    for (const n of [friend, enemy, partner]) expect(html.split(`${n.firstName} ${n.surname}`).length).toBeGreaterThan(1);
    expect(html).toContain('You last saw them 6 years ago.');
    expect(html).toContain('People who hold something against you');
    expect(html.replace(/<svg[\s\S]*?<\/svg>/g, '')).not.toMatch(/police|Loyalty|\d%|\/100/);
    paths(g.sim).crime.active = true;
    expect(page()).toMatch(/police/);
  });
});
