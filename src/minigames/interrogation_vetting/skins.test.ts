import { describe, expect, it } from 'vitest';
import type { MinigameInput } from '../types';
import { INTERROGATION_SKINS, resolveInterrogationSkin, stanceLabel } from './skins';
import { sampleInput } from './testFixtures';

function input(id: string, jobId = 'advocate'): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '1990s' } });
}

describe('interrogation skins', () => {
  it('provides three complete rooms with proof and pressure on every question', () => {
    expect(Object.keys(INTERROGATION_SKINS)).toEqual(['police_interview', 'security_vetting', 'press_sting']);
    expect(new Set(Object.values(INTERROGATION_SKINS).map((skin) => skin.venue)).size).toBe(3);
    expect(new Set(Object.values(INTERROGATION_SKINS).map((skin) => skin.palette.accent)).size).toBe(3);
    for (const skin of Object.values(INTERROGATION_SKINS)) {
      expect(skin.prompts.length).toBeGreaterThanOrEqual(5);
      expect(skin.attributes.length).toBeGreaterThanOrEqual(3);
      expect(skin.winLabel).not.toBe(skin.lossLabel);
      expect(skin.prompts.some((prompt) => prompt.hasProof)).toBe(true);
      expect(skin.prompts.some((prompt) => !prompt.hasProof)).toBe(true);
      for (const prompt of skin.prompts) {
        expect(prompt.text.length).toBeGreaterThan(8);
        expect(prompt.pressure).toBeGreaterThanOrEqual(0);
        expect(prompt.pressure).toBeLessThanOrEqual(1);
        expect(prompt.proofHint.length).toBeGreaterThan(2);
      }
    }
  });

  it('labels all four stances and resolves every room', () => {
    expect(stanceLabel('no_comment')).toBe('NO COMMENT');
    expect(stanceLabel('measured_truth')).toBe('MEASURED TRUTH');
    expect(stanceLabel('deflect')).toBe('DEFLECT');
    expect(stanceLabel('calculated_bluff')).toBe('CALCULATED BLUFF');
    expect(resolveInterrogationSkin(input('police_interview_1950s', 'solicitor')).id).toBe('police_interview');
    expect(resolveInterrogationSkin(input('nypd_custody_1980s', 'detective')).id).toBe('police_interview');
    expect(resolveInterrogationSkin(input('dv_vetting_2010s', 'vetting_officer')).id).toBe('security_vetting');
    expect(resolveInterrogationSkin(input('mi5_clearance_1960s', 'analyst')).id).toBe('security_vetting');
    expect(resolveInterrogationSkin(input('press_sting_2000s', 'publicist')).id).toBe('press_sting');
    expect(resolveInterrogationSkin(input('hotel_ambush_1990s', 'journalist')).id).toBe('press_sting');
    expect(resolveInterrogationSkin(input('unknown', 'unknown')).id).toBe('police_interview');
  });
});
