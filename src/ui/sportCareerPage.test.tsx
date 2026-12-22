import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { dayFromIso } from '../engine/calendar';
import { Game } from '../engine/game';
import { workMenu } from './frame/workMenu';
import { SportCareerPage } from './SportCareerPage';

const content = loadContentDir('content');
function game(city: 'london' | 'new_york' | 'berlin' = 'london') {
  const s = createLifeState(`sport-ui-${city}`, { year: 1980, city }, content);
  s.day = dayFromIso('2000-06-01'); s.player.birthDay = dayFromIso('1978-06-01');
  s.player.education = { ...s.player.education, stage: 'finished' }; s.queue = [];
  return Game.start(s, content);
}
const html = (g: Game) => renderToStaticMarkup(createElement(SportCareerPage, { game: g, onChange: () => {}, onPlay: () => {} }));

describe('Sport page', () => {
  it('can be reached: from Today before you start, and from the menu once you play', () => {
    const g = game();
    expect(workMenu(g).more.map((p) => p.id)).toContain('sport');
    g.startSport('boxing');
    expect(workMenu(g).pages.map((p) => p.id)).toContain('sport');
  });
  it('offers only home-country sports and separates an entry action from management', () => {
    const uk = html(game());
    expect(uk).toContain('Rugby union'); expect(uk).toContain('Boxing'); expect(uk).toContain('Handball'); expect(uk).toContain('based in Germany');
    expect(uk).toContain('Join a local club'); expect(uk).not.toContain('Manage a team'); expect(uk).toContain('disabled=""');
  });
  it('uses plain words for skill, form, injury and a skippable key moment', () => {
    const g = game(); g.startSport('boxing');
    const page = html(g);
    expect(page).toContain('Your game'); expect(page).toContain('Training and recovery'); expect(page).toContain('Play a key moment');
    expect(page).not.toContain('potentialHidden'); expect(page).not.toMatch(/undefined|NaN/);
  });
  it('shows a management team and choices on the shared sport screen', () => {
    const g = game('berlin'); g.state.player.birthDay = dayFromIso('1965-06-01'); g.startSport('handball'); g.sportAction('manage');
    const page = html(g);
    expect(page).toContain('Team and board'); expect(page).toContain('Bring in a player'); expect(page).toContain('Board is watching');
  });
});
