import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { recordCrimeCase, setCaseStatus } from '../engine/justiceLedger';
import { multiply } from '../engine/money';
import { briefsOnOffer, lawMonthly, startLawCareer, takeCase } from '../systems/law';
import { LawPage } from './LawPage';
import { YourCase, casesAgainstYou } from './YourCase';

const content = loadContentDir(fileURLToPath(new URL('../../content', import.meta.url)));

function graduate(seed: string, opts: { year?: number; city?: 'london' | 'new_york' | 'berlin'; major?: string; level?: 0 | 1 | 2 | 3 } = {}): Game {
  const g = Game.start(createLifeState(seed, { year: opts.year ?? 1990, city: opts.city ?? 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(24 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: opts.level ?? 3 };
  s.player.schooling = { ...s.player.schooling!, major: opts.major ?? 'law' };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings(s.country, s.day), 200);
  s.queue = [];
  return g;
}

describe('the pages', () => {
  it('shows ways in, then the desk, without scores', () => {
    const none = graduate('page', { level: 1 });
    const page = (g: Game) => renderToStaticMarkup(createElement(LawPage, { game: g, onChange: () => {}, onBridge: () => {} }));
    expect(page(none)).toContain('Train as a barrister');
    expect(page(none)).toContain('You need a degree first.');
    const g = graduate('page2');
    startLawCareer(g.sim, 'solicitor');
    for (let i = 0; i < 24 && !briefsOnOffer(g.sim).length; i++) { g.state.day += 30; lawMonthly(g.sim); }
    takeCase(g.sim, briefsOnOffer(g.sim)[0]!.id, 'defence');
    const c = g.state.law!.cases![0]!;
    const html = page(g);
    expect(html).toContain(c.title);
    expect(html).toContain('You have not read the papers');
    expect(html).not.toMatch(/Ethics|Reputation|\d%</);
  });

  it('shows only cases against you', () => {
    const g = graduate('mine');
    recordCrimeCase(g.sim, { crimeType: 'robbery', perpetratorIds: ['p_other'] });
    expect(casesAgainstYou(g.state)).toEqual([]);
    const mine = recordCrimeCase(g.sim, { crimeType: 'burglary' });
    setCaseStatus(g.sim, mine.caseId, 'charged');
    const html = renderToStaticMarkup(createElement(YourCase, { game: g, onBridge: () => {}, onAutoBridge: () => {} }));
    expect(html).toContain('Defend yourself in court');
    expect(html).not.toContain(mine.caseId);
  });
});
