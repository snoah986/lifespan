import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { week } from '../engine/depthState';
import { deserialiseState, serialiseState } from '../engine/state';
import { resolveSyndicateCard, startSyndicate, syndicateMove, syndicateMoves, syndicateStarts, tickSyndicate } from './syndicate';
import { resolveFraudCard, schemeBlocker, schemeDef, startScheme, sweetenPartners, tickFraud } from './fraud';
import { bribeOfficial, draftBill, politicsOf, whipBill, whipOdds } from './politics';
import { monthlyPower, resolvePowerChoice } from './powerCards';
import { joinPath } from './effects';
import { paths } from './paths';
import { crimeBrief } from './crimeBrief';
import { applyEffects } from '../engine/events';
import { startJob } from '../systems/career';

const content = loadContentDir('content');

function adult(seed: string, opts: { weeks?: number; age?: number; year?: number } = {}): Game {
  const game = Game.start(createLifeState(seed, { year: opts.year ?? 1975, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round((opts.age ?? 40) * 365.25) - 20;
  s.player.money = multiply(week(game.sim), opts.weeks ?? 50);
  s.queue = [];
  return game;
}

/** The syndicate is the top of the ladder (docs/CRIME_REDESIGN.md): only somebody who already runs things may found one. */
function boss(seed: string, opts: { weeks?: number; age?: number; year?: number } = {}): Game {
  const game = adult(seed, opts);
  joinPath(game.sim, 'crime');
  paths(game.sim).crime.rank = 3;
  return game;
}

const tagged = (rows: { tags: string[] }[]) => rows.every((r) => r.tags.length > 0);

function seat(g: Game, officeId: string, portfolio?: 'defence'): void {
  politicsOf(g.sim).office = { officeId, party: 'Labour', from: g.state.day, ...(portfolio ? { portfolio } : {}) };
}

describe('bankrolled syndicates', () => {
  it('needs serious capital; a takeover brings lieutenants, routes, rank and a rival war', () => {
    const poor = boss('syn-poor', { weeks: 100 });
    expect(syndicateStarts(poor.sim)[0]!.reason).toMatch(/Needs/);
    const stranger = adult('syn-stranger', { weeks: 4000 });
    expect(syndicateStarts(stranger.sim)[0]!.reason).toMatch(/Money alone/);
    expect(startSyndicate(stranger.sim, 'found')).toMatch(/Money alone/);
    expect(stranger.state.syndicate).toBeUndefined();
    const g = boss('syn', { weeks: 4000 });
    expect(startSyndicate(g.sim, 'takeover')).toMatch(/yours/);
    const syn = g.state.syndicate!;
    expect(syn.lieutenants).toHaveLength(3);
    expect(syn.routes.port).toBeGreaterThan(0);
    expect(syn.rivalWar).toBeDefined();
    expect(paths(g.sim).crime.active).toBe(true);
    expect(paths(g.sim).crime.rank).toBeGreaterThanOrEqual(4);
    expect(paths(g.sim).crime.crimeScale?.lieutenants).toBe(3);
  });

  it('money comes in each month, split between laundered cash and the stash; fronts widen the pipeline', () => {
    const g = boss('syn-tick', { weeks: 4000 });
    startSyndicate(g.sim, 'found');
    const stash = paths(g.sim).crime.stash?.units ?? 0n;
    tickSyndicate(g.sim);
    expect(paths(g.sim).crime.stash!.units).toBeGreaterThan(stash);
    expect(syndicateMove(g.sim, 'front')).toMatch(/pipeline grows/);
    expect(g.state.syndicate!.pipeline).toBe(1);
    expect(syndicateMoves(g.sim).find((m) => m.id === 'route')!.reason).toMatch(/one big order a month/i);
    expect(tagged(syndicateMoves(g.sim))).toBe(true);
  });

  it('informants open a case, enough heat brings the raid, and a bought judge throws it out', () => {
    const g = boss('syn-raid', { weeks: 4000 });
    startSyndicate(g.sim, 'takeover');
    const syn = g.state.syndicate!;
    syn.informants = 4;
    syn.customsHeat = 90;
    paths(g.sim).crime.heat = 95;
    let raid;
    for (let i = 0; i < 24 && !raid; i++) {
      g.state.day += 30;
      raid = tickSyndicate(g.sim);
    }
    expect(g.state.justiceLedger!.some((c) => c.crimeType === 'trafficking')).toBe(true);
    expect(raid?.eventId).toBe('syndicate_raid');
    // A syndicate can buy a judge without holding office.
    vi.spyOn(g.sim.rng.political, 'chance').mockReturnValue(true);
    expect(bribeOfficial(g.sim, 'judge').ok).toBe(true);
    vi.restoreAllMocks();
    expect(g.state.ventures!.bribed.judges).toBe(1);
    expect(resolveSyndicateCard(g.sim, raid!, 'fight_it')).toMatch(/judge/);
    expect(g.state.ventures!.bribed.judges).toBe(0);
  });
});

describe('the crime brief sees the syndicate', () => {
  it('counts syndicate raid odds and points a boss at the informant', () => {
    const g = boss('syn-brief', { weeks: 4000 });
    startSyndicate(g.sim, 'takeover');
    g.state.syndicate!.informants = 2;
    const brief = crimeBrief(g.sim);
    expect(brief.raidRisk).toBeGreaterThanOrEqual(0.08);
    expect(brief.nextStep).toMatch(/informant/);
    g.state.syndicate!.informants = 0;
    expect(crimeBrief(g.sim).nextStep).toMatch(/orders open this month/);
  });
});

describe('partnered white-collar fraud', () => {
  it('schemes need something real behind them', () => {
    const g = adult('fraud-gates', { weeks: 1000, year: 1975 });
    expect(schemeBlocker(g.sim, schemeDef('shell_invoicing')!)).toMatch(/company/);
    expect(schemeBlocker(g.sim, schemeDef('crypto_fund')!)).toMatch(/2014/);
    expect(schemeBlocker(g.sim, schemeDef('rigged_tender')!)).toMatch(/office/);
    seat(g, 'uk_councillor');
    expect(schemeBlocker(g.sim, schemeDef('rigged_tender')!)).toBeUndefined();
  });

  it('partners raise the take and cool the heat, but a stingy cut makes them talk', () => {
    const g = adult('fraud', { weeks: 2000 });
    expect(startScheme(g.sim, 'insider_ring', 2, 0.9)).toMatch(/2 insiders/);
    const scheme = g.state.schemes![0]!;
    expect(scheme.partners).toHaveLength(2);
    expect(scheme.partners.every((p) => p.loyalty < 50)).toBe(true);
    const cash = g.state.player.money.units;
    tickFraud(g.sim);
    expect(g.state.player.money.units).toBeGreaterThan(cash);
    expect(sweetenPartners(g.sim, scheme.id)).toMatch(/keep 80%/);
    let card;
    for (let i = 0; i < 40 && !card; i++) {
      g.state.day += 30;
      scheme.partners[0]!.loyalty = 5;
      card = tickFraud(g.sim);
    }
    expect(card?.eventId).toMatch(/fraud_/);
    expect(g.state.justiceLedger!.some((c) => c.crimeType === 'fraud')).toBe(true);
    const before = g.state.player.money.units;
    resolveFraudCard(g.sim, card!, 'self_report');
    expect(scheme.status).toBe('exposed');
    expect(g.state.player.money.units).toBeLessThan(before);
  });

  it('round-trips through a save, and drops the old draft shape instead of misreading it', () => {
    const g = boss('fraud-save', { weeks: 4000 });
    startSyndicate(g.sim, 'found');
    startScheme(g.sim, 'tax_grant', 1, 0.7);
    const restored = deserialiseState(serialiseState(g.state));
    expect(restored.syndicate?.invested.units).toBe(g.state.syndicate!.invested.units);
    expect(restored.schemes?.[0]?.partners).toHaveLength(1);
    const legacy = JSON.parse(serialiseState(g.state)) as Record<string, unknown>;
    legacy.syndicate = { active: true, routes: 2, tier: 1 };
    legacy.fraud = { active: true };
    const old = deserialiseState(JSON.stringify(legacy));
    expect(old.syndicate).toBeUndefined();
    expect('fraud' in old).toBe(false);
  });
});

describe('emigration', () => {
  it('keeps a scheme’s running total in pounds after the player moves to New York', () => {
    const g = adult('ventures-emigrate', { weeks: 4000 });
    startJob(g.sim, 'office_clerk');
    startScheme(g.sim, 'tax_grant', 1, 0.7);
    tickFraud(g.sim);
    applyEffects(g.sim, [{ type: 'emigrate', city: 'new_york' }], {});
    expect(g.state.player.money.currency).toBe('USD');
    g.state.day += 30;
    expect(() => monthlyPower(g.sim)).not.toThrow();
    expect(g.state.schemes![0]!.take.currency).toBe('GBP');
    expect(g.state.schemes![0]!.take.units).toBeGreaterThan(0n);
  });
});

describe('whip modes', () => {
  it('a deal buys better odds at a price; a free vote costs nothing when it falls', () => {
    const g = adult('whip', { weeks: 500 });
    seat(g, 'uk_mp');
    const id = draftBill(g.sim, { title: 'Renters Bill', area: 'housing', direction: 'tenants', discipline: 50 });
    expect(whipOdds(g.sim, id, 'deal')).toBeGreaterThan(whipOdds(g.sim, id, 'whip'));
    expect(whipOdds(g.sim, id, 'free')).toBeLessThan(whipOdds(g.sim, id, 'whip'));
    const p = politicsOf(g.sim);
    const party = p.standing.party;
    const rivals = p.standing.rivals;
    vi.spyOn(g.sim.rng.political, 'chance').mockReturnValue(false);
    expect(whipBill(g.sim, id, 'free')).toBe(false);
    vi.restoreAllMocks();
    expect(p.standing.party).toBe(party);
    expect(p.standing.rivals).toBe(rivals);
    const deal = draftBill(g.sim, { title: 'Second Renters Bill', area: 'housing', direction: 'tenants', discipline: 50 });
    const cash = g.state.player.money.units;
    whipBill(g.sim, deal, 'deal');
    expect(g.state.player.money.units).toBeLessThan(cash);
    expect(p.bills.find((b) => b.id === deal)!.whip).toBe('deal');
  });
});

describe('political crises as cards', () => {
  it('a collapsing Prime Minister faces a confidence vote and can resign', () => {
    const g = adult('confidence', { weeks: 100 });
    seat(g, 'uk_pm');
    politicsOf(g.sim).standing.approval = 5;
    let card;
    for (let i = 0; i < 24 && !card; i++) {
      g.state.day += 30;
      politicsOf(g.sim).standing.approval = 5;
      card = monthlyPower(g.sim)[0];
    }
    expect(card?.eventId).toBe('power_confidence');
    expect(card?.title).toMatch(/no confidence/);
    resolvePowerChoice(g.sim, card!, 'resign');
    expect(g.state.politics!.office).toBeUndefined();
  });

  it('a defence secretary with a run-down force gets incidents to answer for', () => {
    const g = adult('incident', { weeks: 100 });
    seat(g, 'uk_defence', 'defence');
    const p = politicsOf(g.sim);
    let card;
    for (let i = 0; i < 60 && !card; i++) {
      g.state.day += 30;
      p.forces.readiness = 0;
      p.forces.morale = 0;
      card = monthlyPower(g.sim)[0];
    }
    expect(card?.eventId).toBe('power_defence_incident');
    const credibility = p.standing.credibility;
    resolvePowerChoice(g.sim, card!, 'inquiry');
    expect(p.standing.credibility).toBeGreaterThan(credibility);
  });

  it('a life with no office, syndicate or scheme gets nothing and keeps no ledger', () => {
    const g = adult('quiet');
    for (let i = 0; i < 12; i++) {
      g.state.day += 30;
      expect(monthlyPower(g.sim)).toEqual([]);
    }
    expect(g.state.ventures).toBeUndefined();
  });
});
