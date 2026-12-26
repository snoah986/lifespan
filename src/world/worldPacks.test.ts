import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { rankTitle } from '../paths/types';
import { activeSanctionsAt, electionRuleAt, militaryServiceRuleAt, spySettingsAt, warAnchorAt } from './worldPacks';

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

  it('uses dated service rules', () => {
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

  it('gives nobody made-up city job figures: the sourced national series stay in charge', () => {
    expect(content.sectorSeeds).toEqual([]);
  });

  it('keeps German service as long as it really was', () => {
    const months = (year: number) => militaryServiceRuleAt(content.militaryRanks, 'DE', year)?.months;
    expect([1992, 1998, 2005, 2011].map(months)).toEqual([12, 10, 9, 6]);
  });

  it('writes the same ranks in the pack as on the page, one step up at a time', () => {
    for (const pack of content.militaryRanks) for (const ladder of pack.ladders) for (const track of ['enlisted', 'officer'] as const) {
      const region = pack.country === 'UK' ? 'uk' : pack.country === 'US' ? 'us' : 'de';
      const shown = [0, 1, 2, 3, 4, 5].map((rank) => rankTitle('military', { active: true, rank, track, branch: ladder.branch } as never, region));
      expect(ladder.ranks.filter((r) => r.officer === (track === 'officer')).map((r) => r.title)).toEqual(shown);
    }
  });
});
