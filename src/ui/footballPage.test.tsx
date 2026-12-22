import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { moveUp } from '../systems/football';
import { findClub } from '../systems/footballCore';
import { footballPage } from '../systems/footballView';
import { CareerPanel } from './CareerPanel';
import { FootballPage } from './FootballPage';
import { sentenceCaseTitle } from './frame/textCase';
import { clubWords } from '../systems/footballClubs';

const content = loadContentDir('content');

function at(age: number, tier: 0 | 4, city: 'london' | 'new_york' | 'berlin' = 'london'): Game {
  const g = Game.start(createLifeState(`fp-${age}-${city}`, { year: 2005, city }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 10;
  s.player.sex = 'male';
  s.player.education = { ...s.player.education, stage: age >= 18 ? 'finished' : 'primary' };
  s.queue = [];
  g.footballAction('join');
  if (tier) moveUp(g.sim, s.player.football!, 4, findClub(g.sim, 4, { key: 'p' })!);
  return g;
}

const page = (game: Game) => renderToStaticMarkup(createElement(FootballPage, { game, onChange: () => {}, onPage: () => {} }));

describe('Football page', () => {
  it('leads with the real next fixture and shows the whole table, in every city', () => {
    for (const city of ['london', 'new_york', 'berlin'] as const) {
      const g = at(9, 0, city);
      const v = footballPage(g.sim);
      const html = page(g).replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
      expect(html).toContain(v.next!.home.name);
      expect(html).toContain(v.next!.away.name);
      expect(v.table!.rows).toHaveLength(g.state.player.football!.season!.clubs.length);
      for (const r of v.table!.rows) expect(html).toContain(r.name);
      expect(html).not.toMatch(/Contract|Transfers|Media/);
      expect(html).not.toMatch(/undefined|NaN|\{\{/);
    }
  });

  it('a professional’s Career page is football: no boss, colleagues, shifts or other firms', () => {
    const g = at(22, 4);
    const html = renderToStaticMarkup(createElement(CareerPanel, { game: g, onChange: () => {}, onPage: () => {} } as never));
    expect(html).toContain(g.state.player.football!.club.replace(/'/g, '&#x27;').replace(/&(?!#)/g, '&amp;'));
    expect(html).not.toMatch(/colleague|your boss|shift|poach|headhunt/i);
    expect(page(g)).toMatch(/Contract/);
  });

  it('keeps a club’s capitals in a sentence-case headline', () => {
    const g = at(9, 0);
    const name = g.state.player.football!.club;
    const title = `Derby: ${name} v Somebody Else`;
    expect(sentenceCaseTitle(title, clubWords(g.state, title))).toBe(`Derby: ${name} v somebody else`);
  });
});
