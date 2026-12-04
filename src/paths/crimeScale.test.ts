import { describe, expect, it } from 'vitest';
import { emptyPath, type PathState } from './types';
import {
  CRIME_TIERS,
  DOCTRINES,
  ENDGAME_OPTIONS,
  HEAT_STAGES,
  clearPrep,
  coalition,
  corruptionOffers,
  crimeTier,
  delegationCapacity,
  dirtyToCleanLabel,
  doctrineEffect,
  endgameOptions,
  factionsOf,
  heatStage,
  launderable,
  launderingRate,
  localBribeAvailable,
  opsecProtection,
  poachOdds,
  prepBonus,
  supplyEconomics,
  taskforceForms,
  taskforceRisk,
} from './crimeScale';

function path(over: Partial<PathState> = {}): PathState {
  return { ...emptyPath(), active: true, rank: 0, heat: 0, ...over };
}

describe('crime scale: tiers and delegation', () => {
  it('grows the tier with rank, headcount and fronts', () => {
    expect(crimeTier(path({ rank: 0 })).label).toBe('Street');
    expect(crimeTier(path({ rank: 2 })).label).toBe('Organised');
    expect(crimeTier(path({ rank: 4 })).label).toBe('Cartel');
    expect(crimeTier(path({ rank: 0, crew: [], fronts: [] })).label).toBe('Street');
    const crew = [1, 2, 3].map((n) => ({ npcId: `n${n}`, role: 'muscle' as const, loyalty: 60 }));
    expect(crimeTier(path({ rank: 1, crew })).index).toBeGreaterThanOrEqual(1);
    expect(crimeTier(path({ rank: 0, crimeScale: { ...path().crimeScale!, lieutenants: 1 } })).label).toBe('Organised');
  });

  it('caps lieutenants and squads by tier, not by ambition', () => {
    expect(delegationCapacity(path({ rank: 1 })).lieutenants).toBe(1);
    expect(delegationCapacity(path({ rank: 3 })).squads).toBe(4);
    expect(delegationCapacity(path({ rank: 4 }))).toEqual({ lieutenants: 6, squads: 8 });
    expect(CRIME_TIERS).toHaveLength(5);
  });

  it('turns doctrine into money, loyalty and control', () => {
    expect(DOCTRINES.tight.income).toBeLessThan(1);
    expect(DOCTRINES.hands_off.income).toBeGreaterThan(1);
    expect(DOCTRINES.hands_off.loyalty).toBeLessThan(0);
    expect(doctrineEffect(path({ crimeScale: { ...path().crimeScale!, doctrine: 'tight' } })).label).toBe('Tight grip');
    expect(doctrineEffect(path())).toBe(DOCTRINES.balanced);
  });

  it('adds prep beats up to a ceiling and clears them after a score', () => {
    const p = path({ rank: 2 });
    expect(prepBonus(p)).toBe(0);
    p.prep = { casing: 1, gear: 0, getaway: 0 };
    expect(prepBonus(p)).toBeCloseTo(0.04);
    p.prep = { casing: 3, gear: 3, getaway: 3 };
    expect(prepBonus(p)).toBeCloseTo(0.12);
    clearPrep(p);
    expect(prepBonus(p)).toBe(0);
  });
});

describe('crime scale: heat, opsec and taskforces', () => {
  it('walks the heat ladder through surveillance, raids and trial', () => {
    expect(heatStage(path({ heat: 0 })).label).toBe('On the radar');
    expect(heatStage(path({ heat: 30 })).label).toBe('Surveillance and wiretaps');
    expect(heatStage(path({ heat: 60 })).label).toBe('Raids and charges');
    expect(heatStage(path({ heat: 90 })).label).toBe('Bail, trial and sentence');
    expect(HEAT_STAGES[3]!.raidRisk).toBeGreaterThan(HEAT_STAGES[1]!.raidRisk);
  });

  it('pushes the stage up when a taskforce is watching', () => {
    const calm = path({ heat: 45 });
    const watched = path({ heat: 45, crimeScale: { ...path().crimeScale!, taskforce: true } });
    expect(heatStage(watched).index).toBeGreaterThan(heatStage(calm).index);
    expect(taskforceRisk(watched)).toBeGreaterThan(taskforceRisk(calm));
  });

  it('lets OpSec and safehouses cut the risk of a raid', () => {
    const exposed = path({ rank: 3, heat: 75 });
    const covered = path({
      rank: 3,
      heat: 75,
      crimeScale: { ...path().crimeScale!, safehouses: 2, opsec: { burners: 3, encryption: 3, sweeps: 2 } },
    });
    expect(opsecProtection(covered)).toBeGreaterThan(opsecProtection(exposed));
    expect(taskforceRisk(covered)).toBeLessThan(taskforceRisk(exposed));
  });

  it('forms a taskforce on sustained heat and only lets go after a long quiet spell', () => {
    expect(taskforceForms(path({ heat: 80 }), 0.01)).toBe(true);
    expect(taskforceForms(path({ heat: 20 }), 0.01)).toBe(false);
    const covered = path({ heat: 80, crimeScale: { ...path().crimeScale!, opsec: { burners: 6, encryption: 5, sweeps: 5 } } });
    expect(taskforceForms(covered, 0.01)).toBe(false);
    const active = path({ heat: 20, crimeScale: { ...path().crimeScale!, taskforce: true } });
    expect(taskforceForms(active, 0.95)).toBe(true);
    expect(taskforceForms(active, 0.5)).toBe(false);
  });
});

describe('crime scale: factions, supply and laundering', () => {
  it('reads a faction stance from its relation and spots coalitions', () => {
    const p = path({ crimeScale: { ...path().crimeScale!, factions: { kestrels: 40, docks: 35, brass: -80 } } });
    const views = factionsOf(p);
    expect(views.find((f) => f.id === 'brass')!.stance).toBe('hostile');
    expect(views.find((f) => f.id === 'docks')!.stance).toBe('friendly');
    expect(coalition(views)).toMatch(/Kestrels/);
    expect(poachOdds(views[0]!, p)).toBeGreaterThan(poachOdds(views[2]!, p));
  });

  it('tracks alliances and truces only until their expiry day', () => {
    const p = path({ crimeScale: {
      ...path().crimeScale!,
      factions: { kestrels: -80, docks: 35 },
      factionPacts: {
        kestrels: { kind: 'truce', until: 365 },
        docks: { kind: 'alliance', until: 730 },
      },
    } });
    expect(factionsOf(p, 364).find((f) => f.id === 'kestrels')!.diplomacy).toBe('truce');
    expect(factionsOf(p, 365).find((f) => f.id === 'kestrels')!.diplomacy).toBe('open_war');
    expect(factionsOf(p, 729).find((f) => f.id === 'docks')!.diplomacy).toBe('allied');
    expect(factionsOf(p, 730).find((f) => f.id === 'docks')!.diplomacy).toBe('neutral');
  });

  it('pays more on an import route, with more blowback on cut product', () => {
    const local = supplyEconomics('local', 80);
    const imported = supplyEconomics('import', 80);
    expect(imported.margin).toBeGreaterThan(local.margin);
    expect(supplyEconomics('local', 20).blowback).toBeGreaterThan(supplyEconomics('local', 80).blowback);
    expect(supplyEconomics('local', 20).margin).toBeGreaterThan(supplyEconomics('local', 80).margin);
  });

  it('launders only what fronts or clean companies can carry', () => {
    expect(launderingRate(path())).toBe(0);
    expect(launderable(path(), 10_000n)).toBe(0n);
    const fronts = path({ fronts: [{ kind: 'café', bought: 0 }, { kind: 'bar', bought: 0 }] });
    expect(launderingRate(fronts)).toBeGreaterThan(0.2);
    expect(launderable(fronts, 10_000n)).toBeGreaterThan(0n);
    expect(launderable(fronts, 10_000n)).toBeLessThan(10_000n);
    expect(dirtyToCleanLabel(0, 100)).toBe('All clean');
    expect(dirtyToCleanLabel(50, 50)).toBe('50% dirty');
  });
});

describe('crime scale: corruption, endgames and the bottom line', () => {
  it('offers serious leverage only at scale, and less of it under a taskforce', () => {
    const street = corruptionOffers(path({ rank: 1 }));
    expect(street.find((o) => o.id === 'port')!.available).toBe(false);
    const boss = corruptionOffers(path({ rank: 4, heat: 10 }));
    expect(boss.every((o) => o.available)).toBe(true);
    const pressed = corruptionOffers(path({ rank: 4, heat: 10, crimeScale: { ...path().crimeScale!, taskforce: true } }));
    expect(pressed[0]!.realOdds).toBeLessThan(boss[0]!.realOdds);
    const hot = corruptionOffers(path({ rank: 4, heat: 90 }));
    expect(hot.find((o) => o.id === 'port')!.available).toBe(false);
  });

  it('keeps local bribes for low heat only', () => {
    expect(localBribeAvailable(path({ heat: 10 }))).toBe(true);
    expect(localBribeAvailable(path({ heat: 60 }))).toBe(false);
    expect(localBribeAvailable(path({ heat: 10, crimeScale: { ...path().crimeScale!, taskforce: true } }))).toBe(false);
  });

  it('gates the endgame by scale and, for evidence, by heat', () => {
    const street = endgameOptions(path({ rank: 0, heat: 0 }));
    expect(street.find((o) => o.id === 'legit')!.available).toBe(false);
    expect(street.find((o) => o.id === 'exile')!.available).toBe(true);
    const boss = endgameOptions(path({ rank: 4, heat: 60 }));
    expect(boss.every((o) => o.available)).toBe(true);
    const cold = endgameOptions(path({ rank: 4, heat: 10 }));
    expect(cold.find((o) => o.id === 'evidence')!.available).toBe(false);
    expect(ENDGAME_OPTIONS.map((o) => o.id)).toEqual(['legit', 'exile', 'evidence', 'coup', 'succession']);
  });
});
