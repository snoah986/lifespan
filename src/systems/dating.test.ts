import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createNpc } from '../engine/sim';
import type { Npc } from '../engine/state';
import { createLifeState } from '../engine/creation';
import { Game } from '../engine/game';
import { multiply } from '../engine/money';
import {
  askOnDate,
  availableStatuses,
  browseDating,
  candidatesOf,
  likeCandidate,
  proposeTo,
  setDatingFilters,
} from './dating';

const content = loadContentDir('content');

function single(seed: string, weeks = 2): Game {
  const game = Game.start(createLifeState(seed, { year: 1995, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.player.money = multiply(game.sim.economy.averageWeeklyEarnings('UK', s.day), weeks);
  s.player.attributes.charisma = 14;
  s.queue = [];
  return game;
}

describe('dating: context and filters', () => {
  it('gates royalty behind fame or money', () => {
    const poor = single('date-poor', 1);
    expect(availableStatuses(poor.sim)).not.toContain('royalty');
    setDatingFilters(poor.sim, { status: 'royalty' });
    const result = browseDating(poor.sim);
    expect(result.candidates).toHaveLength(0);
    expect(result.note).toMatch(/fame or money/i);

    const rich = single('date-rich', 240);
    expect(availableStatuses(rich.sim)).toContain('royalty');
    setDatingFilters(rich.sim, { status: 'royalty', minAge: 25, maxAge: 40 });
    const royal = browseDating(rich.sim);
    expect(royal.candidates.length).toBeGreaterThan(0);
    for (const npc of royal.candidates) {
      expect(npc.socialStatus).toBe('royalty');
      const age = Math.floor((rich.state.day - npc.birthDay) / 365.25);
      expect(age).toBeGreaterThanOrEqual(25);
      expect(age).toBeLessThanOrEqual(40);
    }
  });

  it('applies age and wealth filters to the shortlist', () => {
    const g = single('date-filter', 120);
    setDatingFilters(g.sim, { minAge: 30, maxAge: 34, minWealthWeeks: 12, status: 'any' });
    const { candidates } = browseDating(g.sim, 6);
    expect(candidates.length).toBeGreaterThan(0);
    for (const npc of candidates) {
      const age = Math.floor((g.state.day - npc.birthDay) / 365.25);
      expect(age).toBeGreaterThanOrEqual(30);
      expect(age).toBeLessThanOrEqual(34);
      expect(npc.wealthWeeks ?? 0).toBeGreaterThanOrEqual(12);
    }
    expect(candidatesOf(g.sim)).toHaveLength(candidates.length);
  });
});

describe('dating: the flow', () => {
  it('likes, dates and proposes without a dead end', () => {
    const g = single('date-flow');
    browseDating(g.sim, 1);
    const npc = candidatesOf(g.sim)[0]!;
    const interest = npc.relationship;
    likeCandidate(g.sim, npc.id);
    expect(npc.relationship).toBeGreaterThan(interest);
    npc.relationship = 75;
    const date = askOnDate(g.sim, npc.id);
    expect(date.length).toBeGreaterThan(0);
    const before = g.state.player.money.units;
    const proposal = proposeTo(g.sim, npc.id);
    expect(proposal).toMatch(/yes/i);
    expect(npc.bond).toBe('spouse');
    expect(g.state.player.money.units).toBeLessThan(before);
    expect(g.state.log.some((line) => line.title === 'Married')).toBe(true);
    expect(browseDating(g.sim).note).toMatch(/married/i);
  });

  it('refuses a proposal from a stranger and a date without money', () => {
    const g = single('date-refuse', 0);
    const npc: Npc = createNpc(g.sim, g.sim.rng.npc, { birthDay: g.state.day - 30 * 365, bond: 'acquaintance', context: 'romance' });
    npc.relationship = 10;
    expect(proposeTo(g.sim, npc.id)).toMatch(/not ready/i);
    expect(askOnDate(g.sim, npc.id)).toMatch(/money/i);
  });
});
