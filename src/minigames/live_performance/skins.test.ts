import { describe, expect, it } from 'vitest';
import type { MinigameInput } from '../types';
import { LIVE_SKINS, MODES, PLACES, resolveLiveSkin, resolvePlace } from './skins';
import { PLACE_IDS, occasion, sampleInput } from './testFixtures';

function input(id: string, jobId = 'performer'): MinigameInput {
  return sampleInput({ skin: { id, jobId, label: id, palette: '1990s' } });
}

describe('live performance skins', () => {
  it('provides five complete venue books', () => {
    expect(Object.keys(LIVE_SKINS)).toEqual([
      'concert_tour',
      'film_set',
      'championship_match',
      'live_broadcast',
      'election_debate',
    ]);
    for (const skin of Object.values(LIVE_SKINS)) expect(skin.attributes.length).toBeGreaterThanOrEqual(3);
    expect(LIVE_SKINS.election_debate.attributes).toContain('publicSpeaking');
  });

  it('sends every booking to its own place, and every kind of performance has one', () => {
    for (const id of PLACE_IDS) expect(resolvePlace(occasion(id)).id).toBe(id);
    expect(new Set(PLACE_IDS.map((id) => PLACES[id].mode)).size).toBe(MODES.length);
    expect(new Set(PLACE_IDS)).toEqual(new Set(Object.keys(PLACES)));
  });

  it('does not stream from a bedroom before anybody could, and plays the local game', () => {
    expect(resolvePlace(occasion('bedroom', { year: 1972 })).id).toBe('floor');
    const match = sampleInput({ skin: { id: 'championship_final_1980s', jobId: 'athlete', label: '', palette: '1980s' }, params: {} });
    expect(resolvePlace({ ...match, city: 'london' }).id).toBe('football');
    expect(resolvePlace({ ...match, city: 'new_york' }).id).toBe('basketball');
    expect(resolvePlace({ ...match, city: 'berlin' }).id).toBe('football');
  });

  it('resolves every venue alias', () => {
    expect(resolveLiveSkin(input('concert_tour_1980s', 'musician')).id).toBe('concert_tour');
    expect(resolveLiveSkin(input('festival_set_1990s', 'singer')).id).toBe('concert_tour');
    expect(resolveLiveSkin(input('film_shoot_1960s', 'actor')).id).toBe('film_set');
    expect(resolveLiveSkin(input('studio_take_2000s', 'actress')).id).toBe('film_set');
    expect(resolveLiveSkin(input('film_broadcast_2000s', 'actor')).id).toBe('film_set');
    expect(resolveLiveSkin(input('championship_final_1980s', 'athlete')).id).toBe('championship_match');
    expect(resolveLiveSkin(input('varsity_cup_1970s', 'striker')).id).toBe('championship_match');
    expect(resolveLiveSkin(input('pro_match_1990s', 'tennis_pro')).id).toBe('championship_match');
    expect(resolveLiveSkin(input('talk_show_2000s', 'host')).id).toBe('live_broadcast');
    expect(resolveLiveSkin(input('livestream_2020s', 'creator')).id).toBe('live_broadcast');
    expect(resolveLiveSkin(input('election_debate_2010s', 'candidate')).id).toBe('election_debate');
    expect(resolveLiveSkin(input('town_hall_hustings_1970s', 'mayor')).id).toBe('election_debate');
    expect(resolveLiveSkin(input('constituency_meeting_1980s', 'mp_candidate')).id).toBe('election_debate');
    expect(resolveLiveSkin(input('unknown', 'unknown')).id).toBe('concert_tour');
  });
});
