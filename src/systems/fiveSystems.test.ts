import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { add, multiply } from '../engine/money';
import { buildPrototype, launchProduct, raiseRound, startVenture, ventureMonthly } from './venture';
import { greenlight, signTalent, startStudio, studioMonthly } from './studio';
import { promoteService, runServiceOp, startService } from './service';
import {
  abdicate,
  claimThrone,
  coronate,
  marryIntoRoyalty,
  royalBirth,
  royalTick,
  suspendParliament,
} from './royalty';
import type { RoyaltyState } from '../engine/state';
import { homePrice } from './finance';
import { chooseTactic, resolveLawCase, reviewEvidence, startLawCareer, takeLawCase } from './law';
import { dateNight, divorce, moveIn, partnerWeeklyIncome, setFinances, setPrenup } from './partner';
import { CYCLE_LABELS, macroState, policyRateBp, tickMacro } from '../world/cycles';
import { proposeTo } from './dating';
import { politicsOf } from '../paths/politics';

const content = loadContentDir('content');

function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2000, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(40 * 365.25);
  s.player.health = 90;
  s.player.stress = 0;
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings(s.country, s.day), 500);
  s.queue = [];
  return game;
}

function politicsFor(game: Game): void {
  const s = game.state;
  s.politics = {
    bills: [],
    office: { officeId: 'uk_pm', party: 'Labour', from: s.day },
    terms: [{ officeId: 'uk_pm', party: 'Labour', from: s.day }],
    standing: { credibility: 70, approval: 55, party: 65, scandal: 0, rivals: 1 },
    forces: { troops: 40_000, readiness: 55, morale: 55, loyalty: 70, budgetWeeks: 8 },
    regime: { kind: 'dictatorship', since: s.day, martialLaw: false, purges: 0 },
  };
}

afterEach(() => vi.restoreAllMocks());

describe('royalty', () => {
  it('puts a royal birth in the line with visible rivals, and a minor gets a regency', () => {
    const game = adult('royal-birth');
    const state = royalBirth(game.sim);
    expect(state.active).toBe(true);
    expect(state.successionRank).toBeGreaterThanOrEqual(2);
    expect(state.line?.length).toBe(3);
    expect(state.powers).toBe('ceremonial');

    game.state.player.birthDay = game.state.day - Math.round(10 * 365.25);
    const result = coronate(game.sim);
    expect(result.ok).toBe(true);
    expect(game.state.royalty?.rank).toBe('monarch');
    expect(game.state.royalty?.regency?.untilDay).toBeGreaterThan(game.state.day);
    game.state.day = (game.state.royalty?.regency?.untilDay ?? game.state.day) + 1;
    royalTick(game.sim);
    expect(game.state.royalty?.regency).toBeUndefined();
  });

  it('marries into the house with a prenup and a consort title', () => {
    const game = adult('royal-marry');
    game.state.royalty = undefined;
    vi.spyOn(game.sim.rng.royalty, 'chance').mockReturnValue(true);
    const npc = Object.values(game.state.npcs)[0]!;
    npc.socialStatus = 'royalty';
    npc.relationship = 90;
    npc.bond = 'acquaintance';
    const result = marryIntoRoyalty(game.sim, npc.id, true);
    expect(result.ok).toBe(true);
    const royal = (game.state as unknown as { royalty?: RoyaltyState }).royalty;
    expect(royal?.marriedIn).toBe(true);
    expect(royal?.rank).toBe('consort');
    expect(game.state.partner?.prenup).toBe(true);
    expect(npc.bond).toBe('spouse');
  });

  it('crowns a dictator and keeps the throne only when the claim holds', () => {
    const game = adult('royal-claim');
    politicsFor(game);
    vi.spyOn(game.sim.rng.royalty, 'chance').mockReturnValue(true);
    const result = claimThrone(game.sim);
    expect(result.ok).toBe(true);
    expect(game.state.royalty?.powers).toBe('ruling');
    expect(game.state.royalty?.autocracy?.parliamentSuspended).toBe(true);
    expect(game.state.politics?.regime?.kind).toBe('dictatorship');
    expect(game.state.world?.sanctions?.length).toBeGreaterThan(0);
  });

  it('suspends Parliament on the UK autocratic path and abdicates cleanly', () => {
    const game = adult('royal-autocracy');
    politicsFor(game);
    royalBirth(game.sim);
    coronate(game.sim);
    const s = game.state;
    s.player.birthDay = s.day - Math.round(40 * 365.25);
    const r = s.royalty as RoyaltyState;
    r.loyalistPressure = 70;
    r.republicanPressure = 60;
    s.policyModifiers.unrestBp = 1500;
    politicsOf(game.sim).forces.loyalty = 70;
    vi.spyOn(game.sim.rng.royalty, 'chance').mockReturnValue(true);
    const coup = suspendParliament(game.sim);
    expect(coup.ok).toBe(true);
    expect(s.royalty?.powers).toBe('ruling');
    expect(s.royalty?.autocracy?.parliamentSuspended).toBe(true);
    expect(abdicate(game.sim).ok).toBe(true);
    expect(s.royalty?.rank).toBe('royal');
    expect(s.royalty?.autocracy).toBeUndefined();
  });
});

describe('playable law cases', () => {
  it('works evidence, tactic, witness and leverage into a verdict', () => {
    const game = adult('law-case');
    const s = game.state;
    expect(startLawCareer(game.sim).ok).toBe(true);
    expect(takeLawCase(game.sim, 'criminal').ok).toBe(true);
    const c = s.law!.activeCase!;
    expect(c.evidence.length).toBe(4);
    expect(reviewEvidence(game.sim, c.evidence[0]!.id).ok).toBe(true);
    expect(reviewEvidence(game.sim, c.evidence[1]!.id).ok).toBe(true);
    expect(chooseTactic(game.sim, 'trial').ok).toBe(true);
    const before = s.player.money.units;
    vi.spyOn(game.sim.rng.legal, 'next').mockReturnValue(0);
    const verdict = resolveLawCase(game.sim);
    expect(verdict.ok).toBe(true);
    expect(s.law?.wins).toBe(1);
    expect(s.law?.activeCase?.stage).toBe('closed');
    expect(s.player.money.units).toBeGreaterThan(before);
  });

  it('refuses a plea in a civil case', () => {
    const game = adult('law-civil');
    startLawCareer(game.sim);
    takeLawCase(game.sim, 'civil');
    expect(chooseTactic(game.sim, 'plea').ok).toBe(false);
  });
});

describe('tech, studio and service ladders', () => {
  it('launches a product, takes an angel round and dilutes the founder', () => {
    const game = adult('venture');
    expect(startVenture(game.sim, 'Shiftly', 'shift scheduling', true).ok).toBe(true);
    expect(buildPrototype(game.sim).ok).toBe(true);
    vi.spyOn(game.sim.rng.venture, 'int').mockReturnValue(600);
    expect(launchProduct(game.sim).ok).toBe(true);
    const v = game.state.venture!;
    expect(v.stage).toBe('launched');
    expect(v.users).toBeGreaterThan(0);
    expect(raiseRound(game.sim, 'angel').ok).toBe(true);
    expect(v.equityPct).toBe(92);
    expect(v.boardControl).toBe(96);
    ventureMonthly(game.sim);
    expect(v.users).toBeGreaterThan(0);
  });

  it('signs talent, greenlights a release and pays out', () => {
    const game = adult('studio');
    vi.spyOn(game.sim.rng.showbiz, 'chance').mockReturnValue(true);
    expect(startStudio(game.sim, 'label', 'Second Take').ok).toBe(true);
    expect(signTalent(game.sim, 'pop').ok).toBe(true);
    const studio = game.state.studio!;
    const talent = studio.roster[0]!;
    const before = game.state.player.money.units;
    expect(greenlight(game.sim, 'album', talent.id, 4, 2).ok).toBe(true);
    studio.projects[0]!.readyDay = game.state.day;
    vi.spyOn(game.sim.rng.showbiz, 'next').mockReturnValue(0.6);
    studioMonthly(game.sim);
    expect(studio.projects[0]!.status).toBe('released');
    expect(game.state.player.money.units).toBeGreaterThan(before);
  });

  it('runs intelligence operations, gains intel and promotes on merit', () => {
    const game = adult('service');
    expect(startService(game.sim, 'intel').ok).toBe(true);
    vi.spyOn(game.sim.rng.service, 'chance').mockReturnValue(true);
    expect(runServiceOp(game.sim, 'gathering').ok).toBe(true);
    expect(runServiceOp(game.sim, 'covert').ok).toBe(true);
    const svc = game.state.service!;
    expect(svc.intel).toBeGreaterThan(30);
    svc.ops = 5;
    expect(promoteService(game.sim).ok).toBe(true);
    expect(svc.rank).toBe(1);
  });
});

describe('partner hub', () => {
  it('moves in, shares money, earns from a working partner and splits on divorce', () => {
    const game = adult('partner');
    const s = game.state;
    const npc = Object.values(s.npcs)[0]!;
    npc.bond = 'partner';
    npc.relationship = 75;
    expect(moveIn(game.sim).ok).toBe(true);
    expect(s.partner?.living).toBe('together');
    expect(dateNight(game.sim).ok).toBe(true);
    expect(setFinances(game.sim, 'joint').ok).toBe(true);
    expect(setPrenup(game.sim, true).ok).toBe(true);
    expect(s.partner?.prenup).toBe(true);
    expect(s.partner?.strain).toBeGreaterThanOrEqual(0);
    expect(partnerWeeklyIncome(game.sim).units).toBeGreaterThanOrEqual(0n);
    const before = s.player.money.units;
    const split = divorce(game.sim);
    expect(split.ok).toBe(true);
    expect(s.player.money.units).toBeLessThan(before);
    expect(npc.bond).toBe('ex_partner');
  });

  it('proposes at 55% affection and creates the partner state', () => {
    const game = adult('proposal');
    const s = game.state;
    const npc = Object.values(s.npcs)[0]!;
    npc.bond = 'partner';
    npc.sex = s.player.sex === 'female' ? 'male' : 'female';
    npc.metDay = s.day - 400;
    npc.relationship = 60;
    npc.socialStatus = 'comfortable';
    npc.deathDay = undefined;
    const text = proposeTo(game.sim, npc.id);
    expect(text).toContain('says yes');
    expect(npc.bond).toBe('spouse');
    expect(s.partner).toBeDefined();
  });
});

describe('living economy', () => {
  it('turns to a wartime economy when a war is running, with real rate and wage effects', () => {
    const game = adult('macro-war');
    const s = game.state;
    expect(macroState(s).cycle).toBe('boom');
    const boomRate = policyRateBp(game.sim);
    s.world = {
      ...s.world,
      wars: [{ target: 'Argentina', startedDay: s.day - 40, endedDay: undefined } as never],
    };
    const notes = tickMacro(game.sim);
    expect(notes.length).toBe(1);
    expect(macroState(s).cycle).toBe('wartime');
    expect(CYCLE_LABELS.wartime).toBe('Wartime economy');
    expect(policyRateBp(game.sim)).toBeGreaterThan(boomRate);
    expect(macroState(s).wageBp).toBeGreaterThan(0);
  });

  it('moves property prices and job odds with the cycle', () => {
    const game = adult('macro-property');
    const boom = game.sim.economy.averageHousePrice(game.state.country, game.state.day, game.state.city)!;
    game.state.world = {
      ...game.state.world,
      economy: { cycle: 'crash', sinceDay: game.state.day, confidence: 20, rateBp: -150, wageBp: -200, propertyBp: -300, marketBp: -300, businessBp: -250, heatBp: 200 },
    };
    const crash = game.sim.economy.averageHousePrice(game.state.country, game.state.day, game.state.city)!;
    expect(crash.units).toBe(boom.units);
    expect(homePrice(game.sim).units).toBeLessThan(boom.units);
  });
});
