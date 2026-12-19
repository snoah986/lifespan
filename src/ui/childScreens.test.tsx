import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { YouPanel } from './frame/YouPanel';
import { youPageAccess } from './lifeGates';

const content = loadContentDir('content');

function lifeAtAge(age: number): Game {
  const game = Game.start(createLifeState('b-pt-05', { year: 2020, city: 'london' }, content), content);
  game.state.queue = [];
  game.state.player.birthDay = game.state.day - Math.round(age * 365.25);
  return game;
}

// B-PT-05: a child never sees money boxes, looks ratings, vices, wealth charts, convictions or "the story, sold".
describe('child-appropriate You page (B-PT-05)', () => {
  it('gates panels from the engine life stage', () => {
    const baby = youPageAccess(4);
    expect(baby.stage).toBe('early_childhood');
    expect(baby.child).toBe(true);
    expect(baby.minor).toBe(true);
    expect(baby.showMoney).toBe(false);
    expect(baby.showAttributes).toBe(false);
    expect(baby.showVices).toBe(false);
    expect(baby.showLegacy).toBe(false);
    expect(baby.showCharts).toBe(false);

    const teen = youPageAccess(15);
    expect(teen.stage).toBe('adolescence');
    expect(teen.child).toBe(false);
    expect(teen.showVices).toBe(false);
    expect(teen.showMoney).toBe(true);

    const adult = youPageAccess(30);
    expect(adult.stage).toBe('adulthood');
    expect(adult.minor).toBe(false);
    expect(adult.showVices).toBe(true);
    expect(adult.showLegacy).toBe(true);
  });

  it('shows a child their health in words, without money boxes or looks/smarts ratings', () => {
    const html = renderToStaticMarkup(createElement(YouPanel, { game: lifeAtAge(4), onProfile: () => {} }));
    expect(html).not.toContain('In hand');
    expect(html).not.toContain('Worth');
    expect(html).not.toContain('Smarts');
    expect(html).not.toContain('Looks');
    expect(html).toContain('Health');
    expect(html).toContain('Mood');
  });

  it('shows an adult the money boxes and the attribute words', () => {
    const html = renderToStaticMarkup(createElement(YouPanel, { game: lifeAtAge(30), onProfile: () => {} }));
    expect(html).toContain('In hand');
    expect(html).toContain('Smarts');
    expect(html).toContain('Looks');
  });
});
