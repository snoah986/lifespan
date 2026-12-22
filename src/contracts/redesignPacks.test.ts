import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { loadContentTexts } from '../content/parse';
import { PACK_KINDS } from '../content/schemas';
import { MINIGAME_ARCHETYPES } from '../minigames/types';
import { SwipeMomentContextSchema, SportPackSchema } from './sport';
import { DoorRecordSchema, ChapterRecordSchema } from './lifePages';
import { FameDeltaSchema } from './fame';

const src = [{ title: 'Test source', publisher: 'Test' }];

const sportPack = {
  kind: 'sport', id: 'test_football', sportId: 'football', name: 'Football', countries: ['UK'],
  skills: ['passing', 'finishing', 'pace', 'composure'].map((id) => ({
    id, label: id, group: 'technical', feeds: { coordination: 6000, intelligence: 4000 },
    words: [{ min: 1, word: 'hopeless' }, { min: 6, word: 'shaky' }, { min: 11, word: 'tidy' }, { min: 16, word: 'outstanding' }],
  })),
  positions: [{ id: 'striker', label: 'Striker', keySkills: ['finishing'] }],
  ageCurve: [{ age: 16, yearlyChangeBp: 1200 }, { age: 27, yearlyChangeBp: 0 }, { age: 33, yearlyChangeBp: -900 }],
  competitions: [{ id: 'top_flight', name: 'First Division', country: 'UK', tier: 1, level: 'professional', from: 1945, to: 1992, seasonMonths: [8, 9, 10, 11, 12, 1, 2, 3, 4, 5], fixturesPerSeason: 42, sources: src, confidence: 'high' }],
  transferRules: [{ id: 'retain_transfer', country: 'UK', mechanism: 'transfer', from: 1945, to: 1963, note: 'Retain-and-transfer system.', sources: src, confidence: 'high' }],
  keyMoments: [{ id: 'pen', kind: 'penalty', label: 'Penalty', skills: ['finishing', 'composure'], keeper: true }],
};

function yaml(obj: unknown): string {
  return JSON.stringify(obj);
}

describe('redesign contracts', () => {
  it('registers every new pack kind with the loader', () => {
    for (const kind of ['sport', 'crime_areas', 'turf_cells', 'crime_eras', 'music_scenes', 'justice_extensions', 'fame_rules', 'devices', 'platforms', 'items', 'shops', 'press_outlets']) {
      expect(PACK_KINDS).toContain(kind);
    }
    expect(MINIGAME_ARCHETYPES).toContain('swipe_moment');
  });

  it('loads a sport pack and rejects hidden attributes as skill feeds', () => {
    const content = loadContentTexts([{ file: 'sport.json', text: yaml(sportPack) }]);
    expect(content.sports[0]?.sportId).toBe('football');
    const hidden = structuredClone(sportPack);
    (hidden.skills[0]!.feeds as Record<string, number>).potential = 5000;
    expect(SportPackSchema.safeParse(hidden).success).toBe(false);
  });

  it('requires sources on dated sport facts', () => {
    const bad = structuredClone(sportPack) as { competitions: { sources?: unknown }[] };
    delete bad.competitions[0]!.sources;
    expect(SportPackSchema.safeParse(bad).success).toBe(false);
  });

  it('loads crime, fame and shop packs', () => {
    const content = loadContentTexts([
      { file: 'cells.json', text: yaml({ kind: 'turf_cells', id: 'ldn_cells', city: 'london', cells: [{ id: 'n22', label: 'N22', district: 'Wood Green', neighbours: ['n17'], sources: src }] }) },
      { file: 'eras.json', text: yaml({ kind: 'crime_eras', id: 'ldn_eras', city: 'london', eras: [{ id: 'ldn_2010s', from: 2010, to: 2019, crimeTypes: { drugs: 6000 }, styles: ['crew'], ladders: [{ id: 'street_2010s', style: 'crew', ranks: ['younger', 'older', 'running a line', 'link'] }], crewNameRule: 'crew_name_ldn_2010s', sources: src }] }) },
      { file: 'fame.json', text: yaml({ kind: 'fame_rules', id: 'base_fame', rules: [{ tag: 'goal', delta: { reach: { city: 2 }, love: 1 } }] }) },
      { file: 'shops.json', text: yaml({ kind: 'shops', id: 'ldn_shops', shops: [{ id: 'corner', name: 'Patel & Daughters', kind: 'corner_shop', cities: ['london'], from: 1950, itemKinds: ['food'] }] }) },
    ]);
    expect(content.turfCells[0]?.cells[0]?.label).toBe('N22');
    expect(content.crimeEras[0]?.eras[0]?.ladders[0]?.ranks).toHaveLength(4);
    expect(content.fameRules[0]?.decayBpPerMonth).toBe(300);
    expect(content.shops[0]?.shops[0]?.neighbourhoods).toEqual(['working', 'middle', 'upper']);
  });

  it('keeps the swipe context to visible sport skills and a 1–4 moment chain', () => {
    const ok = { sportId: 'football', momentId: 'pen', kind: 'penalty', skills: { finishing: 14 }, defenders: 0, keeper: true, pressure: 0.8, chainIndex: 0, chainLength: 3 };
    expect(SwipeMomentContextSchema.safeParse(ok).success).toBe(true);
    expect(SwipeMomentContextSchema.safeParse({ ...ok, chainLength: 5 }).success).toBe(false);
    expect(SwipeMomentContextSchema.safeParse({ ...ok, potentialHidden: 18 }).success).toBe(false);
  });

  it('validates door and chapter records and fame deltas', () => {
    expect(DoorRecordSchema.safeParse({ id: 'door_1', careerId: 'football', openerNpcId: 'npc_4', reasonRule: 'door_scout_offer', openedDay: 10, expiresDay: 100, status: 'open', fitHidden: 64 }).success).toBe(true);
    expect(DoorRecordSchema.safeParse({ id: 'door_1', careerId: 'football', openerNpcId: '', reasonRule: 'x', openedDay: 1, expiresDay: 2, status: 'open', fitHidden: 1 }).success).toBe(false);
    expect(ChapterRecordSchema.parse({ id: 'ch_1', fromAge: 0, toAge: 11, fromDay: 0, titleRule: 't', summaryRule: 's' }).keyIds).toEqual([]);
    expect(FameDeltaSchema.parse({}).love).toBe(0);
  });

  it('leaves the shipped content valid', () => {
    // Football is the first sport pack in the game.
    expect(loadContentDir('content').sports.map((p) => p.sportId)).toEqual(['athletics', 'basketball', 'boxing', 'football', 'handball', 'rugby_union']);
  });
});
