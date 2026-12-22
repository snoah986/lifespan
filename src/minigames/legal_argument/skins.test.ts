import { describe, expect, it } from 'vitest';
import { LEGAL_SKINS, LEGAL_SKIN_LIST, resolveLegalSkin } from './skins';
import { sampleInput } from './testFixtures';

describe('legal argument skins', () => {
  it('covers five decades from the 1950s to the 2020s', () => {
    expect(LEGAL_SKIN_LIST.map((skin) => skin.id)).toEqual([
      'magistrates_1950s',
      'legal_aid_1970s',
      'commercial_1980s',
      'tribunal_2000s',
      'digital_2020s',
    ]);
    expect(new Set(LEGAL_SKIN_LIST.map((skin) => skin.paletteKey)).size).toBe(LEGAL_SKIN_LIST.length);
    expect(Object.keys(LEGAL_SKINS)).toHaveLength(5);
    for (const skin of LEGAL_SKIN_LIST) {
      expect(skin.jobId).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(skin.attributes.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('gives every skin a one-sentence hint and a full hex palette', () => {
    for (const skin of LEGAL_SKIN_LIST) {
      expect(skin.venue.length).toBeGreaterThan(4);
      expect(skin.hint.endsWith('.')).toBe(true);
      expect(skin.hint.indexOf('.')).toBe(skin.hint.length - 1);
      expect(skin.lawLabel.length).toBeGreaterThan(0);
      expect(skin.proofLabel.length).toBeGreaterThan(0);
      expect(skin.submitLabel.length).toBeGreaterThan(0);
      for (const value of Object.values(skin.palette)) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it('builds every challenge with one correct rule, one correct proof and distinct titles', () => {
    for (const skin of LEGAL_SKIN_LIST) {
      expect(skin.challenges.length).toBeGreaterThanOrEqual(4);
      const ids = skin.challenges.map((challenge) => challenge.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const challenge of skin.challenges) {
        expect(challenge.id).toMatch(/^[a-z][a-z0-9_]*$/);
        expect(challenge.issue).toMatch(/^[A-Z]+$/);
        expect(challenge.challenge.length).toBeGreaterThan(20);
        expect(challenge.why.length).toBeGreaterThan(20);
        expect(challenge.laws).toHaveLength(4);
        expect(challenge.evidence).toHaveLength(4);
        expect(challenge.laws.filter((option) => option.correct === true)).toHaveLength(1);
        expect(challenge.evidence.filter((option) => option.correct === true)).toHaveLength(1);
        expect(new Set(challenge.laws.map((option) => option.title)).size).toBe(4);
        expect(new Set(challenge.evidence.map((option) => option.title)).size).toBe(4);
        for (const option of [...challenge.laws, ...challenge.evidence]) {
          expect(option.title.length).toBeGreaterThan(3);
          expect(option.detail.length).toBeGreaterThan(10);
        }
      }
    }
  });

  it('routes known skin ids and unknown ids to a sensible skin', () => {
    for (const skin of LEGAL_SKIN_LIST) {
      const input = sampleInput({
        skin: { id: skin.id, jobId: skin.jobId, label: skin.jobLabel, palette: skin.paletteKey },
      });
      expect(resolveLegalSkin(input).id).toBe(skin.id);
    }
    const byDecade = sampleInput({
      skin: { id: 'mystery_1975', jobId: 'solicitor', label: 'Solicitor', palette: '1970s' },
    });
    expect(resolveLegalSkin(byDecade).id).toBe('legal_aid_1970s');
    const byJob = sampleInput({
      skin: { id: 'mystery', jobId: 'barrister', label: 'Barrister', palette: '1980s' },
    });
    expect(resolveLegalSkin(byJob).id).toBe('commercial_1980s');
    const unknown = sampleInput({
      skin: { id: 'unknown', jobId: 'unknown', label: 'Unknown', palette: '2000s' },
    });
    expect(resolveLegalSkin(unknown).id).toBe('legal_aid_1970s');
  });
});
