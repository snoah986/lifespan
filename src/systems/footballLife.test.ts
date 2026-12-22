import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { toMajor } from '../engine/money';
import type { Card, FootballLife } from '../engine/state';
import { log } from '../engine/events';
import { startJob } from './career';
import { fameLayerMonthly } from './fameLayer';
import { weeklyIncome } from './finance';
import { football, leaveFootball, moveUp, resolveFootballChoice, tickFootball } from './football';
import { startCoaching } from './footballManager';
import { clubById, ladderAt } from './footballClubs';
import { NAMELESS, findClub, signContract } from './footballCore';
import { athleteForm, footballIsLiving, footballIsMain, footballWage } from './footballPay';
import { nextFixture, tableOf } from './footballSeason';
import { footballPage } from './footballView';
import type { SportPack } from '../contracts/sport';

const content = loadContentDir('content');
type Opts = { year?: number; sex?: 'female' | 'male'; city?: 'london' | 'new_york' | 'berlin' };

function person(seed: string, age: number, o: Opts = {}): Game {
  const g = Game.start(createLifeState(seed, { year: o.year ?? 1990, city: o.city ?? 'london' }, content), content);
  const s = g.state;
  s.player.birthDay = s.day - Math.round(age * 365.25) - 10;
  s.player.sex = o.sex ?? 'male';
  s.player.education = { ...s.player.education, stage: age >= 18 ? 'finished' : age >= 11 ? 'secondary' : 'primary' };
  s.queue = [];
  return g;
}

function joined(seed: string, age: number, tier: 0 | 1 | 2 | 3 | 4 = 0, o: Opts = {}): { g: Game; f: FootballLife } {
  const g = person(seed, age, o);
  g.footballAction('join');
  const f = g.state.player.football!;
  if (tier) moveUp(g.sim, f, tier, findClub(g.sim, tier, { key: 'test' })!);
  return { g, f };
}

function answer(g: Game, pick: (c: Card) => string | undefined = () => undefined): Card[] {
  const seen: Card[] = [];
  while (g.currentCard) {
    const c = g.currentCard;
    seen.push(c);
    const wish = pick(c);
    if (c.choices.length && !c.outcome) g.choose(c.choices.some((x) => x.id === wish) ? wish! : (c.choices.find((x) => !x.disabled) ?? c.choices[0]!).id);
    g.acknowledge();
  }
  return seen;
}

describe('football: a match is a real match', () => {
  it('the card names the next fixture, and its score lands in the table', () => {
    const { g, f } = joined('fl-card', 10);
    let checked = 0;
    for (let i = 0; i < 40 && checked < 4; i++) {
      g.state.day += 7;
      const card = tickFootball(g.sim, 7).find((c) => c.eventId === 'football_matchday');
      if (!card) continue;
      const season = f.season!;
      const next = nextFixture(season)!;
      const rival = clubById(g.state, next.opponentId)!;
      expect(card.title).toContain(rival.name);
      expect(f.matchday!.opponent).toBe(rival.name);
      const before = tableOf(season);
      const apps = f.apps;
      resolveFootballChoice(g.sim, card, card.choices.at(-1)!.id);
      const m = season.matches.at(-1)!;
      expect(m).toMatchObject({ opponentId: rival.id, day: next.day });
      expect(f.apps).toBe(apps + 1);
      if (m.comp === 'league') {
        for (const [id, gf, ga] of [[season.own, m.gf, m.ga], [rival.id, m.ga, m.gf]] as const) {
          const was = before.find((r) => r.clubId === id)!;
          const now = tableOf(season).find((r) => r.clubId === id)!;
          expect(now.played).toBe(was.played + 1);
          expect(now.goalsFor).toBe(was.goalsFor + gf);
          expect(now.goalsAgainst).toBe(was.goalsAgainst + ga);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1);
  });

  it('games and goals on the record are the ones in the results, and nobody scores more than the team', () => {
    const { g, f } = joined('fl-sum', 12);
    let apps = 0;
    let goals = 0;
    for (let i = 0; i < 60; i++) {
      const season = f.season;
      const seen = season?.matches.length ?? 0;
      g.state.day += 14;
      const cards = tickFootball(g.sim, 14);
      for (const c of cards) if (c.eventId === 'football_matchday') resolveFootballChoice(g.sim, c, 'teamplay');
      for (const m of season?.matches.slice(seen) ?? []) {
        expect(m.goals ?? 0).toBeLessThanOrEqual(m.gf);
        if (m.rating !== undefined) apps++;
        goals += m.goals ?? 0;
      }
    }
    expect(apps).toBeGreaterThan(20);
    expect([f.apps, f.goals]).toEqual([apps, goals]);
  });

  it('plays the same number of rounds whether time moves by the week or by the season', () => {
    const rounds = (step: number) => {
      const { g, f } = joined('fl-steps', 25, 2);
      const own = f.season!;
      const end = own.days.at(-1)!;
      while (g.state.day < end) {
        const d = Math.min(step, end - g.state.day);
        g.state.day += d;
        tickFootball(g.sim, d);
      }
      return own.scores.length;
    };
    const { f } = joined('fl-steps', 25, 2);
    const all = f.season!.days.length;
    expect(rounds(7)).toBeGreaterThanOrEqual(all - 1);
    expect(rounds(365)).toBeGreaterThanOrEqual(all - 1);
  });

  it('a chance taken by hand is a goal in the final score; the wrong session is refused', () => {
    let played = false;
    for (let n = 0; n < 40 && !played; n++) {
      const { g, f } = joined(`fl-moment-${n}`, 14);
      for (let i = 0; i < 40 && !played; i++) {
        g.state.day += 7;
        const card = tickFootball(g.sim, 7).find((c) => c.choices.some((x) => x.id === 'moments'));
        if (!card) {
          f.matchday = undefined;
          continue;
        }
        g.state.queue = [card];
        const season = f.season!;
        const had = f.matchday!.score![0];
        const moments = f.matchday!.moments!;
        const plan = moments.plan.length;
        let goals = 0;
        for (let k = 0; k < plan; k++) {
          const open = g.beginMoment()!;
          expect(open.input.archetype).toBe('swipe_moment');
          // Nothing hidden reaches the pitch.
          expect(JSON.stringify(open.input)).not.toMatch(/ambition|loyalty|karma|professionalism/i);
          const result = { sessionId: open.input.sessionId, archetype: 'swipe_moment' as const, completed: true, autoResolved: false, score: 0.9, grade: 'excellent' as const, durationMs: 4000, metrics: { outcome: 1 }, incidents: [] };
          expect(() => g.recordMoment({ ...result, sessionId: 'someone-else' })).toThrow();
          expect(g.recordMoment(result).more).toBe(k < plan - 1);
          // The last one ends the match and answers its card.
          if (moments.results.at(-1)!.goal) goals++;
        }
        expect(f.matchday).toBeUndefined();
        expect(card.outcome).toBeDefined();
        const m = season.matches.at(-1)!;
        expect(m.gf).toBeGreaterThanOrEqual(had + goals);
        expect((m.goals ?? 0) + m.assists!).toBeGreaterThanOrEqual(goals);
        played = goals > 0;
      }
    }
    expect(played).toBe(true);
  });
});

describe('football: clubs', () => {
  it('no nameless club at any rung, country or era', () => {
    for (const city of ['london', 'new_york', 'berlin'] as const) {
      for (const year of [1948, 1966, 1985, 2009]) {
        for (const tier of [0, 1, 2, 3, 4] as const) {
          const { g, f } = joined(`fl-name-${city}-${year}`, tier === 4 ? 20 : 17, 0, { city, year });
          const club = findClub(g.sim, tier, { key: 'n' });
          if (!club) continue; // no such rung there and then
          moveUp(g.sim, f, tier, club);
          expect(f.club.startsWith(club.name)).toBe(true);
          expect(NAMELESS.test(f.club)).toBe(false);
          expect(clubById(g.state, f.clubId)?.name).toBe(club.name);
        }
      }
    }
  });

  it('women meet a closed ladder before 1971, and a real one after', () => {
    const early = joined('fl-closed', 20, 0, { year: 1960, sex: 'female' });
    for (const tier of [2, 3, 4]) expect(findClub(early.g.sim, tier, { key: 'x' })).toBeUndefined();
    expect(early.g.football().ladderNote ?? '').toMatch(/1971/);
    const late = person('fl-open', 20, { year: 2010, sex: 'female' });
    const club = findClub(late.sim, 4, { key: 'x' })!;
    expect(club.ladder).toBe('women');
  });
});

describe('football: saves', () => {
  it('a saved life plays on exactly as the unsaved one', () => {
    const { g } = joined('fl-save', 11);
    for (let i = 0; i < 6; i++) {
      g.advance('next');
      answer(g);
    }
    const twin = Game.load(g.save(), content);
    expect(twin.state.player.football).toEqual(g.state.player.football);
    for (let i = 0; i < 12; i++) {
      for (const x of [g, twin]) {
        x.advance('next');
        answer(x);
      }
    }
    expect(twin.save()).toBe(g.save());
  });

  it('an old professional save loses the office job and the nameless club, keeps the record and is paid once', () => {
    const { g, f } = joined('fl-old', 24, 4);
    startJob(g.sim, 'athlete', 1);
    // The shape a save had before the rebuild.
    Object.assign(f, { club: 'a professional club', clubId: undefined, me: undefined, season: undefined, apps: 88, goals: 21, contract: { until: g.state.day + 700, wageMult: 1.1, minutes: true } });
    g.state.footballWorld = undefined;
    g.state.queue = [{ ...release(g), title: 'Released by a professional club', body: 'A professional club let you go.' }];
    const back = Game.load(g.save(), content);
    const p = back.state.player;
    expect(p.job).toBeUndefined();
    expect(p.football!.club).not.toMatch(NAMELESS);
    expect(clubById(back.state, p.football!.clubId)?.name).toBe(p.football!.club);
    expect(p.football).toMatchObject({ apps: 88, goals: 21, tier: 4 });
    expect(back.state.queue[0]!.title).toBe(`Released by ${p.football!.club}`);
    expect(back.state.queue[0]!.body).not.toMatch(/a professional club/i);
    expect(p.football!.season).toBeDefined();
    const wage = footballWage(back.state);
    expect(wage.units).toBeGreaterThan(0n);
    const without = (() => {
      const c = p.football!.me!.contract;
      p.football!.me!.contract = undefined;
      const x = weeklyIncome(back.sim).units;
      p.football!.me!.contract = c;
      return x;
    })();
    // Without the contract there is only the dole, which a full-time player does not draw.
    expect(weeklyIncome(back.sim).units).toBe(wage.units);
    expect(without).toBeLessThan(wage.units);
    // Loading twice changes nothing more.
    expect(Game.load(back.save(), content).save()).toBe(back.save());
  });

  it('a waiting story card that no longer exists does not block the save', () => {
    const { g } = joined('fl-stale', 24, 4);
    g.state.queue = [{ ...release(g), eventId: 'fb_deadline_call', source: 'content' as Card['source'] }];
    const back = Game.load(g.save(), content);
    expect(back.currentCard).toBeUndefined();
  });

  it('an old Sunday-league save keeps the club it had', () => {
    const { g, f } = joined('fl-old-local', 9);
    Object.assign(f, { club: 'Thornbury Lions', clubId: undefined, me: undefined, season: undefined });
    g.state.footballWorld = undefined;
    const back = Game.load(g.save(), content);
    expect(back.state.player.football!.club).toBe('Thornbury Lions');
    expect(back.state.player.football!.season!.clubs).toContain(back.state.player.football!.clubId);
  });
});

const release = (g: Game): Card => ({ ...g.sim.state.queue[0], id: 'old', eventId: 'football_release', source: 'system', category: 'leisure', interrupt: 'people', title: '', body: '', choices: [{ id: 'rebuild', label: 'Again' }], roles: {}, day: g.state.day, significance: 3 }) as unknown as Card;

describe('football: the living', () => {
  it('a full-time contract is the job: any other goes, and the page says so', () => {
    const g = person('fl-pro', 20);
    g.footballAction('join');
    startJob(g.sim, 'shop_assistant', 0);
    const f = g.state.player.football!;
    moveUp(g.sim, f, 4, findClub(g.sim, 4, { key: 'test' })!);
    expect(g.state.player.job).toBeUndefined();
    expect(footballIsLiving(g.state)).toBe(true);
    expect(athleteForm(g.state)).toBeCloseTo(f.form / 100);
    const v = footballPage(g.sim);
    expect(v.tabs.map((t) => t.id)).toEqual(expect.arrayContaining(['matches', 'training', 'contract', 'transfers']));
    expect(v.contract!.lines.length).toBeGreaterThan(2);
  });

  it('a child sees only matches and training', () => {
    const { g } = joined('fl-child', 8);
    expect(footballPage(g.sim).tabs.map((t) => t.id)).toEqual(['matches', 'training']);
  });

  it('a part-timer keeps the day job; whichever pays more leads, and it can switch back', () => {
    const g = person('fl-semi', 24);
    g.footballAction('join');
    startJob(g.sim, 'shop_assistant', 0);
    const f = g.state.player.football!;
    moveUp(g.sim, f, 2, findClub(g.sim, 2, { key: 'test' })!);
    expect(g.state.player.job?.careerId).toBe('shop_assistant');
    const step = () => { f.matchday = undefined; f.season = undefined; tickFootball(g.sim, 0); };
    step();
    expect(footballIsMain(g.state)).toBe(false);
    const wage = f.me!.contract!.weeklyWage;
    f.me!.contract!.weeklyWage = { ...wage, units: wage.units * 40n };
    step();
    expect(footballIsMain(g.state)).toBe(true);
    expect(g.state.player.job?.careerId).toBe('shop_assistant');
    f.me!.contract!.weeklyWage = wage;
    step();
    expect(footballIsMain(g.state)).toBe(false);
  });

  it('nobody under the maximum wage earns more than the maximum', () => {
    const { g, f } = joined('fl-max', 25, 4, { year: 1957 });
    for (const id of Object.keys(f.me!.skills)) f.me!.skills[id] = 20;
    signContract(g.sim, f, { years: 1 });
    expect(toMajor(f.me!.contract!.weeklyWage, g.state.day)).toBeLessThanOrEqual(20);
  });
});

describe('football: after playing', () => {
  it('a professional who stops of their own accord is asked what comes next', () => {
    const { g } = joined('fl-walk', 24, 4);
    g.footballAction('leave');
    expect(g.currentCard?.eventId).toBe('football_after');
    expect(g.choose('coaching')).toMatch(/under-18s/);
    expect(g.state.player.football!.after!.manager!.contract).toBeDefined();
  });

  it('a coach becomes a manager of a named club, whose results count, and can be sacked', () => {
    const { g, f } = joined('fl-boss', 24, 4, { year: 1988 });
    g.state.player.birthDay -= 12 * 365;
    leaveFootball(g.sim, 'Retired.');
    startCoaching(g.sim);
    const m = f.after!.manager!;
    expect(m.role).toBe('coach');
    expect(footballWage(g.state).units).toBeGreaterThan(0n);
    for (let i = 0; i < 400 && m.role === 'coach'; i++) {
      g.advance('next');
      answer(g, (c) => (c.eventId === 'football_vacancy' ? c.choices[0]!.id : undefined));
    }
    expect(m.role).toBe('manager');
    const club = clubById(g.state, m.clubId)!;
    expect(f.club).toBe(club.name);
    expect(m.squad.length).toBeGreaterThanOrEqual(18);
    expect(new Set(m.squad.map((p) => p.name)).size).toBe(m.squad.length);
    for (let i = 0; i < 60 && m.contract; i++) {
      g.advance('next');
      answer(g);
    }
    expect(m.record.played).toBeGreaterThan(10);
    expect(m.record.won + m.record.drawn + m.record.lost).toBe(m.record.played);
    if (m.contract) {
      m.board = 1;
      for (let i = 0; i < 80 && m.contract; i++) {
        m.board = 1;
        g.advance('next');
        answer(g);
      }
      expect(m.sackings).toBeGreaterThan(0);
    }
  });
});

describe('football: in public', () => {
  it('a title won in the top game becomes a public story; a part-timer’s move stays local', () => {
    const { g } = joined('fl-fame', 24, 4);
    fameLayerMonthly(g.sim);
    log(g.sim, { kind: 'milestone', title: `Champions: ${g.state.player.football!.club}`, text: 'First of twenty.', significance: 3, eventId: 'football_season' });
    fameLayerMonthly(g.sim);
    expect(g.state.publicLife!.stories.some((x) => x.tag === 'sport_trophy')).toBe(true);
    const semi = joined('fl-fame-semi', 24, 2).g;
    fameLayerMonthly(semi.sim);
    log(semi.sim, { kind: 'milestone', title: 'Transfer: Somewhere Town', text: '', significance: 3, eventId: 'football_transfer' });
    fameLayerMonthly(semi.sim);
    expect(semi.state.fameLayer!.reach.national).toBeLessThan(5);
  });
});

describe('football: content', () => {
  it('ships one valid football pack, and stops nobody who never plays', () => {
    const packs = content.sports.filter((p: SportPack) => p.sportId === 'football');
    expect(packs).toHaveLength(1);
    const g = person('fl-none', 30);
    expect(football(g.sim)).toBeUndefined();
    ladderAt(g.sim, 'UK', 'men', 1990);
    expect(g.state.player.football).toBeUndefined();
  });
});
