import { describe, expect, it } from 'vitest';
import { createLifeState } from './creation';
import { continueAsHeir } from './heir';
import { deserialiseState, serialiseState } from './state';
import { pounds } from './money';
import { dayFromIso } from './calendar';
import { createNpc, type Sim } from './sim';
import { createRng } from './rng';
import { loadContentDir } from '../content/loader';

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

    const next = continueAsHeir(state, child.id);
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
});
