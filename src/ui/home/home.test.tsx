import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { multiply } from '../../engine/money';
import { listings } from '../../systems/homeMarket';
import { buyToLive } from '../../systems/homeMoves';
import { placeOf, roomsOf } from '../../systems/homeState';
import type { Dwelling } from '../../systems/homeTypes';
import { Facade, styleOf } from './Facade';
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

describe('the front of a home', () => {
  const d = { id: 'a', kind: 'house', address: '1 Test Road', area: 'x', city: 'london', builtYear: 1880, sqm: 80, garden: false, catch: 'plain', quirkBp: 0, condition: 70, works: [] } as unknown as Dwelling;
  it('is drawn from its age, place and kind, and stays the same', () => {
    expect(styleOf({ ...d, builtYear: 1870 })).toBe('terrace');
    expect(styleOf({ ...d, kind: 'one_bed', builtYear: 1964 })).toBe('tower');
    expect(styleOf({ ...d, kind: 'one_bed', builtYear: 2018 })).toBe('glass');
    expect(styleOf({ ...d, kind: 'bedsit', city: 'new_york', builtYear: 1905 })).toBe('tenement');
    const html = (x: Dwelling) => renderToStaticMarkup(<Facade d={x} />);
    expect(html(d)).toBe(html({ ...d }));
    const kinds = ['room', 'one_bed', 'two_bed', 'house', 'shop_flat', 'shared_house'] as const;
    for (const city of ['london', 'new_york', 'berlin'] as const) for (const kind of kinds) for (const builtYear of [1870, 1930, 1960, 1990, 2020]) expect(html({ ...d, city, kind, builtYear })).not.toMatch(/NaN|undefined/);
    expect(new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => html({ ...d, id }))).size).toBeGreaterThan(3);
  });
});
