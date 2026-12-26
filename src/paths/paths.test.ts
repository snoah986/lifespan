import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { HIDDEN_ATTRIBUTE_IDS, attributeLabel } from '../engine/attributes';
import { createLifeState } from '../engine/creation';
import { applyEffects } from '../engine/events';
import { Game, hashActionPolicy, hashPolicy, playToEnd } from '../engine/game';
import { check as checkCondition } from '../engine/sim';
import type { Condition } from '../engine/conditionTypes';
import { canLookForWork, startJob } from '../systems/career';
import { weeklyCosts, weeklyIncome } from '../systems/finance';
import { deserialiseState, serialiseState } from '../engine/state';
import { recordCrimeCase, setCaseStatus } from '../engine/justiceLedger';
import { listPathActions, resolvePathChoice, resolveTrialSession, runPathAction, spyMissionAccess, tickPaths, yearlyPaths } from './paths';
import { migratePaths, rankTitle } from './types';
import { CAREERS } from '../data/careers';
import { ensureStreets } from '../world/streets';

const content = loadContentDir('content');
const check = (game: Game, cond: Condition) => checkCondition(game.sim, cond);
const serialiseCheck = (game: Game) => serialiseState(game.state);

/** A game whose player is `age` today, out of education (with the given qualification level). */
function adult(seed: string, opts: { year?: number; age?: number; city?: 'london' | 'new_york'; level?: 0 | 1 | 2 | 3; sex?: 'male' | 'female' } = {}): Game {
  const game = Game.start(createLifeState(seed, { year: opts.year ?? 1950, city: opts.city ?? 'london' }, content), content);
  const s = game.state;
  const p = s.player;
  p.birthDay = s.day - Math.round((opts.age ?? 25) * 365.25) - 10;
  p.education = { ...p.education, stage: 'finished', level: opts.level ?? 1 };
  p.health = 90;
  if (opts.sex) p.sex = opts.sex;
  s.queue = [];
  return game;
}

/** Move the clock and clear any action cooldowns. */
function later(game: Game, days: number): void {
  game.state.day += days;
}

const act = (game: Game, id: string) => {
  const cards = runPathAction(game.sim, id);
  expect(cards.length, `${id} should be available: ${listPathActions(game.sim).find((a) => a.id === id)?.reason}`).toBeGreaterThan(0);
  return cards;
};

describe('save migration', () => {
  it('turns the old 0–100 counters into inactive path records', () => {
    const paths = migratePaths({ crime: 12, fame: 0, military: 40, intelligence: 0 });
    expect(paths.crime).toMatchObject({ active: false, rank: 0, standing: 12 });
    expect(paths.fame.standing).toBe(0);
    expect(paths.military.standing).toBe(40);
    const game = adult('migrate');
    const old = JSON.parse(game.save()) as { player: { paths: unknown } };
    old.player.paths = { crime: 5, fame: 0, military: 0, intelligence: 0 };
    const loaded = deserialiseState(JSON.stringify(old));
    expect(loaded.player.paths.crime.standing).toBe(5);
    expect(typeof loaded.player.paths.crime).toBe('object');
  });
});

describe('crime', () => {
  it('does not convict a player when a trial has neither evidence nor witnesses', () => {
    const game = adult('trial-needs-evidence');
    const caseFile = recordCrimeCase(game.sim, { crimeType: 'robbery' });
    setCaseStatus(game.sim, caseFile.caseId, 'charged');
    const text = resolveTrialSession(game.sim, { verdict: 'convicted', sentenceMultiplier: 1 }, false);
    expect(text).toMatch(/no evidence or witness/i);
    expect(caseFile.status).toBe('acquitted');
    expect(game.state.player.flags).not.toContain('criminal_record');
    expect(game.state.player.paths.crime.convictions ?? 0).toBe(0);
  });
  it('builds a stash and heat, launders it for less, and enforces one move a month', () => {
    const game = adult('crime-basic');
    act(game, 'crime_join');
    const c = game.state.player.paths.crime;
    expect(c.active).toBe(true);
    expect(listPathActions(game.sim).find((a) => a.id === 'crime_job')?.available).toBe(false);
    later(game, 30);
    act(game, 'crime_job');
    expect(c.heat).toBeGreaterThan(0);
    later(game, 30);
    if (c.stash!.units === 0n) {
      act(game, 'crime_job');
      later(game, 30);
    }
    const stash = c.stash!.units;
    const before = game.state.player.money.units;
    if (stash > 0n) {
      // Laundering needs a front or a clean business (the Crime tab's Heat & Stash rules); a café cleans part of it.
      c.fronts = [{ kind: 'café', bought: game.state.day }];
      act(game, 'crime_launder');
      expect(c.stash!.units).toBeLessThan(stash);
      const gained = game.state.player.money.units - before;
      expect(gained).toBeGreaterThan(0n);
      expect(gained).toBeLessThan(stash);
    }
  });

  it('arrests a hot criminal, and a guilty plea on a serious charge means prison: no wage, no job search, no moves', () => {
    const game = adult('crime-arrest');
    startJob(game.sim, CAREERS[0]!.id);
    act(game, 'crime_join');
    const c = game.state.player.paths.crime;
    c.heat = 100;
    c.rank = 3;
    recordCrimeCase(game.sim, { crimeType: 'burglary', forensicClues: ['trace evidence'] }); // no charge without evidence
    let arrest;
    for (let i = 0; i < 200 && !arrest; i++) arrest = tickPaths(game.sim).find((card) => card.eventId === 'path_arrest');
    expect(arrest).toBeDefined();
    expect(arrest!.choices[0]!.id).toBe('duty');
    // Step 1: the lawyer. Step 2 (queued after the arrest card): the plea.
    game.state.queue = [arrest!];
    resolvePathChoice(game.sim, arrest!, 'duty');
    const trial = game.state.queue[1]!;
    expect(trial.eventId).toBe('path_trial');
    expect(trial.choices.map((x) => x.id)).toEqual(['plead_guilty', 'fight', 'deal', 'lean']);
    c.convictions = 2; // a record makes a custodial sentence certain
    const text = resolvePathChoice(game.sim, trial, 'plead_guilty');
    expect(text).toMatch(/sentence/);
    expect(c.busy).toBe('prison');
    expect(game.state.player.job).toBeUndefined();
    expect(weeklyIncome(game.sim).units).toBe(0n);
    expect(weeklyCosts(game.sim).units).toBe(0n);
    expect(canLookForWork(game.sim)).toBe(false);
    // Only prison life is open while inside.
    expect(listPathActions(game.sim).filter((a) => a.available).every((a) => a.group === 'Prison')).toBe(true);
    game.state.day += 31; // a month on (the arrest month's move was already used)
    expect(listPathActions(game.sim).some((a) => a.id === 'prison_head_down' && a.available)).toBe(true);
    expect(game.state.inbox.some((m) => m.subject === 'Notice of sentence')).toBe(true);
    game.state.day = c.busyUntil!;
    const released = tickPaths(game.sim).find((card) => card.eventId === 'path_prison');
    expect(released?.title).toBe('Released on licence');
    expect(c.licence?.monthsRemaining).toBeGreaterThan(0);
    expect(c.busy).toBeUndefined();
    const licenceBefore = c.licence!.monthsRemaining;
    expect(listPathActions(game.sim).find((a) => a.id === 'licence_check_in')?.available).toBe(true);
    expect(runPathAction(game.sim, 'licence_check_in')).toHaveLength(1);
    expect(c.licence!.monthsRemaining).toBe(licenceBefore - 1);
  });

  it('records a new underworld figure in the World State at the top of the ladder', () => {
    const game = adult('crime-top', { city: 'new_york' });
    act(game, 'crime_join');
    const c = game.state.player.paths.crime;
    c.rank = 4;
    c.standing = 100;
    tickPaths(game.sim);
    expect(c.rank).toBe(4); // the organised end needs people: nobody runs it alone
    c.crew = [1, 2, 3].map((i) => ({ npcId: `none${i}`, role: 'driver' as const, loyalty: 70 }));
    tickPaths(game.sim);
    expect(c.rank).toBe(5);
    expect(game.state.brokenAnchors).toContain('crime_syndicate_new_york');
  });
});

describe('fame', () => {
  it('raises scandals from press heat, and a backlash leaves the way open for a comeback', () => {
    const game = adult('fame');
    act(game, 'fame_start');
    const f = game.state.player.paths.fame;
    f.rank = 3;
    f.heat = 100;
    let scandal;
    for (let i = 0; i < 100 && !scandal; i++) scandal = tickPaths(game.sim).find((card) => card.eventId === 'path_scandal');
    expect(scandal).toBeDefined();
    const repBefore = f.reputation!;
    resolvePathChoice(game.sim, scandal!, 'apologise');
    expect(f.reputation).toBeGreaterThan(repBefore);
    f.reputation = 5;
    const cards = tickPaths(game.sim);
    expect(cards.some((card) => card.title === 'Backlash')).toBe(true);
    expect(f.fallen).toBe(true);
    expect(f.rank).toBe(2);
    later(game, 30);
    expect(listPathActions(game.sim).find((a) => a.id === 'fame_comeback')?.available).toBe(true);
  });

  it('pays royalties on top of a wage once the player has made a name', () => {
    const game = adult('fame-money');
    act(game, 'fame_start');
    const base = weeklyIncome(game.sim).units;
    game.state.player.paths.fame.rank = 4;
    expect(weeklyIncome(game.sim).units).toBeGreaterThan(base);
  });
});

describe('military', () => {
  it('keeps a serious street injury from starting or continuing a military posting', () => {
    const game = adult('army-injury-block', { age: 20 });
    const m = game.state.player.paths.military;
    m.active = true;
    m.track = 'enlisted';
    const streets = ensureStreets(game.sim)!.st;
    streets.lastingInjuries = [{
      id: 'street_injury_1', kind: 'limited_breathing', day: game.state.day,
      recoveryUntilDay: game.state.day + 60, followUp: 'due',
    }];
    expect(listPathActions(game.sim).find((action) => action.id === 'military_deploy')).toMatchObject({
      available: false,
      reason: expect.stringMatching(/serious injury/),
    });
    m.busy = 'deployment';
    m.busyUntil = game.state.day + 120;
    m.heat = 100;
    tickPaths(game.sim);
    expect(m.busy).toBe('deployment');
    expect(m.successes).toBe(0);
  });

  it('replaces a civilian job with service pay, deploys, comes home, and pensions a long career', () => {
    const game = adult('army', { age: 20 });
    startJob(game.sim, CAREERS[0]!.id);
    act(game, 'military_enlist');
    const m = game.state.player.paths.military;
    expect(game.state.player.job).toBeUndefined();
    expect(m.track).toBe('enlisted');
    expect(canLookForWork(game.sim)).toBe(false);
    expect(weeklyIncome(game.sim).units).toBeGreaterThan(0n);
    // Recruit training lasts twelve real weeks before a first field posting is available.
    for (let week = 0; week < 12; week++) {
      later(game, 7);
      tickPaths(game.sim);
    }
    act(game, 'military_deploy');
    expect(m.busy).toBe('deployment');
    expect(listPathActions(game.sim).filter((a) => a.path === 'military').every((a) => !a.available)).toBe(true);
    for (let i = 0; i < 8 && m.busy; i++) {
      later(game, 30);
      tickPaths(game.sim);
    }
    if (m.active) {
      expect(m.busy).toBeUndefined();
      m.joinedDay = game.state.day - 13 * 366;
      later(game, 30);
      act(game, 'military_leave');
      expect(m.pensioned).toBe(true);
      expect(m.veteran).toBe(true);
      expect(game.state.inbox.some((x) => x.subject === 'Service pension')).toBe(true);
    } else {
      expect(m.disability).toBe(true); // invalided out on the tour
    }
  });

  it('sends an officer through forty-four weeks of school before the commission (playtest bug 49)', () => {
    const game = adult('sandhurst', { age: 21, level: 3 });
    const m = () => game.state.player.paths.military;
    for (let i = 0; i < 6 && !m().active; i++) { act(game, 'military_commission'); later(game, 31); }
    expect(m().track).toBe('officer');
    const joined = m().joinedDay!;
    expect(rankTitle('military', m(), 'uk')).toBe('Officer Cadet');
    expect(listPathActions(game.sim).find((a) => a.id === 'military_deploy')).toMatchObject({ available: false, reason: expect.stringMatching(/officer school/) });
    let done: string | undefined;
    for (let i = 0; i < 14 && !done; i++) {
      later(game, 30);
      done = tickPaths(game.sim).find((c) => c.title === 'Commissioned')?.title;
    }
    expect(done).toBeDefined();
    expect(game.state.day - joined).toBeGreaterThanOrEqual(44 * 7);
    expect(rankTitle('military', m(), 'uk')).toBe('Second Lieutenant');
    expect(game.state.log.some((entry) => entry.title === 'Commissioned' && entry.text.includes('Second Lieutenant'))).toBe(true);
  });

  it('calls up eighteen-year-old men for National Service and asks at the end whether they will sign on', () => {
    const game = adult('national-service', { age: 18, year: 1950, sex: 'male' });
    const cards = yearlyPaths(game.sim);
    const callUp = cards.find((card) => card.eventId === 'path_call_up');
    expect(callUp).toBeDefined();
    resolvePathChoice(game.sim, callUp!, 'report');
    const m = game.state.player.paths.military;
    expect(m.active && m.conscript).toBe(true);
    expect(listPathActions(game.sim).find((a) => a.id === 'military_leave')?.available).toBe(false);
    game.state.day = m.serviceUntil!;
    const end = tickPaths(game.sim).find((card) => card.eventId === 'path_service_end');
    expect(end).toBeDefined();
    resolvePathChoice(game.sim, end!, 'demob');
    expect(m.active).toBe(false);
  });
});

describe('intelligence', () => {
  it('keeps briefings for serving intelligence staff and gives everybody else a plain reason', () => {
    const civilian = adult('intel-access-civilian');
    expect(spyMissionAccess(civilian.sim)).toEqual({ allowed: false, reason: 'Only serving intelligence staff can take a mission briefing.' });
    const officer = adult('intel-access-serving', { level: 3 });
    applyEffects(officer.sim, [{ type: 'path', path: 'intelligence', join: true }], {});
    expect(spyMissionAccess(officer.sim)).toEqual({ allowed: true });
  });

  it('will not take anyone with a conviction, and needs clearance to climb', () => {
    const crook = adult('intel-crook', { level: 3 });
    applyEffects(crook.sim, [{ type: 'path', path: 'crime', conviction: true }], {});
    expect(listPathActions(crook.sim).find((a) => a.id === 'intel_apply')?.reason).toMatch(/criminal record/);

    const game = adult('intel', { level: 3 });
    applyEffects(game.sim, [{ type: 'path', path: 'intelligence', join: true }], {});
    const i = game.state.player.paths.intelligence;
    expect(i.active).toBe(true);
    i.rank = 1;
    i.standing = 100;
    i.rankSince = game.state.day - 20 * 365;
    for (let n = 0; n < 200; n++) tickPaths(game.sim);
    expect(i.rank).toBe(1); // rank 2 needs Secret clearance
    i.clearance = 1;
    i.standing = 100;
    for (let n = 0; n < 400 && i.rank === 1; n++) tickPaths(game.sim);
    expect(i.rank).toBe(2);
  });

  it('runs a field assignment to its end', () => {
    const game = adult('intel-field', { level: 3 });
    applyEffects(game.sim, [{ type: 'path', path: 'intelligence', join: true }], {});
    act(game, 'intel_assignment');
    const i = game.state.player.paths.intelligence;
    expect(i.busy).toBe('assignment');
    game.state.day = i.busyUntil!;
    const back = tickPaths(game.sim);
    expect(back.length).toBeGreaterThan(0);
    expect(i.busy).toBeUndefined();
    const mission = i.missionLog?.find((entry) => entry.id === i.activeMissionId || entry.completedDay === game.state.day);
    expect(mission).toBeDefined();
    expect(mission?.method.length).toBeGreaterThan(10);
    expect(mission?.result).not.toBe('open');
    expect(mission?.completedDay).toBe(game.state.day);
    expect(Game.load(game.save(), content).state.player.paths.intelligence.missionLog).toEqual(i.missionLog);
  });
});

describe('content and conditions', () => {
  it('exposes path state to conditions', () => {
    const game = adult('conditions');
    expect(check(game, { path: 'player.paths.crime.active', op: '==', value: false })).toBe(true);
    act(game, 'crime_join');
    expect(check(game, { path: 'player.paths.crime.active', op: '==', value: true })).toBe(true);
    expect(check(game, { path: 'player.paths.crime.rank', op: '>=', value: 0 })).toBe(true);
    expect(check(game, { path: 'player.paths.intelligence.busy', op: '==', value: 'none' })).toBe(true);
  });

  it('maps the legacy life_path effect onto the path systems', () => {
    const game = adult('legacy-effect');
    applyEffects(game.sim, [{ type: 'life_path', path: 'fame', delta: 10 }], {});
    expect(game.state.player.paths.fame.active).toBe(true);
    expect(game.state.player.paths.fame.standing).toBe(20);
  });
});

describe('whole lives with path personas', () => {
  it('are deterministic and never name a hidden trait', () => {
    const run = () => playToEnd(Game.start(createLifeState('persona:13', { year: 1958 }, content), content), hashPolicy('p'), 20000, hashActionPolicy('observer'));
    const a = run();
    const b = run();
    expect(serialiseCheck(a)).toBe(serialiseCheck(b));
    const hidden = HIDDEN_ATTRIBUTE_IDS.map((id) => attributeLabel(id).toLowerCase());
    const pathEvents = new Set((content.events ? [...content.events.values()] : []).filter((e) => /^(crime|fame|military|intel)/.test(e.id)).map((e) => e.id));
    const text = a.state.log
      .filter((l) => l.eventId && (l.eventId.startsWith('path_') || pathEvents.has(l.eventId)))
      .map((l) => `${l.title} ${l.text}`.toLowerCase())
      .join('\n');
    for (const label of hidden) expect(text.includes(label), label).toBe(false);
  });
});
