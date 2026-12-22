import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { week } from '../engine/depthState';
import { startSyndicate } from '../paths/syndicate';
import { joinPath } from '../paths/effects';
import { CrimePanel } from './CrimePanel';
import { VenturesRoom } from './VenturesPanel';

describe('Crime enterprise panel', () => {
  it('shows somebody with no ties to crime a quiet page: their streets, no meters, no syndicate for sale', () => {
    const content = loadContentDir('content');
    const game = Game.start(createLifeState('crime-enterprise-ui', { year: 2000, city: 'london' }, content), content);
    const html = renderToStaticMarkup(createElement(CrimePanel, { game, onChange: () => {}, onPlay: () => {} }));
    expect(html).toContain('Not your world');
    expect(html).toContain(game.state.player.neighbourhood);
    expect(html).not.toContain('role="meter"');
    expect(html).not.toContain('Bankroll');
    expect(html).not.toMatch(/\b0%|0\/100/);
  });

  it('shows the running syndicate once bankrolled', () => {
    const content = loadContentDir('content');
    const game = Game.start(createLifeState('crime-enterprise-rich', { year: 1975, city: 'london' }, content), content);
    game.state.player.birthDay = game.state.day - Math.round(40 * 365.25);
    game.state.player.money = multiply(week(game.sim), 4000);
    game.state.queue = [];
    joinPath(game.sim, 'crime');
    game.state.player.paths.crime.rank = 3; // money alone no longer buys a way in
    startSyndicate(game.sim, 'found');
    const html = renderToStaticMarkup(createElement(VenturesRoom, { game, onChange: () => {} }));
    expect(html).toContain('Customs heat');
    expect(html).toContain('Hire a lieutenant');
  });
});
