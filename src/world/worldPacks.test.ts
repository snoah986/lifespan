import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { sectorHiringMultiplier, sectorPayMultiplier } from './employment';
import { activeSanctionsAt, cityUnemploymentAt, electionRuleAt, militaryLadderAt, militaryServiceRuleAt, sectorSeedAt, spySettingsAt, warAnchorAt } from './worldPacks';

const content = loadContentDir('content');

describe('dated world packs', () => {
  it('keeps election ages and terms tied to the right country and year', () => {
    expect(electionRuleAt(content.electionRules, 'UK', 1955)).toMatchObject({ votingAge: 21, maxTermYears: 5 });
    expect(electionRuleAt(content.electionRules, 'UK', 1971)?.votingAge).toBe(18);
    expect(electionRuleAt(content.electionRules, 'US', 1970)?.votingAge).toBe(21);
    expect(electionRuleAt(content.electionRules, 'US', 1972)?.votingAge).toBe(18);
    expect(electionRuleAt(content.electionRules, 'DE', 1950)?.votingAge).toBe(21);
    expect(electionRuleAt(content.electionRules, 'DE', 1990)?.votingAge).toBe(18);
  });

  it('uses dated rank ladders and service rules, leaving Germany without Bundeswehr ranks before 1955', () => {
    expect(militaryLadderAt(content.militaryRanks, 'UK', 'army', 1945)?.ranks[0]?.title).toBe('Private');
    expect(militaryLadderAt(content.militaryRanks, 'DE', 'army', 1949)).toBeUndefined();
    expect(militaryLadderAt(content.militaryRanks, 'DE', 'army', 1956)?.ranks[0]?.title).toBe('Soldat');
    expect(militaryServiceRuleAt(content.militaryRanks, 'US', 1968)?.kind).toBe('draft');
    expect(militaryServiceRuleAt(content.militaryRanks, 'US', 1990)?.kind).toBe('volunteer');
    expect(militaryServiceRuleAt(content.militaryRanks, 'UK', 1945)).toBeUndefined();
  });

  it('serves historical wars and sanctions only in their dated windows', () => {
    expect(warAnchorAt(content.warAnchors, 'korean_war_1950', 'UK', 1951)?.name).toBe('Korean War');
    expect(warAnchorAt(content.warAnchors, 'korean_war_1950', 'DE', 1951)).toBeUndefined();
    expect(activeSanctionsAt(content.sanctionsRegimes, 1995).some((regime) => regime.id === 'iraq_un_1990')).toBe(true);
    expect(activeSanctionsAt(content.sanctionsRegimes, 2010).some((regime) => regime.id === 'iraq_un_1990')).toBe(false);
    expect(spySettingsAt(content.spySettings, 'DE', 1950).some((setting) => setting.id === 'east_german_state_security')).toBe(true);
    expect(spySettingsAt(content.spySettings, 'DE', 1970).some((setting) => setting.id === 'berlin_wall_reporting')).toBe(true);
  });

  it('has city-specific sector seeds from the post-war start through 2026', () => {
    const london1945 = sectorSeedAt(content.sectorSeeds, 'london', 'manufacturing', 1945)!;
    const london2026 = sectorSeedAt(content.sectorSeeds, 'london', 'manufacturing', 2026)!;
    const newYork2026 = sectorSeedAt(content.sectorSeeds, 'new_york', 'manufacturing', 2026)!;
    const berlin2026 = sectorSeedAt(content.sectorSeeds, 'berlin', 'tech', 2026)!;
    expect(london1945.jobsShareBp).toBeGreaterThan(london2026.jobsShareBp);
    expect(newYork2026.jobsShareBp).not.toBe(london2026.jobsShareBp);
    expect(berlin2026.outputBp).toBeGreaterThan(0);
    expect(cityUnemploymentAt(content.sectorSeeds, 'berlin', 2026)).toBe(600);
    expect(sectorHiringMultiplier(content.sectorSeeds, 'london', 'factory_worker', 2026)).toBeLessThan(1);
    expect(sectorHiringMultiplier(content.sectorSeeds, 'london', 'programmer', 2026)).toBeGreaterThan(1);
    expect(sectorPayMultiplier(content.sectorSeeds, 'new_york', 'nurse', 2026)).toBeGreaterThan(0.75);
  });
});
