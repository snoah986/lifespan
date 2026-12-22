import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { systemCard } from '../engine/events';
import { Game } from '../engine/game';
import type { Card, FixtureStakes, FootballLife } from '../engine/state';
import { resolveFootballChoice } from './football';
import { careerBeat, resolveCareerBeat, roleOf } from './footballCareer';
import { moveUp } from './football';
import { findClub } from './footballCore';
import { nextFixture } from './footballSeason';
import { clubById } from './footballClubs';
import { resolveTransferChoice } from './footballTransfers';

const content = loadContentDir('content');

/** A 19-year-old full-time professional at a named club, ready for career beats. */
function pro(seed: string): { game: Game; f: FootballLife } {
  const game = Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(19 * 365.25);
  s.player.sex = 'male';
  s.player.education = { ...s.player.education, stage: 'finished' };
  s.queue = [];
  const a = s.player.attributes;
  a.fitness = a.coordination = a.stamina = a.stressTolerance = 16;
  game.footballAction('join');
  const f = s.player.football!;
  moveUp(game.sim, f, 4, findClub(game.sim, 4, { key: 'test' })!);
  f.form = 60;
  f.buzz = 20;
  f.offer = undefined;
  f.matchday = undefined;
  return { game, f };
}

function matchday(game: Game, f: FootballLife, stakes: FixtureStakes, scenario: 'level' | 'leading' | 'chasing'): Card {
  const opponent = clubById(game.state, nextFixture(f.season!)!.opponentId)!.name;
  f.matchday = { opponent, comp: stakes === 'cup' ? 'cup' : 'league', knock: false, stakes, scenario };
  return systemCard(game.sim, 'football_matchday', { title: 'Matchday', body: '', choices: [] });
}

/** Step days until a career beat fires (beats are seeded by day), with the given state held each check. */
function beatFor(game: Game, f: FootballLife, set: () => void): Card {
  for (let i = 0; i < 400; i++) {
    set();
    f.lastBeatDay = undefined;
    game.state.day += 7;
    const card = careerBeat(game.sim, f, 30);
    if (card) return card;
  }
  throw new Error('no career beat fired');
}

describe('football career depth', () => {
  it('matchday tactics have consequences: pressing tires you, sitting deep is a manager pick, derbies swing the room', () => {
    const { game, f } = pro('fbc-tactics');
    f.fatigue = 10;
    resolveFootballChoice(game.sim, matchday(game, f, 'league', 'chasing'), 'press_high');
    expect(f.fatigue).toBeGreaterThan(10);
    expect(f.matchday).toBeUndefined();
    const before = f.trust ?? 50;
    resolveFootballChoice(game.sim, matchday(game, f, 'league', 'leading'), 'sit_deep');
    expect(f.trust).not.toBe(before);
    const moods = new Set<number>();
    for (let i = 0; i < 6; i++) {
      f.mood = 60;
      resolveFootballChoice(game.sim, matchday(game, f, 'derby', 'level'), 'teamplay');
      moods.add(f.mood!);
    }
    for (const mood of moods) expect(Math.abs(mood - 60)).toBeGreaterThanOrEqual(2);
    expect(f.recent.some((line) => line.startsWith('Derby v '))).toBe(true);
    expect(f.recent.some((line) => line.includes('undefined'))).toBe(false);
  });

  it('role follows manager trust, with a minutes clause as a floor', () => {
    const { f } = pro('fbc-role');
    f.trust = 70;
    expect(roleOf(f)).toBe('starter');
    f.trust = 45;
    expect(roleOf(f)).toBe('rotation');
    f.trust = 32;
    expect(roleOf(f)).toBe('bench');
    f.contract = { until: 1e9, wageMult: 0.9, minutes: true };
    expect(roleOf(f)).toBe('rotation');
  });

  it('contract talks: a long deal guarantees minutes, a short one pays more', () => {
    const { game, f } = pro('fbc-contract');
    const me = f.me!;
    for (const id of Object.keys(me.skills)) me.skills[id] = 19;
    const card = beatFor(game, f, () => { me.contract!.untilDay = game.state.day + 100; });
    expect(card.eventId).toBe('football_contract');
    expect(card.title).toContain(f.club);
    expect(card.choices.map((c) => c.id)).toEqual(['long_minutes', 'short_wage', 'push_move']);
    expect(card.choices.every((c) => c.tags?.length)).toBe(true);
    resolveCareerBeat(game.sim, card, 'long_minutes');
    expect(f.contract?.minutes).toBe(true);
    const long = me.contract!.weeklyWage.units;
    resolveCareerBeat(game.sim, card, 'short_wage');
    expect(me.contract!.weeklyWage.units).toBeGreaterThan(long);
  });

  it('a slump, a rival and being dropped each arrive as a card with three honest options', () => {
    const { game, f } = pro('fbc-beats');
    f.contract = { until: game.state.day + 5000, wageMult: 1, minutes: false };
    const slump = beatFor(game, f, () => { f.form = 20; f.slump = 2; f.trust = 60; });
    expect(slump.eventId).toBe('football_slump');
    f.form = 60;
    f.slump = 0;
    const dropped = beatFor(game, f, () => { f.trust = 10; f.form = 60; });
    expect(dropped.eventId).toBe('football_dropped');
    const rival = beatFor(game, f, () => { f.trust = 60; f.form = 50; f.buzz = 10; f.slump = 0; f.contract!.until = game.state.day + 5000; });
    expect(rival.eventId).toBe('football_rival');
    expect(game.state.npcs[rival.roles.rival!]).toBeDefined();
    for (const card of [slump, dropped, rival]) {
      expect(card.choices).toHaveLength(3);
      expect(card.choices.every((c) => (c.tags?.length ?? 0) >= 1)).toBe(true);
    }
  });

  it('a transfer bid from a named club: blocking it wins the dressing room, and you stay', () => {
    const { game, f } = pro('fbc-transfer');
    const bidder = findClub(game.sim, 4, { key: 'bidder', not: f.clubId })!;
    const club = f.clubId;
    f.me!.story = { stage: 'bid', toClubId: bidder.id, loan: false, day: game.state.day, pushing: false };
    f.mood = 50;
    const out = resolveTransferChoice(game.sim, systemCard(game.sim, 'football_bid', { title: '', body: '', choices: [] }), 'block');
    expect(out.text).toContain(bidder.name);
    expect(f.mood).toBeGreaterThan(50);
    expect(f.clubId).toBe(club);
    expect(f.me!.story).toBeUndefined();
  });
});
