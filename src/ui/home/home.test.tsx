import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { multiply } from '../../engine/money';
import { listings } from '../../systems/homeMarket';
import { buyToLive } from '../../systems/homeMoves';
import { placeOf, roomsOf } from '../../systems/homeState';
import { HomePage, LetMarket } from './HomePage';
import { cutawayOf } from './cutawayLayout';

const content = loadContentDir('content');
const quiet = (): void => undefined;

function life(seed: string, year: number, age: number, weeks: number): Game {
  const g = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 20;
  if (age >= 18) s.player.job = { careerId: 'office_clerk', level: 1, startDay: s.day, levelSince: s.day, performance: 0.6, mastery: 0, intensity: 'standard', monthsPoor: 0 };
  s.player.money = multiply(g.sim.economy.averageWeeklyEarnings(s.country, s.day), weeks);
  return g;
}

/** Every disabled button has words beside it, in the same block. */
function unexplained(html: string): number {
  return html.split('<div class="deal').filter((block) => block.includes('disabled=""') && !block.includes('deal-note') && !block.startsWith('">')).length;
}

describe('the Home page', () => {
  it('draws the rooms of the home, and never counts misfortunes that have not happened', () => {
    const g = life('ui-house', 2005, 40, 4000);
    buyToLive(g.sim, listings(g.sim).find((l) => l.tenure === 'sale' && l.dwelling.kind === 'house')!.id, 'cash');
    const html = renderToStaticMarkup(<HomePage game={g} onChange={quiet} />);
    for (const room of roomsOf(placeOf(g.state), g.state)) expect(html).toContain(room.label);
    expect(cutawayOf(g.state).boxes.length).toBeGreaterThanOrEqual(6);
    expect(html).not.toMatch(/Repossess|Evict|undefined|NaN/);
    g.state.player.assets!.housing.history = { missed: 3, arrears: 0, repossessions: 1, evictions: 0 } as never;
    const after = renderToStaticMarkup(<HomePage game={g} onChange={quiet} />);
    expect(after).toContain('Repossessed');
    expect(after).not.toContain('Evicted');
  });

  it('shows a child the family home and no lettings', () => {
    const html = renderToStaticMarkup(<HomePage game={life('ui-child', 1970, 9, 2)} onChange={quiet} />);
    expect(html).toContain('Your room');
    expect(html).not.toContain('Homes you let');
  });

  it('puts the reason beside every button that will not work', () => {
    const html = renderToStaticMarkup(<LetMarket game={life('ui-poor', 2015, 30, 1)} say={quiet} />);
    expect(html).toContain('disabled=""');
    expect(html).toContain('deal-note');
    expect(unexplained(html)).toBe(0);
  });
});
