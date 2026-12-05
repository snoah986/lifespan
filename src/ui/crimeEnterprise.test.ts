import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { week } from '../engine/depthState';
import { startSyndicate } from '../paths/syndicate';
import { CrimePanel } from './CrimePanel';
import { VenturesRoom } from './VenturesPanel';

describe('Crime enterprise panel', () => {
  it('renders organised crime and money schemes beside the four crime rooms', () => {
    const content = loadContentDir('content');
    const game = Game.start(createLifeState('crime-enterprise-ui', { year: 2000, city: 'london' }, content), content);
    const html = renderToStaticMarkup(createElement(CrimePanel, { game, onChange: () => {}, onPlay: () => {} }));
    expect(html).toContain('Scores &amp; Ops');
    expect(html).toContain('Crew &amp; Turf');
    expect(html).toContain('Bankroll a syndicate');
    expect(html).toContain('White-collar schemes');
  });

  it('shows the running syndicate once bankrolled', () => {
    const content = loadContentDir('content');
    const game = Game.start(createLifeState('crime-enterprise-rich', { year: 1975, city: 'london' }, content), content);
    game.state.player.birthDay = game.state.day - Math.round(40 * 365.25);
    game.state.player.money = multiply(week(game.sim), 4000);
    game.state.queue = [];
    startSyndicate(game.sim, 'found');
    const html = renderToStaticMarkup(createElement(VenturesRoom, { game, onChange: () => {} }));
    expect(html).toContain('Customs heat');
    expect(html).toContain('Hire a lieutenant');
  });
});
