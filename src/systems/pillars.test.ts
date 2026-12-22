import { describe, expect, it, vi } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply, money } from '../engine/money';
import { createNpc } from '../engine/sim';
import type { Npc } from '../engine/state';
import { paths } from '../paths/paths';
import { computeParanoia, paranoiaSpill, seekRecovery, tickVices, useVice, viceState } from './vices';
import { attendParty, auditStash, buyStatus, hideCash, hostParty, partyTier, recoverCash, spendBlackmail, stashTotal, washCash } from './lifestyle';
import { HUBS, fleeAbroad, hubOf, moveCost, relocationBlocker, relocate, returnHome, taxRateBp, travelState } from './travel';
import { investInNpc, loyaltyOf, snitchRiskOf, tickNpcMemory } from './npcMemory';
import { groomHeir, heirPreview, heirSummary, legacyTitleFor, memoirEligible, releaseWork, transferHeir } from './memoir';
import { makeWill, settleEstate } from './estate';
import { weeklyCosts } from './finance';
import { chooseYouthTrack, finishYouth, takeYouthMoment, youthStage } from './youth';
import { buyProperty } from '../world/property';
import type { OwnedProperty } from '../engine/state';

const content = loadContentDir('content');

function adult(seed: string, age = 30, weeks = 40): Game {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(age * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), weeks);
  s.queue = [];
  return game;
}

function childOf(game: Game, age = 16): Npc {
  return createNpc(game.sim, game.sim.rng.npc, {
    birthDay: game.state.day - Math.round(age * 365.25),
    relation: 'child',
    bond: 'family',
    context: 'family',
  });
}

describe('vices, paranoia and recovery', () => {
  it('takes a vice for a lift, charges money and builds the habit', () => {
    const g = adult('vice-use');
    g.state.player.stress = 80;
    const before = g.state.player.money.units;
    const text = useVice(g.sim, 'party');
    expect(text.length).toBeGreaterThan(0);
    expect(g.state.player.money.units).toBeLessThan(before);
    expect(g.state.player.stress).toBeLessThan(80);
    expect(viceState(g.sim).addiction).toBeGreaterThan(0);
  });

  it('raises fitness on PEDs and can fail a test for an athlete', () => {
    const g = adult('vice-peds');
    g.state.player.paths.fame.active = true;
    g.state.player.paths.fame.lane = 'sports';
    const fitness = g.state.player.attributes.fitness;
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(true);
    useVice(g.sim, 'peds');
    expect(g.state.player.attributes.fitness).toBeGreaterThan(fitness);
    expect(viceState(g.sim).failedTests).toBe(1);
    expect(g.state.player.flags).toContain('failed_drug_test');
    vi.restoreAllMocks();
  });

  it('reduces addiction in rehab and clears injuries in a clinic', () => {
    const g = adult('vice-recovery', 35, 80);
    viceState(g.sim).addiction = 70;
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(false);
    seekRecovery(g.sim, 'rehab');
    expect(viceState(g.sim).addiction).toBeLessThan(70);
    viceState(g.sim).injuries.push({ id: 'injury-test', label: 'Broken hand', untilDay: g.state.day + 20, severity: 2 });
    seekRecovery(g.sim, 'clinic');
    expect(viceState(g.sim).injuries).toHaveLength(0);
    expect(g.state.player.flags).toContain('prime_extended');
    vi.restoreAllMocks();
  });

  it('computes paranoia from heat, cases and stress, and spills at the top end', () => {
    const g = adult('vice-paranoia');
    paths(g.sim).crime.active = true;
    paths(g.sim).crime.heat = 80;
    expect(computeParanoia(g.sim)).toBeGreaterThan(30);
    viceState(g.sim).paranoia = 90;
    expect(paranoiaSpill(g.sim, 0)).toBe(true);
  });

  it('ticks monthly without draining health every day', () => {
    const g = adult('vice-tick');
    viceState(g.sim).addiction = 80;
    const health = g.state.player.health;
    g.state.day += 30;
    tickVices(g.sim);
    expect(g.state.player.health).toBeLessThanOrEqual(health);
    const after = g.state.player.health;
    g.state.day += 1;
    tickVices(g.sim);
    expect(g.state.player.health).toBe(after);
  });
});

describe('lifestyle: status, stash and leverage', () => {
  it('buys status for clout and attractiveness', () => {
    const g = adult('life-status', 30, 100);
    const appearance = g.state.player.attributes.appearance;
    expect(buyStatus(g.sim, 'supercar')).toMatch(/clout/i);
    expect(g.state.lifestyle?.clout).toBeGreaterThan(0);
    expect(g.state.player.attributes.appearance).toBeGreaterThan(appearance);
    expect(buyStatus(g.sim, 'supercar')).toMatch(/already/i);
  });

  it('hides and recovers cash without minting money', () => {
    const g = adult('life-stash', 30, 50);
    const amount = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 5);
    const before = g.state.player.money.units;
    hideCash(g.sim, 'offshore', amount);
    expect(g.state.player.money.units).toBe(before - amount.units);
    expect(stashTotal(g.sim).units).toBe(amount.units);
    recoverCash(g.sim, 'offshore');
    expect(g.state.player.money.units).toBe(before);
    expect(stashTotal(g.sim).units).toBe(0n);
  });

  it('washes through a let property and takes the fee', () => {
    const g = adult('life-wash', 30, 400);
    expect(buyProperty(g.sim, 'flat', 'fixed', 'cash')).toMatch(/you buy/i);
    const amount = multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 5);
    const before = g.state.player.money.units;
    expect(washCash(g.sim, amount)).toMatch(/clean/i);
    expect(g.state.player.money.units).toBeLessThan(before);
    expect(g.state.player.flags).toContain('washed_cash');
  });

  it('seizes part of a stash under heat', () => {
    const g = adult('life-audit', 30, 60);
    hideCash(g.sim, 'buried', multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 10));
    paths(g.sim).crime.heat = 90;
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(true);
    auditStash(g.sim);
    expect(stashTotal(g.sim).units).toBeLessThan(multiply(g.sim.economy.averageWeeklyEarnings('UK', g.state.day), 10).units);
    vi.restoreAllMocks();
  });

  it('spends leverage to cool heat', () => {
    const g = adult('life-blackmail');
    g.state.lifestyle = { items: [], stash: { buried: money('GBP', 0n), crypto: money('GBP', 0n), offshore: money('GBP', 0n) }, blackmail: 40, clout: 0, parties: [] };
    paths(g.sim).crime.heat = 60;
    spendBlackmail(g.sim);
    expect(paths(g.sim).crime.heat).toBeLessThan(60);
    expect(g.state.lifestyle.blackmail).toBe(10);
  });
});

describe('lifestyle: VIP parties', () => {
  it('gates parties by status and allows hosting at the top tier', () => {
    const poor = adult('party-poor', 30, 2);
    expect(partyTier(poor.sim)).toBe(0);
    expect(hostParty(poor.sim, { guestTier: 'mixed', security: 'nda', vibe: 'networking', wildness: 1 })).toMatch(/more weight|closed/i);
    const rich = adult('party-rich', 35, 700);
    expect(partyTier(rich.sim)).toBeGreaterThanOrEqual(3);
  });

  it('hosts a clean party for clout, leverage and contacts', () => {
    const g = adult('party-clean', 35, 700);
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(false);
    const text = hostParty(g.sim, { guestTier: 'power', security: 'nda', vibe: 'networking', wildness: 1 });
    expect(text).toMatch(/clout/i);
    expect(g.state.lifestyle?.clout).toBeGreaterThan(0);
    expect(g.state.lifestyle?.blackmail).toBeGreaterThan(0);
    expect(g.state.lifestyle?.parties.at(-1)?.outcome).toBe('clean');
    vi.restoreAllMocks();
  });

  it('turns a wild party into a leak or a raid', () => {
    const g = adult('party-leak', 35, 700);
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValueOnce(true);
    vi.spyOn(g.sim.rng.events, 'next').mockReturnValueOnce(0.1);
    hostParty(g.sim, { guestTier: 'power', security: 'none', vibe: 'wild', wildness: 3 });
    expect(g.state.lifestyle?.parties.at(-1)?.outcome).toBe('leak');
    expect(g.state.player.flags).toContain('leaked_tape');
    vi.restoreAllMocks();
  });

  it('attends an afterparty and respects the monthly limit', () => {
    const g = adult('party-attend', 35, 300);
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(false);
    expect(attendParty(g.sim)).toMatch(/room|clout/i);
    expect(attendParty(g.sim)).toMatch(/last month/i);
    vi.restoreAllMocks();
  });

  it('can put the host in the back of a police car', () => {
    const g = adult('party-arrest', 35, 700);
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValueOnce(true);
    vi.spyOn(g.sim.rng.events, 'next').mockReturnValueOnce(0.8);
    hostParty(g.sim, { guestTier: 'underworld', security: 'none', vibe: 'wild', wildness: 3 });
    expect(g.state.lifestyle?.parties.at(-1)?.outcome).toBe('arrest');
    expect(g.state.player.flags).toContain('party_arrest');
    vi.restoreAllMocks();
  });
});

describe('travel and relocation', () => {
  it('taxes and extradition follow the base', () => {
    const g = adult('travel-base', 30, 100);
    expect(hubOf(g.sim).id).toBe('london');
    expect(taxRateBp(g.sim)).toBe(4000);
    expect(relocate(g.sim, 'dubai')).toMatch(/Dubai/i);
    expect(hubOf(g.sim).id).toBe('dubai');
    expect(taxRateBp(g.sim)).toBe(0);
    expect(travelState(g.sim).moves).toBe(1);
    expect(moveCost(g.sim).units).toBeGreaterThan(0n);
  });

  it('blocks an unaffordable move and a felony visa', () => {
    const poor = adult('travel-poor', 30, 5);
    expect(relocationBlocker(poor.sim, 'dubai')).toMatch(/weeks/i);
    const felon = adult('travel-felon', 30, 100);
    felon.state.player.flags.push('criminal_record');
    expect(relocationBlocker(felon.sim, 'new_york')).toMatch(/record/i);
    expect(relocationBlocker(felon.sim, 'dubai')).toMatch(/record/i);
  });

  it('flees to a bolt-hole and comes home when the heat is down', () => {
    const g = adult('travel-exile', 40, 300);
    paths(g.sim).crime.active = true;
    paths(g.sim).crime.heat = 70;
    expect(fleeAbroad(g.sim, 'safe_haven')).toMatch(/one-way/i);
    expect(travelState(g.sim).exile).toBe(true);
    expect(paths(g.sim).crime.heat).toBeLessThan(70);
    paths(g.sim).crime.heat = 10;
    expect(returnHome(g.sim)).toMatch(/home/i);
    expect(travelState(g.sim).exile).toBe(false);
  });

  it('applies the new base tax to weekly costs', () => {
    const g = adult('travel-tax', 30, 100);
    g.state.policyModifiers.incomeTaxBp = 2000;
    const london = weeklyCosts(g.sim).units;
    relocate(g.sim, 'dubai');
    expect(weeklyCosts(g.sim).units).toBeLessThan(london);
  });
});

describe('named NPC memory', () => {
  it('buys loyalty and lowers snitch risk', () => {
    const g = adult('npc-invest', 35, 20);
    const npc = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 35 * 365, bond: 'friend', context: 'other', relationship: 40 });
    npc.grudge = 30;
    const loyalty = loyaltyOf(npc);
    const risk = snitchRiskOf(g.sim, npc);
    expect(investInNpc(g.sim, npc.id)).toMatch(/remembers/i);
    expect(loyaltyOf(npc)).toBeGreaterThan(loyalty);
    expect(snitchRiskOf(g.sim, npc)).toBeLessThan(risk);
  });

  it('turns a neglected associate into an informant under heat', () => {
    const g = adult('npc-snitch', 40, 40);
    const npc = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 40 * 365, bond: 'friend', context: 'other', relationship: 5 });
    npc.grudge = 80;
    npc.loyalty = 10;
    npc.snitchRisk = 90;
    paths(g.sim).crime.active = true;
    paths(g.sim).crime.heat = 50;
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(true);
    tickNpcMemory(g.sim);
    expect(npc.arc).toBe('informant');
    expect(g.state.player.flags).toContain('crew_informant');
    vi.restoreAllMocks();
  });
});

describe('memoir, legacy and heir', () => {
  it('sells the story late in life and sets the title', () => {
    const g = adult('memoir-release', 70, 60);
    vi.spyOn(g.sim.rng.events, 'chance').mockReturnValue(false);
    expect(memoirEligible(g.sim)).toBeUndefined();
    const title = legacyTitleFor(g.sim);
    const before = g.state.player.money.units;
    expect(releaseWork(g.sim, 'memoir')).toMatch(/released/i);
    expect(g.state.player.money.units).toBeGreaterThan(before);
    expect(g.state.memoir?.works).toHaveLength(1);
    expect(g.state.memoir?.legacyTitle).toBeTruthy();
    expect(title.length).toBeGreaterThan(0);
    vi.restoreAllMocks();
  });

  it('grooms a child and reports the hand-off', () => {
    const g = adult('memoir-heir', 60, 60);
    const child = childOf(g, 17);
    expect(heirSummary(g.sim).ready).toBe(true);
    expect(groomHeir(g.sim, child.id)).toMatch(/take over|groomed/i);
    expect(g.state.memoir?.heirId).toBe(child.id);
    expect(g.state.memoir?.groomed).toBe(true);
    expect(g.state.player.flags).toContain('heir_groomed');
  });

  it('carries the will split, hidden cash, property and rivals to a groomed heir', () => {
    const g = adult('heir-packet', 30, 500);
    const child = childOf(g, 16);
    g.state.legacy.push({ id: child.id, name: `${child.firstName} ${child.surname}`, relation: 'child', generation: 1, birthDay: child.birthDay, parentId: g.state.player.id });
    g.state.memoir = { works: [], heirId: child.id, groomed: true };
    makeWill(g.sim, [child.id]);
    const property: OwnedProperty = { id: 'prop-heir', kind: 'flat', value: money('GBP', 20_000_000n), mortgage: money('GBP', 0n), rateType: 'fixed', rentWeekly: money('GBP', 20_000n), costsWeekly: money('GBP', 5_000n), bought: g.state.day };
    g.state.property = { owned: [property], manager: false };
    hideCash(g.sim, 'offshore', money('GBP', 500_000n));
    const rival = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.player.birthDay, context: 'other', bond: 'acquaintance', relationship: -20 });
    rival.grudge = 12;
    settleEstate(g.sim);
    const packet = transferHeir(g.sim);
    const record = g.state.legacy.find((member) => member.id === child.id)!;
    expect(packet?.heirId).toBe(child.id);
    expect(packet?.cash.units).toBeGreaterThan(0n);
    expect(record.willSplit?.units).toBe(packet?.cash.units);
    expect(record.stash?.units).toBe(500_000n);
    expect(record.properties).toHaveLength(1);
    expect(record.rivals?.some((entry) => entry.id === rival.id)).toBe(true);
    expect(heirPreview(g.sim).groomed).toBe(true);
  });
});

describe('snappy youth tracks', () => {
  it('picks a track and resolves exactly two moments', () => {
    const g = adult('youth-flow', 13, 5);
    g.state.player.schooling = { ...g.state.player.schooling!, youthTrack: undefined, youthMoments: [], youthDone: false };
    expect(youthStage(g.sim)).toBe('pick');
    expect(chooseYouthTrack(g.sim, 'academy')).toMatch(/academy/i);
    g.state.player.birthDay = g.state.day - Math.round(15 * 365.25);
    expect(youthStage(g.sim)).toBe('moment1');
    expect(takeYouthMoment(g.sim, 'push')).toMatch(/track/i);
    expect(takeYouthMoment(g.sim, 'push')).toMatch(/no defining moment/i);
    g.state.player.birthDay = g.state.day - Math.round(17 * 365.25);
    expect(youthStage(g.sim)).toBe('moment2');
    takeYouthMoment(g.sim, 'balance');
    g.state.player.birthDay = g.state.day - Math.round(18 * 365.25);
    finishYouth(g.sim);
    expect(youthStage(g.sim)).toBe('done');
    expect(g.state.player.schooling?.youthDone).toBe(true);
    expect(g.state.player.schooling?.nextStep).toBe('sports');
  });

  it('sets different attributes for each track', () => {
    for (const id of ['academics', 'street', 'trades'] as const) {
      const g = adult(`youth-${id}`, 13, 5);
      g.state.player.schooling = { ...g.state.player.schooling!, youthTrack: undefined, youthMoments: [], youthDone: false };
      const before = g.state.player.attributes.intelligence;
      chooseYouthTrack(g.sim, id);
      expect(g.state.player.schooling?.youthTrack).toBe(id);
      if (id === 'academics') expect(g.state.player.attributes.intelligence).toBe(before + 1);
    }
  });
});
