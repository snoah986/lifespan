import { describe, expect, it } from 'vitest';
import type { MinigameInput } from '../types';
import { LIVE_SKINS, resolveLiveSkin } from './skins';
import { sampleInput } from './testFixtures';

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
    expect(new Set(Object.values(LIVE_SKINS).map((skin) => skin.venue)).size).toBe(5);
    expect(new Set(Object.values(LIVE_SKINS).map((skin) => skin.palette.accent)).size).toBe(5);
    for (const skin of Object.values(LIVE_SKINS)) {
      expect(skin.cues.length).toBeGreaterThanOrEqual(5);
      expect(skin.attributes.length).toBeGreaterThanOrEqual(3);
      expect(skin.winLabel).not.toBe(skin.lossLabel);
      expect(skin.stageLabel.length).toBeGreaterThan(2);
      for (const cue of skin.cues) {
        expect(cue.label.length).toBeGreaterThan(2);
        expect(cue.safeLabel).not.toBe(cue.showstopperLabel);
        expect(cue.kind.length).toBeGreaterThan(2);
      }
    }
  });

  it('gives the debate policy, budget and scandal beats', () => {
    const debate = LIVE_SKINS.election_debate;
    expect(debate.attributes).toContain('publicSpeaking');
    expect(debate.cues.map((cue) => cue.kind)).toEqual(
      expect.arrayContaining(['plank', 'budget', 'scandal']),
    );
    expect(debate.formatLabel).toMatch(/DEBATE/);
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
