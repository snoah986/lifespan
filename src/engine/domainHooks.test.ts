import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { applyEffects, isEligible } from './events';
import { dayFromIso } from './calendar';
import { check, resolvePath } from './sim';
import { DOMAIN_ROOTS, STAT_TARGETS } from './domainHooks';
import type { Condition } from './conditionTypes';
import type { Effect } from './eventTypes';
import type { GameState } from './state';

const content = loadContentDir('content');

function fresh(seed = 'hooks'): Game {
  return Game.start(createLifeState(seed, { year: 1990, city: 'london' }, content), content);
}

/** Give the player every deep system at once, with mid-range numbers. */
function everything(s: GameState): void {
  s.syndicate = { name: 'The Firm', founded: s.day, invested: s.player.money, lieutenants: [{ npcId: 'l1', loyalty: 60, role: 'muscle' }, { npcId: 'l2', loyalty: 40, role: 'books' }], routes: { docks: 50 }, turf: 30, customsHeat: 20, informants: 1, pipeline: 1, rivalWar: { faction: 'Eastside', intensity: 40, since: s.day } };
  s.schemes = [{ id: 'sc1', kind: 'crypto_fund', started: s.day, partners: [{ npcId: 'p1', cut: 0.2, loyalty: 50, role: 'banker' }], playerCut: 0.8, take: s.player.money, heat: 30, status: 'running' }];
  s.ventures = { bribed: { officials: 1, judges: 2 }, last: {}, seq: 0 };
  s.politics = { bills: [], office: { officeId: 'uk_defence', party: 'Labour', from: s.day, portfolio: 'defence' }, terms: [], standing: { credibility: 50, approval: 50, party: 50, scandal: 10, rivals: 30 }, forces: { troops: 100, readiness: 50, morale: 50, loyalty: 50, budgetWeeks: 100 }, regime: { kind: 'dictatorship', since: s.day, martialLaw: false, purges: 0 } };
  s.player.football = { tier: 4, club: 'Thamesmead Athletic', joinedDay: s.day, focus: 'rest', doubleUp: false, form: 50, fatigue: 30, outDays: 0, buzz: 40, apps: 10, goals: 3, standouts: 1, trials: 0, trialsMissed: 0, releases: 0, progress: {}, trust: 50, mood: 60 } as never;
  s.royalty = { active: true, country: 'UK', house: 'Ashcombe', rank: 'heir', title: 'Prince', successionRank: 1, legitimacy: 60, publicApproval: 55, powers: 'ceremonial', scandals: 0, republicanPressure: 20, loyalistPressure: 40, marriedIn: false, disinherited: false, treasuryWeeks: 500 };
  s.business = { companies: [{ id: 'b1', name: 'Pixelmint', sector: 'tech', status: 'operating', public: false, reputation: 50, auditHeat: 10, staffMorale: 60, clout: 20, staff: 12 } as never], positions: [] };
  s.lifestyle = { items: [], stash: {} as never, blackmail: 1, clout: 10, parties: [], scrutiny: 10 };
  s.social = { accounts: [{ platformId: 'loop', status: 'active', followers: 12 } as never], dms: [], trends: {} };
}

const stat = (target: (typeof STAT_TARGETS)[number], delta: number): Effect => ({ type: 'stat', target, delta });

describe('domain hooks', () => {
  it('answers player.<domain>.* paths, and fails safe when the player is not in that system', () => {
    const g = fresh();
    const r = (p: string) => resolvePath(g.sim, {}, p);
    expect(r('player.syndicate.active')).toBe(false);
    expect(r('player.syndicate.turf')).toBeUndefined();
    expect(r('player.fraud.active')).toBe(false);
    expect(r('player.politics.inOffice')).toBe(false);
    expect(r('player.royalty.active')).toBe(false);
    expect(r('player.business.owner')).toBe(false);
    expect(r('player.bribed.judges')).toBe(0);
    expect(r('player.home.tenure')).toBeTypeOf('string');
    expect(check(g.sim, { path: 'player.syndicate.turf', op: '>=', value: 0 })).toBe(false);

    everything(g.state);
    expect(r('player.syndicate.active')).toBe(true);
    expect(r('player.syndicate.loyalty')).toBe(50);
    expect(r('player.syndicate.lieutenants')).toBe(2);
    expect(r('player.syndicate.atWar')).toBe(true);
    expect(r('player.fraud.heat')).toBe(30);
    expect(r('player.fraud.crypto')).toBe(true);
    expect(r('player.politics.portfolio')).toBe('defence');
    expect(r('player.forces.readiness')).toBe(50);
    expect(r('player.football.pro')).toBe(true);
    expect(r('player.royalty.approval')).toBe(55);
    expect(r('player.business.tech')).toBe(true);
    expect(r('player.bribed.judges')).toBe(2);
  });

  it('knows whose life has a smartphone, an account and a landlord in it (playtest bugs 27 and 28)', () => {
    const g = fresh('hooks-pocket');
    const s = g.state;
    const r = (p: string) => resolvePath(g.sim, {}, p);
    const told = ['daily_d_pile_on', 'daily_d_cracked_phone', 'daily_screen_cracked', 'dp_rent_nudge', 'daily_landlord_message'];
    s.day = dayFromIso('2028-02-03');
    s.player.birthDay = s.day - 22 * 366;
    const can = (id: string) => isEligible(g.sim, content.events.get(id)!);
    expect(r('player.phone.owned')).toBe(false);
    expect(told.filter(can)).toEqual([]);
    const phone = (deviceId: string, condition = 90) => { s.phone = { deviceId, boughtDay: s.day, condition, notifications: [] }; };
    phone('brick_mobile');
    expect(r('player.phone.owned')).toBe(true);
    expect(r('player.phone.smart')).toBe(false);
    expect(told.filter(can)).toEqual([]);
    phone('smartphone');
    expect(told.filter(can)).toEqual(['daily_d_cracked_phone', 'daily_screen_cracked']);
    phone('smartphone', 0);
    expect(r('player.phone.smart')).toBe(false);
    s.social = { accounts: [{ platformId: 'loop', status: 'active', followers: 12 } as never], dms: [], trends: {} };
    expect(told.filter(can)).toEqual(['daily_d_pile_on']);
    const none = { currency: 'GBP' as const, units: 0n };
    s.player.assets!.housing.tenure = 'renting';
    s.player.assets!.housing.tenancy = { kind: 'private', rentWeekly: none, depositHeld: none, arrearsWeeks: 0, arrearsOwed: none, startedDay: s.day, neighbourhood: s.player.neighbourhood };
    expect(told.filter(can)).toEqual(['daily_d_pile_on', 'dp_rent_nudge', 'daily_landlord_message']);
  });

  it('keeps streaming, podcasts and coins out of the years before them', () => {
    const g = fresh('hooks-era');
    for (const [id, year] of [['el_netflix_three_part_doc', 2013], ['el_defamation_writ_from_mp', 2012], ['el_podcast_final_confession', 2012], ['audit_crypto_rug', 2014], ['cm_kieran_platinum_payback', 2010], ['audit_party_leak', 2010]] as const) {
      const ev = content.lifeEvents.get(id)!;
      const gate = (ev.triggers as { all?: Condition[] }).all!.find((c) => (c as { path?: string }).path === 'year')!;
      g.state.day = dayFromIso(`${year - 1}-12-01`);
      expect(check(g.sim, gate), id).toBe(false);
      g.state.day = dayFromIso(`${year}-02-01`);
      expect(check(g.sim, gate), id).toBe(true);
    }
  });

  it('the stat effect nudges and clamps every target, and is a no-op without the system', () => {
    const g = fresh();
    const s = g.state;
    const before = JSON.stringify({ sy: s.syndicate, sc: s.schemes, p: s.politics, f: s.player.football, r: s.royalty, b: s.business });
    applyEffects(g.sim, STAT_TARGETS.map((t) => stat(t, 10)), {});
    expect(JSON.stringify({ sy: s.syndicate, sc: s.schemes, p: s.politics, f: s.player.football, r: s.royalty, b: s.business })).toBe(before);

    everything(s);
    applyEffects(g.sim, [stat('syndicate.turf', 50), stat('syndicate.turf', 50), stat('syndicate.loyalty', -50), stat('syndicate.loyalty', -50)], {});
    expect(s.syndicate!.turf).toBe(100);
    expect(s.syndicate!.lieutenants.every((l) => l.loyalty === 0)).toBe(true);
    applyEffects(g.sim, [stat('fraud.heat', 25), stat('politics.approval', -20), stat('forces.loyalty', 20), stat('football.form', 15), stat('royalty.approval', -20), stat('business.reputation', 10), stat('lifestyle.scrutiny', 5)], {});
    expect(s.schemes![0]!.heat).toBe(55);
    expect(s.politics!.forces!.loyalty).toBe(70);
    expect(s.player.football!.form).toBe(65);
    expect(s.royalty!.publicApproval).toBe(35);
    expect((s.business!.companies[0] as { reputation: number }).reputation).toBe(60);
    expect(s.lifestyle!.scrutiny).toBe(15);

    // Content can retire a bought judge but never buy one for free.
    applyEffects(g.sim, [stat('bribed.judges', 5)], {});
    expect(s.ventures!.bribed.judges).toBe(2);
    applyEffects(g.sim, [stat('bribed.judges', -1)], {});
    expect(s.ventures!.bribed.judges).toBe(1);
    // A wound-down scheme is out of reach.
    s.schemes![0]!.status = 'wound_down';
    applyEffects(g.sim, [stat('fraud.heat', 10)], {});
    expect(s.schemes![0]!.heat).toBe(55);
  });

  it('every player.<domain>.* path used by a content pack resolves when the player has that system', () => {
    const g = fresh('hooks-paths');
    everything(g.state);
    const domains = new Set<string>(DOMAIN_ROOTS);
    const paths = new Set<string>();
    const walk = (c: Condition | undefined): void => {
      if (!c || typeof c !== 'object') return;
      const o = c as Record<string, unknown>;
      if (typeof o.path === 'string' && domains.has(o.path.split('.')[1] ?? '')) paths.add(o.path);
      for (const k of ['all', 'any']) if (Array.isArray(o[k])) (o[k] as Condition[]).forEach(walk);
      if (o.not) walk(o.not as Condition);
    };
    for (const ev of content.events.values()) {
      walk(ev.when);
      for (const ch of ev.choices) { walk(ch.when); for (const o of ch.outcomes) walk(o.when); }
    }
    expect(paths.size).toBeGreaterThan(20);
    const unresolved = [...paths].filter((p) => resolvePath(g.sim, {}, p) === undefined);
    expect(unresolved).toEqual([]);
  });
});
