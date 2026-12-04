import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from './../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import { fameDeepActions, fameProfile, resolveFameChoice } from './fame';

const content = loadContentDir('content');

function star(seed: string, lane: 'music' | 'sports' = 'music', rank = 2): Game {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings(s.country, s.day), 200);
  const f = s.player.paths.fame;
  f.active = true;
  f.lane = lane;
  f.rank = rank;
  f.standing = 50;
  f.fanbase = 55;
  f.clout = 50;
  f.reputation = 55;
  f.heat = 20;
  f.joinedDay = s.day;
  s.queue = [];
  return game;
}

const act = (g: Game, id: string) => fameDeepActions().find((a) => a.id === id)!;

describe('fame depth: tier, known-for, love and press', () => {
  it('reads a tier, what you are known for, and love against heat', () => {
    const g = star('profile');
    const profile = fameProfile(g.sim);
    expect(profile.tierLabel).not.toBe('Unknown');
    expect(profile.knownFor).toBe('Music');
    expect(profile.loveWord).toBe('Liked');
    expect(profile.perks.length).toBeGreaterThan(0);
    expect(profile.pressure).toMatch(/press|photograph|privacy/i);
    g.state.player.paths.fame.scandals = 4;
    g.state.player.paths.fame.reputation = 25;
    expect(fameProfile(g.sim).knownFor).toBe('Scandal and drama');
  });

  it('drops a merch line for money at the cost of credibility, and a live show for credibility', () => {
    const g = star('merch');
    const f = g.state.player.paths.fame;
    const credibility = f.credibility ?? 55;
    expect(act(g, 'fame_merch').show!(g.sim)).toBe(true);
    act(g, 'fame_merch').run(g.sim);
    expect(f.merchUntil).toBeGreaterThan(g.state.day);
    expect(f.contracts!.some((c) => c.kind === 'merch')).toBe(true);
    expect(f.credibility!).toBeLessThan(credibility);

    const before = f.credibility!;
    act(g, 'fame_show').run(g.sim, { score: 0.9, grade: 'A' } as never);
    expect(f.credibility!).toBeGreaterThanOrEqual(before);
    expect(f.milestones ?? 0).toBeGreaterThanOrEqual(0);
  });

  it('lets heat be talked down with an apology and turned up with a stunt', () => {
    const g = star('press');
    const f = g.state.player.paths.fame;
    f.heat = 60;
    const before = f.heat;
    act(g, 'fame_apology').run(g.sim);
    expect(f.heat).toBeLessThan(before);
    expect(f.love!).toBeGreaterThan(50);
    expect(act(g, 'fame_pr_stunt').show!(g.sim)).toBe(true);
  });

  it('opens the villain era only after a fall or a scandal, and marks it', () => {
    const g = star('villain');
    const f = g.state.player.paths.fame;
    expect(act(g, 'fame_villain').show!(g.sim)).toBe(false);
    f.fallen = true;
    expect(act(g, 'fame_villain').show!(g.sim)).toBe(true);
    const love = f.love ?? 50;
    act(g, 'fame_villain').run(g.sim);
    expect(f.villain).toBe(true);
    expect(f.love!).toBeLessThan(love);
    expect(f.clout!).toBeGreaterThan(50);
  });

  it('resolves a viral moment in both directions', () => {
    const ride = star('viral-ride');
    const rideF = ride.state.player.paths.fame;
    rideF.viral = 1;
    expect(resolveFameChoice(ride.sim, 'path_viral', 'ride')).toMatch(/more of the same|numbers/i);
    expect(rideF.viral).toBe(1);
    expect(rideF.clout!).toBeGreaterThan(50);

    const quiet = star('viral-quiet');
    const quietF = quiet.state.player.paths.fame;
    const credibility = quietF.credibility ?? 55;
    expect(resolveFameChoice(quiet.sim, 'path_viral', 'ignore')).toMatch(/post nothing|dog/i);
    expect(quietF.credibility!).toBeGreaterThan(credibility);
  });
});
