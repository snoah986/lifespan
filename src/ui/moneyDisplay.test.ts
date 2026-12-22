import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { GBP, formatMoney, money, zero } from '../engine/money';
import { LegacyRecap } from './Analytics';
import { LineChart } from './charts';

const content = loadContentDir('content');

function brokeState() {
  const state = createLifeState('b-pt-02', { year: 2020, city: 'london' }, content);
  state.player.money = money('GBP', -2_000n * GBP.POUND);
  const assets = state.player.assets;
  if (assets) {
    assets.savings = zero('GBP');
    assets.indexFund = zero('GBP');
    assets.pensionPot = zero('GBP');
    assets.housing = { ...assets.housing, homeValue: zero('GBP'), mortgageBalance: zero('GBP') };
    assets.vehicle = undefined;
  }
  return state;
}

// B-PT-02: negative money is always red and always reads "−£2k", never "£−2k".
describe('money display (B-PT-02)', () => {
  const css = readFileSync(join(__dirname, 'frame/frame.css'), 'utf8');

  it('puts the minus before the currency in formatMoney', () => {
    expect(formatMoney(money('GBP', -2_000n * GBP.POUND), { date: 0, style: 'compact' })).toBe('−£2k');
  });

  it('does not put the minus after the currency on a chart axis', () => {
    const html = renderToStaticMarkup(
      createElement(LineChart, {
        ages: [0, 1, 2],
        prefix: '£',
        label: 'Wealth by age',
        series: [{ label: 'Estate', tone: 'accent', values: [-1200, -400, 50] }],
      }),
    );
    expect(html).not.toContain('£−');
    expect(html).toContain('−£');
  });

  it('shows negative estate in the Chronicle as −£ not £−', () => {
    const html = renderToStaticMarkup(createElement(LegacyRecap, { state: brokeState() }));
    expect(html).toContain('Left behind');
    expect(html).not.toContain('£−');
    expect(html).toContain('−£');
  });

  it('colours negative money red in the rail and the side panel', () => {
    expect(css).toMatch(/\.rail-you small\.tone-bad \{[^}]*var\(--bad\)/);
    expect(css).toMatch(/\.you-money \.tone-bad dd \{[^}]*var\(--bad\)/);
  });

  it('marks negative rail and you-panel money with the bad tone', () => {
    const play = readFileSync(join(__dirname, 'Play.tsx'), 'utf8');
    const panel = readFileSync(join(__dirname, 'frame/YouPanel.tsx'), 'utf8');
    expect(play).toMatch(/money\.units < 0n \? 'tone-bad'/);
    expect(panel).toMatch(/negative=\{p\.money\.units < 0n\}/);
  });
});
