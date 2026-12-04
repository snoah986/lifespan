import { describe, expect, it } from 'vitest';
import type { MinigameInput } from '../types';
import { INTERROGATION_SKINS, resolveInterrogationSkin, stanceLabel } from './skins';
import { sampleInput } from './testFixtures';

function input(id: string, jobId = 'advocate'): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '1990s' } });
}

describe('interrogation skins', () => {
  it('provides five complete rooms with proof and pressure on every question', () => {
    expect(Object.keys(INTERROGATION_SKINS)).toEqual([
      'police_interview',
      'security_vetting',
      'press_sting',
      'backroom_lobby',
      'parole_board',
    ]);
    expect(new Set(Object.values(INTERROGATION_SKINS).map((skin) => skin.venue)).size).toBe(5);
    expect(new Set(Object.values(INTERROGATION_SKINS).map((skin) => skin.palette.accent)).size).toBe(5);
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

  it('gives the back room vote-trading and quid-pro-quo material', () => {
    const backroom = INTERROGATION_SKINS.backroom_lobby;
    expect(backroom.attributes).toContain('publicSpeaking');
    expect(backroom.prompts.map((prompt) => prompt.kind)).toEqual(
      expect.arrayContaining(['clause', 'vote', 'favour', 'quid_pro_quo']),
    );
    expect(backroom.lossLabel).toMatch(/COMMISSIONER/);
  });

  it('labels all five stances and resolves every room', () => {
    expect(stanceLabel('no_comment')).toBe('NO COMMENT');
    expect(stanceLabel('measured_truth')).toBe('MEASURED TRUTH');
    expect(stanceLabel('deflect')).toBe('DEFLECT');
    expect(stanceLabel('calculated_bluff')).toBe('CALCULATED BLUFF');
    expect(stanceLabel('trade_favor')).toBe('TRADE FAVOR');
    expect(resolveInterrogationSkin(input('police_interview_1950s', 'solicitor')).id).toBe('police_interview');
    expect(resolveInterrogationSkin(input('nypd_custody_1980s', 'detective')).id).toBe('police_interview');
    expect(resolveInterrogationSkin(input('dv_vetting_2010s', 'vetting_officer')).id).toBe('security_vetting');
    expect(resolveInterrogationSkin(input('mi5_clearance_1960s', 'analyst')).id).toBe('security_vetting');
    expect(resolveInterrogationSkin(input('press_sting_2000s', 'publicist')).id).toBe('press_sting');
    expect(resolveInterrogationSkin(input('hotel_ambush_1990s', 'journalist')).id).toBe('press_sting');
    expect(resolveInterrogationSkin(input('backroom_lobby_2010s', 'party_whip')).id).toBe('backroom_lobby');
    expect(resolveInterrogationSkin(input('select_committee_1980s', 'minister')).id).toBe('backroom_lobby');
    expect(resolveInterrogationSkin(input('union_vote_1970s', 'union_convener')).id).toBe('backroom_lobby');
    expect(resolveInterrogationSkin(input('parole_board_1990s', 'resettlement_officer')).id).toBe('parole_board');
    expect(resolveInterrogationSkin(input('prison_release_1980s', 'probation_officer')).id).toBe('parole_board');
    expect(resolveInterrogationSkin(input('unknown', 'unknown')).id).toBe('police_interview');
  });
});
