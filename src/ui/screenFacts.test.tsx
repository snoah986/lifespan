/** Things the screens said that were not true, found by photographing every page in ten lives (tools/screens.mjs). */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { givenName } from '../data/names';
import { dayFromYmd } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { createRng } from '../engine/rng';
import { createNpc } from '../engine/sim';
import { childrenOpen } from '../systems/partner';
import { livesWithYou } from '../systems/npcMemory';
import { imprison } from '../paths/paths';
import { publicAssets } from '../world/business';
import { MoneyPage } from './MoneyPage';
import { relationLabel } from './frame/dossier';
import { sinceLabel } from './frame/feedModel';

const content = loadContentDir('content');
const at = (year: number, now: number, city: 'london' | 'new_york' = 'london') => {
  const g = Game.start(createLifeState('facts', { year, city, sex: 'female' }, content), content);
  g.state.day = dayFromYmd(now, 6, 1);
  return g;
};
const partnerFor = (g: Game, year: number) => {
  const n = createNpc(g.sim, createRng('p', 'npc'), { sex: 'male', birthDay: dayFromYmd(year, 1, 1), context: 'romance', relationship: 60 });
  n.bond = 'spouse';
  return n;
};

describe('what the screens say is true', () => {
  it('sells no digital tokens before there were any', () => {
    expect(publicAssets(at(1960, 1995).sim).some((a) => a.sector === 'memecoin')).toBe(false);
    expect(publicAssets(at(1980, 2015).sim).some((a) => a.sector === 'memecoin')).toBe(true);
  });

  it('does not ask a couple of seventy whether to try for a child', () => {
    const old = at(1950, 2021);
    partnerFor(old, 1950);
    expect(childrenOpen(old.sim)).toBe(false);
    const young = at(1990, 2021);
    partnerFor(young, 1990);
    expect(childrenOpen(young.sim)).toBe(true);
  });

  it('knows a husband at home is not under the same roof as a prisoner', () => {
    const g = at(1970, 2005);
    const n = partnerFor(g, 1970);
    expect(livesWithYou(g.sim, n)).toBe(true);
    imprison(g.sim, 24);
    expect(livesWithYou(g.sim, n)).toBe(false);
    expect(childrenOpen(g.sim)).toBe(false);
  });

  it('calls a grandchild a grandchild', () => {
    const n = partnerFor(at(1950, 2021), 2010);
    n.bond = 'acquaintance';
    n.relation = 'grandchild';
    expect(relationLabel(n)).toBe('Grandson');
  });

  it('names nobody Ali Ali', () => {
    const rng = createRng('ali', 'npc');
    for (let i = 0; i < 400; i++) expect(givenName('uk', 'male', 1980, rng, 'Ali')).not.toBe('Ali');
  });

  it('never says 0 years ago', () => {
    for (let d = 300; d < 800; d++) expect(sinceLabel(0, d)).not.toMatch(/^0 /);
  });

  it('offers to put away a sum the player has', () => {
    const g = at(1960, 1995);
    const show = () => renderToStaticMarkup(createElement(MoneyPage, { game: g, onChange: () => undefined, onPage: () => undefined } as never));
    const sum = () => Number(/Put in £([\d,.]+)/.exec(show())![1]!.replace(/,/g, ''));
    g.state.player.money = { currency: 'GBP', units: 5000n * 4800n };
    const rich = sum();
    g.state.player.money = { currency: 'GBP', units: 300n * 4800n };
    const poor = sum();
    expect(poor).toBeLessThanOrEqual(300);
    expect(rich).toBeGreaterThan(poor);
  });
});
