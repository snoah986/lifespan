import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { laterInLife } from '../../engine/earlyLife';
import { SECTIONS, sectionOf, visiblePages, visibleSections, type PageId } from './sections';
import { buildFeed, sinceLabel } from './feedModel';

const content = loadContentDir('content');

describe('rail sections', () => {
  it('puts every page in exactly one section', () => {
    const ids = SECTIONS.flatMap((s) => s.pages.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(sectionOf('desk')).toBe('money');
    expect(sectionOf('inbox')).toBe('feed');
    expect(sectionOf('crime')).toBe('crime');
    expect(sectionOf('law')).toBe('government');
    expect(sectionOf('later')).toBe('you');
  });

  it('keeps adult pages under Later in life and leaves the age-gated football door in Work & school', () => {
    const game = Game.start(createLifeState('rail-baby', { year: 2026 }, content), content);
    const later = laterInLife(game.sim).map((l) => l.tab as PageId);
    const pages = visiblePages(game.state, { later, imprisoned: false });
    expect(pages.has('feed')).toBe(true);
    expect(pages.has('football')).toBe(true);
    for (const p of later) expect(pages.has(p)).toBe(false);
    if (later.length) expect(pages.has('later')).toBe(true);
    expect(visibleSections(pages)[0]!.id).toBe('feed');
  });

  it('narrows to custody in prison', () => {
    const game = Game.start(createLifeState('rail-prison', { year: 2026 }, content), content);
    const pages = visiblePages(game.state, { later: [], imprisoned: true });
    expect([...pages].sort()).toEqual(['custody', 'desk', 'feed', 'inbox', 'log', 'people', 'property', 'settings']);
  });
});

describe('feed', () => {
  it('lists the life newest first with post marked unread', () => {
    const game = Game.start(createLifeState('feed-life', { year: 1990 }, content), content);
    for (let i = 0; i < 30; i++) {
      while (game.currentCard) {
        const c = game.currentCard;
        if (c.choices.length && !c.outcome) game.choose(c.choices.find((x) => !x.disabled)!.id);
        game.acknowledge();
      }
      game.advance('month');
    }
    game.state.inbox.push({ id: 'test-letter', day: game.state.day, kind: 'letter', sender: 'HMRC', subject: 'Your tax code', body: 'Dear taxpayer.', read: false });
    const items = buildFeed(game.state, 40);
    expect(items.length).toBeGreaterThan(0);
    for (let i = 1; i < items.length; i++) expect(items[i - 1]!.day).toBeGreaterThanOrEqual(items[i]!.day);
    const letter = items.find((i) => i.id === 'post-test-letter');
    expect(letter).toMatchObject({ kind: 'letter', unread: true, page: 'inbox', section: 'feed' });
  });

  it('says how long ago in plain words', () => {
    expect(sinceLabel(100, 100)).toBe('Today');
    expect(sinceLabel(99, 100)).toBe('Yesterday');
    expect(sinceLabel(86, 100)).toBe('2 weeks ago');
    expect(sinceLabel(0, 800)).toBe('2 years ago');
  });
});
