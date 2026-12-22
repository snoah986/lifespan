import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { dayFromYmd } from '../engine/calendar';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import type { Country } from '../world/historyTypes';
import { competitionsOf, clubById, ladderAt, pointsRule } from './footballClubs';
import { NAMELESS } from './footballCore';
import { leagueSeason, nextDay, nextFixture, pairings, playNext, seasonOver, tableOf } from './footballSeason';
import type { Season } from './footballTypes';

const content = loadContentDir('content');
const CITY = { UK: 'london', US: 'new_york', DE: 'berlin' } as const;

function world(seed: string, country: Country, year = 1985): Game {
  return Game.start(createLifeState(seed, { year, city: CITY[country] }, content), content);
}

function season(g: Game, country: Country, year: number, tier: number, ladder: 'men' | 'women' = 'men'): Season {
  const w = ladderAt(g.sim, country, ladder, year);
  const comp = competitionsOf(g.sim, country, ladder, year).find((c) => c.tier === tier)!;
  return leagueSeason(g.sim, w.clubs[w.ladder[ladder][tier - 1]![0]!]!, comp, year);
}

const POINTS = { two: 2, three: 3, six_bonus: 6 };

function addsUp(s: Season): void {
  const rows = tableOf(s);
  expect(rows).toHaveLength(s.clubs.length);
  expect(new Set(rows.map((r) => r.clubId)).size).toBe(s.clubs.length);
  const sum = (k: 'played' | 'won' | 'drawn' | 'lost' | 'goalsFor' | 'goalsAgainst') => rows.reduce((n, r) => n + r[k], 0);
  expect(sum('goalsFor')).toBe(sum('goalsAgainst'));
  expect(sum('won')).toBe(sum('lost'));
  expect(sum('goalsFor')).toBe(s.scores.flat().reduce((n, x) => n + x, 0));
  for (const r of rows) {
    expect(r.won + r.drawn + r.lost).toBe(r.played);
    if (s.pointsRule !== 'six_bonus') expect(r.points).toBe(r.won * POINTS[s.pointsRule] + r.drawn);
  }
  for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.points).toBeGreaterThanOrEqual(rows[i]!.points);
}

describe('football seasons', () => {
  it('every division in every era is a full list of named clubs, each in one division only', () => {
    for (const country of ['UK', 'US', 'DE'] as const) {
      const g = world(`fs-${country}`, country);
      for (const year of [1946, 1958, 1964, 1975, 1986, 1993, 2005, 2021, 2045]) {
        for (const ladder of ['men', 'women'] as const) {
          const comps = competitionsOf(g.sim, country, ladder, year);
          if (ladder === 'women' && year < 1972) continue;
          const w = ladderAt(g.sim, country, ladder, year);
          const seen = new Set<string>();
          comps.forEach((c, i) => {
            const ids = w.ladder[ladder][i]!;
            expect(ids.length, `${c.id} ${year}`).toBeGreaterThanOrEqual(6);
            for (const id of ids) {
              expect(seen.has(id), `${id} twice in ${year}`).toBe(false);
              seen.add(id);
              expect(w.clubs[id]!.name.length).toBeGreaterThan(3);
              expect(NAMELESS.test(w.clubs[id]!.name)).toBe(false);
            }
          });
        }
      }
    }
  });

  it('everybody plays everybody, and the table adds up all season', () => {
    const g = world('fs-table', 'UK');
    const s = season(g, 'UK', 1986, 1);
    const met = new Map<string, number>();
    for (let r = 0; r < s.days.length; r++) for (const [h, a] of pairings(s.clubs, r)) met.set(`${h}>${a}`, (met.get(`${h}>${a}`) ?? 0) + 1);
    expect([...met.values()].every((n) => n === 1)).toBe(true);
    expect(met.size).toBe(s.clubs.length * (s.clubs.length - 1));
    expect(s.days.every((d, i) => i === 0 || d > s.days[i - 1]!)).toBe(true);
    let n = 0;
    while (!seasonOver(s)) {
      playNext(g.sim, s, () => ({ gf: 2, ga: 1 }));
      if (++n % 9 === 0) addsUp(s);
    }
    addsUp(s);
    const mine = tableOf(s).find((r) => r.clubId === s.own)!;
    expect(mine).toMatchObject({ lost: 0, drawn: 0, goalsFor: mine.played * 2, goalsAgainst: mine.played, points: mine.played * 3 });
    expect(tableOf(s)[0]!.clubId).toBe(s.own);
    expect(s.matches.filter((m) => m.comp === 'league')).toHaveLength(s.days.length);
  });

  it('counts a win as the era did', () => {
    expect([pointsRule('UK', 1980), pointsRule('UK', 1981)]).toEqual(['two', 'three']);
    expect([pointsRule('DE', 1994), pointsRule('DE', 1995)]).toEqual(['two', 'three']);
    const g = world('fs-two', 'UK', 1970);
    const s = season(g, 'UK', 1979, 1);
    while (!seasonOver(s)) playNext(g.sim, s, () => ({ gf: 1, ga: 0 }));
    addsUp(s);
    expect(tableOf(s)[0]!.points).toBe(s.days.length * 2);
  });

  it('our own scores never change anybody else’s', () => {
    const run = (gf: number) => {
      const g = world('fs-others', 'DE');
      const s = season(g, 'DE', 1986, 1);
      while (!seasonOver(s)) playNext(g.sim, s, () => ({ gf, ga: 0 }));
      return s.scores.map((row, r) => pairings(s.clubs, r).flatMap(([h, a], i) => (h === s.own || a === s.own ? [] : [row[i * 2], row[i * 2 + 1]])));
    };
    expect(run(0)).toEqual(run(5));
  });

  it('promotes and relegates by the table that was watched', () => {
    const g = world('fs-up', 'UK');
    const s = season(g, 'UK', 1986, 2);
    while (!seasonOver(s)) playNext(g.sim, s, () => ({ gf: 4, ga: 0 }));
    const order = tableOf(s).map((r) => r.clubId);
    expect(order[0]).toBe(s.own);
    expect(s.up).toBeGreaterThan(0);
    const w = ladderAt(g.sim, 'UK', 'men', 1987, s.own, { level: 2, order });
    for (const id of order.slice(0, s.up)) expect(w.ladder.men[0]).toContain(id);
    for (const id of order.slice(-s.down)) expect(w.ladder.men[2]).toContain(id);
    expect(clubById(g.state, s.own)!.past.at(-1)).toEqual([1986, 2, 1]);
  });

  it('the next fixture is the next game played', () => {
    const g = world('fs-next', 'US', 1990);
    const comp = competitionsOf(g.sim, 'US', 'men', 2005)[0]!;
    const s = season(g, 'US', 2005, comp.tier);
    for (let i = 0; i < 12; i++) {
      const next = nextFixture(s)!;
      let m;
      while (!(m = playNext(g.sim, s, () => ({ gf: 1, ga: 1 }))));
      expect(m).toMatchObject({ opponentId: next.opponentId, day: next.day, home: next.home });
    }
    expect(nextDay(s)).toBeGreaterThan(dayFromYmd(2005, 1, 1));
  });
});
