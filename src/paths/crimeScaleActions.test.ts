import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { money, multiply } from '../engine/money';
import { listPathActions, runPathAction } from './paths';
import { bigScoreCard, crimeStatus, resolveScoreCall } from './crime';
import { ensureScale } from './crimeScale';

const content = loadContentDir('content');

function crook(seed: string, rank = 3): Game {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(28 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 1 };
  s.player.health = 90;
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), 300);
  const c = s.player.paths.crime;
  c.active = true;
  c.rank = rank;
  c.joinedDay = s.day;
  c.standing = 50;
  c.heat = 10;
  c.crew = [
    { npcId: 'mate-a', role: 'driver', loyalty: 75, nerve: 60 },
    { npcId: 'mate-b', role: 'muscle', loyalty: 70, nerve: 55 },
    { npcId: 'mate-c', role: 'fixer', loyalty: 65, nerve: 50 },
  ];
  s.queue = [];
  s.day += 31;
  return game;
}

const view = (g: Game, id: string) => listPathActions(g.sim).find((a) => a.id === id);

describe('crime at scale: status and delegation', () => {
  it('reads tier, heat stage, cash split and headcount for the strip', () => {
    const g = crook('status');
    const status = crimeStatus(g.sim);
    expect(status.tier.label).toBe('Syndicate');
    expect(status.stage.label).toBe('On the radar');
    expect(status.headcount).toBe(3);
    expect(status.dirty.units).toBe(0n);
    expect(status.safehouses).toBe(0);
  });

  it('grows headcount and command reach when a lieutenant is made', () => {
    const g = crook('lieutenant');
    const c = g.state.player.paths.crime;
    ensureScale(c).lieutenants = 0;
    const promotion = view(g, 'crime_promote_lieutenant')!;
    expect(promotion.available).toBe(true);
    runPathAction(g.sim, 'crime_promote_lieutenant');
    expect(c.crimeScale?.lieutenants).toBe(1);
    expect(c.crimeScale?.squads).toBe(5);
    expect(c.crew?.filter((m) => m.lieutenant)).toHaveLength(1);
  });

  it('returns money from delegated squads and shifts loyalty by doctrine', () => {
    const g = crook('delegate');
    const c = g.state.player.paths.crime;
    const scale = ensureScale(c);
    scale.lieutenants = 1;
    scale.squads = 6;
    scale.turf = 60;
    scale.doctrine = 'hands_off';
    c.stash = money('GBP', 0n);
    runPathAction(g.sim, 'crime_delegate');
    expect(c.stash!.units).toBeGreaterThan(0n);
    expect(c.crew?.filter((m) => m.lieutenant).every((m) => m.loyalty >= 0)).toBe(true);
  });
});

describe('crime at scale: laundering, heat and leverage', () => {
  it('launders part of the stash through fronts into clean money', () => {
    const g = crook('launder');
    const s = g.state;
    const c = s.player.paths.crime;
    c.fronts = [{ kind: 'café', bought: s.day }, { kind: 'bar', bought: s.day }];
    c.stash = money('GBP', 100_000n);
    const cleanBefore = s.player.money.units;
    const dirtyBefore = c.stash.units;
    runPathAction(g.sim, 'crime_launder');
    expect(c.stash!.units).toBeLessThan(dirtyBefore);
    expect(s.player.money.units).toBeGreaterThan(cleanBefore);
  });

  it('will not launder without a front or a clean company', () => {
    const g = crook('launder-none');
    const c = g.state.player.paths.crime;
    c.stash = money('GBP', 50_000n);
    expect(view(g, 'crime_launder')).toBeUndefined();
  });

  it('blocks local bribes once the heat is up and offers serious leverage only at scale', () => {
    const hot = crook('bribes');
    hot.state.player.paths.crime.heat = 60;
    expect(view(hot, 'crime_bribe')!.reason).toMatch(/too hot/i);
    const street = crook('leverage-street', 1);
    street.state.player.paths.crime.heat = 10;
    expect(view(street, 'crime_leverage_port')).toBeUndefined();
    const boss = crook('leverage-boss', 4);
    boss.state.player.paths.crime.heat = 10;
    expect(view(boss, 'crime_leverage_port')!.available).toBe(true);
    boss.state.player.paths.crime.heat = 90;
    expect(view(boss, 'crime_leverage_port')!.reason).toMatch(/too hot/i);
  });

  it('runs a big score into a mid-score call that decides money and heat', () => {
    const g = crook('score-call', 2);
    const c = g.state.player.paths.crime;
    c.stash = money('GBP', 0n);
    const heat = c.heat;
    bigScoreCard(g.sim);
    expect(c.pendingScore).toBeDefined();
    resolveScoreCall(g.sim, 'quiet');
    expect(c.pendingScore).toBeUndefined();
    expect(c.stash!.units).toBeGreaterThan(0n);
    expect(c.heat).toBeGreaterThan(heat);
    expect(c.prep).toEqual({ casing: 0, gear: 0, getaway: 0 });
  });
});

describe('crime at scale: heat escalation', () => {
  it('moves the strip through the heat ladder as police attention rises', () => {
    const g = crook('heat-ladder');
    const c = g.state.player.paths.crime;
    const stages = [0, 30, 60, 90].map((heat) => {
      c.heat = heat;
      return crimeStatus(g.sim).stage.label;
    });
    expect(stages).toEqual(['On the radar', 'Surveillance and wiretaps', 'Raids and charges', 'Bail, trial and sentence']);
  });

  it('adds taskforce pressure on top of high heat', () => {
    const g = crook('taskforce');
    const c = g.state.player.paths.crime;
    c.heat = 45;
    const calm = crimeStatus(g.sim).raidRisk;
    ensureScale(c).taskforce = true;
    const watched = crimeStatus(g.sim);
    expect(watched.taskforce).toBe(true);
    expect(watched.raidRisk).toBeGreaterThan(calm);
  });

  it('offers a defensive turf action during open war and resolves the risk', () => {
    const g = crook('defend-turf');
    const c = g.state.player.paths.crime;
    ensureScale(c).factions.brass = -75;
    const action = view(g, 'crime_faction_defend');
    expect(action?.available).toBe(true);
    const cards = runPathAction(g.sim, 'crime_faction_defend', { score: 1, completed: true, played: true, masteryGain: 0, incidents: [] });
    expect(cards).toHaveLength(1);
    expect(c.crimeScale?.turf).toBeGreaterThanOrEqual(0);
    expect(c.crimeScale?.turf).toBeLessThanOrEqual(100);
  });
});
