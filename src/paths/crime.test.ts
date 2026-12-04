import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { eligibleCareers } from '../systems/career';
import { imprison, listPathActions, resolvePathChoice, runPathAction, tickPaths } from './paths';
import { OPERATIONS, arrestCard, trialCard } from './crime';
import { PATH_SESSIONS } from '../engine/sessions';

const content = loadContentDir('content');

function crook(seed: string, rank = 0, year = 1985): Game {
  const game = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(28 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 1 };
  s.player.health = 90;
  s.queue = [];
  runPathAction(game.sim, 'crime_join');
  s.player.paths.crime.rank = rank;
  s.player.paths.crime.heat = 0;
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), 200);
  s.day += 31; // the joining move used this month's action
  s.queue = [];
  return game;
}

const view = (g: Game, id: string) => listPathActions(g.sim).find((a) => a.id === id);
const next = (g: Game) => (g.state.day += 31);

describe('deep crime: operations', () => {
  it('unlocks operations by rank and crew, each a playable session', () => {
    const g = crook('ops', 0);
    expect(view(g, 'crime_op_shoplift')?.group).toBe('Jobs');
    expect(view(g, 'crime_op_burglary')?.available).toBe(false); // shown a rank early, locked
    expect(view(g, 'crime_op_heist')).toBeUndefined();
    for (const op of OPERATIONS) expect(PATH_SESSIONS[`crime_op_${op.id}`], op.id).toBeDefined();
    g.state.player.paths.crime.rank = 3;
    expect(view(g, 'crime_op_armed_robbery')!.reason).toMatch(/muscle and a driver/);
    expect(view(g, 'crime_op_heist')!.reason).toMatch(/crew of three/);
  });

  it('a successful job fills the stash, builds expertise, and fraud is a scam after 1995', () => {
    const g = crook('stash', 2);
    g.state.player.attributes.analytical = 15;
    let taken = 0;
    for (let i = 0; i < 6; i++) {
      runPathAction(g.sim, 'crime_op_fraud');
      next(g);
      taken++;
    }
    const c = g.state.player.paths.crime;
    expect(c.expertise!.fraud).toBe(taken);
    expect(c.stash!.units).toBeGreaterThan(0n);
    expect(view(crook('scam', 2, 2001), 'crime_op_fraud')!.label).toBe('Run an online scam');
  });

  it('crew are real NPCs who open bigger jobs; recruiting is free of the monthly move', () => {
    const g = crook('crew', 3);
    for (let i = 0; i < 4; i++) expect(runPathAction(g.sim, 'crime_recruit').length).toBe(1);
    const c = g.state.player.paths.crime;
    expect(c.crew!.map((m) => m.role)).toEqual(['driver', 'muscle', 'lookout', 'fixer']);
    for (const m of c.crew!) expect(g.state.npcs[m.npcId]?.occupation).toMatch(/^crew /);
    expect(view(g, 'crime_op_armed_robbery')!.available).toBe(true);
    expect(view(g, 'crime_op_heist')!.available).toBe(true);
    runPathAction(g.sim, 'crime_op_heist');
    expect(view(g, 'crime_op_burglary')!.reason).toMatch(/this month/);
    expect(view(g, 'crime_recruit')!.available).toBe(true); // free
    runPathAction(g.sim, 'crime_go_solo');
    expect(c.solo).toBe(true);
    expect(c.crew).toEqual([]);
  });

  it('protection pays monthly into the stash; fronts launder cleaner and earn', () => {
    const g = crook('racket', 3);
    runPathAction(g.sim, 'crime_recruit');
    runPathAction(g.sim, 'crime_recruit'); // muscle
    const c = g.state.player.paths.crime;
    c.racket = { weekly: multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 1), until: g.state.day + 400 };
    c.active = true;
    const before = c.stash?.units ?? 0n;
    next(g);
    tickPaths(g.sim);
    expect(c.stash!.units).toBeGreaterThan(before);
    expect(runPathAction(g.sim, 'crime_buy_front').length).toBe(1);
    expect(c.fronts!.length).toBe(1);
  });

  it('bribes: a police contact halves arrests; customs opens smuggling', () => {
    const g = crook('bribe', 4);
    g.state.player.attributes.charisma = 20;
    for (let i = 0; i < 3; i++) {
      runPathAction(g.sim, 'crime_bribe');
    }
    const kinds = (g.state.player.paths.crime.contacts ?? []).map((k) => k.kind);
    expect(kinds.length).toBeGreaterThan(0);
    if (kinds.includes('customs')) expect(view(g, 'crime_op_smuggling')!.available).toBe(true);
    else expect(view(g, 'crime_op_smuggling')!.reason).toMatch(/customs/);
  });
});

describe('deep crime: arrest, trial and prison', () => {
  it('starts a structured custody term and advances it one month at a time', () => {
    const g = crook('custody-month-loop', 2);
    const crime = g.state.player.paths.crime;
    imprison(g.sim, 12);
    expect(crime.prison).toMatchObject({ facilityCategory: 'local', securityTier: 1, sentenceMonths: 12, monthsServed: 0, paroleEligibleMonth: 6 });
    const startDay = g.state.day;
    g.advance('year');
    // The adult step is seven days, so the final step may carry the calendar a few days past 30.
    expect(g.state.day - startDay).toBeLessThanOrEqual(40);
    expect(crime.prison!.monthsServed).toBeLessThanOrEqual(1);
    expect(listPathActions(g.sim).find((action) => action.id === 'prison_course')?.available).toBe(true);
    expect(runPathAction(g.sim, 'prison_course')).toHaveLength(1);
    expect(crime.prison!.educationCredits).toBe(35);
    g.state.day = crime.lastActionDay! + 31;
    expect(runPathAction(g.sim, 'prison_course')).toHaveLength(1);
    g.state.day = crime.lastActionDay! + 31;
    expect(runPathAction(g.sim, 'prison_course')).toHaveLength(1);
    expect(crime.prison!.certificates).toHaveLength(1);
    const restored = Game.load(g.save(), content).state.player.paths.crime.prison;
    expect(restored?.facilityCategory).toBe('local');
    expect(restored?.certificates).toHaveLength(1);
  });

  it('a lawyer first, then the plea; a top lawyer costs money and improves the odds', () => {
    const g = crook('lawyer', 3);
    const c = g.state.player.paths.crime;
    c.heat = 60;
    const arrest = arrestCard(g.sim);
    expect(arrest.choices.map((x) => x.id)).toEqual(['duty', 'brief', 'silk']);
    g.state.queue = [arrest];
    const money = g.state.player.money.units;
    resolvePathChoice(g.sim, arrest, 'silk');
    expect(g.state.player.money.units).toBeLessThan(money);
    expect(c.defence).toBe(2);
    expect(g.state.queue[1]!.eventId).toBe('path_trial');
  });

  it('disloyal crew talk; giving a name makes an enemy and a lighter sentence', () => {
    const g = crook('deal', 3);
    runPathAction(g.sim, 'crime_recruit');
    runPathAction(g.sim, 'crime_recruit');
    const c = g.state.player.paths.crime;
    c.crew![0]!.loyalty = 10;
    c.heat = 50;
    c.charge = 50;
    const arrest = arrestCard(g.sim);
    g.state.queue = [arrest];
    expect(resolvePathChoice(g.sim, arrest, 'duty')).toMatch(/statement/);
    expect(c.crew!.length).toBe(1);
    const informedOn = c.crew![0]!.npcId;
    const trial = trialCard(g.sim);
    expect(trial.choices.map((x) => x.id)).toContain('deal');
    resolvePathChoice(g.sim, trial, 'deal');
    expect(g.state.player.flags).toContain('informer');
    expect(g.state.npcs[informedOn]!.grudge).toBe(10);
  });

  it('prison: head down, factions, classes, an appeal, a parole board — and a record that closes doors', () => {
    const g = crook('prison', 2);
    const c = g.state.player.paths.crime;
    c.convictions = 3;
    c.heat = 90;
    c.charge = 90;
    const trial = trialCard(g.sim);
    resolvePathChoice(g.sim, trial, 'plead_guilty');
    expect(c.busy).toBe('prison');
    expect(c.prison).toBeDefined();
    next(g);
    const open = listPathActions(g.sim).filter((a) => a.available).map((a) => a.id);
    expect(open).toEqual(expect.arrayContaining(['prison_head_down', 'prison_alliance', 'prison_study', 'prison_appeal']));
    runPathAction(g.sim, 'prison_alliance');
    expect(c.prison!.alliance).toBe('faction');
    let parole;
    for (let i = 0; i < 400 && !parole && c.busy === 'prison'; i++) {
      g.state.day += 30;
      parole = tickPaths(g.sim).find((x) => x.eventId === 'path_parole');
    }
    expect(parole).toBeDefined();
    expect(parole!.choices.map((x) => x.id)).toEqual(['remorse', 'silent']);
    resolvePathChoice(g.sim, parole!, 'remorse');
    expect(g.state.player.flags).toContain('criminal_record');
    g.state.player.education.level = 3;
    expect(eligibleCareers(g.sim).map((x) => x.id)).not.toContain('teacher');
  });
});
