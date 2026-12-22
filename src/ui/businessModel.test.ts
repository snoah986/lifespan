import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import type { VentureState } from '../engine/state';
import { founderHolding } from './businessModel';
import { BusinessPanel } from './BusinessPanel';

const content = loadContentDir('content');
const company: VentureState = {
  active: true, name: 'Parsnip Systems', product: 'rotas', stage: 'growth', users: 9000, mrrWeeks: 5, equityPct: 50,
  valuationWeeks: 100, boardControl: 60, regulatoryHeat: 0, outages: 0, raisedWeeks: 20, status: 'operating',
};
function withCompany(change: Partial<VentureState> = {}): Game {
  const game = Game.start(createLifeState('founder-holding', { year: 2020 }, content), content);
  game.state.player.birthDay = game.state.day - 30 * 366;
  game.state.venture = { ...company, ...change };
  return game;
}

describe('business page start-up holding', () => {
  it('values the real company, and only the share you own', () => {
    const h = founderHolding(withCompany().sim)!;
    expect(h.name).toBe('Parsnip Systems');
    expect(h.valuation.units).toBeGreaterThan(0n);
    expect(Number(h.value.units) / Number(h.valuation.units)).toBeCloseTo(0.5, 3);
  });

  it('counts nothing when the company is gone or fully sold', () => {
    expect(founderHolding(withCompany({ active: false }).sim)).toBeUndefined();
    expect(founderHolding(withCompany({ equityPct: 0 }).sim)).toBeUndefined();
  });

  it('lists the company in Business by its own name', () => {
    const html = renderToStaticMarkup(createElement(BusinessPanel, { game: withCompany(), wide: false, onToggleWide: () => undefined, onExitWorkspace: () => undefined, onChange: () => undefined }));
    expect(html).toContain('Parsnip Systems');
  });
});
