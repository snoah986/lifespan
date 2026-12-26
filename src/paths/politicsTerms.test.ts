import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { holdOdds, twoTerms, nextVoteDay, tickPolitics } from './politics';

const content = loadContentDir('content');
function councillor(seed: string): Game {
  const g = Game.start(createLifeState(seed, { year: 2000, city: 'london' }, content), content);
  g.state.queue = [];
  g.state.player.birthDay = g.state.day - 40 * 366;
  g.state.politics = { bills: [], office: { officeId: 'uk_councillor', party: 'Independent', from: g.state.day }, terms: [{ officeId: 'uk_councillor', party: 'Independent', from: g.state.day }] };
  return g;
}

describe('terms of office', () => {
  it('gives an elected seat a next vote, and an older save one in whole terms', () => {
    const g = councillor('term');
    const first = nextVoteDay(g.state)!;
    expect(first - g.state.day).toBe(1461);
    g.state.day = first + 10;
    expect(nextVoteDay(g.state)).toBe(first + 1461);
  });

  it('settles the vote when it comes: a new term, or out with the term closed', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 24; i++) {
      const g = councillor(`term-${i}`);
      g.state.politics!.office!.nextVote = g.state.day;
      tickPolitics(g.sim);
      if (g.state.politics!.office) {
        seen.add('kept');
        expect(nextVoteDay(g.state)).toBeGreaterThan(g.state.day);
      } else {
        seen.add('lost');
        expect(g.state.politics!.terms![0]!.to).toBe(g.state.day);
      }
    }
    expect(seen.size).toBe(2);
  });

  it('makes a popular, clean holder safer than a disliked one with a scandal', () => {
    const g = councillor('odds');
    g.state.politics!.standing = { credibility: 50, approval: 70, party: 60, scandal: 0, rivals: 0 };
    const good = holdOdds(g.state);
    g.state.politics!.standing = { credibility: 50, approval: 25, party: 20, scandal: 60, rivals: 2 };
    expect(holdOdds(g.state)).toBeLessThan(good - 0.4);
  });

  it('has no vote for an appointment', () => {
    const g = councillor('appointed');
    g.state.politics!.office!.officeId = 'uk_minister';
    expect(nextVoteDay(g.state)).toBeUndefined();
  });

  it('lets nobody be president of the United States three times, unless they have set the constitution aside', () => {
    let two = 0;
    for (let i = 0; i < 16; i++) {
      const g = Game.start(createLifeState(`potus${i}`, { year: 1960, city: 'new_york' }, content), content);
      g.state.queue = [];
      g.state.day += 45 * 366;
      g.state.politics = { bills: [], office: { officeId: 'us_president', party: 'Independent', from: g.state.day }, terms: [{ officeId: 'us_president', party: 'Independent', from: g.state.day }], standing: { credibility: 90, approval: 95, party: 95, scandal: 0, rivals: 0 } };
      const from = g.state.day;
      while (g.state.politics!.office) { g.state.day += 365; g.state.politics!.standing!.approval = 95; tickPolitics(g.sim); expect(g.state.day - from).toBeLessThan(9.5 * 366); }
      if (g.state.day - from > 7 * 365) { two++; expect(twoTerms(g.state, 'us_president')).toMatch(/twice/); }
      expect(twoTerms(g.state, 'us_senator')).toBeUndefined();
      g.state.politics!.regime = {} as never;
      expect(twoTerms(g.state, 'us_president')).toBeUndefined();
    }
    expect(two).toBeGreaterThan(8);
  });
});
