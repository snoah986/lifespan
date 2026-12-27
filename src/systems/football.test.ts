import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import type { Card } from '../engine/state';
import { createNpc } from '../engine/sim';
import { ageBracket, footballBirthday, footballScoutingRoutes, ladderNote, leaveFootball, moveUp, nextRung, release, resolveFootballChoice, tickFootball, tierLabel, tierPay } from './football';
import { canLookForWork, startJob } from './career';
import { findClub } from './footballCore';
import { footballContract, footballIsMain, footballWage } from './footballPay';
import { weeklyIncome } from './finance';

const content = loadContentDir('content');

function child(seed: string, age: number, opts: { year?: number; sex?: 'female' | 'male'; city?: 'london' | 'new_york' } = {}): Game {
  const year = opts.year ?? 1990;
  const game = Game.start(createLifeState(seed, { year: Math.min(year, 2010), city: opts.city ?? 'london' }, content), content);
  const s = game.state;
  // createLifeState takes a birth year (1945–2010); later "now" dates move the clock forward.
  s.day += Math.round(Math.max(0, year - 2010) * 365.25);
  s.player.birthDay = s.day - Math.round(age * 365.25) - 10;
  if (opts.sex) s.player.sex = opts.sex;
  s.player.education = { ...s.player.education, stage: age >= 11 ? 'secondary' : 'primary' };
  s.queue = [];
  return game;
}

function star(game: Game): void {
  const a = game.state.player.attributes;
  a.fitness = a.coordination = a.stamina = a.stressTolerance = 19;
}

/** Answer and clear every card; returns the football ones seen. */
function drain(game: Game, pick: (card: Card) => string | undefined = () => undefined): Card[] {
  const seen: Card[] = [];
  while (game.currentCard) {
    const card = game.currentCard;
    if (card.eventId.startsWith('football_')) seen.push(card);
    const wish = pick(card);
    if (card.choices.length && !card.outcome) game.choose(card.choices.some((c) => c.id === wish) ? wish! : card.choices[0]!.id);
    game.acknowledge();
  }
  return seen;
}

describe('football: joining and brackets', () => {
  it('opens at U6 and names the age bracket', () => {
    expect(child('fb-4', 4).football().canJoin).toMatch(/U6/);
    const g = child('fb-5', 5);
    expect(g.football().canJoin).toBeUndefined();
    expect(g.footballAction('join')).toMatch(/U6/);
    const v = g.football();
    expect(v).toMatchObject({ joined: true, tier: 0, bracket: 'U6', focus: 'finishing' });
    expect(v.pay).toMatch(/£0/);
    expect(ageBracket(13)).toBe('U14');
    expect(ageBracket(19)).toBe('Senior');
    // The school sports record follows the club, so the existing scholarship and pro-door pipelines see it.
    expect(g.state.player.schooling?.sports.football?.level).toBeGreaterThanOrEqual(1);
  });

  it('uses US words in New York', () => {
    const g = child('fb-ny', 9, { city: 'new_york' });
    g.footballAction('join');
    expect(g.football()).toMatchObject({ tierLabel: 'Rec league' });
    expect(g.football().pay).toMatch(/\$0/);
  });
});

describe('football: more than one route to a scout', () => {
  it('shows match, tournament, school-coach, open-trial and trusted-referral routes', () => {
    const g = child('fb-scout-routes', 15);
    g.footballAction('join');
    const referrer = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.player.birthDay, context: 'work', occupation: 'football coach', relationship: 55 });
    const routes = footballScoutingRoutes(g.sim);
    expect(routes.map((route) => route.id)).toEqual(['matches', 'tournaments', 'school_coach', 'open_trial', 'referral']);
    expect(routes.filter((route) => route.available).map((route) => route.id)).toEqual(expect.arrayContaining(['matches', 'tournaments', 'school_coach', 'open_trial', 'referral']));
    expect(routes.find((route) => route.id === 'referral')?.detail).toContain(`${referrer.firstName} ${referrer.surname}`);
  });

  it('can earn an open trial, shows only a plain scout estimate, and gives retry advice after a miss', () => {
    let result: { text: string; card?: Card } = { text: '' };
    let game = child('fb-open-trial-0', 15);
    for (let i = 0; i < 60; i++) {
      game = child(`fb-open-trial-${i}`, 15);
      game.footballAction('join');
      result = { text: game.footballAction('ask_trial', 'open_trial') ?? '', ...(game.currentCard?.eventId === 'football_trial' ? { card: game.currentCard } : {}) };
      if (result.card) break;
    }
    expect(result.card?.eventId).toBe('football_trial');
    expect(game.state.actions?.history.some((record) => record.kind === 'request_football_trial')).toBe(true);
    expect(game.state.actions?.inbox.some((entry) => entry.title === 'A trial is possible')).toBe(true);
    expect(result.card?.choices.map((choice) => choice.hint).join(' ')).not.toMatch(/\d+%|potential|promise/i);
    expect(result.card?.choices.some((choice) => /long shot|could go either way|promising/i.test(choice.hint ?? ''))).toBe(true);

    const events = game.sim.rng.events;
    events.chance = () => false;
    const miss = resolveFootballChoice(game.sim, result.card!, 'go');
    expect(miss.text).toMatch(/work on|Keep playing/);
    expect(miss.text).toMatch(/another look in about four months/);
    expect(game.state.player.football?.nextTrialDay).toBeGreaterThan(game.state.day);
  });

  it('keeps a late professional route open for a strong non-league player', () => {
    const g = child('fb-late-pro-door', 24);
    g.footballAction('join');
    const f = g.state.player.football!;
    f.tier = 2;
    for (const key of Object.keys(f.me!.skills)) f.me!.skills[key] = 20;
    expect(nextRung(g.sim, 2, 26)).toBe(4);
  });
});

describe('football: training, doubling up and the season', () => {
  it('trains the focused attribute, and heavy focus plus school games costs fatigue and grades', () => {
    const light = child('fb-light', 10);
    const heavy = child('fb-heavy', 10);
    for (const g of [light, heavy]) g.footballAction('join');
    light.footballAction('focus', 'composure');
    heavy.footballAction('focus', 'engine');
    expect(heavy.footballAction('double_up')).toMatch(/school/i);
    const stamina = heavy.state.player.attributes.stamina;
    const grades = { light: light.state.player.schooling!.grades, heavy: heavy.state.player.schooling!.grades };
    for (let i = 0; i < 6; i++) {
      tickFootball(light.sim, 61);
      tickFootball(heavy.sim, 61);
    }
    const fl = light.state.player.football!;
    const fh = heavy.state.player.football!;
    expect(heavy.state.player.attributes.stamina).toBeGreaterThan(stamina);
    expect(fh.fatigue).toBeGreaterThan(fl.fatigue);
    expect(heavy.state.player.schooling!.grades).toBeLessThan(grades.heavy);
    expect(grades.heavy - heavy.state.player.schooling!.grades).toBeGreaterThan(grades.light - light.state.player.schooling!.grades);
    expect(fh.apps).toBeGreaterThan(fl.apps);
  });

  it('school fixtures need a school team', () => {
    const g = child('fb-six', 6);
    g.footballAction('join');
    expect(g.footballAction('double_up')).toMatch(/No school team/);
    expect(g.football().doubleUp).toBe(false);
  });

  it('plays a season through the game loop with matchday cards and real choices', () => {
    const g = child('fb-season', 9);
    g.footballAction('join');
    const seen: Card[] = [];
    for (let i = 0; i < 12; i++) {
      g.advance('next');
      seen.push(...drain(g, (card) => (card.eventId === 'football_matchday' ? card.choices[1]!.id : undefined)));
    }
    const matchdays = seen.filter((c) => c.eventId === 'football_matchday');
    expect(matchdays.length).toBeGreaterThan(0);
    const ids = matchdays[0]!.choices.map((c) => c.id).sort();
    // A matchday: team, stats and one tactical call, plus the key moments when it matters; a knock: play on or come off.
    const tactical = ids.length === (ids.includes('moments') ? 5 : 3) && ids.includes('teamplay') && ids.includes('spotlight') && ids.some((id) => ['press_high', 'sit_deep', 'set_piece'].includes(id));
    expect(tactical || ids.join() === 'play_through,sub_off').toBe(true);
    expect(matchdays.every((c) => (c.outcome?.text.length ?? 0) > 10)).toBe(true);
    expect(matchdays.some((c) => /\d\.\d/.test(c.outcome!.text))).toBe(true);
    expect(g.football().apps).toBeGreaterThan(10);
  });
});

describe('football: scouts, trials and pay', () => {
  it('a standout gets a trial popup, and a passed trial moves the player up', () => {
    const g = child('fb-trial', 10);
    star(g);
    g.footballAction('join');
    g.footballAction('double_up');
    let trials: Card[] = [];
    for (let i = 0; i < 40 && g.football().tier === 0; i++) {
      g.state.player.football!.buzz = 90;
      g.state.player.football!.form = 90;
      g.advance('next');
      trials = trials.concat(drain(g, (card) => (card.eventId === 'football_matchday' ? 'spotlight' : card.eventId === 'football_trial' ? (card.choices.some((c) => c.id === 'go') ? 'go' : 'go_hurt') : undefined)).filter((c) => c.eventId === 'football_trial'));
      if (g.state.player.football!.nextTrialDay) g.state.player.football!.nextTrialDay = 0;
    }
    expect(trials.length).toBeGreaterThan(0);
    expect(trials[0]!.title).toMatch(/Scout trial/);
    expect(trials[0]!.body).toMatch(/£0|Pocket money|Expenses/);
    expect(g.football().tier).toBeGreaterThan(0);
    expect(g.state.log.some((l) => l.eventId === 'football_signed')).toBe(true);
  });

  it('pays by age: nothing for children, pocket money, then a scholarship stipend at 16', () => {
    const g = child('fb-pay', 10);
    expect(tierPay(g.sim, 3, 10).share).toBe(0);
    expect(tierPay(g.sim, 3, 10).line).toMatch(/kit, boots and travel/);
    expect(tierPay(g.sim, 3, 14).line).toMatch(/Pocket money/);
    expect(tierPay(g.sim, 3, 16)).toMatchObject({ line: expect.stringMatching(/Scholarship/) });
    expect(tierPay(g.sim, 2, 20).line).toMatch(/Part-time wage/);
    // A scholar at 16 is paid from the contract, through the household accounts and nowhere else.
    const scholar = child('fb-scholar', 16);
    scholar.footballAction('join');
    const f = scholar.state.player.football!;
    moveUp(scholar.sim, f, 3, findClub(scholar.sim, 3, { key: 'test' })!);
    expect(footballWage(scholar.state).units).toBeGreaterThan(0n);
    expect(weeklyIncome(scholar.sim).units).toBeGreaterThanOrEqual(footballWage(scholar.state).units);
    const before = scholar.state.player.money.units;
    tickFootball(scholar.sim, 30);
    expect(scholar.state.player.money.units).toBe(before);
  });

  it('pays women’s football as it paid at the time, and names the closed ladder before 1971', () => {
    const g = child('fb-women', 20, { sex: 'female', year: 2005 });
    expect(tierPay(g.sim, 2, 20).line).toMatch(/Expenses only/);
    const later = child('fb-women-later', 20, { sex: 'female', year: 2019 });
    expect(tierPay(later.sim, 2, 20).line).toMatch(/Part-time wage/);
    const early = child('fb-1960s', 9, { sex: 'female', year: 1962 });
    early.footballAction('join');
    expect(ladderNote(early.sim)).toMatch(/1971/);
    expect(early.football().ladderNote).toMatch(/1971/);
    expect(tierLabel(child('fb-girls', 12, { sex: 'female', year: 2000 }).sim, 3)).toMatch(/centre of excellence/i);
  });
});

describe('football: setbacks and the professional route', () => {
  it('ends the athlete job when a pro is released to a lower tier or retires', () => {
    const g = child('fb-pro-release', 22);
    g.footballAction('join');
    const f = g.state.player.football!;
    f.tier = 4;
    startJob(g.sim, 'athlete', 1);
    g.state.queue.push(release(g.sim, f, 'The club has changed direction.'));
    expect(g.choose('rebuild')).toMatch(/snap you up/);
    expect(g.state.player.job).toBeUndefined();
    expect(g.football()).toMatchObject({ joined: true, tier: 2 });
    g.state.player.education.stage = 'finished';
    expect(canLookForWork(g.sim)).toBe(true);

    startJob(g.sim, 'athlete', 1);
    leaveFootball(g.sim, 'Retired after one last season.');
    expect(g.state.player.job).toBeUndefined();
  });

  it('released players can rebuild lower down, or stop', () => {
    const g = child('fb-release', 15);
    g.footballAction('join');
    const f = g.state.player.football!;
    f.tier = 3;
    f.form = 10;
    f.outDays = 60;
    let released: Card | undefined;
    for (let i = 0; i < 40 && !released; i++) released = footballBirthday(g.sim).find((c) => c.eventId === 'football_release');
    expect(released).toBeDefined();
    g.state.queue.push(released!);
    expect(g.choose('rebuild')).toMatch(/snap you up/);
    expect(g.football()).toMatchObject({ joined: true, tier: 1 });
    expect(f.releases).toBeGreaterThan(0);
    g.acknowledge();

    const quitter = child('fb-quit', 15);
    quitter.footballAction('join');
    quitter.state.player.football!.tier = 3;
    quitter.state.player.football!.form = 10;
    quitter.state.player.football!.outDays = 60;
    let card: Card | undefined;
    for (let i = 0; i < 40 && !card; i++) card = footballBirthday(quitter.sim).find((c) => c.eventId === 'football_release');
    quitter.state.queue.push(card!);
    quitter.choose('quit');
    expect(quitter.football()).toMatchObject({ joined: false, stopped: expect.stringMatching(/Released/) });
  });

  it('an academy player at 18 can sign professional: a football contract and the sports lane, and no ordinary job', () => {
    let signed = false;
    for (let n = 0; n < 30 && !signed; n++) {
      const g = child(`fb-pro-${n}`, 18, { sex: 'male' });
      star(g);
      g.footballAction('join');
      const f = g.state.player.football!;
      f.tier = 3;
      f.form = 80;
      f.buzz = 90;
      const card = footballBirthday(g.sim)[0];
      if (card?.eventId !== 'football_pro') continue;
      g.state.queue.push(card);
      const club = g.state.player.football!.offer!.club;
      expect(g.choose('sign')).toMatch(/Professional contract/);
      expect(g.state.player.job).toBeUndefined();
      expect(f.club).toBe(club);
      expect(footballContract(g.state)?.weeklyWage.units).toBeGreaterThan(0n);
      expect(footballIsMain(g.state)).toBe(true);
      expect(canLookForWork(g.sim)).toBe(false);
      expect(g.state.player.paths.fame).toMatchObject({ active: true, lane: 'sports' });
      expect(g.football().tier).toBe(4);
      signed = true;
    }
    expect(signed).toBe(true);
  });

  it('a knock before a trial offers the hard choice, and missing it is recorded', () => {
    let missed = false;
    for (let n = 0; n < 200 && !missed; n++) {
      const g = child(`fb-miss-${n}`, 12);
      star(g);
      g.footballAction('join');
      for (let i = 0; i < 8 && !missed; i++) {
        g.state.player.football!.buzz = 90;
        g.state.player.football!.nextTrialDay = 0;
        g.advance('next');
        drain(g, (card) => (card.eventId === 'football_trial' ? (card.choices.some((c) => c.id === 'miss') ? 'miss' : 'stay') : card.eventId === 'football_matchday' ? 'spotlight' : undefined));
        missed = g.state.player.football!.trialsMissed > 0;
      }
    }
    expect(missed).toBe(true);
  });

  it('a life that never joins rolls exactly as before (football draws nothing)', () => {
    const a = child('fb-none', 8);
    const b = child('fb-none', 8);
    for (let i = 0; i < 10; i++) {
      a.advance('next');
      b.advance('next');
      drain(a);
      drain(b);
    }
    expect(b.state.player.football).toBeUndefined();
    expect(JSON.stringify(a.state.rng)).toBe(JSON.stringify(b.state.rng));
  });
});
