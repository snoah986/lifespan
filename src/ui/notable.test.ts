import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { NOTABLE_CAREER_IDS, type NotableCareerId } from '../notable/types';
import { STARTING_METRICS } from '../notable/careers';
import { NotableWorkspace } from './notable/workspaces';
import { NotableEntryScene, NotableOutreachTransmission } from './notable/Overlays';

const content = loadContentDir('content');

function life(seed: string, age = 25): Game {
  const game = Game.start(createLifeState(seed, { year: 2026, city: 'london' }, content), content);
  game.state.player.birthDay = game.state.day - Math.round(age * 365.25);
  game.state.queue = [];
  return game;
}

function activate(game: Game, id: NotableCareerId, tier = 1) {
  game.state.notable ??= { tracks: {}, scenarios: {} };
  game.state.notable.tracks[id] = {
    career: id,
    active: true,
    tier,
    standing: 60,
    load: 22,
    coach: 1,
    attempts: 1,
    training: {},
    cooldowns: {},
    wins: 2,
    losses: 1,
    setbacks: 0,
    metrics: { ...STARTING_METRICS[id] },
  };
}

const headline: Record<NotableCareerId, string> = {
  footballer: 'League table',
  service: 'Rank &amp; branch ladder',
  politician: 'Live bill board',
  lawyer: 'Active case docket',
  founder: 'Cap table &amp; funding rounds',
  studio: 'Charts &amp; royalty ledger',
  royalty: 'Line of succession',
  syndicate: 'Heat radar',
  finance: 'P&amp;L desk',
};

describe('nine notable workspaces', () => {
  for (const id of NOTABLE_CAREER_IDS) {
    it(`renders the ${id} board with its own centre and controls`, () => {
      const game = life(`workspace-${id}`);
      activate(game, id);
      const html = renderToStaticMarkup(createElement(NotableWorkspace, { game, id, onChange: () => {} }));
      expect(html).toContain(headline[id]);
      expect(html).toContain('Load');
      if (id === 'royalty') {
        expect(html).toContain('crown-tabs');
        expect(html).toContain('Duties &amp; visits');
        expect(html).toContain('Public power');
      } else expect(html).toContain('nw-moves');
      expect(html).toContain('data-nav');
      expect(html).not.toMatch(/>Continue</);
      expect(html).not.toMatch(/single-option/);
    });
  }

  it('gives under-16s the youth branch instead of the senior board', () => {
    const game = life('workspace-youth', 12);
    activate(game, 'footballer');
    const html = renderToStaticMarkup(createElement(NotableWorkspace, { game, id: 'footballer', onChange: () => {} }));
    expect(html).toContain('Academy Drill');
    expect(html).toContain('youth');
    expect(html).not.toContain('League table');
  });

  it('renders every active board without a cramped drawer or duplicate advance button', () => {
    for (const id of NOTABLE_CAREER_IDS) {
      const game = life(`workspace-advance-${id}`);
      activate(game, id);
      const html = renderToStaticMarkup(createElement(NotableWorkspace, { game, id, onChange: () => {} }));
      // The workspace never carries its own advance button; the Midnight Command header owns the single one.
      expect((html.match(/Advance Month/g) ?? []).length, id).toBe(0);
      expect(html).not.toContain('panel-body');
    }
  });
});

describe('notable overlays', () => {
  it('offers three stat-linked entry choices with projections, never a lone Continue', () => {
    const game = life('overlay-entry');
    for (const key of Object.keys(game.state.player.attributes)) {
      game.state.player.attributes[key as keyof typeof game.state.player.attributes] = 18 as never;
    }
    const html = renderToStaticMarkup(
      createElement(NotableEntryScene, { game, id: 'lawyer', onClose: () => {}, onChange: () => {} }),
    );
    expect(html).toContain('Pupillage &amp; Chambers Trial');
    expect((html.match(/nw-choice/g) ?? []).length).toBe(3);
    expect(html).toContain('Projected');
    expect(html).not.toMatch(/>Continue</);
  });

  it('shows the inbound offer as a Priority Transmission with two real answers', () => {
    const game = life('overlay-outreach');
    game.state.notable = {
      tracks: {},
      scenarios: {},
      outreach: { career: 'footballer', day: game.state.day, title: 'Chief scout is calling', body: 'Trial slot.', source: 'Chief scout', tier: 1 },
    };
    const html = renderToStaticMarkup(
      createElement(NotableOutreachTransmission, { game, onChange: () => {}, onClose: () => {} }),
    );
    expect(html).toContain('nw-priority');
    expect(html).toContain('Priority transmission');
    expect(html).toContain('Chief scout is calling');
    expect((html.match(/nw-choice/g) ?? []).length).toBe(2);
    expect(html).toContain('Take the meeting');
    expect(html).toContain('Not now');
  });

  it('closes an ineligible entry scene without a dead end', () => {
    const game = life('overlay-blocked');
    const html = renderToStaticMarkup(
      createElement(NotableEntryScene, { game, id: 'royalty', onClose: () => {}, onChange: () => {} }),
    );
    expect(html).toContain('royal birth');
    expect(html).toContain('Back to the board');
  });
});
