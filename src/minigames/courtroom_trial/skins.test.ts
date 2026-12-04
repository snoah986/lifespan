import { describe, expect, it } from 'vitest';
import type { MinigameInput } from '../types';
import { COURT_SKINS, resolveCourtSkin } from './skins';
import { sampleInput } from './testFixtures';

function input(id: string, jobId = 'advocate'): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '1980s' } });
}

describe('courtroom skins', () => {
  it('provides five complete rooms with verdict codes', () => {
    expect(Object.keys(COURT_SKINS)).toEqual([
      'criminal_defense',
      'prosecution_brief',
      'civil_regulatory',
      'prison_parole',
      'prison_appeal',
    ]);
    expect(new Set(Object.values(COURT_SKINS).map((skin) => skin.venue)).size).toBe(5);
    expect(new Set(Object.values(COURT_SKINS).map((skin) => skin.palette.accent)).size).toBe(5);
    for (const skin of Object.values(COURT_SKINS)) {
      expect(skin.exhibits.length).toBeGreaterThanOrEqual(4);
      expect(skin.witnesses.length).toBeGreaterThanOrEqual(3);
      expect(skin.claims.length).toBeGreaterThanOrEqual(4);
      expect(skin.attributes.length).toBeGreaterThanOrEqual(3);
      expect(skin.verdictWin).not.toBe(skin.verdictLoss);
      expect(skin.caseLabel.length).toBeGreaterThan(4);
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

  it('resolves defence, prosecution, regulatory and parole aliases', () => {
    expect(resolveCourtSkin(input('criminal_trial_1950s', 'barrister')).id).toBe('criminal_defense');
    expect(resolveCourtSkin(input('sdny_case_2000s', 'defence_attorney')).id).toBe('criminal_defense');
    expect(resolveCourtSkin(input('prosecution_brief_1980s', 'prosecutor')).id).toBe('prosecution_brief');
    expect(resolveCourtSkin(input('cps_case_1990s', 'district_attorney')).id).toBe('prosecution_brief');
    expect(resolveCourtSkin(input('civil_suit_1990s', 'solicitor')).id).toBe('civil_regulatory');
    expect(resolveCourtSkin(input('scaffold_claim_2010s', 'negligence_lawyer')).id).toBe('civil_regulatory');
    expect(resolveCourtSkin(input('fca_notice_2020s', 'regulator')).id).toBe('civil_regulatory');
    expect(resolveCourtSkin(input('parole_hearing_1980s', 'probation_officer')).id).toBe('prison_parole');
    expect(resolveCourtSkin(input('disciplinary_board_2000s', 'prisoner_advocate')).id).toBe('prison_parole');
    expect(resolveCourtSkin(input('prison_appeal_1990s', 'appeal_counsel')).id).toBe('prison_appeal');
    expect(resolveCourtSkin(input('fresh_evidence_2010s', 'appeal_counsel')).id).toBe('prison_appeal');
    expect(resolveCourtSkin(input('miscarriage_of_justice_1980s', 'solicitor')).id).toBe('prison_appeal');
    expect(resolveCourtSkin(input('unknown', 'unknown')).id).toBe('civil_regulatory');
  });
});
