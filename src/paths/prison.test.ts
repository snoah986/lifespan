import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { money } from '../engine/money';
import { imprison, inPrison, listPathActions, paths, runPathAction } from './paths';
import { releaseOnLicence } from './crime';

const content = loadContentDir('content');

function inmate(seed: string, year = 1995): Game {
  const game = Game.start(createLifeState(seed, { year, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.queue = [];
  imprison(game.sim, 12);
  paths(game.sim).crime.lastActionDay = undefined;
  return game;
}

describe('prison: drone contraband', () => {
  it('offers the drone inside and never outside', () => {
    const inside = inmate('drone-inside', 2016);
    expect(inPrison(inside.sim)).toBe(true);
    expect(listPathActions(inside.sim).some((action) => action.id === 'prison_drone')).toBe(true);
    const free = Game.start(createLifeState('drone-free', { year: 2016, city: 'london' }, content), content);
    expect(listPathActions(free.sim).some((action) => action.id === 'prison_drone')).toBe(false);
  });

  it('lands contraband, credit and heat on success', () => {
    const g = inmate('drone-success', 2016);
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(true);
    const prison = paths(g.sim).crime.prison!;
    const cards = runPathAction(g.sim, 'prison_drone');
    expect(cards).toHaveLength(1);
    expect(prison.contraband).toBe(2);
    expect(prison.commissary!.units).toBeGreaterThan(0n);
    expect(prison.prisonHeat).toBeGreaterThan(10);
    expect(prison.behaviourRecord.infractions).toBe(0);
    vi.restoreAllMocks();
  });

  it('costs behaviour and adds segregation when the drone is caught', () => {
    const g = inmate('drone-fail', 2016);
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(false);
    const prison = paths(g.sim).crime.prison!;
    const before = prison.behaviour;
    runPathAction(g.sim, 'prison_drone');
    expect(prison.contraband).toBe(0);
    expect(prison.behaviour).toBeLessThan(before);
    expect(prison.behaviourRecord.infractions).toBe(1);
    expect(prison.behaviourRecord.solitaryDays).toBe(3);
    vi.restoreAllMocks();
  });
});

describe('prison: fresh-out stash checks', () => {
  it('searches the property, records contraband as a licence violation and clears it', () => {
    const g = inmate('release-search');
    const prison = paths(g.sim).crime.prison!;
    prison.contraband = 2;
    g.state.player.money = money(g.state.player.money.currency, 0n);
    releaseOnLicence(g.sim, true);
    expect(inPrison(g.sim)).toBe(false);
    expect(prison.contraband).toBe(0);
    expect(paths(g.sim).crime.licence!.violations).toBe(1);
    expect(paths(g.sim).crime.licence!.monthsRemaining).toBeGreaterThan(0);
    expect(g.state.inbox.some((mail) => /finding at the gate/i.test(mail.subject))).toBe(true);
    expect(g.state.log.some((line) => line.title === 'Searched at the gate')).toBe(true);
  });

  it('returns clean property when there is nothing to find', () => {
    const g = inmate('release-clean');
    releaseOnLicence(g.sim, true);
    expect(paths(g.sim).crime.licence!.violations).toBe(0);
    expect(g.state.inbox.some((mail) => /property returned/i.test(mail.subject))).toBe(true);
  });

  it('can restrain part of the stash without emptying it', () => {
    const g = inmate('release-stash');
    const c = paths(g.sim).crime;
    c.stash = money(g.state.player.money.currency, 1_000_000n);
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(true);
    releaseOnLicence(g.sim, true);
    expect(c.stash!.units).toBe(650_000n);
    expect(g.state.inbox.some((mail) => /proceeds of crime/i.test(mail.subject))).toBe(true);
    expect(g.state.log.some((line) => line.title === 'Stash restrained')).toBe(true);
    vi.restoreAllMocks();
  });
});
