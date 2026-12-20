import { describe, expect, it } from 'vitest';
import { loadContentTexts } from '../content/parse';
import { PACK_KINDS } from '../content/schemas';

const src = [{ title: 'Test source', publisher: 'Test' }];
const sourced = { sources: src, confidence: 'medium' as const };

const packs: Record<string, unknown> = {
  war_anchors: {
    kind: 'war_anchors', id: 'test_wars',
    wars: [{
      id: 'falklands', name: 'Falklands War', from: 1982, to: 1982, startDate: '1982-04-02', endDate: '1982-06-14',
      sides: [
        { id: 'uk', label: 'United Kingdom', countries: ['GBR'], goals: ['Retake the islands'] },
        { id: 'arg', label: 'Argentina', countries: ['ARG'], goals: ['Hold the islands'] },
      ],
      regions: ['South Atlantic'], ending: 'victory', endingNote: 'Argentine surrender at Stanley.',
      involves: { UK: 'uk' }, ...sourced,
    }],
  },
  military_ranks: {
    kind: 'military_ranks', id: 'test_ranks', country: 'UK',
    ladders: [{ id: 'raf', branch: 'air_force', from: 1945, ranks: [
      { title: 'Aircraftman', tier: 0, officer: false },
      { title: 'Flying Officer', tier: 2, officer: true },
      { title: 'Air Marshal', tier: 4, officer: true },
    ], ...sourced }],
    serviceRules: [{ id: 'nat_service', kind: 'national_service', from: 1949, to: 1960, minAge: 18, maxAge: 26, months: 24, note: 'Two years from 1950.', ...sourced }],
  },
  court_ladders: {
    kind: 'court_ladders', id: 'test_courts', country: 'UK',
    courts: [{ id: 'crown', level: 'crown', name: 'Crown Court', from: 1972, judgeTitle: 'His Honour Judge', ...sourced }],
    lawyerTitles: [{ title: 'Pupil barrister', step: 0, from: 1945, ...sourced }],
  },
  election_rules: {
    kind: 'election_rules', id: 'test_elections', country: 'UK',
    rules: [{ id: 'votes_at_18', from: 1970, votingAge: 18, maxTermYears: 5, system: 'first_past_the_post', note: 'Representation of the People Act 1969.', ...sourced }],
  },
  sanctions_regimes: {
    kind: 'sanctions_regimes', id: 'test_sanctions',
    regimes: [{ id: 'rhodesia', imposedBy: ['UN', 'GBR'], target: 'RHO', from: 1966, to: 1979, kinds: ['trade', 'oil'], trigger: 'Unilateral declaration of independence.', outputHitBp: 300, ...sourced }],
  },
  spy_settings: {
    kind: 'spy_settings', id: 'test_spy',
    settings: [{
      id: 'vienna_defector', title: 'A defector at a Vienna embassy', from: 1950, to: 1989, countries: ['AUT', 'SUN'], services: ['UK', 'US'],
      trigger: { tension: 'cold_war' },
      lawful: { method: 'Debrief through the embassy', risk: 2000 },
      unlawful: { method: 'Smuggle him out in a car boot', risk: 5000, consequence: 'Diplomatic expulsions if caught.' },
      ...sourced,
    }],
  },
  sector_seeds: {
    kind: 'sector_seeds', id: 'test_seeds', city: 'london',
    seeds: [{ year: 1951, sector: 'manufacturing', jobsShareBp: 3200, ...sourced }],
    unemployment: [{ year: 1951, rateBp: 150, ...sourced }],
  },
};

const load = (kind: string, pack: unknown) => loadContentTexts([{ file: `${kind}.json`, text: JSON.stringify(pack) }]);

describe('world history pack contracts', () => {
  it('registers all seven kinds', () => {
    for (const kind of Object.keys(packs)) expect(PACK_KINDS).toContain(kind);
  });

  it('loads one sample of each kind', () => {
    const c = loadContentTexts(Object.entries(packs).map(([k, p]) => ({ file: `${k}.json`, text: JSON.stringify(p) })));
    expect(c.warAnchors[0]?.wars[0]?.divergenceBp).toBe(3000);
    expect(c.militaryRanks[0]?.ladders[0]?.ranks).toHaveLength(3);
    expect(c.courtLadders[0]?.courts[0]?.hearsYouth).toBe(false);
    expect(c.electionRules[0]?.rules[0]?.votingAge).toBe(18);
    expect(c.sanctionsRegimes[0]?.regimes[0]?.target).toBe('RHO');
    expect(c.spySettings[0]?.settings[0]?.services).toEqual(['UK', 'US']);
    expect(c.sectorSeeds[0]?.seeds[0]?.jobsShareBp).toBe(3200);
  });

  it('rejects a war without sources', () => {
    const bad = structuredClone(packs.war_anchors) as { wars: Record<string, unknown>[] };
    delete bad.wars[0]!.sources;
    expect(() => load('war_anchors', bad)).toThrow();
  });

  it('rejects a lowercase or two-letter country code', () => {
    const bad = structuredClone(packs.sanctions_regimes) as { regimes: Record<string, unknown>[] };
    bad.regimes[0]!.target = 'gb';
    expect(() => load('sanctions_regimes', bad)).toThrow();
  });

  it('rejects an unknown economy sector', () => {
    const bad = structuredClone(packs.sector_seeds) as { seeds: Record<string, unknown>[] };
    bad.seeds[0]!.sector = 'alchemy';
    expect(() => load('sector_seeds', bad)).toThrow();
  });
});
