import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { royalBirth } from '../systems/royalty';
import { startLawCareer } from '../systems/law';
import { startVenture } from '../systems/venture';
import { CrownPage } from './CrownPage';
import { LawPanel } from './LawPanel';
import { StudioPanel } from './StudioPanel';
import { VenturePanel } from './VenturePanel';
import { PartnerPanel } from './PartnerPanel';
import { NewspaperPage } from './NewspaperPage';
import { PoliticsPanel } from './PoliticsPanel';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2000, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(40 * 365.25);
  game.state.player.money = multiply(game.sim.economy.averageWeeklyEarnings(game.state.country, game.state.day), 300);
  game.state.queue = [];
  return game;
}

describe('the new panels render', () => {
  it('keeps adult royal and political powers behind the age gate', () => {
    const youth = Game.start(createLifeState('ui-youth-powers', { year: 2020 }, content), content);
    youth.state.player.birthDay = youth.state.day - 15 * 365;
    royalBirth(youth.sim);
    const crown = renderToStaticMarkup(createElement(CrownPage, { game: youth, onChange: () => {} }));
    const politics = renderToStaticMarkup(createElement(PoliticsPanel, { game: youth, onChange: () => {}, onBridge: () => {}, onAutoBridge: () => {} }));
    expect(crown).toContain('Your days');
    expect(crown).not.toContain('Behind the scenes');
    expect(crown).not.toContain('Give up your place');
    expect(politics).toContain('You can stand from 18.');
    expect(politics).not.toContain('Bribe');
    expect(politics).not.toContain('Declare war');
  });

  it('says who is royal without a crown, and shows the family with one', () => {
    const plain = adult('ui-crown-none');
    expect(renderToStaticMarkup(createElement(CrownPage, { game: plain, onChange: () => {} }))).toContain('You are not royal');
    const royal = adult('ui-crown');
    royalBirth(royal.sim);
    const html = renderToStaticMarkup(createElement(CrownPage, { game: royal, onChange: () => {} }));
    expect(html).toContain(' reigns');
    expect(html).toContain('The line to the throne');
    expect(html).toContain('Step back from duties');
    expect(html).not.toContain('Legitimacy');
    expect(html).not.toContain('Take the throne');
  });

  it('renders the law ladder and its case workspace', () => {
    const game = adult('ui-law');
    expect(renderToStaticMarkup(createElement(LawPanel, { game, onChange: () => {} }))).toContain('Join a chambers');
    startLawCareer(game.sim);
    const html = renderToStaticMarkup(createElement(LawPanel, { game, onChange: () => {} }));
    expect(html).toContain('Take a case');
    expect(html).toContain('Trainee solicitor');
  });

  it('gives the start-up and the label their own pages', () => {
    const game = adult('ui-venture');
    expect(renderToStaticMarkup(createElement(VenturePanel, { game, onChange: () => {} }))).toContain('No company yet');
    startVenture(game.sim, 'Test Labs', 'a product', true);
    const html = renderToStaticMarkup(createElement(VenturePanel, { game, onChange: () => {} }));
    expect(html).toContain('Test Labs');
    expect(html).toContain('Your share');
    expect(renderToStaticMarkup(createElement(StudioPanel, { game, onChange: () => {} }))).toContain('No label, no studio');
  });

  it('gates the partner hub until there is a partner', () => {
    const game = adult('ui-partner');
    expect(renderToStaticMarkup(createElement(PartnerPanel, { game, onChange: () => {} }))).toContain('No partner yet');
    const npc = Object.values(game.state.npcs)[0]!;
    npc.bond = 'partner';
    npc.relationship = 70;
    const html = renderToStaticMarkup(createElement(PartnerPanel, { game, onChange: () => {} }));
    expect(html).toContain('Home and time');
    expect(html).toContain('to marry you');
    expect(html).not.toContain('Divorce');
    npc.bond = 'spouse';
    expect(renderToStaticMarkup(createElement(PartnerPanel, { game, onChange: () => {} }))).toContain('Divorce');
  });

  it('reads as a newspaper: prices, who runs things, no basis points', () => {
    const game = adult('ui-world');
    const html = renderToStaticMarkup(createElement(NewspaperPage, { game }));
    expect(html).toContain('What things cost');
    expect(html).toContain('Prime Minister');
    expect(html).not.toMatch(/\dbp|Confidence/);
  });
});
