import { describe, expect, it } from 'vitest';
import type { MinigameInput } from '../types';
import { COURT_SKINS, resolveCourtSkin } from './skins';
import { sampleInput } from './testFixtures';

function input(id: string, jobId = 'advocate'): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '1990s' } });
}

describe('courtroom skins', () => {
  it('provides four complete rooms', () => {
    expect(Object.keys(COURT_SKINS)).toEqual([
      'criminal_defense',
      'civil_suit',
      'regulatory_hearing',
      'tribunal',
    ]);
    expect(new Set(Object.values(COURT_SKINS).map((skin) => skin.venue)).size).toBe(4);
    expect(new Set(Object.values(COURT_SKINS).map((skin) => skin.palette.accent)).size).toBe(4);
    for (const skin of Object.values(COURT_SKINS)) {
      expect(skin.exhibits.length).toBeGreaterThanOrEqual(4);
      expect(skin.witnesses.length).toBeGreaterThanOrEqual(3);
      expect(skin.claims.length).toBeGreaterThanOrEqual(4);
      expect(skin.attributes.length).toBeGreaterThanOrEqual(3);
      expect(skin.winVerdict).not.toBe(skin.lossVerdict);
      for (const exhibit of skin.exhibits) {
        expect(exhibit.strength).toBeGreaterThanOrEqual(0);
        expect(exhibit.strength).toBeLessThanOrEqual(1);
        expect(exhibit.relevance).toBeGreaterThanOrEqual(0);
        expect(exhibit.relevance).toBeLessThanOrEqual(1);
      }
      for (const witness of skin.witnesses) {
        expect(witness.credibility).toBeGreaterThan(0);
        expect(witness.resistance).toBeGreaterThan(0);
      }
      for (const claim of skin.claims) {
        expect(claim.text.length).toBeGreaterThan(10);
        expect(claim.impact).not.toBe(0);
      }
    }
  });

  it('resolves criminal, regulatory, tribunal and civil ids', () => {
    expect(resolveCourtSkin(input('criminal_trial_1950s', 'barrister')).id).toBe('criminal_defense');
    expect(resolveCourtSkin(input('sdny_case_2000s', 'defence_attorney')).id).toBe('criminal_defense');
    expect(resolveCourtSkin(input('civil_suit_1990s', 'solicitor')).id).toBe('civil_suit');
    expect(resolveCourtSkin(input('scaffold_claim_2010s', 'negligence_lawyer')).id).toBe('civil_suit');
    expect(resolveCourtSkin(input('regulatory_hearing_2010s', 'compliance_officer')).id).toBe('regulatory_hearing');
    expect(resolveCourtSkin(input('fca_notice_2020s', 'regulator')).id).toBe('regulatory_hearing');
    expect(resolveCourtSkin(input('sports_tribunal_1970s', 'union_rep')).id).toBe('tribunal');
    expect(resolveCourtSkin(input('unknown', 'unknown')).id).toBe('civil_suit');
  });
});
