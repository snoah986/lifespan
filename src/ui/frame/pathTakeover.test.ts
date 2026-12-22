import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadContentDir } from '../../content/loader';
import { createLifeState } from '../../engine/creation';
import { Game } from '../../engine/game';
import { TAKEOVER_PAGES, pathBanner } from './PathTakeover';

const content = loadContentDir('content');

describe('path takeovers', () => {
  // Pages that explain themselves below the banner do not need to be told apart twice.
  const EXPLAINS_ITSELF = ['cases', 'law', 'politics', 'war', 'studio'];
  it('gives every takeover page a banner, saying plainly when it is not part of this life', () => {
    const game = Game.start(createLifeState('takeover-life', { year: 1990 }, content), content);
    for (const page of TAKEOVER_PAGES) {
      const b = pathBanner(game, page);
      expect(b.title.length).toBeGreaterThan(0);
      expect(b.kicker.length).toBeGreaterThan(0);
      if (!b.active && !EXPLAINS_ITSELF.includes(page)) expect(b.line).toContain('Not part of this life yet');
    }
  });

  it('gives every takeover page its own look in the stylesheet', () => {
    const css = readFileSync('src/ui/frame/frame.css', 'utf8');
    for (const page of TAKEOVER_PAGES) expect(css).toContain(`.frame.path-${page}`);
  });
});
