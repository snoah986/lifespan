/**
 * Relationship and marriage progression: the romance content beats have to keep enough of the (much larger) modern
 * event deck to actually form partners, and a partner then has to be able to reach the love beats that move a
 * couple in and marry them.
 *
 * The Midnight Command rebuild tripled the content corpus. Selection is weighted, so every event added dilutes the
 * older beats: `romance_first_meeting` fell from ~11% to ~2.9% of eligible picks and `ever married` from ~45% to
 * ~14.5% in the observer. These tests pin the deck share and the full meeting → partner → move in → married chain so
 * a future content batch cannot quietly starve the relationship layer again.
 */
import { describe, expect, it } from 'vitest';
import { loadContentDir } from '../content/loader';
import { createLifeState } from '../engine/creation';
import { resolveDepthChoice } from '../engine/depth';
import { depthState } from '../engine/depthState';
import { cardFromEvent, pickContentEvent, resolveContentChoice } from '../engine/events';
import { Game } from '../engine/game';
import type { Card } from '../engine/state';
import { loveCard } from './storyBeats';

const content = loadContentDir('content');

/** A single, educated 30-year-old in the modern world with no partner. */
function adult(seed: string): Game {
  const game = Game.start(createLifeState(seed, { year: 2020, city: 'london' }, content), content);
  const s = game.state;
  s.player.birthDay = s.day - Math.round(30 * 365.25);
  s.player.education = { ...s.player.education, stage: 'finished', level: 2 };
  s.queue = [];
  return game;
}

/** Step a day at a time until `fn` returns a card (love beats are rolled per day). */
function until(game: Game, fn: () => Card | undefined): Card {
  for (let i = 0; i < 3000; i++) {
    game.state.day += 1;
    const card = fn();
    if (card) return card;
  }
  throw new Error('beat never fired');
}

describe('romance and marriage progression', () => {
  it('keeps real weight in the content deck for the beats that form partners and marry them', () => {
    // Only the deck an adult draws from: childhood packs can't crowd out romance for a grown-up.
    const events = [...content.events.values()].filter((event) => event.stages.includes('adulthood'));
    const total = events.reduce((sum, event) => sum + event.weight, 0);
    const romance = events.filter((event) => event.category === 'romance').reduce((sum, event) => sum + event.weight, 0);
    // 7% after the fix; 2.75% after the rebuild, which is what collapsed `ever married` to 14.5%.
    expect(romance / total).toBeGreaterThanOrEqual(0.05);
    expect(content.events.get('romance_first_meeting')?.category).toBe('romance');
    expect(content.events.get('romance_marriage_proposal')?.category).toBe('romance');
  });

  it('turns a chance meeting into a partner and the love beats into a marriage', () => {
    const g = adult('romance-chain');
    let card: Card | undefined;
    for (let i = 0; i < 2000 && !card; i++) {
      g.state.eventHistory = {};
      const pick = pickContentEvent(g.sim);
      if (pick?.ev.id === 'romance_first_meeting') card = cardFromEvent(g.sim, pick.ev, pick.roles);
    }
    expect(card?.eventId).toBe('romance_first_meeting');
    const npcId = card!.roles.stranger!;
    expect(npcId).toBeDefined();

    resolveContentChoice(g.sim, card!, 'meet_again');
    const partner = g.state.npcs[npcId!]!;
    expect(partner.bond).toBe('partner');

    partner.relationship = 70;
    depthState(g.sim).last = {};
    const moveIn = until(g, () => loveCard(g.sim));
    expect(moveIn.choices.map((choice) => choice.id)).toContain('move_in');
    resolveDepthChoice(g.sim, moveIn, 'move_in');
    expect(g.state.player.flags).toContain('living_together');

    partner.relationship = 90;
    depthState(g.sim).last = {};
    const question = until(g, () => loveCard(g.sim));
    expect(question.choices.map((choice) => choice.id)).toContain('propose');
    resolveDepthChoice(g.sim, question, 'propose');
    expect(partner.bond).toBe('spouse');
    expect(g.state.log.some((entry) => entry.title === 'Married')).toBe(true);
  });
});
