import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { HIDDEN_ATTRIBUTE_IDS, attributeLabel } from '../../engine/attributes';
import { pageHero } from './pageHeroModel';
import type { PageId } from './sections';

const content = loadContentDir('content');
const PAGES: PageId[] = ['log', 'lifestyle', 'people', 'family', 'career', 'school', 'fame', 'inbox', 'desk', 'property', 'business', 'world'];

function lived(months: number): Game {
  const game = Game.start(createLifeState('page-heroes', { year: 1990 }, content), content);
  for (let i = 0; i < months; i++) {
    while (game.currentCard) {
      const c = game.currentCard;
      if (c.choices.length && !c.outcome) game.choose(c.choices.find((x) => !x.disabled)!.id);
      game.acknowledge();
    }
    game.advance('month');
  }
  return game;
}

describe('page headers', () => {
  for (const [label, months] of [['a child', 12 * 8], ['an adult', 12 * 30]] as const) {
    it(`gives every page a header for ${label}, in words, naming no hidden trait`, () => {
      const game = lived(months);
      const hidden = HIDDEN_ATTRIBUTE_IDS.map((a) => attributeLabel(a).toLowerCase());
      for (const page of PAGES) {
        const h = pageHero(game.state, page)!;
        expect(h, page).toBeDefined();
        expect(h.title.length).toBeGreaterThan(0);
        expect(h.line).not.toMatch(/undefined|NaN/);
        for (const f of h.facts) {
          expect(f.value, `${page}: ${f.label}`).not.toMatch(/undefined|NaN/);
          expect(hidden).not.toContain(f.label.toLowerCase());
        }
        for (const id of h.faces) expect(game.state.npcs[id]).toBeDefined();
      }
    });
  }

  it('leaves the feed, the map and the paths to their own headers', () => {
    const game = lived(1);
    for (const page of ['feed', 'you', 'map', 'crime', 'politics'] as PageId[]) expect(pageHero(game.state, page)).toBeUndefined();
  });
});
