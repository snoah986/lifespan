import { describe, expect, it } from 'vitest';
import { createLifeState } from './creation';
import { continueAsHeir } from './heir';
import { deserialiseState, serialiseState } from './state';
import { pounds } from './money';
import { dayFromIso } from './calendar';
import { createNpc, type Sim } from './sim';
import { createRng } from './rng';
import { loadContentDir } from '../content/loader';
import { recordFamilyDebt } from '../systems/family';

const content = loadContentDir('content');

describe('generation handover', () => {
  it('continues as the chosen adult heir with their inheritance and keeps family, stash and rivals', () => {
    const state = createLifeState('heir-handover', { year: 1950 }, content);
    const parentId = state.player.id;
    state.day = dayFromIso('2025-06-01');
    state.ended = true;
    state.player.flags.push('criminal_record');
    state.player.paths.crime.convictions = 2;
    const child = createNpc({ state } as Sim, createRng('heir-handover', 'npc'), {
      birthDay: dayFromIso('1995-01-01'), relation: 'child', bond: 'family', context: 'family',
    });
    child.firstName = 'Casey';
    child.surname = 'Future';
    child.lifePath = 'music';
    child.inheritance = pounds(2400);
    state.player.assets = {
      housing: { tenure: 'owned', homeValue: pounds(900), mortgageBalance: pounds(0), rateType: 'fixed', yearsLeft: 0 },
      savings: pounds(120), indexFund: pounds(30), pensionPot: pounds(50), lastValuationDay: state.day,
    };
    state.property = {
      manager: false,
      owned: [{ id: 'family-flat', kind: 'flat', value: pounds(300), mortgage: pounds(100), rateType: 'variable', rentWeekly: pounds(10), costsWeekly: pounds(2), bought: state.day }],
    };
    const rivalId = Object.keys(state.npcs)[0]!;
    state.lifestyle = { items: ['watch'], stash: { buried: pounds(5), crypto: pounds(7), offshore: pounds(9) }, blackmail: 0, clout: 10, parties: [] };
    state.justiceLedger = [{ caseId: 'old-case', crimeType: 'fraud', city: 'london', year: 2020,
      perpetratorIds: [parentId], stolenAmount: pounds(50), forensicClues: [], witnessIds: [], status: 'convicted' }];

    state.partner = { living: 'together', finances: 'joint', prenup: false, strain: 40 };

    state.workLife = { jobs: [{ careerId: 'nurse', startedDay: 0 }] };

    const next = continueAsHeir(state, child.id);
    expect(next.partner).toBeUndefined();
    expect(next.workLife).toBeUndefined();
    expect(next.player.id).toBe(child.id);
    expect(next.player.firstName).toBe('Casey');
    expect(next.player.money).toEqual(pounds(1100));
    expect(next.player.assets?.housing.tenure).toBe('owned');
    expect(next.player.assets?.savings).toEqual(pounds(120));
    expect(next.property?.owned).toHaveLength(1);
    expect(next.player.paths.crime.convictions).toBeUndefined();
    expect(next.player.flags).not.toContain('criminal_record');
    expect(next.player.schooling?.youthTrack).toBe('street');
    expect(next.npcs[child.id]).toBeUndefined();
    expect(next.npcs[rivalId]).toBeDefined();
    expect(next.lifestyle?.stash.offshore).toEqual(pounds(9));
    expect(next.justiceLedger?.[0]?.perpetratorIds).toEqual([parentId]);
    expect(next.ended).toBe(false);
    expect(next.log.at(-1)?.title).toBe('A new chapter');
    const loaded = deserialiseState(serialiseState(next));
    expect(loaded.player.id).toBe(child.id);
    expect(loaded.player.money).toEqual(pounds(1100));
    expect(loaded.player.assets?.savings).toEqual(pounds(120));
  });

  it('rejects a minor, dead person, or non-heir', () => {
    const state = createLifeState('heir-guard', { year: 2000 }, content);
    state.ended = true;
    expect(() => continueAsHeir(state, Object.keys(state.npcs)[0]!)).toThrow();
    expect(() => continueAsHeir({ ...state, ended: false }, 'missing')).toThrow();
  });

  it('passes wealth, debts paid first, grudges, favours, reputation, flags and neighbourhood to the heir', () => {
    const state = createLifeState('heir-world-state', { year: 1950 }, content);
    state.day = dayFromIso('2025-06-01');
    state.ended = true;
    const parentNeighbourhood = state.player.neighbourhood;
    const parentClass = state.player.socialClass;
    state.player.paths.fame.active = true;
    state.player.paths.fame.reputation = 88;
    state.player.paths.fame.scandals = 1;
    state.player.flags.push('criminal_record', 'legacy_title_the_fixer');
    state.player.reputationTags = ['peoples_champ'];
    state.player.office = { office: 'mayor', party: 'Independent', from: state.day };
    state.player.assets = {
      housing: { tenure: 'owned', homeValue: pounds(900), mortgageBalance: pounds(0), rateType: 'fixed', yearsLeft: 0 },
      savings: pounds(120), indexFund: pounds(30), pensionPot: pounds(50), lastValuationDay: state.day,
    };
    state.property = {
      manager: false,
      owned: [{ id: 'family-flat', kind: 'flat', value: pounds(300), mortgage: pounds(100), rateType: 'variable', rentWeekly: pounds(10), costsWeekly: pounds(2), bought: state.day }],
    };
    recordFamilyDebt(state, pounds(300));
    const child = createNpc({ state } as Sim, createRng('heir-world-state', 'npc'), {
      birthDay: dayFromIso('1995-01-01'), relation: 'child', bond: 'family', context: 'family',
    });
    child.firstName = 'Casey';
    child.surname = 'Future';
    child.inheritance = pounds(2400);
    const rival = createNpc({ state } as Sim, createRng('heir-world-state', 'npc'), {
      birthDay: dayFromIso('1992-01-01'), context: 'other', bond: 'acquaintance', relationship: -30,
    });
    rival.grudge = 12;
    const friend = createNpc({ state } as Sim, createRng('heir-world-state', 'npc'), {
      birthDay: dayFromIso('1993-01-01'), context: 'other', bond: 'friend', relationship: 40,
    });
    friend.favour = 9;

    const next = continueAsHeir(state, child.id);
    // Cash inheritance 2400 minus kept assets 1300, then the family debt of 300 is paid first.
    expect(next.player.money).toEqual(pounds(800));
    expect(next.player.neighbourhood).toBe(parentNeighbourhood);
    expect(next.player.socialClass).toBe(parentClass);
    expect(next.player.flags).toContain('family_criminal_record');
    expect(next.player.flags).toContain('family_scandal');
    expect(next.player.flags).toContain('family_office');
    expect(next.player.flags).toContain('legacy_title_the_fixer');
    expect(next.player.flags).not.toContain('criminal_record');
    expect(next.player.reputationTags).toContain('peoples_champ');
    const family = next.family!;
    expect(family.debt).toEqual(pounds(0));
    expect(family.reputation).toBeGreaterThan(50);
    expect(family.tags).toEqual(expect.arrayContaining(['peoples_champ', 'family_criminal_record', 'family_scandal', 'family_office']));
    expect(family.handovers).toHaveLength(1);
    const handover = family.handovers[0]!;
    expect(handover.from).not.toBe(handover.to);
    expect(handover.wealth).toEqual(pounds(800));
    expect(handover.keptAssets).toEqual(pounds(1300));
    expect(handover.debts).toEqual(pounds(0));
    expect(handover.grudges.some((entry) => entry.id === rival.id && entry.grudge === 12)).toBe(true);
    expect(handover.favours.some((entry) => entry.id === friend.id && entry.favour === 9)).toBe(true);
    expect(handover.neighbourhood).toBe(parentNeighbourhood);
    expect(handover.socialClass).toBe(parentClass);
    const record = next.legacy.find((member) => member.id === child.id)!;
    expect(record.familyStanding).toBe(family.reputation);
    expect(record.familyDebt).toEqual(pounds(0));
  });

  it('carries an unpaid debt that outlives the estate into the heir handover', () => {
    const state = createLifeState('heir-debt', { year: 1950 }, content);
    state.day = dayFromIso('2025-06-01');
    state.ended = true;
    state.player.money = pounds(0);
    const child = createNpc({ state } as Sim, createRng('heir-debt', 'npc'), {
      birthDay: dayFromIso('1995-01-01'), relation: 'child', bond: 'family', context: 'family',
    });
    child.inheritance = pounds(400);
    recordFamilyDebt(state, pounds(1000));

    const next = continueAsHeir(state, child.id);
    expect(next.player.money).toEqual(pounds(0));
    expect(next.family?.debt).toEqual(pounds(600));
    expect(next.family?.handovers[0]?.debts).toEqual(pounds(600));
    expect(next.log.at(-1)?.text).toMatch(/debts/i);
  });

  it('relabels the family around the heir so the line can continue', () => {
    const state = createLifeState('heir-relabel', { year: 1950 }, content);
    state.day = dayFromIso('2025-06-01');
    state.ended = true;
    const sim = { state } as Sim;
    const rng = createRng('heir-relabel', 'npc');
    const add = (birth: string, relation: 'child' | 'grandchild' | undefined, parentId?: string, generation = 1) => {
      const npc = createNpc(sim, rng, { birthDay: dayFromIso(birth), relation, bond: relation ? 'family' : 'spouse', context: 'family' });
      if (relation) state.legacy.push({ id: npc.id, name: npc.firstName, relation, generation, birthDay: npc.birthDay, parentId: parentId ?? state.player.id });
      return npc;
    };
    const spouse = add('1952-01-01', undefined);
    const heir = add('1975-01-01', 'child');
    const sibling = add('1978-01-01', 'child');
    const ownChild = add('2000-01-01', 'grandchild', heir.id, 2);
    const niece = add('2002-01-01', 'grandchild', sibling.id, 2);

    const next = continueAsHeir(state, heir.id);
    expect(['mother', 'father']).toContain(next.npcs[spouse.id]!.relation);
    expect(next.npcs[spouse.id]!.bond).toBe('family');
    expect(next.npcs[sibling.id]!.relation).toBe('sibling');
    expect(next.npcs[ownChild.id]!.relation).toBe('child');
    expect(next.npcs[niece.id]!.relation).toBeUndefined();
    // The heir's own child can take over in turn; the sibling cannot.
    next.ended = true;
    expect(() => continueAsHeir(next, sibling.id)).toThrow();
    expect(continueAsHeir(next, ownChild.id).player.id).toBe(ownChild.id);
  });
});
