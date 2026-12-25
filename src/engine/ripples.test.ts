import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game, hashPolicy, playToEnd } from './game';
import { multiply } from './money';
import { monthlyRipples } from './ripples';
import { recordAnnal } from './annals';
import { estateValue } from './worth';
import { netWorth } from './sim';
import { foundBusiness } from '../world/business';
import { startCampaign } from '../paths/politics';
import { PATH_SESSIONS } from './sessions';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 1960 }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25) - 10;
  s.player.education = { ...s.player.education, stage: 'finished', level: 1 };
  s.queue = [];
  return game;
}

function withEverything(seed: string): Game {
  const game = adult(seed);
  const s = game.state;
  const awe = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
  s.player.money = multiply(awe, 200);
  foundBusiness(game.sim, 'Harbour Coffee', 'hospitality', multiply(awe, 40));
  startCampaign(game.sim, { officeId: 'uk_councillor', district: 'Lewisham', planks: ['housing'], funding: 'grassroots', groundGame: 60, media: 40 });
  Object.assign(s.player.paths.fame, { active: true, reputation: 55, heat: 10, clout: 20, fanbase: 20 });
  monthlyRipples(game.sim); // first sight: nothing is retroactive
  return game;
}

describe('cross-system ripples', () => {
  it('a conviction reaches the business, the press and the campaign, once', () => {
    const game = withEverything('ripple-conviction');
    const s = game.state;
    const company = s.business!.companies[0]!;
    const before = { rep: company.reputation, audit: company.auditHeat, fameRep: s.player.paths.fame.reputation!, press: s.player.paths.fame.heat, support: s.politics!.campaign!.support };
    s.player.paths.crime.convictions = 1;
    monthlyRipples(game.sim);
    expect(company.reputation).toBeLessThan(before.rep);
    expect(company.auditHeat).toBeGreaterThan(before.audit);
    expect(s.player.paths.fame.reputation!).toBeLessThan(before.fameRep);
    expect(s.player.paths.fame.heat).toBeGreaterThan(before.press);
    expect(s.politics!.campaign!.support).toBeLessThan(before.support);
    expect(s.ripples!.some((r) => r.from === 'justice' && r.to.includes('politics'))).toBe(true);
    const repAfter = company.reputation;
    monthlyRipples(game.sim);
    expect(company.reputation).toBeGreaterThanOrEqual(repAfter - 2); // only the gentle monthly drift, not a second hit
    expect(s.ripples!.filter((r) => r.title === 'A record follows you')).toHaveLength(1);
  });

  it('does not replay old convictions when a save first meets the ripple engine', () => {
    const game = adult('ripple-old');
    game.state.player.paths.crime.convictions = 2;
    monthlyRipples(game.sim);
    expect(game.state.ripples ?? []).toHaveLength(0);
  });

  it('a passed business bill improves the player’s margins', () => {
    const game = withEverything('ripple-bill');
    const s = game.state;
    const company = s.business!.companies[0]!;
    const margin = company.marginBp;
    s.politics!.bills.push({ id: 'bill_x', title: 'Enterprise Bill', area: 'economy', direction: 'growth', clauses: ['economy', 'growth'], lobby: ['business'], discipline: 60, approval: 60, status: 'passed', day: s.day });
    monthlyRipples(game.sim);
    expect(company.marginBp).toBe(margin + 150);
    monthlyRipples(game.sim);
    expect(company.marginBp).toBe(margin + 150);
  });

  it('a large estate pays an upkeep', () => {
    const game = adult('ripple-upkeep');
    const s = game.state;
    const awe = game.sim.economy.averageWeeklyEarnings(s.country, s.day);
    s.player.money = multiply(awe, 52 * 30);
    const before = s.player.money.units;
    monthlyRipples(game.sim);
    expect(s.player.money.units).toBeLessThan(before);
    expect(s.player.money.units).toBeGreaterThan((before * 99n) / 100n);
  });

  it('never reads an RNG stream', () => {
    const game = withEverything('ripple-rng');
    const rng = JSON.stringify(Object.fromEntries(Object.entries(game.sim.rng).map(([k, r]) => [k, r.getState()])));
    game.state.player.paths.crime.convictions = 1;
    game.state.player.paths.fame.heat = 90;
    monthlyRipples(game.sim);
    expect(JSON.stringify(Object.fromEntries(Object.entries(game.sim.rng).map(([k, r]) => [k, r.getState()])))).toBe(rng);
  });
});

describe('annals', () => {
  it('records one snapshot per birthday and one at death', () => {
    const game = playToEnd(Game.start(createLifeState('annals-life', { year: 1950 }, content), content), hashPolicy('annals'));
    const annals = game.state.annals!;
    expect(annals.length).toBeGreaterThan(10);
    const ages = annals.map((a) => a.age);
    expect(new Set(ages).size).toBe(ages.length);
    expect(ages).toEqual([...ages].sort((a, b) => a - b));
    expect(annals.at(-1)!.day).toBe(game.state.player.deathDay);
  });

  it('estate value includes business equity on top of household net worth', () => {
    const game = withEverything('annals-estate');
    const s = game.state;
    expect(estateValue(game.sim).units).toBeGreaterThan(netWorth(s.player).units);
    recordAnnal(game.sim, 30);
    recordAnnal(game.sim, 30);
    expect(s.annals!.filter((a) => a.age === 30)).toHaveLength(1);
  });
});

describe('themed military sessions', () => {
  it('prefer games that skin as an ops room or a security interview', () => {
    // Drill and patrols have no game of their own: they settle on ability rather than borrow a factory line.
    expect(PATH_SESSIONS.military_course).toBeUndefined();
    expect(PATH_SESSIONS.military_commission!.skin).toMatch(/military.*security/);
    expect(PATH_SESSIONS.intel_apply!.archetypes[0]).toBe('interrogation_vetting');
  });
});
