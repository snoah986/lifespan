import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLifeState } from '../engine/creation';
import { fromMajor } from '../engine/money';
import { Game } from '../engine/game';
import { loadContentDir } from '../content/loader';
import { founderHolding } from './businessModel';
import { BusinessPanel } from './BusinessPanel';

const content = loadContentDir('content');

describe('business page founder holding', () => {
  it('shows the Founder Console valuation and includes only the player-owned share', () => {
    const game = Game.start(createLifeState('founder-business-summary', { year: 2020 }, content), content);
    game.state.notable = {
      tracks: {
        founder: {
          career: 'founder', active: true, tier: 2, standing: 70, load: 20, coach: 0, attempts: 1,
          training: {}, cooldowns: {}, wins: 3, losses: 0, setbacks: 0,
          metrics: { valuation: 20, equity: 88 },
        },
      }, scenarios: {},
    };

    const holding = founderHolding(game.sim)!;
    expect(holding.name).toBe('Founder Console startup');
    expect(holding.stage).toBe('Series A');
    expect(holding.valuation.units).toBe(fromMajor('GBP', 20_000_000, game.state.day).units);
    expect(holding.value.units).toBe(fromMajor('GBP', 17_600_000, game.state.day).units);
  });

  it('does not count an inactive or fully diluted founder track', () => {
    const game = Game.start(createLifeState('founder-business-inactive', { year: 2020 }, content), content);
    game.state.notable = { tracks: { founder: { career: 'founder', active: false, tier: 1, standing: 0, load: 0, coach: 0, attempts: 1, training: {}, cooldowns: {}, wins: 0, losses: 0, setbacks: 0, metrics: { valuation: 20, equity: 88 } } }, scenarios: {} };
    expect(founderHolding(game.sim)).toBeUndefined();
    const founder = game.state.notable.tracks.founder!;
    founder.active = true;
    founder.metrics.equity = 0;
    expect(founderHolding(game.sim)).toBeUndefined();
  });

  it('renders the startup in My Businesses and the founder stake in Business net worth', () => {
    const game = Game.start(createLifeState('founder-business-render', { year: 2020 }, content), content);
    game.state.notable = {
      tracks: {
        founder: {
          career: 'founder', active: true, tier: 2, standing: 70, load: 20, coach: 0, attempts: 1,
          training: {}, cooldowns: {}, wins: 3, losses: 0, setbacks: 0,
          metrics: { valuation: 20, equity: 88 },
        },
      }, scenarios: {},
    };
    const html = renderToStaticMarkup(createElement(BusinessPanel, {
      game, wide: false, onToggleWide: () => undefined, onExitWorkspace: () => undefined, onChange: () => undefined,
    }));
    expect(html).toContain('Founder Console startup');
    expect(html).toContain('Your stake');
    expect(html).toContain('17,600,000');
  });
});
