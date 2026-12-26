import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { JobMarket } from './Openings';

const content = loadContentDir('content');

describe('job-market travel details', () => {
  it('shows where each opening is and how long the available journeys take', () => {
    const game = Game.start(createLifeState('opening-commute', { year: 2025 }, content), content);
    game.state.player.birthDay = game.state.day - 24 * 366;
    game.state.player.education = { ...game.state.player.education, stage: 'finished', level: 1 };
    const html = renderToStaticMarkup(createElement(JobMarket, { game, onChange: () => {} }));

    expect(html).toContain('Workplace:');
    expect(html).toContain('shift starts');
    expect(html).toContain('km away');
    expect(html).toContain('From home:');
    expect(html).toMatch(/Walk \d+ min/);
  });
});
