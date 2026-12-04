import { describe, expect, it } from 'vitest';
import type { MinigameInput } from '../types';
import { HEIST_SKINS, resolveHeistSkin } from './skins';
import { sampleInput } from './testFixtures';

function input(id: string, jobId = 'operator'): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '1980s' } });
}

describe('heist skins', () => {
  it('provides six complete operations, two of them inside the prison', () => {
    expect(Object.keys(HEIST_SKINS)).toEqual([
      'street_hustle',
      'syndicate_heist',
      'turf_launder',
      'detective_case',
      'prison_break',
      'yard_contraband',
    ]);
    expect(new Set(Object.values(HEIST_SKINS).map((skin) => skin.venue)).size).toBe(6);
    expect(new Set(Object.values(HEIST_SKINS).map((skin) => skin.palette.accent)).size).toBe(6);
    expect(HEIST_SKINS.prison_break.mapStyle).toBe('cellblock');
    expect(HEIST_SKINS.yard_contraband.mapStyle).toBe('cellblock');
    for (const skin of Object.values(HEIST_SKINS)) {
      expect(skin.nodes.length).toBeGreaterThanOrEqual(4);
      expect(skin.crew.length).toBeGreaterThanOrEqual(2);
      expect(skin.phaseLabels.length).toBeGreaterThanOrEqual(3);
      expect(skin.attributes.length).toBeGreaterThanOrEqual(3);
      expect(skin.minSeconds).toBeLessThan(skin.maxSeconds);
      expect(skin.winLabel).not.toBe(skin.lossLabel);
      for (const node of skin.nodes) {
        expect(node.required).toBeGreaterThan(0);
        expect(node.risk).toBeGreaterThanOrEqual(0);
        expect(node.risk).toBeLessThanOrEqual(1);
        expect(node.x).toBeGreaterThanOrEqual(0);
        expect(node.y).toBeGreaterThanOrEqual(0);
        expect(node.x).toBeLessThanOrEqual(1);
        expect(node.y).toBeLessThanOrEqual(1);
      }
      for (const crew of skin.crew) {
        expect(crew.skill).toBeGreaterThan(0);
        expect(crew.defaultName.length).toBeGreaterThan(2);
      }
    }
  });

  it('resolves street, crew, laundering and detective aliases', () => {
    expect(resolveHeistSkin(input('street_hustle_1970s', 'pickpocket')).id).toBe('street_hustle');
    expect(resolveHeistSkin(input('night_market_1980s', 'lookout')).id).toBe('street_hustle');
    expect(resolveHeistSkin(input('syndicate_heist_1980s', 'crew_leader')).id).toBe('syndicate_heist');
    expect(resolveHeistSkin(input('vault_job_2000s', 'hacker')).id).toBe('syndicate_heist');
    expect(resolveHeistSkin(input('turf_launder_1990s', 'money_mover')).id).toBe('turf_launder');
    expect(resolveHeistSkin(input('front_business_2010s', 'accountant')).id).toBe('turf_launder');
    expect(resolveHeistSkin(input('detective_case_2010s', 'detective')).id).toBe('detective_case');
    expect(resolveHeistSkin(input('police_investigation_2020s', 'detective')).id).toBe('detective_case');
    expect(resolveHeistSkin(input('prison_break_1990s', 'inmate')).id).toBe('prison_break');
    expect(resolveHeistSkin(input('jailbreak_1980s', 'escape_crew')).id).toBe('prison_break');
    expect(resolveHeistSkin(input('cellblock_tunnel_1970s', 'warden')).id).toBe('prison_break');
    expect(resolveHeistSkin(input('yard_contraband_1990s', 'yard_fixer')).id).toBe('yard_contraband');
    expect(resolveHeistSkin(input('prison_smuggling_1980s', 'runner')).id).toBe('yard_contraband');
    expect(resolveHeistSkin(input('unknown', 'unknown')).id).toBe('street_hustle');
  });
});
