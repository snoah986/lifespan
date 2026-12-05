import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { CrimePanel } from './CrimePanel';

describe('Crime enterprise panel', () => {
  it('renders organised crime and money schemes beside the four crime rooms', () => {
    const content = loadContentDir('content');
    const game = Game.start(createLifeState('crime-enterprise-ui', { year: 2000, city: 'london' }, content), content);
    const html = renderToStaticMarkup(createElement(CrimePanel, { game, onChange: () => {}, onPlay: () => {} }));
    expect(html).toContain('Scores &amp; Ops');
    expect(html).toContain('Crew &amp; Turf');
    expect(html).toContain('Enterprise');
    expect(html).toContain('Money schemes');
  });
});
