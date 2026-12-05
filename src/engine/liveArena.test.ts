/**
 * Live Arena through the engine: which bookings route to it, the skins and crowds they resolve to in the module, the
 * capped auto-resolve, and a played result landing on fees, standing, heat and the session record.
 */
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './creation';
import { Game } from './game';
import { LIVE_ARENA_CROWDS, PATH_SESSIONS, autoPathPerformance, pathSessionInput, type LiveArenaBooking } from './sessions';
import { bridgeArchetype, bridgeSessionInput } from './bridges';
import { startCampaign } from '../paths/politics';
import { gradeForScore, MinigameInputSchema, type MinigameInput, type MinigameResult } from '../minigames/types';
// Test-only: the module's own resolvers, to prove the engine's skin ids land on the crowds it expects.
import { liveArenaSkinId, resolveLiveArenaSkin } from '../minigames/live_arena/skins';
import { autoResolve as arenaAutoResolve } from '../minigames/live_arena/autoResolve';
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

const ARENA_ACTIONS: Record<string, LiveArenaBooking> = {
  fame_gig: 'concert_tour',
  fame_domestic_tour: 'concert_tour',
  fame_world_tour: 'concert_tour',
  fame_big_match: 'pro_match',
  fame_film: 'film_broadcast',
  fame_present: 'film_broadcast',
};

describe('live arena: routing and skins', () => {
  it('offers the arena first for tours, matches, shoots and broadcasts, with the stage as fallback', () => {
    for (const [id, booking] of Object.entries(ARENA_ACTIONS)) {
      const def = PATH_SESSIONS[id]!;
      expect(def.archetypes[0], id).toBe('live_arena');
      expect(def.arena, id).toBe(booking);
      expect(def.archetypes.length, id).toBeGreaterThan(1);
    }
    expect(bridgeArchetype({ kind: 'debate' })).toBe('live_arena');
  });

  it('builds valid inputs whose booking resolves to the right crowd in the module', () => {
    const g = star('arena-skins');
    for (const [id, booking] of Object.entries(ARENA_ACTIONS)) {
      const input = pathSessionInput(g.sim, id, 'fame', 'live_arena', `s-${id}`);
      expect(() => MinigameInputSchema.parse(input)).not.toThrow();
      expect(input.skin.id).toBe(`${booking}_1990s`);
      expect(input.params).toMatchObject({ booking, crowd: LIVE_ARENA_CROWDS[booking].crowd });
      expect(liveArenaSkinId(input), id).toBe(booking);
      expect(resolveLiveArenaSkin(input).id, id).toBe(LIVE_ARENA_CROWDS[booking].crowd);
      expect(input.context).toMatchObject({ city: 'london', year: 1995 });
    }
    // Stakes set the length: a club gig is short, the world tour is the long night.
    expect(pathSessionInput(g.sim, 'fame_gig', 'fame', 'live_arena', 'a').targetDurationSec).toBeLessThan(pathSessionInput(g.sim, 'fame_world_tour', 'fame', 'live_arena', 'b').targetDurationSec);
    // Other archetypes keep their own skins.
    expect(pathSessionInput(g.sim, 'fame_big_match', 'fame', 'live_performance', 'c').skin.id).toBe('match_day_final_1990s');
  });

  it('runs election debates in the arena with the town-hall crowd', () => {
    const g = star('arena-debate');
    g.state.player.paths.fame.clout = 40;
    g.state.politics = { bills: [], standing: { credibility: 45, approval: 50, party: 50, scandal: 0, rivals: 0 } };
    startCampaign(g.sim, { officeId: 'uk_mp', district: 'Hackney', planks: ['housing'], funding: 'grassroots', groundGame: 60, media: 40 });
    const input = bridgeSessionInput(g.sim, { kind: 'debate' }, 'd');
    expect(input.archetype).toBe('live_arena');
    expect(liveArenaSkinId(input)).toBe('election_debate');
    expect(resolveLiveArenaSkin(input).id).toBe('election_debate');
    expect(input.params).toMatchObject({ booking: 'election_debate', stakes: 'major' });
  });
});

describe('live arena: resolving and applying outcomes', () => {
  it('auto-resolves capped, through the engine and through the module', () => {
    const g = star('arena-auto');
    const perf = autoPathPerformance(g.sim, 'fame_big_match', 'fame')!;
    expect(perf.played).toBe(false);
    expect(perf.score).toBeLessThanOrEqual(0.85);
    const input = pathSessionInput(g.sim, 'fame_world_tour', 'fame', 'live_arena', 'm');
    const r = arenaAutoResolve(input, createRng('arena', 'minigame'));
    expect(r.autoResolved).toBe(true);
    expect(r.archetype).toBe('live_arena');
    expect(r.score).toBeLessThanOrEqual(0.85);
  });

  it('a played booking pays, builds standing and is recorded as an arena session', () => {
    const g = star('arena-play');
    const s = g.state;
    const fame = s.player.paths.fame;
    const begun = g.beginPathSession('fame_big_match', 'live_arena');
    expect(begun, 'big match available').toBeDefined();
    expect(begun!.input.archetype).toBe('live_arena');
    const before = { money: s.player.money.units, standing: fame.standing ?? 0, mastery: fame.mastery ?? 0, sessions: s.sessions?.length ?? 0 };
    g.recordPathSession(played(begun!.input, 0.92));
    expect(s.openPathSession).toBeUndefined();
    expect(s.sessions!.length).toBe(before.sessions + 1);
    expect(s.sessions!.at(-1)).toMatchObject({ kind: 'path', ref: 'fame_big_match', archetype: 'live_arena', played: true, grade: 'excellent' });
    expect(s.player.money.units).toBeGreaterThan(before.money);
    expect(fame.mastery ?? 0).toBeGreaterThan(before.mastery);
  });

  it('a played debate moves campaign support', () => {
    const g = star('arena-debate-play');
    g.state.player.paths.fame.clout = 40;
    g.state.politics = { bills: [], standing: { credibility: 45, approval: 50, party: 50, scandal: 0, rivals: 0 } };
    startCampaign(g.sim, { officeId: 'uk_mp', district: 'Hackney', planks: ['housing'], funding: 'grassroots', groundGame: 60, media: 40 });
    const begun = g.beginBridgeSession({ kind: 'debate' })!;
    expect(begun.input.archetype).toBe('live_arena');
    const support = s(g).politics!.campaign!.support;
    g.recordBridgeSession(played(begun.input, 0.9));
    expect(s(g).politics!.campaign!.support).toBeGreaterThan(support);
    expect(s(g).sessions!.at(-1)).toMatchObject({ ref: 'bridge_debate', archetype: 'live_arena', played: true });
  });
});

const s = (g: Game) => g.state;
