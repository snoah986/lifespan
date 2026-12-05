import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { week } from '../engine/depthState';
import { makePlay } from '../systems/wealth';
import { BigPlays } from './WealthPanel';
import { LifestylePanel } from './LifestylePanel';

const content = loadContentDir('content');

function adult(seed: string, weeks: number): Game {
  const game = Game.start(createLifeState(seed, { year: 1980, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(40 * 365.25);
  game.state.player.money = multiply(week(game.sim), weeks);
  game.state.queue = [];
  return game;
}

describe('depth panels render', () => {
  it('hides Big plays from ordinary lives and shows tagged plays and positions to a fortune', () => {
    expect(renderToStaticMarkup(createElement(BigPlays, { game: adult('ui-poor', 40), onNote: () => {} }))).toBe('');
    const rich = adult('ui-rich', 3000);
    makePlay(rich.sim, 'venture', 'small');
    const html = renderToStaticMarkup(createElement(BigPlays, { game: rich, onNote: () => {} }));
    expect(html).toContain('Big plays');
    expect(html).toContain('Next play next month');
    expect(html).toContain('10x or zero');
    expect(html).toContain('Locked: selling costs 25%');
    expect(html).toMatch(/Sell for/);
  });

  it('renders the lifestyle tab without throwing', () => {
    const html = renderToStaticMarkup(createElement(LifestylePanel, { game: adult('ui-life', 500), onChange: () => {} }));
    expect(html.length).toBeGreaterThan(0);
  });
});
