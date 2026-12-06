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
import { startService } from '../systems/service';
import { RoyaltyPanel } from './RoyaltyPanel';
import { LawPanel } from './LawPanel';
import { EmpirePanel } from './EmpirePanel';
import { PartnerPanel } from './PartnerPanel';
import { WorldPanel } from './WorldPanel';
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
    const crown = renderToStaticMarkup(createElement(RoyaltyPanel, { game: youth, onChange: () => {} }));
    const politics = renderToStaticMarkup(createElement(PoliticsPanel, { game: youth, onChange: () => {}, onBridge: () => {}, onAutoBridge: () => {} }));
    expect(crown).toContain('Heir prep');
    expect(crown).not.toContain('Palace intrigue');
    expect(politics).toContain('Learn before you lead');
    expect(politics).not.toContain('Bribe');
    expect(politics).not.toContain('Declare war');
  });

  it('shows the claim-a-throne gate without a crown, and the full court with one', () => {
    const plain = adult('ui-crown-none');
    expect(renderToStaticMarkup(createElement(RoyaltyPanel, { game: plain, onChange: () => {} }))).toContain('No throne, yet');
    const royal = adult('ui-crown');
    royalBirth(royal.sim);
    const html = renderToStaticMarkup(createElement(RoyaltyPanel, { game: royal, onChange: () => {} }));
    expect(html).toContain('Royal duties');
    expect(html).toContain('Legitimacy');
    expect(html).toContain('Palace intrigue');
  });

  it('renders the law ladder and its case workspace', () => {
    const game = adult('ui-law');
    expect(renderToStaticMarkup(createElement(LawPanel, { game, onChange: () => {} }))).toContain('Join a chambers');
    startLawCareer(game.sim);
    const html = renderToStaticMarkup(createElement(LawPanel, { game, onChange: () => {} }));
    expect(html).toContain('Take a case');
    expect(html).toContain('Trainee solicitor');
  });

  it('renders all three empire sub-tabs', () => {
    const game = adult('ui-empire');
    const html = renderToStaticMarkup(createElement(EmpirePanel, { game, onChange: () => {} }));
    expect(html).toContain('Build something that outlives the job');
    expect(html).toContain('Tech');
    expect(html).toContain('Film &amp; Music');
    startVenture(game.sim, 'Test Labs', 'a product', true);
    expect(renderToStaticMarkup(createElement(EmpirePanel, { game, onChange: () => {} }))).toContain('Founder equity');
    const serviceGame = adult('ui-empire-service');
    startService(serviceGame.sim, 'army');
    expect(renderToStaticMarkup(createElement(EmpirePanel, { game: serviceGame, onChange: () => {} }))).toContain('Operations');
  });

  it('gates the partner hub until there is a partner', () => {
    const game = adult('ui-partner');
    expect(renderToStaticMarkup(createElement(PartnerPanel, { game, onChange: () => {} }))).toContain('No partner yet');
    const npc = Object.values(game.state.npcs)[0]!;
    npc.bond = 'partner';
    npc.relationship = 70;
    const html = renderToStaticMarkup(createElement(PartnerPanel, { game, onChange: () => {} }));
    expect(html).toContain('Home and time');
    expect(html).toContain('Divorce');
  });

  it('surfaces the living economy in the world tab', () => {
    const game = adult('ui-world');
    const html = renderToStaticMarkup(createElement(WorldPanel, { game }));
    expect(html).toContain('The economy');
    expect(html).toContain('Boom');
    expect(html).toContain('Confidence');
  });
});
