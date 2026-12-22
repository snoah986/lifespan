import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { money } from '../engine/money';
import { startJob } from './career';
import { bookBlocker, bookDoctor, careTick, offSick, startTalking, takeOffer, talkTopics, treatmentOffers, visitCost, whoPays, yourDoctor } from './doctor';
import { weeklyIncome } from './finance';
import { feedHabit, habitsOf, tackleHabit, tickVices, viceState } from './vices';

const content = loadContentDir('content');
function adult(seed: string, city: 'london' | 'new_york' | 'berlin' = 'london', year = 1990, age = 55): Game {
  const g = Game.start(createLifeState(seed, { year, city }, content), content);
  const p = g.state.player;
  p.birthDay = g.state.day - Math.round(age * 365.25);
  p.education = { ...p.education, stage: 'finished', level: 2 };
  p.money = money(p.money.currency, 500_000_000n);
  Object.assign(p, { health: 80, stress: 20, happiness: 60 });
  g.state.queue = [];
  return g;
}
const pass = (g: Game, days: number) => {
  for (let d = 0; d < days; d += 30) {
    g.state.day += 30;
    careTick(g.sim);
    tickVices(g.sim);
  }
};

describe('your doctor', () => {
  it('gives a date, then an answer, and sends the well home', () => {
    const g = adult('doc-well');
    expect(bookDoctor(g.sim)).toMatch(/Dr /);
    expect(bookBlocker(g.sim)).toMatch(/already have/);
    const first = yourDoctor(g.sim)!.id;
    pass(g, 30);
    expect(g.state.care!.found).toBeUndefined();
    expect(g.state.log.at(-1)!.title).toBe('Nothing wrong with you');
    g.state.day += 60;
    bookDoctor(g.sim);
    expect(yourDoctor(g.sim)!.id).toBe(first);
  });

  it('puts a bad heart on a list, then off work, and mends it once', () => {
    const g = adult('doc-heart');
    startJob(g.sim, 'factory_worker', 0);
    g.state.player.health = 40;
    bookDoctor(g.sim);
    pass(g, 30);
    expect(g.state.care!.found!.id).toBe('heart');
    expect(treatmentOffers(g.sim).map((o) => o.id)).toEqual(['list', 'private', 'leave']);
    expect(treatmentOffers(g.sim)[0]!.cost.units).toBe(0n);
    takeOffer(g.sim, 'list');
    const before = g.state.player.health;
    const full = weeklyIncome(g.sim).units;
    pass(g, 330);
    expect(g.state.player.health).toBeGreaterThan(before);
    g.state.care!.awayUntil = g.state.day + 10;
    expect(offSick(g.sim)).toBe(true);
    expect(weeklyIncome(g.sim).units).toBeLessThan(full);
    g.state.player.health = 40;
    g.state.day += 60;
    bookDoctor(g.sim);
    pass(g, 30);
    expect(g.state.care!.found?.id).not.toBe('heart');
  });

  it('is paid for the way the country pays', () => {
    expect(visitCost(adult('doc-uk').sim).units).toBe(0n);
    expect(visitCost(adult('doc-uk48', 'london', 1947).sim).units).toBeGreaterThan(0n);
    expect(visitCost(adult('doc-de', 'berlin').sim).units).toBe(0n);
    const us = adult('doc-us', 'new_york');
    const bare = visitCost(us.sim).units;
    startJob(us.sim, 'factory_worker', 0);
    expect(visitCost(us.sim).units).toBeLessThan(bare);
    expect(whoPays(us.sim)).not.toMatch(/NHS/);
  });
});

describe('someone to talk to', () => {
  it('takes three months and finishes with a line in the story', () => {
    const g = adult('talk');
    g.state.player.stress = 70;
    expect(talkTopics(g.sim)).toContain('self');
    startTalking(g.sim, 'self');
    pass(g, 120);
    expect(g.state.care!.talk).toBeUndefined();
    expect(g.state.player.stress).toBeLessThan(70);
    expect(g.state.log.some((e) => e.eventId === 'talk_over')).toBe(true);
  });
});

describe('habits', () => {
  it('appear only once they have hold, and can be beaten', () => {
    const g = adult('habit');
    feedHabit(g.sim, 'drink', 5);
    expect(habitsOf(g.sim)).toHaveLength(0);
    feedHabit(g.sim, 'drink', 45);
    expect(habitsOf(g.sim)[0]!.id).toBe('drink');
    tackleHabit(g.sim, 'drink', 'group');
    for (let i = 0; i < 60 && viceState(g.sim).habits!.drink; i++) {
      viceState(g.sim).habits!.drink!.effort = 'stop';
      g.state.player.stress = 20;
      pass(g, 30);
    }
    expect(viceState(g.sim).habits!.drink).toBeUndefined();
    expect(g.state.log.some((e) => e.title === 'You stopped')).toBe(true);
  });

  it('keeps the habit an older save had', () => {
    const g = adult('habit-old');
    g.state.vice = { addiction: 60, paranoia: 0, injuries: [], failedTests: 0, rehabLeaks: 0, lastUse: { gamble: g.state.day - 10 } };
    expect(habitsOf(g.sim).map((h) => h.id)).toEqual(['gamble']);
  });
});
