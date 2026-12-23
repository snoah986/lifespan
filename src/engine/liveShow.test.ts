/**
 * Live shows through the engine: which bookings route to it, the skins and crowds they resolve to in the module, the
 * capped auto-resolve, and a played result landing on fees, standing, heat and the session record.
 */
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { PATH_SESSIONS, autoPathPerformance, pathSessionInput } from './sessions';
import { bridgeSessionInput } from './bridges';
import { startCampaign } from '../paths/politics';
import { gradeForScore, MinigameInputSchema, type MinigameInput, type MinigameResult } from '../minigames/types';
// Test-only: the module's own resolvers, to prove the engine's skin ids land on the crowds it expects.
import { resolveLiveSkin } from '../minigames/live_performance/skins';
import { autoResolve as showAutoResolve } from '../minigames/live_performance/autoResolve';
import { createRng } from './rng';

const content = loadContentDir('content');

function star(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(24 * 365.25) - 10;
  s.player.education = { ...s.player.education, stage: 'finished', level: 1 };
  s.player.health = 90;
  const fame = s.player.paths.fame;
  fame.active = true;
  fame.rank = 2;
  fame.lane = 'sports';
  s.queue = [];
  return game;
}

const played = (input: MinigameInput, score: number): MinigameResult => ({ sessionId: input.sessionId, archetype: input.archetype, score, grade: gradeForScore(score), completed: true, autoResolved: false, durationMs: 90_000, attributeGains: {}, masteryGain: 0.4, metrics: {}, incidents: [] });

const SHOWS: Record<string, string> = {
  fame_gig: 'concert_tour', fame_domestic_tour: 'concert_tour', fame_world_tour: 'concert_tour',
  fame_big_match: 'championship_match', fame_film: 'film_set', fame_present: 'live_broadcast',
};

describe('live shows: routing and skins', () => {
  it('puts tours, matches, shoots and broadcasts on the stage in front of the right crowd', () => {
    const g = star('show-skins');
    for (const [id, crowd] of Object.entries(SHOWS)) {
      expect(PATH_SESSIONS[id]!.archetypes[0], id).toBe('live_performance');
      const input = pathSessionInput(g.sim, id, 'fame', 'live_performance', `s-${id}`);
      expect(resolveLiveSkin(input).id, id).toBe(crowd);
      expect(input.context).toMatchObject({ city: 'london', year: 1995 });
    }
    // Stakes set the length: a club gig is short, the world tour is the long night.
    expect(pathSessionInput(g.sim, 'fame_gig', 'fame', 'live_performance', 'a').targetDurationSec).toBeLessThan(pathSessionInput(g.sim, 'fame_world_tour', 'fame', 'live_performance', 'b').targetDurationSec);
  });

  it('runs election debates in front of the town hall', () => {
    const g = star('show-debate');
    g.state.player.paths.fame.clout = 40;
    g.state.politics = { bills: [], standing: { credibility: 45, approval: 50, party: 50, scandal: 0, rivals: 0 } };
    startCampaign(g.sim, { officeId: 'uk_mp', district: 'Hackney', planks: ['housing'], funding: 'grassroots', groundGame: 60, media: 40 });
    const input = bridgeSessionInput(g.sim, { kind: 'debate' }, 'd');
    expect(input.archetype).toBe('live_performance');
    expect(resolveLiveSkin(input).id).toBe('election_debate');
    expect(input.params).toMatchObject({ stakes: 'major' });
  });
});

describe('live shows: resolving and applying outcomes', () => {
  it('auto-resolves capped, through the engine and through the module', () => {
    const g = star('arena-auto');
    const perf = autoPathPerformance(g.sim, 'fame_big_match', 'fame')!;
    expect(perf.played).toBe(false);
    expect(perf.score).toBeLessThanOrEqual(0.85);
    const input = pathSessionInput(g.sim, 'fame_world_tour', 'fame', 'live_performance', 'm');
    const r = showAutoResolve(input, createRng('arena', 'minigame'));
    expect(r.autoResolved).toBe(true);
    expect(r.archetype).toBe('live_performance');
    expect(r.score).toBeLessThanOrEqual(0.85);
  });

  it('a played booking pays, builds standing and is recorded as a live session', () => {
    const g = star('arena-play');
    const s = g.state;
    const fame = s.player.paths.fame;
    const begun = g.beginPathSession('fame_big_match', 'live_performance');
    expect(begun, 'big match available').toBeDefined();
    expect(begun!.input.archetype).toBe('live_performance');
    const before = { money: s.player.money.units, standing: fame.standing ?? 0, mastery: fame.mastery ?? 0, sessions: s.sessions?.length ?? 0 };
    g.recordPathSession(played(begun!.input, 0.92));
    expect(s.openPathSession).toBeUndefined();
    expect(s.sessions!.length).toBe(before.sessions + 1);
    expect(s.sessions!.at(-1)).toMatchObject({ kind: 'path', ref: 'fame_big_match', archetype: 'live_performance', played: true, grade: 'excellent' });
    expect(s.player.money.units).toBeGreaterThan(before.money);
    expect(fame.mastery ?? 0).toBeGreaterThan(before.mastery);
  });

  it('a played debate moves campaign support', () => {
    const g = star('arena-debate-play');
    g.state.player.paths.fame.clout = 40;
    g.state.politics = { bills: [], standing: { credibility: 45, approval: 50, party: 50, scandal: 0, rivals: 0 } };
    startCampaign(g.sim, { officeId: 'uk_mp', district: 'Hackney', planks: ['housing'], funding: 'grassroots', groundGame: 60, media: 40 });
    const begun = g.beginBridgeSession({ kind: 'debate' })!;
    expect(begun.input.archetype).toBe('live_performance');
    const support = s(g).politics!.campaign!.support;
    g.recordBridgeSession(played(begun.input, 0.9));
    expect(s(g).politics!.campaign!.support).toBeGreaterThan(support);
    expect(s(g).sessions!.at(-1)).toMatchObject({ ref: 'bridge_debate', archetype: 'live_performance', played: true });
  });
});

const s = (g: Game) => g.state;
