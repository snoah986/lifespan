import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { chaptersMonthly, chapterViews, currentTheme } from './chapters';
import { createLifeState } from './creation';
import { Game, hashPolicy, playToEnd } from './game';

const content = loadContentDir('content');

describe('the life in chapters', () => {
  it('covers a whole life without gaps, in order, and never rewrites a closed chapter', () => {
    const g = Game.start(createLifeState('chapters-life', { year: 1950, city: 'london' }, content), content);
    const frozen = new Map<string, string>();
    while (!g.state.ended) {
      playToEnd(g, hashPolicy('chapters'), 20);
      for (const c of g.state.chapters ?? []) {
        if (c.toDay === undefined) continue;
        const told = `${c.title}|${c.summary}`;
        expect(frozen.get(c.id) ?? told).toBe(told);
        frozen.set(c.id, told);
      }
      if (g.state.ended) break;
    }
    const chapters = g.state.chapters!;
    expect(chapters.length).toBeGreaterThanOrEqual(3);
    expect(chapters.length).toBeLessThanOrEqual(24);
    expect(chapters[0]!.fromDay).toBe(g.state.player.birthDay);
    chapters.forEach((c, i) => {
      expect(c.title).toBeTruthy();
      expect(c.title).not.toMatch(/[{}]/);
      expect(c.toDay).toBeDefined();
      if (i > 0) expect(c.fromDay).toBe(chapters[i - 1]!.toDay);
    });
    expect(chapterViews(g.state).some((c) => c.moments.length > 0)).toBe(true);
  });

  it('gives an old save its childhood and school back, and moves no gameplay roll', () => {
    const g = Game.start(createLifeState('chapters-old-save', { year: 1960, city: 'london' }, content), content);
    const s = g.state;
    s.day += Math.round(30 * 365.25);
    s.player.education = { ...s.player.education, stage: 'finished' };
    delete s.chapters;
    const before = Object.values(g.sim.rng).map((r) => JSON.stringify(r.getState()));
    chaptersMonthly(g.sim);
    expect(Object.values(g.sim.rng).map((r) => JSON.stringify(r.getState()))).toEqual(before);
    expect(s.chapters!.map((c) => c.titleRule)).toEqual(['chapter_title_childhood', 'chapter_title_school', `chapter_title_${currentTheme(s)}`]);
    expect(chapterViews(s).at(-1)!.current).toBe(true);
  });
});
