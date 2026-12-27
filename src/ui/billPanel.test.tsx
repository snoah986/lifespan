import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { politicsOf, tableLaw } from '../paths/politics';
import { BillPanel } from './BillPanel';

it('has no parliament words on the page a member votes from', () => {
  const content = loadContentDir('content');
  const g = Game.start(createLifeState('plain-bill', { year: 1985 }, content), content);
  g.state.player.birthDay = g.state.day - 40 * 366;
  const p = politicsOf(g.sim);
  p.office = { officeId: 'uk_mp', party: 'Labour', from: g.state.day };
  tableLaw(g.sim, 'rent', 'capped');
  const html = renderToStaticMarkup(<BillPanel game={g} bill={p.bills[0]!} onDone={() => {}} />);
  expect(html).toContain('You need 51');
  expect(html).not.toMatch(/whip|coalition|discipline|caucus|table|lobby|draft|undefined/i);
});
